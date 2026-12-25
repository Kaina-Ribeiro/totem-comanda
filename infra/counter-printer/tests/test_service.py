import threading
import unittest
from unittest import mock

import escpos
import service
import spooler
from api_client import ApiError, AuthRefused, Environment, NotFound, Ticket
from settings import Settings

from .support import (
    Clock,
    FakeApi,
    FakeSpool,
    FakeStop,
    LogLines,
    wait_until,
    windows_failure,
)

SECRET = "not-a-real-secret"
COZINHA = Environment("COZINHA", "Cozinha", 32, True)
BAR = Environment("BAR", "Bar", 32, True)
FOOD = Ticket("t-1", "20261225-0042", "PEDIDO 42", "COZINHA\n1x Pastel secreto")
DRINK = Ticket("t-2", "20261225-0042", "PEDIDO 42", "BAR\n1x Suco secreto")


def paper(ticket):
    return escpos.ticket(ticket.title, ticket.text)


class ServiceTestCase(unittest.TestCase):
    def setUp(self):
        self.log = LogLines(self)
        self.api = FakeApi([COZINHA, BAR])
        self.spool = FakeSpool({"BT-A": "USB001", "BT-B": "USB002"})
        self.clock = Clock()
        self.stop = FakeStop()
        self.saved = []

    def service(self, printers=None, stop=None):
        """A service that has loaded the environments once, with no threads."""
        printers = {"COZINHA": "BT-A", "BAR": "BT-B"} if printers is None else printers
        settings = Settings("https://api.example.test", "KITCHEN-TEST", SECRET, printers)
        made = service.Service(
            self.api, self.spool, settings, self.saved.append, self.clock, stop or self.stop
        )
        if stop is None:
            made.tick()
        return made

    def states(self, made):
        return {row.environment_id: row.state for row in made.snapshot().rows}

    def lines_with(self, text):
        return [line for line in self.log.lines if text in line]


class EnvironmentsTest(ServiceTestCase):
    def test_they_are_reloaded_at_least_every_60_seconds(self):
        made = self.service()
        self.clock.advance(3)
        made.tick()
        self.assertEqual(self.api.environment_calls, 1)
        self.api.environment_list = (COZINHA, Environment("BAR", "Balcão", 48, True))
        self.clock.advance(57)
        made.tick()
        self.assertEqual(self.api.environment_calls, 2)
        self.assertEqual(
            [(row.name, row.width) for row in made.snapshot().rows],
            [("Cozinha", "56 mm"), ("Balcão", "80 mm")],
        )

    def test_a_404_on_next_reloads_them_at_the_next_tick(self):
        made = self.service()
        self.api.fail("next_ticket", NotFound("environment_gone"))
        self.assertEqual(made.worker("BT-A").step(), service.POLL_SECONDS)
        made.tick()
        self.assertEqual(self.api.environment_calls, 2)

    def test_the_last_list_stays_while_the_api_is_unreachable(self):
        made = self.service()
        self.api.fail("environments", ApiError("unreachable", "TimeoutError"))
        self.clock.advance(60)
        made.tick()
        self.assertEqual(made.snapshot().connection, "Sem conexão")
        self.assertEqual(len(made.snapshot().rows), 2)
        self.clock.advance(service.API_RETRY_SECONDS)
        made.tick()
        self.assertEqual(made.snapshot().connection, "Conectado")

    def test_refused_credentials_and_a_disabled_device_are_shown_and_retried_later(self):
        for outcome, shown in (
            ("unauthorized", "Credenciais recusadas"),
            ("device_disabled", "Aparelho desativado"),
        ):
            with self.subTest(outcome=outcome):
                self.api = FakeApi([COZINHA])
                self.api.fail("environments", AuthRefused(outcome))
                made = self.service()
                self.assertEqual(made.snapshot().connection, shown)
                self.clock.advance(service.AUTH_RETRY_SECONDS - 1)
                made.tick()
                self.assertEqual(self.api.environment_calls, 1)
                self.clock.advance(1)
                made.tick()
                self.assertEqual(self.api.environment_calls, 2)


class TicketTest(ServiceTestCase):
    def test_a_ticket_is_printed_then_confirmed(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        made = self.service()
        self.assertEqual(made.worker("BT-A").step(), service.POLL_SECONDS)
        self.assertEqual(self.spool.jobs, [("BT-A", paper(FOOD))])
        self.assertEqual(self.api.confirm_calls, ["t-1"])
        self.assertEqual(self.states(made)["COZINHA"], "Pronta")

    def test_a_confirm_is_tried_3_times_and_never_prints_again_when_the_ticket_comes_back(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        self.api.fail("confirm", *[ApiError("http_500")] * 3)
        worker = self.service().worker("BT-A")
        self.assertEqual(worker.step(), service.API_RETRY_SECONDS)
        self.assertEqual(self.api.confirm_calls, ["t-1"] * 3)
        self.assertEqual(self.stop.waits, [service.CONFIRM_PAUSE_SECONDS] * 2)
        self.assertEqual(worker.step(), service.POLL_SECONDS)
        self.assertEqual(self.api.confirm_calls, ["t-1"] * 4)
        self.assertEqual(len(self.spool.jobs), 1)

    def test_a_refused_confirm_is_not_retried_at_once(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        self.api.fail("confirm", AuthRefused("unauthorized"))
        worker = self.service().worker("BT-A")
        self.assertEqual(worker.step(), service.AUTH_RETRY_SECONDS)
        self.assertEqual(self.api.confirm_calls, ["t-1"])

    def test_a_ticket_gone_at_confirm_is_forgotten(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        self.api.confirm_answer = "not_found"
        worker = self.service().worker("BT-A")
        self.assertEqual(worker.step(), service.POLL_SECONDS)
        self.assertEqual(self.api.confirm_calls, ["t-1"])
        self.assertTrue(self.lines_with("outcome=confirm_not_found order=20261225-0042"))

    def test_moving_an_environment_to_another_printer_does_not_print_a_ticket_again(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        self.api.fail("confirm", *[ApiError("http_500")] * 3)
        made = self.service()
        made.worker("BT-A").step()
        made.choose_printer("COZINHA", "BT-B")
        made.worker("BT-B").step()
        self.assertEqual(len(self.spool.jobs), 1)
        self.assertEqual(self.api.confirm_calls, ["t-1"] * 4)

    def test_a_failed_job_is_not_confirmed_and_the_printer_waits_10_seconds(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        self.spool.absent = {"USB001"}
        made = self.service()
        self.assertEqual(made.worker("BT-A").step(), 10)
        self.assertEqual(self.api.confirm_calls, [])
        self.assertEqual(
            self.states(made)["COZINHA"], "Erro: impressora desligada ou desconectada"
        )
        self.spool.absent = set()
        made.worker("BT-A").step()
        self.assertEqual(self.api.confirm_calls, ["t-1"])
        self.assertEqual(self.states(made)["COZINHA"], "Pronta")

    def test_a_leftover_job_is_deleted_and_the_ticket_then_prints_once(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        self.spool.queued = {9: None}
        made = self.service()
        worker = made.worker("BT-A")
        worker.step()
        self.assertEqual((self.spool.cancelled, self.spool.jobs), ([9], []))
        self.assertEqual(
            self.states(made)["COZINHA"],
            "Erro: havia uma impressão parada na fila; tentando de novo",
        )
        worker.step()
        self.assertEqual(self.spool.jobs, [("BT-A", paper(FOOD))])
        self.assertEqual(self.api.confirm_calls, ["t-1"])

    def test_two_environments_on_one_printer_print_one_at_a_time_as_separate_tickets(self):
        self.api.waiting = {"COZINHA": [FOOD], "BAR": [DRINK]}
        made = self.service({"COZINHA": "BT-A", "BAR": "BT-A"})
        made.worker("BT-A").step()
        self.assertEqual(self.spool.jobs, [("BT-A", paper(FOOD)), ("BT-A", paper(DRINK))])
        self.assertEqual(self.api.confirm_calls, ["t-1", "t-2"])

    def test_a_stopped_printer_stops_every_environment_on_it(self):
        self.api.waiting = {"COZINHA": [FOOD], "BAR": [DRINK]}
        self.spool.absent = {"USB001"}
        made = self.service({"COZINHA": "BT-A", "BAR": "BT-A"})
        made.worker("BT-A").step()
        self.assertEqual(self.api.next_calls, ["COZINHA"])

    def test_nothing_is_asked_without_a_printer_or_with_printing_off(self):
        self.api.environment_list = (COZINHA, Environment("BAR", "Bar", 32, False))
        made = self.service({"BAR": "BT-A"})
        made.worker("BT-A").step()
        self.assertEqual(self.api.next_calls, [])

    def test_one_printer_that_hangs_does_not_delay_another(self):
        self.api.waiting = {"COZINHA": [FOOD], "BAR": [DRINK]}
        release = threading.Event()
        self.spool.on_start = lambda printer: printer == "BT-A" and release.wait(10)
        made = self.service(stop=threading.Event())
        self.addCleanup(made.close)
        self.addCleanup(release.set)
        made.start()
        self.assertTrue(wait_until(lambda: self.api.confirm_calls == ["t-2"]))
        self.assertEqual(self.spool.jobs, [("BT-B", paper(DRINK))])
        release.set()
        self.assertTrue(wait_until(lambda: self.api.confirm_calls == ["t-2", "t-1"]))


class ChangedPrinterTest(ServiceTestCase):
    """The user picks another printer while the old printer's thread is busy."""

    def block_first_job_of_bt_a(self, made):
        """Runs BT-A's pass in a thread, held inside its first job. Returns what finishes it."""
        started, release = threading.Event(), threading.Event()
        self.spool.on_start = lambda printer: printer == "BT-A" and (
            started.set(),
            release.wait(10),
        )
        pass_of_a = threading.Thread(target=made.worker("BT-A").step, daemon=True)
        pass_of_a.start()
        self.addCleanup(release.set)
        self.assertTrue(started.wait(5))

        def finish():
            release.set()
            pass_of_a.join(5)

        return finish

    def test_the_new_printer_does_not_print_the_ticket_the_old_one_has_in_hand(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        made = self.service({"COZINHA": "BT-A"})
        finish = self.block_first_job_of_bt_a(made)
        made.choose_printer("COZINHA", "BT-B")
        made.worker("BT-B").step()
        finish()
        self.assertEqual(self.spool.jobs, [("BT-A", paper(FOOD))])
        self.assertEqual(self.api.confirm_calls, ["t-1"])

    def test_the_old_printer_drops_an_environment_moved_away_during_its_pass(self):
        self.api.waiting = {"COZINHA": [FOOD], "BAR": [DRINK]}
        made = self.service({"COZINHA": "BT-A", "BAR": "BT-A"})
        finish = self.block_first_job_of_bt_a(made)
        made.choose_printer("BAR", "BT-B")
        finish()
        self.assertEqual(self.api.next_calls, ["COZINHA"])


class BackOffTest(ServiceTestCase):
    """Only a printer that takes no ticket ends the pass: its environments share it."""

    def both_on_bt_a(self):
        self.api.waiting = {"COZINHA": [FOOD], "BAR": [DRINK]}
        return self.service({"COZINHA": "BT-A", "BAR": "BT-A"}).worker("BT-A")

    def test_an_api_failure_on_one_environment_does_not_stop_the_next(self):
        worker = self.both_on_bt_a()
        self.api.fail("next_ticket", ApiError("http_500"))
        self.assertEqual(worker.step(), service.API_RETRY_SECONDS)
        self.assertEqual(self.spool.jobs, [("BT-A", paper(DRINK))])

    def test_a_confirm_that_fails_does_not_stop_the_next_environment(self):
        worker = self.both_on_bt_a()
        self.api.fail("confirm", AuthRefused("unauthorized"))
        self.assertEqual(worker.step(), service.AUTH_RETRY_SECONDS)
        self.assertEqual(len(self.spool.jobs), 2)

    def test_the_longest_back_off_wins_when_the_printer_fails_after_the_api(self):
        worker = self.both_on_bt_a()
        self.api.fail("next_ticket", AuthRefused("unauthorized"))
        self.spool.absent = {"USB001"}
        self.assertEqual(worker.step(), service.AUTH_RETRY_SECONDS)

    def test_an_environment_that_is_gone_is_logged_once(self):
        made = self.service({"COZINHA": "BT-A"})
        self.api.fail("next_ticket", *[NotFound("environment_gone")] * 2)
        made.worker("BT-A").step()
        made.worker("BT-A").step()
        self.assertEqual(
            self.lines_with("environment=COZINHA"),
            ["event=environment outcome=gone environment=COZINHA"],
        )


class CloseTest(ServiceTestCase):
    def test_the_pass_stops_between_environments(self):
        self.api.waiting = {"COZINHA": [FOOD], "BAR": [DRINK]}
        stop = threading.Event()
        made = self.service({"COZINHA": "BT-A", "BAR": "BT-A"}, stop=stop)
        made.tick()
        self.spool.on_start = lambda printer: stop.set()
        made.worker("BT-A").step()
        self.assertEqual(self.api.next_calls, ["COZINHA"])
        self.assertEqual(self.api.confirm_calls, ["t-1"])

    def held_in_a_job(self):
        """A started service whose printer thread is inside a job. Returns it and the release."""
        self.api.waiting = {"COZINHA": [FOOD]}
        started, release = threading.Event(), threading.Event()
        self.spool.on_start = lambda printer: (started.set(), release.wait(10))
        made = self.service({"COZINHA": "BT-A"}, stop=threading.Event())
        self.addCleanup(made.close)
        self.addCleanup(release.set)
        made.start()
        self.assertTrue(started.wait(5))
        return made, release

    def test_close_waits_for_the_job_in_flight_to_be_confirmed(self):
        made, release = self.held_in_a_job()
        closing = threading.Thread(target=made.close, daemon=True)
        closing.start()
        closing.join(0.2)
        self.assertTrue(closing.is_alive())
        release.set()
        closing.join(5)
        self.assertFalse(closing.is_alive())
        self.assertEqual(self.api.confirm_calls, ["t-1"])

    def test_close_gives_up_on_a_printer_that_hangs(self):
        self.assertEqual(service.CLOSE_TIMEOUT_SECONDS, 25)
        made, _ = self.held_in_a_job()
        with mock.patch.object(service, "CLOSE_TIMEOUT_SECONDS", 0.1):
            closing = threading.Thread(target=made.close, daemon=True)
            closing.start()
            closing.join(5)
        self.assertFalse(closing.is_alive())


class OrphanJobTest(ServiceTestCase):
    """A job of ours left queued on a printer that nothing is sent to any more."""

    def orphan_on(self, printer, job=9):
        self.spool.queued = {job: None}
        self.spool.owners = {job: printer}

    def test_it_is_removed_after_the_environment_moved_to_another_printer(self):
        made = self.service({"COZINHA": "BT-A"})
        self.orphan_on("BT-A")
        made.choose_printer("COZINHA", "BT-B")
        made.worker("BT-A").step()
        self.assertEqual((self.spool.cancelled, self.spool.queued), ([9], {}))
        self.assertEqual(self.spool.jobs, [])

    def test_it_is_removed_after_printing_was_switched_off(self):
        self.api.environment_list = (Environment("COZINHA", "Cozinha", 32, False),)
        made = self.service({"COZINHA": "BT-A"})
        self.orphan_on("BT-A")
        made.worker("BT-A").step()
        self.assertEqual((self.spool.cancelled, self.api.next_calls), ([9], []))

    def test_a_job_of_another_printer_is_left_alone(self):
        made = self.service({"COZINHA": "BT-A"})
        self.orphan_on("BT-B")
        made.worker("BT-A").step()
        self.assertEqual((self.spool.cancelled, self.spool.queued), ([], {9: None}))

    def test_an_empty_queue_logs_nothing_and_adds_no_wait(self):
        self.api.environment_list = (Environment("COZINHA", "Cozinha", 32, False),)
        made = self.service({"COZINHA": "BT-A"})
        self.log.lines.clear()
        waits = [made.worker("BT-A").step() for _ in range(3)]
        self.assertEqual(waits, [service.POLL_SECONDS] * 3)
        self.assertEqual(self.log.lines, [])

    def test_a_job_that_stays_is_one_log_line_and_the_error_goes_when_it_goes(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        made = self.service({"COZINHA": "BT-A"})
        self.orphan_on("BT-A")
        self.spool.cancel_removes = False
        with mock.patch.object(spooler, "CANCEL_TIMEOUT_SECONDS", 0):
            waits = [made.worker("BT-A").step() for _ in range(3)]
        self.assertEqual(waits, [service.FAILED_JOB_WAIT_SECONDS] * 3)
        self.assertEqual(self.api.next_calls, [])
        self.assertEqual(
            self.lines_with("event=print "),
            [
                "event=print outcome=failure printer=BT-A reason=job_stuck"
                " detail='after previous_job_waiting'"
            ],
        )
        self.assertEqual(
            self.states(made)["COZINHA"], "Erro: há uma impressão parada na fila do Windows"
        )
        self.spool.queued = {}
        self.api.waiting = {}
        made.worker("BT-A").step()
        self.assertEqual(self.states(made)["COZINHA"], "Pronta")

    def test_a_queue_that_cannot_be_listed_is_tried_again_on_the_next_pass(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        made = self.service({"COZINHA": "BT-A"})
        listing = self.spool.pending

        def broken_once(printer):
            self.spool.pending = listing
            raise windows_failure(1722)

        self.spool.pending = broken_once
        self.assertEqual(made.worker("BT-A").step(), service.FAILED_JOB_WAIT_SECONDS)
        self.assertEqual(
            self.lines_with("event=print "),
            [
                "event=print outcome=failure printer=BT-A reason=spooler_error"
                " detail='OSError winerror=1722'"
            ],
        )
        made.worker("BT-A").step()
        self.assertEqual(self.spool.jobs, [("BT-A", paper(FOOD))])

    def test_a_test_page_is_still_answered_when_the_queue_cannot_be_cleared(self):
        made = self.service({"COZINHA": "BT-A"})
        self.orphan_on("BT-A")
        self.spool.cancel_removes = False
        made.request_test("COZINHA")
        with mock.patch.object(spooler, "CANCEL_TIMEOUT_SECONDS", 0):
            made.worker("BT-A").step()
        self.assertTrue(made.worker("BT-A").test_requests.empty())

    def test_at_start_it_is_removed_from_a_printer_nothing_is_mapped_to(self):
        self.orphan_on("BT-B")
        made = self.service({"COZINHA": "BT-A"}, stop=threading.Event())
        self.addCleanup(made.close)
        made.start()
        line = "event=print outcome=failure printer=BT-B reason=previous_job_waiting"
        self.assertTrue(wait_until(lambda: self.lines_with(line)))
        self.assertEqual((self.spool.cancelled, self.spool.queued), ([9], {}))

    def test_at_start_a_printer_mapped_while_the_sweep_runs_is_left_to_its_own_thread(self):
        made = self.service({})
        self.orphan_on("BT-B")
        listing = self.spool.pending

        def mapped_meanwhile(printer):
            if printer == "BT-A":
                made.choose_printer("COZINHA", "BT-B")
            return listing(printer)

        self.spool.pending = mapped_meanwhile
        made.clear_unmapped_queues()
        self.assertEqual((self.spool.cancelled, self.spool.queued), ([], {9: None}))

    def test_at_start_a_printer_that_never_answers_does_not_hold_back_the_mapped_ones(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        answered = threading.Event()
        listing = self.spool.pending

        def unreachable(printer):
            if printer == "BT-B":
                answered.wait()
            return listing(printer)

        self.spool.pending = unreachable
        made = self.service({"COZINHA": "BT-A"}, stop=threading.Event())
        self.addCleanup(answered.set)
        self.addCleanup(made.close)
        made.start()
        self.assertTrue(wait_until(lambda: self.spool.jobs, timeout=2))
        self.assertEqual(self.spool.jobs[0], ("BT-A", paper(FOOD)))

    def test_at_start_a_printer_mapped_while_its_queue_is_listed_keeps_its_job(self):
        made = self.service({})

        def mapped_and_sent_meanwhile(printer):
            if printer != "BT-B":
                return []
            made.choose_printer("COZINHA", "BT-B")
            return [9]  # the job its own thread has just sent

        self.spool.pending = mapped_and_sent_meanwhile
        made.clear_unmapped_queues()
        self.assertEqual(self.spool.cancelled, [])

    def test_a_stuck_test_page_that_then_leaves_the_queue_clears_the_error(self):
        self.api.environment_list = (Environment("COZINHA", "Cozinha", 32, False),)
        made = self.service({"COZINHA": "BT-A"})
        self.spool.polls = None
        self.spool.cancel_removes = False
        made.request_test("COZINHA")
        with mock.patch.object(spooler, "JOB_TIMEOUT_SECONDS", 0):
            with mock.patch.object(spooler, "CANCEL_TIMEOUT_SECONDS", 0):
                made.worker("BT-A").step()
        self.assertEqual(
            self.states(made)["COZINHA"], "Erro: há uma impressão parada na fila do Windows"
        )
        self.spool.queued = {}
        made.worker("BT-A").step()
        self.assertEqual(self.states(made)["COZINHA"], service.PRINTING_OFF)

    def test_at_start_a_printer_that_fails_does_not_keep_the_others_or_the_program_back(self):
        self.orphan_on("BT-B")
        listing = self.spool.pending

        def broken_for_one(printer):
            if printer == "Office":
                raise windows_failure(5)
            return listing(printer)

        self.spool.ports = {"Office": "PORTPROMPT:", **self.spool.ports}
        self.spool.pending = broken_for_one
        made = self.service({"COZINHA": "BT-A"}, stop=threading.Event())
        self.addCleanup(made.close)
        made.start()
        self.assertTrue(wait_until(lambda: self.spool.cancelled and self.api.next_calls))
        self.assertEqual(self.spool.cancelled, [9])


class TestPageTest(ServiceTestCase):
    def test_it_prints_with_printing_off(self):
        self.api.environment_list = (Environment("BAR", "Bar", 32, False),)
        made = self.service()
        made.request_test("BAR")
        made.worker("BT-B").step()
        self.assertEqual(self.spool.jobs, [("BT-B", escpos.test_page("Bar", 32))])
        self.assertEqual(self.states(made)["BAR"], "Impressão desligada no painel")
        self.assertEqual(self.api.confirm_calls, [])

    def test_a_failure_shows_on_the_environment_even_with_printing_off(self):
        self.api.environment_list = (Environment("BAR", "Bar", 32, False),)
        self.spool.absent = {"USB002"}
        made = self.service()
        made.request_test("BAR")
        made.worker("BT-B").step()
        self.assertEqual(self.states(made)["BAR"], "Erro: impressora desligada ou desconectada")

    def test_without_a_printer_nothing_happens(self):
        made = self.service({})
        made.request_test("BAR")
        self.assertEqual(self.spool.jobs, [])

    def test_it_wakes_the_printer_thread_at_once(self):
        made = self.service(stop=threading.Event(), printers={"BAR": "BT-B"})
        self.addCleanup(made.close)
        made.start()
        self.assertTrue(wait_until(lambda: self.api.next_calls))
        made.request_test("BAR")
        self.assertTrue(wait_until(lambda: self.spool.jobs, timeout=1))


class WindowStateTest(ServiceTestCase):
    def test_each_environment_shows_one_state(self):
        self.api.environment_list = (
            COZINHA,
            BAR,
            Environment("COPA", "Copa", 32, True),
            Environment("DOCES", "Doces", 32, False),
        )
        made = self.service({"COZINHA": "BT-A", "COPA": "Gone", "DOCES": "BT-B"})
        self.assertEqual(
            self.states(made),
            {
                "COZINHA": "Pronta",
                "BAR": "Escolha a impressora",
                "COPA": "Impressora não encontrada",
                "DOCES": "Impressão desligada no painel",
            },
        )
        self.assertEqual(made.snapshot().printers, ("BT-A", "BT-B"))

    def test_the_environment_of_a_printer_windows_does_not_have_is_never_confirmed(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        made = self.service({"COZINHA": "Gone"})
        made.worker("Gone").step()
        self.assertEqual(self.api.confirm_calls, [])
        self.assertEqual(self.states(made)["COZINHA"], "Impressora não encontrada")

    def test_choosing_a_printer_saves_it(self):
        made = self.service({})
        made.choose_printer("BAR", "BT-B")
        self.assertEqual(self.saved[-1].printers, {"BAR": "BT-B"})
        self.assertEqual(self.saved[-1].secret, SECRET)
        self.assertEqual(made.snapshot().rows[1].printer, "BT-B")

    def test_a_printer_list_that_cannot_be_read_keeps_the_last_one(self):
        made = self.service()

        def broken():
            raise windows_failure(1722)

        self.spool.printers = broken
        made.tick()
        self.assertEqual(made.snapshot().printers, ("BT-A", "BT-B"))
        self.assertEqual(
            self.lines_with("event=printers"),
            ["event=printers outcome=failure reason=OSError winerror=1722"],
        )


class LogTest(ServiceTestCase):
    def test_a_repeated_failure_is_one_line_and_no_line_has_the_secret_or_ticket_text(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        self.spool.absent = {"USB001"}
        made = self.service()
        worker = made.worker("BT-A")
        for _ in range(3):
            worker.step()
        self.assertEqual(
            self.lines_with("event=print outcome=failure"),
            [
                "event=print outcome=failure printer=BT-A environment=COZINHA"
                " order=20261225-0042 reason=printer_off"
            ],
        )
        self.spool.absent = set()
        worker.step()
        self.assertTrue(self.lines_with("event=ticket outcome=printed order=20261225-0042"))
        self.assertTrue(self.lines_with("event=ticket outcome=confirmed order=20261225-0042"))
        text = "\n".join(self.log.lines)
        for forbidden in (SECRET, "secreto", "PEDIDO", "api.example.test"):
            self.assertNotIn(forbidden, text)

    def test_the_api_going_down_and_coming_back_is_one_line_each(self):
        made = self.service()
        self.api.fail("next_ticket", *[ApiError("unreachable", "TimeoutError")] * 3)
        worker = made.worker("BT-A")
        for _ in range(5):
            worker.step()
        self.assertEqual(
            self.lines_with("event=api"),
            [
                "event=api outcome=ok",
                "event=api outcome=failure environment=COZINHA step=next"
                " reason=unreachable detail=TimeoutError",
                "event=api outcome=ok environment=COZINHA",
            ],
        )

    def test_a_confirm_that_keeps_failing_is_one_line(self):
        self.api.waiting = {"COZINHA": [FOOD]}
        self.api.fail("confirm", *[ApiError("http_500")] * 9)
        worker = self.service().worker("BT-A")
        for _ in range(3):
            worker.step()
        self.assertEqual(
            self.lines_with("environment=COZINHA step="),
            [
                "event=api outcome=failure environment=COZINHA step=confirm"
                " order=20261225-0042 reason=http_500"
            ],
        )
        self.assertEqual(len(self.lines_with("event=api")), 2)

    def test_a_crash_that_comes_back_after_a_good_pass_is_logged_again(self):
        def broken():
            raise windows_failure(6)

        made = self.service()
        made.guarded("loop", broken)
        made.guarded("loop", broken)
        self.assertEqual(made.guarded("loop", lambda: 3), 3)
        made.guarded("loop", broken)
        lines = self.lines_with("event=program outcome=failure")
        self.assertEqual(len(lines), 2)
        self.assertRegex(lines[0], r"reason=OSError at=broken:\d+ winerror=6$")

    def test_an_unexpected_error_is_logged_once_without_its_message_and_the_loop_goes_on(self):
        def broken():
            raise RuntimeError("message that must stay out")

        made = self.service()
        waits = [made.guarded("loop", broken) for _ in range(2)]
        self.assertEqual(waits, [service.ERROR_WAIT_SECONDS] * 2)
        (line,) = self.lines_with("event=program outcome=failure")
        self.assertRegex(line, r"reason=RuntimeError at=broken:\d+$")


if __name__ == "__main__":
    unittest.main()

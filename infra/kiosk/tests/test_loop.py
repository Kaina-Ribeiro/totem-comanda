import re
import signal
import unittest

from .support import PAPER, FakePrinter, FakeApiServer, FakeStop, load_program

program = load_program()

SECRET = "not-a-real-secret"
NEXT = ("GET", "/v2/receipts/next")
PRINTED = ("POST", "/v2/receipts/42/printed")
LOG_LINE = re.compile(r"^(<[34]>)?order=\S+ outcome=\S+( detail=.*)?$")
PORT = program.Port("0416", "5011", 1, 5, 0, 0x01, 0x81, "/dev/bus/usb/001/005")
NO_PAPER = {1: b"\x16", 2: b"\x12", 4: b"\x72"}
COVER_OPEN = {1: b"\x16", 2: b"\x16", 4: b"\x12"}
BT58_NOISE = {1: b"\x9f\x26\x43\x0a\xca\x55\x25\x37", 2: b"\x00\x12\x00", 4: b"\x00\x12\x00"}


class LoopTest(unittest.TestCase):
    def setUp(self):
        self.server = FakeApiServer()
        self.addCleanup(self.server.close)
        self.lines = []
        self.stop = FakeStop()
        self.printer = FakePrinter()
        self.ports = [PORT]
        self.config = program.Config(self.server.url, "KIOSK-TEST", SECRET)
        self.api = program.ApiClient(self.server.url, "KIOSK-TEST", SECRET, timeout=5)

    def service(self, config="default", problems=()):
        return program.Service(
            self.config if config == "default" else config,
            list(problems),
            self.api,
            lambda: list(self.ports),
            lambda port: self.printer,
            self.stop,
            program.StateLog(self.lines.append),
        )

    def assert_lines(self, *expected):
        self.assertEqual(self.lines, list(expected))

    def test_incomplete_configuration_waits_without_touching_the_network(self):
        service = self.service(config=None, problems=["COMANDA_PRINT_DEVICE_SECRET"])
        delays = [service.step() for _ in range(3)]
        self.assertEqual(delays, [program.CONFIG_WAIT] * 3)
        self.assertEqual(self.server.requests, [])
        self.assert_lines(
            "<4>order=- outcome=configuration_incomplete detail=COMANDA_PRINT_DEVICE_SECRET"
        )

    def test_absent_printer_does_not_fetch_and_logs_once(self):
        self.ports = []
        service = self.service()
        delays = [service.step() for _ in range(3)]
        self.assertEqual(delays, [program.RETRY_DELAY] * 3)
        self.assertEqual(self.server.requests, [])
        self.assert_lines("<4>order=- outcome=printer_absent")

    def test_the_printer_arriving_is_logged_and_the_fetch_starts(self):
        self.ports = []
        self.server.script(*NEXT, (204, None))
        service = self.service()
        service.step()
        self.ports = [PORT]
        self.assertEqual(service.step(), program.POLL_IDLE)
        self.assert_lines(
            "<4>order=- outcome=printer_absent",
            "order=- outcome=printer_ready detail=0416:5011",
            "order=- outcome=api_ok",
        )

    def test_two_printers_without_an_id_print_nothing_and_say_how_to_fix_it(self):
        other = program.Port("0483", "5720", 1, 7, 1, 0x02, 0x81, "/dev/bus/usb/001/007")
        self.ports = [PORT, other]
        service = self.service()
        service.step()
        service.step()
        self.assertEqual(self.server.requests, [])
        self.assertEqual(len(self.lines), 1)
        self.assertRegex(self.lines[0], r"outcome=printer_ambiguous detail=.*COMANDA_PRINT_USB_ID")

    def test_nothing_waiting_waits_and_never_asks_the_printer(self):
        self.server.script(*NEXT, (204, None))
        self.assertEqual(self.service().step(), program.POLL_IDLE)
        self.assertEqual((self.printer.opened, self.printer.asked, self.printer.jobs), (0, [], []))

    def test_a_paper_is_printed_after_the_status_and_then_confirmed(self):
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (204, None))
        self.assertEqual(self.service().step(), program.POLL_IDLE)
        self.assertEqual(self.printer.asked, [1, 2, 4])
        (job,) = self.printer.jobs
        self.assertTrue(job.startswith(b"\x1b@\x1c."))
        self.assertIn(b"PEDIDO", job)
        self.assertEqual(len(self.server.calls(*PRINTED)), 1)
        self.assertEqual((self.printer.opened, self.printer.closed), (1, 1))
        self.assertEqual(self.lines[-2:], ["order=42 outcome=printed", "order=42 outcome=confirmed"])

    def test_the_configured_code_page_codec_and_feed_are_used(self):
        self.config = program.Config(
            self.server.url, "KIOSK-TEST", SECRET, code_page=16, codec="cp1252", feed_lines=7
        )
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (204, None))
        self.service().step()
        (job,) = self.printer.jobs
        self.assertIn(b"\x1bt\x10", job)
        self.assertTrue(job.endswith(b"\x1bd\x07"))

    def test_no_paper_holds_back_without_printing_or_confirming(self):
        self.printer = FakePrinter(answers=NO_PAPER)
        self.server.script(*NEXT, (200, PAPER))
        service = self.service()
        delays = [service.step() for _ in range(3)]
        self.assertEqual(delays, [program.RETRY_DELAY] * 3)
        self.assertEqual(self.printer.jobs, [])
        self.assertEqual(self.server.calls(*PRINTED), [])
        self.assertEqual(self.printer.opened, self.printer.closed)
        self.assertEqual(self.lines.count("<4>order=42 outcome=held_no_paper"), 1)

    def test_cover_open_holds_back_and_the_paper_prints_when_it_clears(self):
        self.printer = FakePrinter(answers=COVER_OPEN)
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (204, None))
        service = self.service()
        service.step()
        self.printer.answers = {1: b"\x16", 2: b"\x12", 4: b"\x12"}
        service.step()
        self.assertEqual(len(self.printer.jobs), 1)
        self.assertIn("<4>order=42 outcome=held_printer_error", self.lines)
        self.assertEqual(self.lines[-1], "order=42 outcome=confirmed")

    def test_a_paper_that_aged_out_while_held_is_logged_when_it_stops_coming(self):
        self.printer = FakePrinter(answers=NO_PAPER)
        self.server.script(*NEXT, (200, PAPER))
        service = self.service()
        service.step()
        self.server.script(*NEXT, (204, None))
        service.step()
        self.assertIn("<4>order=42 outcome=no_longer_offered", self.lines)

    def test_no_clear_status_answer_prints_the_bt58_case(self):
        self.printer = FakePrinter(answers=BT58_NOISE)
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (204, None))
        self.service().step()
        self.assertEqual(len(self.printer.jobs), 1)

    def test_a_failed_write_is_not_confirmed_and_is_tried_again(self):
        self.printer = FakePrinter(fail_write=program.PrinterError("write_failed"))
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (204, None))
        service = self.service()
        self.assertEqual(service.step(), program.RETRY_DELAY)
        self.assertEqual(self.server.calls(*PRINTED), [])
        self.assertEqual(self.printer.closed, 1)
        self.printer.fail_write = None
        service.step()
        self.assertEqual(len(self.server.calls(*PRINTED)), 1)
        self.assertEqual(self.lines.count("<3>order=42 outcome=write_failed"), 1)

    def test_a_partial_write_is_not_confirmed(self):
        self.printer = FakePrinter(fail_write=program.PrinterError("write_failed"), part_fail=True)
        self.server.script(*NEXT, (200, PAPER))
        self.service().step()
        self.assertEqual(len(self.printer.jobs), 1)  # the torn half went out
        self.assertEqual(self.server.calls(*PRINTED), [])

    def test_a_printer_that_cannot_be_opened_is_not_confirmed(self):
        self.printer = FakePrinter(fail_open=program.PrinterError("printer_unavailable"))
        self.server.script(*NEXT, (200, PAPER))
        self.assertEqual(self.service().step(), program.RETRY_DELAY)
        self.assertEqual(self.server.calls(*PRINTED), [])
        self.assertEqual(self.printer.closed, 1)
        self.assertIn("<3>order=42 outcome=printer_unavailable", self.lines)

    def test_a_failed_confirm_is_retried_without_printing_again(self):
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (500, None), (500, None), (204, None))
        self.service().step()
        self.assertEqual(len(self.server.calls(*PRINTED)), 3)
        self.assertEqual(len(self.printer.jobs), 1)
        self.assertEqual(self.stop.waits, [program.CONFIRM_PAUSE] * 2)
        self.assertEqual(self.lines[-1], "order=42 outcome=confirmed")

    def test_a_confirm_that_keeps_failing_is_never_followed_by_a_second_print(self):
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (500, None))
        service = self.service()
        self.assertEqual(service.step(), program.ERROR_DELAY)
        self.assertEqual(len(self.server.calls(*PRINTED)), program.CONFIRM_ATTEMPTS)
        self.server.script(*PRINTED, (204, None))
        service.step()  # the API offers the same paper again
        self.assertEqual(len(self.printer.jobs), 1)
        self.assertEqual(self.lines[-1], "order=42 outcome=confirmed")
        self.assertEqual(self.lines.count("<3>order=42 outcome=confirm_failed detail=http_500"), 1)

    def test_confirm_404_stops_retrying_logs_and_goes_on(self):
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (404, None))
        service = self.service()
        self.assertEqual(service.step(), program.POLL_IDLE)
        self.assertEqual(len(self.server.calls(*PRINTED)), 1)
        self.assertEqual(self.lines[-1], "<4>order=42 outcome=confirm_not_found")
        service.step()  # offered again anyway: still not printed twice
        self.assertEqual(len(self.printer.jobs), 1)

    def test_a_confirmed_paper_offered_again_is_not_printed_again(self):
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (204, None))
        service = self.service()
        service.step()
        service.step()
        self.assertEqual(len(self.printer.jobs), 1)

    def test_stop_during_confirm_retries_still_tries_once_and_returns(self):
        self.stop = FakeStop(stop_after=1)
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (500, None))
        self.service().step()
        self.assertEqual(len(self.server.calls(*PRINTED)), 1)

    def test_an_unreadable_paper_is_logged_and_nothing_is_printed(self):
        self.server.script(*NEXT, (200, {"orderNumber": "42", "rows": "x"}))
        service = self.service()
        self.assertEqual(service.step(), program.RETRY_DELAY)
        service.step()
        self.assertEqual(self.printer.opened, 0)
        self.assertEqual(self.lines.count("<3>order=- outcome=unreadable_paper detail=paper"), 1)

    def test_api_down_is_logged_once_and_its_recovery_too(self):
        self.server.script(*NEXT, (503, None))
        service = self.service()
        self.assertEqual([service.step() for _ in range(3)], [program.RETRY_DELAY] * 3)
        self.assertEqual(self.lines.count("<3>order=- outcome=http_503"), 1)
        self.server.script(*NEXT, (204, None))
        service.step()
        self.assertEqual(self.lines[-1], "order=- outcome=api_ok")

    def test_refused_credentials_wait_a_long_time(self):
        self.server.script("POST", "/v2/devices/auth", (403, {"code": "DEVICE_DISABLED"}))
        service = self.service()
        self.assertEqual(service.step(), program.AUTH_RETRY_DELAY)
        service.step()
        self.assertEqual(self.lines.count("<3>order=- outcome=device_disabled"), 1)

    def test_an_unexpected_error_waits_instead_of_spinning_and_the_loop_goes_on(self):
        calls = []

        def broken():
            calls.append(1)
            raise RuntimeError("boom with a secret-looking value")

        self.stop = FakeStop(stop_after=3)
        service = self.service()
        service.discover = broken
        service.run()
        self.assertEqual(len(calls), 3)
        self.assertEqual(self.stop.waits, [program.ERROR_DELAY] * 3)
        self.assertEqual(len(self.lines), 1)
        self.assertRegex(self.lines[0], r"^<3>order=- outcome=error_RuntimeError detail=broken:\d+$")

    def test_run_waits_the_delay_each_step_returns_and_ends_when_stopped(self):
        self.server.script(*NEXT, (204, None))
        self.stop = FakeStop(stop_after=2)
        self.service().run()
        self.assertEqual(self.stop.waits, [program.POLL_IDLE] * 2)

    def test_run_does_nothing_when_already_stopped(self):
        self.stop.set()
        self.service().run()
        self.assertEqual(self.server.requests, [])

    def test_logs_hold_only_order_numbers_and_outcomes(self):
        self.server.script(*NEXT, (200, {**PAPER, "rows": PAPER["rows"] + [
            {"align": "LEFT", "large": False, "spans": [{"text": "Hambúrguer R$ 11,50", "bold": False}]}
        ]}))
        self.server.script(*PRINTED, (204, None))
        self.service().step()
        text = "\n".join(self.lines)
        for forbidden in (SECRET, "tok1", "Hambúrguer", "11,50", self.server.url, "Bearer"):
            self.assertNotIn(forbidden, text)
        for line in self.lines:
            self.assertRegex(line, LOG_LINE)

    def sign_ins(self):
        return len(self.server.calls("POST", "/v2/devices/auth"))

    def test_a_401_that_survives_a_fresh_sign_in_waits_the_slow_delay(self):
        self.server.script(*NEXT, (401, None))
        service = self.service()
        delays = [service.step() for _ in range(3)]
        self.assertEqual(delays, [program.AUTH_RETRY_DELAY] * 3)
        self.assertEqual(self.sign_ins(), 3)  # one per pass, not two
        self.assertEqual(self.printer.opened, 0)
        self.assertEqual(self.lines.count("<3>order=- outcome=unauthorized"), 1)

    def test_a_401_on_confirm_does_not_multiply_sign_ins_and_never_reprints(self):
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (401, None))
        service = self.service()
        self.assertEqual(service.step(), program.AUTH_RETRY_DELAY)
        self.assertEqual(len(self.server.calls(*PRINTED)), 2)  # stale token, then fresh one
        self.assertEqual(self.sign_ins(), 2)
        self.assertEqual(service.step(), program.AUTH_RETRY_DELAY)
        self.assertEqual(len(self.printer.jobs), 1)
        self.assertEqual(self.sign_ins(), 4)
        self.assertEqual(self.lines.count("<3>order=42 outcome=confirm_failed detail=unauthorized"), 1)

    def test_the_paper_is_confirmed_once_the_401_goes_away(self):
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (401, None))
        service = self.service()
        service.step()
        self.server.script(*PRINTED, (204, None))
        service.step()
        self.assertEqual(len(self.printer.jobs), 1)
        self.assertEqual(self.lines[-1], "order=42 outcome=confirmed")

    def test_a_refused_sign_in_during_confirm_waits_the_slow_delay(self):
        self.server.script(*NEXT, (200, PAPER))
        self.server.script(*PRINTED, (401, None))
        token = {"accessToken": "t1", "tokenType": "Bearer", "expiresIn": 900}
        self.server.script(
            "POST", "/v2/devices/auth", (200, token), (403, {"code": "DEVICE_DISABLED"})
        )
        service = self.service()
        self.assertEqual(service.step(), program.AUTH_RETRY_DELAY)
        self.assertEqual(len(self.server.calls(*PRINTED)), 1)
        self.assertEqual(len(self.printer.jobs), 1)

    def test_the_printer_open_error_names_its_errno(self):
        error = program.PrinterError("printer_unavailable", "EBUSY")
        self.printer = FakePrinter(fail_open=error)
        self.server.script(*NEXT, (200, PAPER))
        self.service().step()
        self.assertIn("<3>order=42 outcome=printer_unavailable detail=EBUSY", self.lines)

    def test_a_write_failure_names_its_cause_and_a_new_cause_is_a_new_line(self):
        self.printer = FakePrinter(fail_write=program.PrinterError("write_failed", "partial 10/100"))
        self.server.script(*NEXT, (200, PAPER))
        service = self.service()
        service.step()
        service.step()
        self.printer.fail_write = program.PrinterError("write_failed", "ENODEV")
        service.step()
        self.assertEqual(
            self.lines[2:],
            [
                "<3>order=42 outcome=write_failed detail=partial 10/100",
                "<3>order=42 outcome=write_failed detail=ENODEV",
            ],
        )

    def test_an_unreachable_api_names_the_exception_class(self):
        port = self.server.server.server_address[1]
        self.server.close()
        self.api = program.ApiClient(f"http://127.0.0.1:{port}", "KIOSK-TEST", SECRET, timeout=2)
        self.service().step()
        self.assertEqual(
            self.lines[1:], ["<3>order=- outcome=unreachable detail=ConnectionRefusedError"]
        )

    def test_the_held_order_is_kept_on_the_service_not_read_from_the_log(self):
        self.printer = FakePrinter(answers=NO_PAPER)
        self.server.script(*NEXT, (200, PAPER))
        service = self.service()
        service.step()
        self.assertEqual(service.held_number, "42")
        self.printer.answers = {1: b"\x16", 2: b"\x12", 4: b"\x12"}
        self.server.script(*PRINTED, (204, None))
        service.step()
        self.assertIsNone(service.held_number)
        self.assertNotIn("<4>order=42 outcome=no_longer_offered", self.lines)

    def test_failures_and_holds_are_prefixed_for_journalctl_priority_and_normal_states_are_not(self):
        warn = ["printer_absent", "held_no_paper", "held_printer_error", "no_longer_offered",
                "configuration_incomplete", "confirm_not_found"]
        normal = ["printer_ready", "api_ok", "printed", "confirmed"]
        failing = ["write_failed", "status_failed", "printer_unavailable", "confirm_failed",
                   "unreachable", "http_500", "unauthorized", "invalid_credentials",
                   "device_disabled", "unreadable_paper", "bad_response", "error_ValueError",
                   "printer_ambiguous"]
        lines = []
        log = program.StateLog(lines.append)
        for outcome in warn + normal + failing:
            log.event("-", outcome)
        self.assertEqual(lines[: len(warn)], [f"<4>order=- outcome={o}" for o in warn])
        mid = len(warn) + len(normal)
        self.assertEqual(lines[len(warn) : mid], [f"order=- outcome={o}" for o in normal])
        self.assertEqual(lines[mid:], [f"<3>order=- outcome={o}" for o in failing])

    def test_sigterm_and_sigint_set_the_stop_flag(self):
        stop = FakeStop()
        old = {s: signal.getsignal(s) for s in (signal.SIGTERM, signal.SIGINT)}
        self.addCleanup(lambda: [signal.signal(s, h) for s, h in old.items()])
        program.install_signal_handlers(stop)
        signal.raise_signal(signal.SIGTERM)
        self.assertTrue(stop.is_set())
        stop.flag = False
        signal.raise_signal(signal.SIGINT)
        self.assertTrue(stop.is_set())


class StateLogTest(unittest.TestCase):
    def test_change_logs_only_when_the_state_changes(self):
        lines = []
        log = program.StateLog(lines.append)
        log.change("api", "-", "http_503")
        log.change("api", "-", "http_503")
        log.change("api", "-", "api_ok")
        log.change("api", "-", "http_503")
        self.assertEqual(len(lines), 3)

    def test_channels_are_independent_and_reset_forgets(self):
        lines = []
        log = program.StateLog(lines.append)
        log.change("a", "-", "x")
        log.change("b", "-", "x")
        log.reset("a")
        log.change("a", "-", "x")
        self.assertEqual(len(lines), 3)

    def test_event_always_logs(self):
        lines = []
        log = program.StateLog(lines.append)
        log.event("42", "printed")
        log.event("42", "printed")
        self.assertEqual(lines, ["order=42 outcome=printed"] * 2)


if __name__ == "__main__":
    unittest.main()

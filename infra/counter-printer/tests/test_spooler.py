import unittest

import spooler

from .support import Clock, FakeSpool, windows_failure

DATA = b"ticket bytes"


class SendTest(unittest.TestCase):
    def setUp(self):
        self.spool = FakeSpool()
        self.clock = Clock()

    def send(self, printer="BT58"):
        spooler.send(self.spool, printer, DATA, self.clock, self.clock.sleep)

    def fails(self, reason, printer="BT58"):
        with self.assertRaises(spooler.PrintError) as ctx:
            self.send(printer)
        self.assertEqual(ctx.exception.reason, reason)
        return ctx.exception

    def test_it_counts_as_printed_once_the_job_left_the_queue(self):
        self.spool.polls = 3
        self.send()
        self.assertEqual(self.spool.jobs, [("BT58", DATA)])
        self.assertEqual(self.spool.cancelled, [])
        self.assertEqual(self.spool.checked, ["USB001", "USB001"])

    def test_every_error_bit_cancels_the_job(self):
        for status in (0x2, 0x4, 0x20, 0x40, 0x100, 0x200, 0x400):
            with self.subTest(status=hex(status)):
                self.spool = FakeSpool()
                self.spool.polls = None
                self.spool.status = status | 0x10
                error = self.fails("job_error")
                self.assertEqual(error.detail, f"status={hex(status | 0x10)}")
                self.assertEqual(self.spool.cancelled, [1])
                self.assertEqual(self.spool.queued, {})

    def test_printing_and_retained_are_not_errors(self):
        self.spool.polls = 3
        self.spool.status = 0x10 | 0x2000
        self.send()
        self.assertEqual(self.spool.cancelled, [])

    def test_a_job_that_stays_is_cancelled_after_15_seconds(self):
        self.spool.polls = None
        started = self.clock()
        self.fails("job_timeout")
        self.assertAlmostEqual(self.clock() - started, 15, delta=0.5)
        self.assertEqual(self.spool.cancelled, [1])
        self.assertEqual(self.spool.queued, {})

    def test_a_cancelled_job_that_stays_in_the_queue_is_reported_as_stuck(self):
        self.spool.polls = None
        self.spool.cancel_removes = False
        error = self.fails("job_stuck")
        self.assertEqual(error.detail, "after job_timeout")
        self.assertEqual(self.spool.cancelled, [1])

    def test_a_leftover_job_of_ours_is_deleted_and_nothing_is_sent_this_time(self):
        self.spool.queued = {8: None, 9: None}
        self.fails("previous_job_waiting")
        self.assertEqual(self.spool.jobs, [])
        self.assertEqual(self.spool.cancelled, [8, 9])
        self.send()
        self.assertEqual(self.spool.jobs, [("BT58", DATA)])

    def test_a_leftover_that_cannot_be_deleted_is_reported_as_stuck(self):
        self.spool.queued = {9: None}
        self.spool.cancel_removes = False
        error = self.fails("job_stuck")
        self.assertEqual(error.detail, "after previous_job_waiting")
        self.assertEqual(self.spool.jobs, [])

    def test_a_leftover_is_left_alone_when_the_queue_may_be_in_use_by_another_program(self):
        self.spool.queued = {9: None}
        with self.assertRaises(spooler.PrintError):
            spooler.send(self.spool, "BT58", DATA, drop_leftovers=False)
        self.assertEqual((self.spool.cancelled, self.spool.jobs), ([], []))

    def test_a_job_is_cancelled_when_it_cannot_be_followed(self):
        def broken(printer, job):
            raise PermissionError("access denied")

        self.spool.polls = None
        self.spool.state = broken
        self.fails("spooler_error")
        self.assertEqual(self.spool.cancelled, [1])
        self.assertEqual(self.spool.queued, {})

    def test_a_cancel_that_fails_too_still_reports_the_first_error(self):
        def broken_state(printer, job):
            raise PermissionError("access denied")

        def broken_cancel(printer, job):
            raise ConnectionError("spooler gone")

        self.spool.state = broken_state
        self.spool.cancel = broken_cancel
        with self.assertLogs("comanda_impressao", "WARNING") as logs:
            self.assertEqual(self.fails("spooler_error").detail, "PermissionError")
        self.assertEqual(
            [record.getMessage() for record in logs.records],
            ["event=cancel outcome=failure printer=BT58 reason=ConnectionError"],
        )

    def test_nothing_is_sent_to_a_usb_printer_that_is_off_or_unplugged(self):
        self.spool.absent = {"USB001"}
        self.fails("printer_off")
        self.assertEqual(self.spool.jobs, [])

    def test_a_usb_printer_gone_after_the_job_left_is_not_printed(self):
        self.spool.on_start = lambda printer: self.spool.absent.add("USB001")
        self.fails("printer_off")
        self.assertEqual(len(self.spool.jobs), 1)

    def test_other_ports_have_no_device_check(self):
        self.spool.ports = {"Office": "192.168.0.9"}
        self.spool.absent = {"192.168.0.9"}
        self.send("Office")
        self.assertEqual(self.spool.checked, [])

    def test_a_printer_windows_does_not_have_is_named(self):
        self.fails("printer_not_found", "Gone")

    def test_a_failing_spooler_is_named_by_its_error_not_raised_raw(self):
        def broken(printer, data):
            raise PermissionError("access denied")

        self.spool.start = broken
        error = self.fails("spooler_error")
        self.assertEqual(error.detail, "PermissionError")

    def test_the_windows_error_code_is_kept(self):
        def broken(printer):
            raise windows_failure(1722)

        self.spool.port_of = broken
        self.assertEqual(self.fails("spooler_error").detail, "OSError winerror=1722")


if __name__ == "__main__":
    unittest.main()

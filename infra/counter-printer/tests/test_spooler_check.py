import unittest

import escpos
import spooler_check

from .support import FakeSpool, windows_failure


class SpoolerCheckTest(unittest.TestCase):
    def setUp(self):
        self.spool = FakeSpool({"BT58": "USB001", "PDF": "PORTPROMPT:"})
        self.lines = []

    def run_check(self, *argv):
        return spooler_check.main(list(argv), self.spool, self.lines.append)

    def test_list_shows_each_printer_its_port_and_whether_the_usb_device_is_there(self):
        self.spool.absent = {"USB001"}
        self.assertEqual(self.run_check("list"), 0)
        self.assertEqual(
            self.lines,
            [
                "printer='BT58' port=USB001 usb=absent our_job_queued=False",
                "printer='PDF' port=PORTPROMPT: usb=not_usb our_job_queued=False",
            ],
        )
        self.assertEqual(self.spool.jobs, [])

    def test_test_prints_the_test_page_through_the_confirm_rule(self):
        self.assertEqual(self.run_check("test", "BT58"), 0)
        self.assertEqual(self.spool.jobs, [("BT58", escpos.test_page("Teste", 32))])
        self.assertRegex(self.lines[-1], r"^confirmed in \d+ ms$")

    def test_test_says_why_it_was_not_confirmed(self):
        self.spool.absent = {"USB001"}
        self.assertEqual(self.run_check("test", "BT58"), 1)
        self.assertRegex(self.lines[-1], r"^not confirmed: printer_off in \d+ ms$")

    def test_the_detail_of_a_failure_is_shown(self):
        self.spool.polls = None
        self.spool.status = 0x2
        self.assertEqual(self.run_check("test", "BT58"), 1)
        self.assertRegex(self.lines[-1], r"^not confirmed: job_error status=0x2 in \d+ ms$")

    def test_test_does_not_delete_a_job_the_program_may_be_printing(self):
        self.spool.queued = {9: None}
        self.assertEqual(self.run_check("test", "BT58"), 1)
        self.assertRegex(self.lines[-1], r"^not confirmed: previous_job_waiting in \d+ ms$")
        self.assertEqual(self.spool.cancelled, [])

    def test_a_failing_spooler_is_shown_with_its_windows_error_code(self):
        def broken():
            raise windows_failure(1722)

        self.spool.printers = broken
        self.assertEqual(self.run_check("list"), 1)
        self.assertEqual(self.lines, ["failed: OSError winerror=1722"])

    def test_anything_else_shows_how_to_use_it(self):
        for argv in ((), ("test",), ("list", "x"), ("print", "BT58")):
            with self.subTest(argv=argv):
                self.assertEqual(self.run_check(*argv), 2)
                self.assertIn("usage", self.lines[-1])


if __name__ == "__main__":
    unittest.main()

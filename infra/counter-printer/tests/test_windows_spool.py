"""WindowsSpool over a fake winspool.drv: how it reads what Windows answers.

The DLL itself is only exercised on a real PC (spooler_check.py).
"""

import ctypes
import unittest
from unittest import mock

import spooler

INSUFFICIENT_BUFFER = 122
INVALID_PARAMETER = 87
RPC_UNAVAILABLE = 1722
DELETE = 5


def windows_error(code):
    error = OSError("windows error")
    error.winerror = code
    return error


class FakeWinspool:
    """The winspool functions the spool calls, answering like Windows does."""

    def __init__(self):
        self.last_error = 0
        self.jobs = []  # (job id, document name, status bits) in the queue
        self.get_job_error = None
        self.written_part = 1.0
        self.end_doc_ok = True
        self.calls = []
        self.alive = []  # the structures whose strings the buffers point at

    def fail(self, code):
        self.last_error = code
        return False

    def OpenPrinterW(self, printer, handle, defaults):
        handle._obj.value = 7
        return True

    def ClosePrinter(self, handle):
        return True

    def fill(self, jobs, data, size, needed):
        """The "ask for the size, then ask again" behaviour; False until the buffer fits."""
        wanted = ctypes.sizeof(spooler.JobInfo1) * len(jobs)
        needed._obj.value = wanted
        if size < wanted:
            return self.fail(INSUFFICIENT_BUFFER)
        if jobs:
            records = (spooler.JobInfo1 * len(jobs)).from_buffer(data)
            for record, (job, document, status) in zip(records, jobs, strict=True):
                record.JobId, record.pDocument, record.Status = job, document, status
            self.alive.append(records)
        return True

    def GetJobW(self, handle, job, level, data, size, needed):
        if self.get_job_error:
            return self.fail(self.get_job_error)
        found = [queued for queued in self.jobs if queued[0] == job]
        if not found:
            return self.fail(INVALID_PARAMETER)
        return self.fill(found, data, size, needed)

    def EnumJobsW(self, handle, first, count, level, data, size, needed, returned):
        returned._obj.value = len(self.jobs)
        return self.fill(self.jobs, data, size, needed)

    def StartDocPrinterW(self, handle, level, document):
        self.calls.append("start_doc")
        return 42

    def StartPagePrinter(self, handle):
        return True

    def WritePrinter(self, handle, data, size, written):
        written._obj.value = int(size * self.written_part)
        return True

    def EndPagePrinter(self, handle):
        return True

    def EndDocPrinter(self, handle):
        self.calls.append("end_doc")
        return True if self.end_doc_ok else self.fail(RPC_UNAVAILABLE)

    def SetJobW(self, handle, job, level, data, command):
        self.calls.append(("set_job", job, command))
        return True


class WindowsSpoolTest(unittest.TestCase):
    def setUp(self):
        self.winspool = FakeWinspool()
        fakes = {
            "get_last_error": lambda: self.winspool.last_error,
            "WinError": windows_error,
        }
        for name, fake in fakes.items():
            patch = mock.patch.object(spooler.ctypes, name, fake, create=True)
            patch.start()
            self.addCleanup(patch.stop)
        self.spool = spooler.WindowsSpool(self.winspool, setupapi=object())


class StateTest(WindowsSpoolTest):
    def test_the_status_of_a_queued_job(self):
        self.winspool.jobs = [(42, "ComandaImpressao", 0x10)]
        self.assertEqual(self.spool.state("BT58", 42), 0x10)

    def test_only_error_87_means_the_job_left_the_queue(self):
        self.assertIsNone(self.spool.state("BT58", 42))

    def test_any_other_error_is_raised_and_never_read_as_gone(self):
        for code in (5, 6, RPC_UNAVAILABLE):
            with self.subTest(code=code):
                self.winspool.get_job_error = code
                with self.assertRaises(OSError) as ctx:
                    self.spool.state("BT58", 42)
                self.assertEqual(ctx.exception.winerror, code)


class PendingTest(WindowsSpoolTest):
    def test_only_the_jobs_of_this_program_are_listed(self):
        self.winspool.jobs = [
            (3, "ComandaImpressao", 0),
            (4, "Comanda", 0),
            (5, "ComandaImpressao", 0),
        ]
        self.assertEqual(self.spool.pending("BT58"), [3, 5])

    def test_an_empty_queue(self):
        self.assertEqual(self.spool.pending("BT58"), [])


class StartTest(WindowsSpoolTest):
    def test_a_whole_job_is_queued_under_its_id(self):
        self.assertEqual(self.spool.start("BT58", b"ticket"), 42)
        self.assertEqual(self.winspool.calls, ["start_doc", "end_doc"])

    def test_a_half_written_job_is_deleted(self):
        self.winspool.written_part = 0.5
        with self.assertRaises(OSError):
            self.spool.start("BT58", b"ticket")
        self.assertEqual(self.winspool.calls, ["start_doc", ("set_job", 42, DELETE), "end_doc"])

    def test_a_job_that_cannot_be_closed_is_deleted(self):
        self.winspool.end_doc_ok = False
        with self.assertRaises(OSError) as ctx:
            self.spool.start("BT58", b"ticket")
        self.assertEqual(ctx.exception.winerror, RPC_UNAVAILABLE)
        self.assertIn(("set_job", 42, DELETE), self.winspool.calls)


if __name__ == "__main__":
    unittest.main()

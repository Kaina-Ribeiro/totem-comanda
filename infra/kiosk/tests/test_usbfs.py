import ctypes
import errno
import struct
import unittest

from .support import load_program

program = load_program()

CLAIM, RELEASE, BULK = 0x8004550F, 0x80045510, 0xC0185502


class FakeKernel:
    """Stands in for os.open/os.close/fcntl.ioctl and records what usbfs would see."""

    def __init__(self):
        self.calls = []
        self.sent = []
        self.out_results = None  # list of ints or exceptions, one per bulk OUT
        self.in_results = []  # bytes or exceptions, one per bulk IN
        self.claim_error = None

    def open(self, path, flags):
        self.calls.append(("open", path))
        return 77

    def close(self, fd):
        self.calls.append(("close", fd))

    def ioctl(self, fd, request, arg, mutate=False):
        if request == CLAIM:
            self.calls.append(("claim", struct.unpack("I", arg)[0]))
            if self.claim_error:
                raise self.claim_error
            return 0
        if request == RELEASE:
            self.calls.append(("release", struct.unpack("I", arg)[0]))
            return 0
        assert request == BULK and mutate is True and isinstance(arg, bytearray)
        endpoint, length, timeout, pointer = struct.unpack("IIIP", bytes(arg))
        if endpoint & 0x80:
            self.calls.append(("bulk_in", endpoint, length, timeout))
            result = self.in_results.pop(0) if self.in_results else OSError(errno.ETIMEDOUT, "t")
            if isinstance(result, Exception):
                raise result
            ctypes.memmove(pointer, result, len(result))
            return len(result)
        data = ctypes.string_at(pointer, length)
        self.calls.append(("bulk_out", endpoint, length, timeout))
        self.sent.append(data)
        if self.out_results:
            result = self.out_results.pop(0)
            if isinstance(result, Exception):
                raise result
            return result
        return length


def make(kernel, in_endpoint=0x81):
    port = program.Port("0416", "5011", 1, 5, 0, 0x01, in_endpoint, "/dev/bus/usb/001/005")
    return program.UsbPrinter(
        port, ioctl=kernel.ioctl, open_fn=kernel.open, close_fn=kernel.close
    )


class UsbPrinterTest(unittest.TestCase):
    def test_struct_matches_the_64_bit_kernel_layout(self):
        self.assertEqual(struct.calcsize("IIIP"), 24)
        self.assertEqual(program.USBDEVFS_BULK, BULK)
        self.assertEqual(program.USBDEVFS_CLAIMINTERFACE, CLAIM)
        self.assertEqual(program.USBDEVFS_RELEASEINTERFACE, RELEASE)

    def test_open_claims_the_interface_and_close_releases_it(self):
        kernel = FakeKernel()
        printer = make(kernel)
        printer.open()
        printer.close()
        self.assertEqual(
            kernel.calls,
            [("open", "/dev/bus/usb/001/005"), ("claim", 0), ("release", 0), ("close", 77)],
        )

    def test_close_twice_releases_once(self):
        kernel = FakeKernel()
        printer = make(kernel)
        printer.open()
        printer.close()
        printer.close()
        self.assertEqual(sum(1 for c in kernel.calls if c[0] == "release"), 1)

    def test_failed_claim_closes_the_node_and_reports_unavailable(self):
        kernel = FakeKernel()
        kernel.claim_error = OSError(errno.EBUSY, "busy")
        printer = make(kernel)
        with self.assertRaises(program.PrinterError) as ctx:
            printer.open()
        self.assertEqual(ctx.exception.outcome, "printer_unavailable")
        self.assertEqual(ctx.exception.detail, "EBUSY")
        self.assertIn(("close", 77), kernel.calls)
        self.assertNotIn("release", [c[0] for c in kernel.calls])

    def test_write_goes_to_the_out_endpoint_in_chunks(self):
        kernel = FakeKernel()
        printer = make(kernel)
        printer.open()
        data = bytes(range(256)) * 10
        printer.write(data)
        self.assertEqual(b"".join(kernel.sent), data)
        self.assertTrue(all(len(c) <= program.CHUNK_SIZE for c in kernel.sent))
        self.assertGreater(len(kernel.sent), 1)
        self.assertTrue(all(c[1] == 0x01 for c in kernel.calls if c[0] == "bulk_out"))

    def test_partial_transfer_is_a_failed_write(self):
        kernel = FakeKernel()
        kernel.out_results = [10]
        printer = make(kernel)
        printer.open()
        with self.assertRaises(program.PrinterError) as ctx:
            printer.write(b"x" * 100)
        self.assertEqual(ctx.exception.outcome, "write_failed")
        self.assertEqual(ctx.exception.detail, "partial 10/100")

    def test_partial_transfer_in_a_later_chunk_counts_the_bytes_already_sent(self):
        kernel = FakeKernel()
        kernel.out_results = [program.CHUNK_SIZE, 5]
        printer = make(kernel)
        printer.open()
        total = program.CHUNK_SIZE * 2
        with self.assertRaises(program.PrinterError) as ctx:
            printer.write(b"x" * total)
        self.assertEqual(ctx.exception.detail, f"partial {program.CHUNK_SIZE + 5}/{total}")

    def test_unknown_errno_is_still_named(self):
        kernel = FakeKernel()
        kernel.out_results = [OSError(9999, "weird")]
        printer = make(kernel)
        printer.open()
        with self.assertRaises(program.PrinterError) as ctx:
            printer.write(b"x")
        self.assertEqual(ctx.exception.detail, "OSError")

    def test_ioctl_error_on_write_is_a_failed_write(self):
        kernel = FakeKernel()
        kernel.out_results = [OSError(errno.ENODEV, "gone")]
        printer = make(kernel)
        printer.open()
        with self.assertRaises(program.PrinterError) as ctx:
            printer.write(b"x")
        self.assertEqual(ctx.exception.outcome, "write_failed")
        self.assertEqual(ctx.exception.detail, "ENODEV")

    def test_read_returns_the_transferred_bytes_only(self):
        kernel = FakeKernel()
        kernel.in_results = [b"\x16"]
        printer = make(kernel)
        printer.open()
        self.assertEqual(printer.read(64, 300), b"\x16")
        self.assertIn(("bulk_in", 0x81, 64, 300), kernel.calls)

    def test_read_timeout_means_no_answer(self):
        kernel = FakeKernel()
        printer = make(kernel)
        printer.open()
        self.assertEqual(printer.read(64, 50), b"")

    def test_read_stall_means_no_answer(self):
        kernel = FakeKernel()
        kernel.in_results = [OSError(errno.EPIPE, "stall")]
        printer = make(kernel)
        printer.open()
        self.assertEqual(printer.read(64, 50), b"")

    def test_read_error_of_a_gone_device_is_reported(self):
        kernel = FakeKernel()
        kernel.in_results = [OSError(errno.ENODEV, "gone")]
        printer = make(kernel)
        printer.open()
        with self.assertRaises(program.PrinterError) as ctx:
            printer.read(64, 50)
        self.assertEqual(ctx.exception.outcome, "status_failed")
        self.assertEqual(ctx.exception.detail, "ENODEV")

    def test_no_in_endpoint_means_no_answer(self):
        kernel = FakeKernel()
        printer = make(kernel, in_endpoint=None)
        printer.open()
        self.assertEqual(printer.read(64, 50), b"")
        self.assertNotIn("bulk_in", [c[0] for c in kernel.calls])


if __name__ == "__main__":
    unittest.main()

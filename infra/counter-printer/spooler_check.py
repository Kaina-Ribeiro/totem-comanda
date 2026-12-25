"""Checks the Windows side from a command line (also over SSH), without the window.

    python spooler_check.py list           printers, ports, USB device present or not
    python spooler_check.py test "BT58"    prints the test page and says whether it counts
"""

import sys
import time

import escpos
import spooler

USAGE = 'usage: python spooler_check.py list | test "<printer name>"'
TEST_NAME = "Teste"
TEST_COLUMNS = 32


def list_printers(spool, out):
    for printer in spool.printers():
        port = spool.port_of(printer)
        if not port.upper().startswith("USB"):
            usb = "not_usb"
        else:
            usb = "present" if spool.usb_present(port) else "absent"
        queued = bool(spool.pending(printer))
        out(f"printer={printer!r} port={port} usb={usb} our_job_queued={queued}")
    return 0


def test_printer(spool, printer, out):
    started = time.monotonic()
    try:
        page = escpos.test_page(TEST_NAME, TEST_COLUMNS)
        # The program may be printing on this printer: its job must not be deleted.
        spooler.send(spool, printer, page, drop_leftovers=False)
        result, code = "confirmed", 0
    except spooler.PrintError as exc:
        detail = f" {exc.detail}" if exc.detail else ""
        result, code = f"not confirmed: {exc.reason}{detail}", 1
    out(f"{result} in {(time.monotonic() - started) * 1000:.0f} ms")
    return code


def main(argv, spool=None, out=print):
    command, arguments = (argv[0], argv[1:]) if argv else (None, [])
    if (command, len(arguments)) not in (("list", 0), ("test", 1)):
        out(USAGE)
        return 2
    spool = spool or spooler.WindowsSpool()
    if command == "test":
        return test_printer(spool, arguments[0], out)
    try:
        return list_printers(spool, out)
    except OSError as exc:
        out(f"failed: {spooler.describe(exc)}")
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

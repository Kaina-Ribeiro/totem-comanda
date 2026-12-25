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
        out(f"printer={printer!r} port={port} usb={usb} our_job_queued={spool.pending(printer)}")
    return 0


def test_printer(spool, printer, out):
    started = time.monotonic()
    try:
        spooler.send(spool, printer, escpos.test_page(TEST_NAME, TEST_COLUMNS))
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
    if command == "list":
        return list_printers(spool, out)
    return test_printer(spool, arguments[0], out)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

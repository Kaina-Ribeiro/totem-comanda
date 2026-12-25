"""Sends one job to a Windows printer and decides whether it was printed.

A thermal printer gives no reliable answer, so the rule is: the job left the Windows queue
with no error, and for a USB printer the device was there before and after.
"""

import contextlib
import ctypes
import functools
import logging
import time
import uuid
from ctypes import wintypes

from settings import LOGGER, log_line

# Jobs with this name are deleted when left over, so no other program may use it.
DOCUMENT_NAME = "ComandaImpressao"

JOB_STATUS_ERROR = 0x2
JOB_STATUS_DELETING = 0x4
JOB_STATUS_OFFLINE = 0x20
JOB_STATUS_PAPEROUT = 0x40
JOB_STATUS_DELETED = 0x100
JOB_STATUS_BLOCKED_DEVQ = 0x200
JOB_STATUS_USER_INTERVENTION = 0x400
FAILED_JOB = (
    JOB_STATUS_ERROR
    | JOB_STATUS_DELETING
    | JOB_STATUS_OFFLINE
    | JOB_STATUS_PAPEROUT
    | JOB_STATUS_DELETED
    | JOB_STATUS_BLOCKED_DEVQ
    | JOB_STATUS_USER_INTERVENTION
)

JOB_TIMEOUT_SECONDS = 15
CANCEL_TIMEOUT_SECONDS = 5
QUEUE_POLL_SECONDS = 0.1

PRINTER_NOT_FOUND = "printer_not_found"
JOB_WAITING = "previous_job_waiting"
PRINTER_OFF = "printer_off"
JOB_ERROR = "job_error"
JOB_TIMEOUT = "job_timeout"
JOB_STUCK = "job_stuck"
SPOOLER_ERROR = "spooler_error"


class PrintError(Exception):
    """The job does not count as printed. `reason` is one of the words above."""

    def __init__(self, reason, detail=""):
        super().__init__(reason)
        self.reason = reason
        self.detail = detail


def windows_code(exc):
    """The Windows error code of a failure, "" when it has none."""
    return getattr(exc, "winerror", None) or ""


def describe(exc):
    """A failure as its type and Windows code, never its message."""
    code = windows_code(exc)
    return f"{type(exc).__name__} winerror={code}" if code else type(exc).__name__


def send(spool, printer, data, clock=time.monotonic, sleep=time.sleep, drop_leftovers=True):
    """Prints one job and returns once it counts as printed; raises PrintError otherwise.

    `drop_leftovers` deletes jobs of ours found in the queue: only for the one thread that
    prints on this printer, or it would delete a job that another one is printing.
    """
    try:
        port = spool.port_of(printer)
        require_no_leftover(spool, printer, drop_leftovers, clock, sleep)
        require_device(spool, port)
        job = spool.start(printer, data)
        try:
            follow(spool, printer, job, clock, sleep)
        except OSError:
            abandon(spool, printer, job)
            raise
        require_device(spool, port)
    except OSError as exc:
        raise PrintError(SPOOLER_ERROR, describe(exc)) from None


def clear_leftovers(
    spool, printer, clock=time.monotonic, sleep=time.sleep, taken_over=lambda: False
):
    """Deletes our jobs left in the queue, for the one thread that prints on this printer.
    Raises PrintError when there was one (deleted, or stuck) or the queue cannot be read."""
    try:
        require_no_leftover(spool, printer, True, clock, sleep, taken_over)
    except OSError as exc:
        raise PrintError(SPOOLER_ERROR, describe(exc)) from None


def require_no_leftover(spool, printer, delete, clock, sleep, taken_over=lambda: False):
    """A job of ours still queued was never confirmed, so its ticket is offered again: left
    there, it would print a second time by itself."""
    leftovers = spool.pending(printer)
    # Asked after the listing: what was listed before another thread took the printer over
    # cannot be a job of that thread.
    if not leftovers or taken_over():
        return
    failure = PrintError(JOB_WAITING)
    if delete:
        for job in leftovers:
            remove(spool, printer, job, failure, clock, sleep)
    raise failure


def abandon(spool, printer, job):
    """Best effort on the way out of a failure, so the job does not print by itself later."""
    try:
        spool.cancel(printer, job)
    except (OSError, PrintError) as exc:
        log_cancel_failure(printer, exc)


def log_cancel_failure(printer, failure):
    reason = failure.reason if isinstance(failure, PrintError) else describe(failure)
    line = log_line("cancel", outcome="failure", printer=printer, reason=reason)
    logging.getLogger(LOGGER).warning(line)


def require_device(spool, port):
    """A USB printer that is off or unplugged takes jobs silently, so look for the device."""
    if port.upper().startswith("USB") and not spool.usb_present(port):
        raise PrintError(PRINTER_OFF)


def follow(spool, printer, job, clock, sleep):
    """Waits for the job to leave the queue; cancels it on an error or after the timeout."""
    deadline = clock() + JOB_TIMEOUT_SECONDS
    while (status := spool.state(printer, job)) is not None:
        if status & FAILED_JOB:
            failure = PrintError(JOB_ERROR, f"status={hex(status)}")
            cancel(spool, printer, job, failure, clock, sleep)
        if clock() >= deadline:
            cancel(spool, printer, job, PrintError(JOB_TIMEOUT), clock, sleep)
        sleep(QUEUE_POLL_SECONDS)


def cancel(spool, printer, job, failure, clock, sleep):
    """Deletes the job, makes sure it is really gone, then raises the failure."""
    remove(spool, printer, job, failure, clock, sleep)
    raise failure


def remove(spool, printer, job, failure, clock, sleep):
    """Deletes the job and waits until it left the queue; a job that stays is JOB_STUCK."""
    spool.cancel(printer, job)
    deadline = clock() + CANCEL_TIMEOUT_SECONDS
    while spool.state(printer, job) is not None:
        if clock() >= deadline:
            raise PrintError(JOB_STUCK, f"after {failure.reason}")
        sleep(QUEUE_POLL_SECONDS)


# ------------------------------------------------------------------------------ windows

PRINTER_ENUM_LOCAL = 0x2
PRINTER_ENUM_CONNECTIONS = 0x4
JOB_CONTROL_DELETE = 5
MAX_JOBS_LISTED = 1000
ERROR_INVALID_PARAMETER = 87  # what GetJobW and SetJobW answer for a job that left the queue
ERROR_INSUFFICIENT_BUFFER = 122
ERROR_NO_MORE_ITEMS = 259
ERROR_INVALID_PRINTER_NAME = 1801

# The device interface usbprint.sys gives every USB printer that is plugged in and on.
USBPRINT_INTERFACE = uuid.UUID("28d78fad-5a12-11d1-ae5b-0000f803a8c2")
DIGCF_PRESENT = 0x2
DIGCF_DEVICEINTERFACE = 0x10
KEY_READ = 0x20019
INVALID_HANDLE_VALUE = ctypes.c_void_p(-1).value
Guid = ctypes.c_ubyte * 16


class DocInfo1(ctypes.Structure):
    _fields_ = [
        ("pDocName", wintypes.LPWSTR),
        ("pOutputFile", wintypes.LPWSTR),
        ("pDatatype", wintypes.LPWSTR),
    ]


class PrinterInfo4(ctypes.Structure):
    _fields_ = [
        ("pPrinterName", wintypes.LPWSTR),
        ("pServerName", wintypes.LPWSTR),
        ("Attributes", wintypes.DWORD),
    ]


class PrinterInfo2Start(ctypes.Structure):
    """The first fields of PRINTER_INFO_2W, up to the one read here."""

    _fields_ = [
        ("pServerName", wintypes.LPWSTR),
        ("pPrinterName", wintypes.LPWSTR),
        ("pShareName", wintypes.LPWSTR),
        ("pPortName", wintypes.LPWSTR),
    ]


class JobInfo1(ctypes.Structure):
    _fields_ = [
        ("JobId", wintypes.DWORD),
        ("pPrinterName", wintypes.LPWSTR),
        ("pMachineName", wintypes.LPWSTR),
        ("pUserName", wintypes.LPWSTR),
        ("pDocument", wintypes.LPWSTR),
        ("pDatatype", wintypes.LPWSTR),
        ("pStatus", wintypes.LPWSTR),
        ("Status", wintypes.DWORD),
        ("Priority", wintypes.DWORD),
        ("Position", wintypes.DWORD),
        ("TotalPages", wintypes.DWORD),
        ("PagesPrinted", wintypes.DWORD),
        ("Submitted", wintypes.WORD * 8),  # SYSTEMTIME
    ]


class DeviceInterfaceData(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("InterfaceClassGuid", Guid),
        ("Flags", wintypes.DWORD),
        ("Reserved", ctypes.c_size_t),
    ]


def windows_error():
    return ctypes.WinError(ctypes.get_last_error())


def check(succeeded):
    if not succeeded:
        raise windows_error()


def read_sized(call):
    """winspool's "ask for the size, then ask again". `call(buffer, size, needed)` is the
    function with its first arguments bound. Returns the buffer, None when nothing came."""
    buffer, size = None, 0
    needed = wintypes.DWORD()
    while not call(buffer, size, ctypes.byref(needed)):
        if ctypes.get_last_error() != ERROR_INSUFFICIENT_BUFFER:
            raise windows_error()
        size = needed.value
        buffer = ctypes.create_string_buffer(size)
    return buffer


def records(kind, buffer, count):
    """The `count` structures at the start of the buffer; their strings live in it too."""
    return (kind * count).from_buffer(buffer) if count else ()


def declare(library, name, restype, *argtypes):
    """Types a Windows function; without this, 64-bit handles are cut to 32 bits."""
    function = getattr(library, name)
    function.restype = restype
    function.argtypes = list(argtypes)


def load_winspool():
    library = ctypes.WinDLL("winspool.drv", use_last_error=True)
    text, handle, number = wintypes.LPWSTR, wintypes.HANDLE, wintypes.DWORD
    pointer, flag = ctypes.c_void_p, wintypes.BOOL
    count = ctypes.POINTER(number)
    declare(library, "EnumPrintersW", flag, number, text, number, pointer, number, count, count)
    declare(library, "OpenPrinterW", flag, text, ctypes.POINTER(handle), pointer)
    declare(library, "ClosePrinter", flag, handle)
    declare(library, "GetPrinterW", flag, handle, number, pointer, number, count)
    declare(library, "StartDocPrinterW", number, handle, number, pointer)
    declare(library, "StartPagePrinter", flag, handle)
    declare(library, "WritePrinter", flag, handle, pointer, number, count)
    declare(library, "EndPagePrinter", flag, handle)
    declare(library, "EndDocPrinter", flag, handle)
    declare(library, "GetJobW", flag, handle, number, number, pointer, number, count)
    declare(
        library, "EnumJobsW", flag, handle, number, number, number, pointer, number, count, count
    )
    declare(library, "SetJobW", flag, handle, number, number, pointer, number)
    return library


def load_setupapi():
    library = ctypes.WinDLL("setupapi", use_last_error=True)
    handle, number, flag = wintypes.HANDLE, wintypes.DWORD, wintypes.BOOL
    guid = ctypes.POINTER(Guid)
    interface = ctypes.POINTER(DeviceInterfaceData)
    declare(library, "SetupDiGetClassDevsW", handle, guid, wintypes.LPCWSTR, handle, number)
    declare(
        library, "SetupDiEnumDeviceInterfaces", flag, handle, ctypes.c_void_p, guid, number,
        interface,
    )
    declare(library, "SetupDiOpenDeviceInterfaceRegKey", handle, handle, interface, number, number)
    declare(library, "SetupDiDestroyDeviceInfoList", flag, handle)
    return library


class WindowsSpool:
    """The Windows print spooler (winspool) and the USB printers present (SetupAPI).

    Every method opens what it needs and closes it, so printer threads share nothing.
    Failures are OSError, except a printer Windows does not have (PrintError).
    """

    def __init__(self, winspool=None, setupapi=None):
        self.winspool = winspool or load_winspool()
        self.setupapi = setupapi or load_setupapi()

    def printers(self):
        flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS
        returned = wintypes.DWORD()
        listing = functools.partial(self.winspool.EnumPrintersW, flags, None, 4)
        buffer = read_sized(
            lambda data, size, needed: listing(data, size, needed, ctypes.byref(returned))
        )
        return [info.pPrinterName for info in records(PrinterInfo4, buffer, returned.value)]

    @contextlib.contextmanager
    def opened(self, printer):
        handle = wintypes.HANDLE()
        if not self.winspool.OpenPrinterW(printer, ctypes.byref(handle), None):
            if ctypes.get_last_error() == ERROR_INVALID_PRINTER_NAME:
                raise PrintError(PRINTER_NOT_FOUND)
            raise windows_error()
        try:
            yield handle
        finally:
            self.winspool.ClosePrinter(handle)

    def port_of(self, printer):
        with self.opened(printer) as handle:
            buffer = read_sized(functools.partial(self.winspool.GetPrinterW, handle, 2))
            info = ctypes.cast(buffer, ctypes.POINTER(PrinterInfo2Start)).contents
            return info.pPortName or ""

    def pending(self, printer):
        """The ids of our jobs still in the printer's queue."""
        returned = wintypes.DWORD()
        with self.opened(printer) as handle:
            listing = functools.partial(
                self.winspool.EnumJobsW, handle, 0, MAX_JOBS_LISTED, 1
            )
            buffer = read_sized(
                lambda data, size, needed: listing(data, size, needed, ctypes.byref(returned))
            )
            jobs = records(JobInfo1, buffer, returned.value)
            return [job.JobId for job in jobs if job.pDocument == DOCUMENT_NAME]

    def start(self, printer, data):
        """Queues the bytes as one RAW job and returns its id."""
        with self.opened(printer) as handle:
            document = DocInfo1(DOCUMENT_NAME, None, "RAW")
            job = self.winspool.StartDocPrinterW(handle, 1, ctypes.byref(document))
            check(job)
            try:
                self.write_page(handle, data)
            except OSError:
                # Half a ticket must not come out later.
                self.discard(handle, printer, job)
                self.winspool.EndDocPrinter(handle)
                raise
            if not self.winspool.EndDocPrinter(handle):
                error = windows_error()
                self.discard(handle, printer, job)
                raise error
            return job

    def write_page(self, handle, data):
        written = wintypes.DWORD()
        check(self.winspool.StartPagePrinter(handle))
        check(self.winspool.WritePrinter(handle, data, len(data), ctypes.byref(written)))
        if written.value != len(data):
            raise OSError("the spooler took only part of the job")
        check(self.winspool.EndPagePrinter(handle))

    def state(self, printer, job):
        """The job's status bits, or None once it left the queue."""
        with self.opened(printer) as handle:
            try:
                buffer = read_sized(functools.partial(self.winspool.GetJobW, handle, job, 1))
            except OSError as exc:
                # Only this answer means gone: any other failure must not count as printed.
                if exc.winerror == ERROR_INVALID_PARAMETER:
                    return None
                raise
            return ctypes.cast(buffer, ctypes.POINTER(JobInfo1)).contents.Status

    def cancel(self, printer, job):
        with self.opened(printer) as handle:
            self.delete(handle, job)

    def delete(self, handle, job):
        """Asks the spooler to delete the job; one that already left the queue is fine."""
        if not self.winspool.SetJobW(handle, job, 0, None, JOB_CONTROL_DELETE):
            if ctypes.get_last_error() != ERROR_INVALID_PARAMETER:
                raise windows_error()

    def discard(self, handle, printer, job):
        """Deletes a job that must not print, on the way out of another failure."""
        try:
            self.delete(handle, job)
        except OSError as exc:
            log_cancel_failure(printer, exc)

    def usb_present(self, port):
        return port.upper() in self.usb_ports()

    def usb_ports(self):
        """The port (USB001, ...) of every USB printer that is plugged in and switched on."""
        guid = Guid.from_buffer_copy(USBPRINT_INTERFACE.bytes_le)
        devices = self.setupapi.SetupDiGetClassDevsW(
            guid, None, None, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE
        )
        if devices == INVALID_HANDLE_VALUE:
            raise windows_error()
        try:
            ports = set()
            interface = DeviceInterfaceData(cbSize=ctypes.sizeof(DeviceInterfaceData))
            index = 0
            while self.setupapi.SetupDiEnumDeviceInterfaces(
                devices, None, guid, index, ctypes.byref(interface)
            ):
                ports.add(self.port_name(devices, interface))
                index += 1
            if ctypes.get_last_error() != ERROR_NO_MORE_ITEMS:
                raise windows_error()
            return ports - {None}
        finally:
            self.setupapi.SetupDiDestroyDeviceInfoList(devices)

    def port_name(self, devices, interface):
        """The interface's port, or None when its registry key does not name one."""
        import winreg

        key = self.setupapi.SetupDiOpenDeviceInterfaceRegKey(
            devices, ctypes.byref(interface), 0, KEY_READ
        )
        if key == INVALID_HANDLE_VALUE:
            return None
        try:
            base, _ = winreg.QueryValueEx(key, "Base Name")
            number, _ = winreg.QueryValueEx(key, "Port Number")
            return f"{base}{number:03d}".upper()
        except OSError:
            return None
        finally:
            winreg.CloseKey(key)

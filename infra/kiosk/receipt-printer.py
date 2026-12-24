#!/usr/bin/env python3
"""Prints the guest's order paper on the thermal printer plugged into the kiosk board.

The Core API keeps a queue of papers for each kiosk device. This program signs in as
that device, fetches the oldest waiting paper (GET /v2/receipts/next), prints it, and
only then confirms it (POST /v2/receipts/{orderNumber}/printed). A paper that was not
confirmed is offered again by the API, so a printer that is off or out of paper loses
nothing while the paper is younger than 10 minutes.

The vendor kernel of the Orange Pi 4 Pro has no usblp (no /dev/usb/lp0), so the printer
is driven through usbfs (/dev/bus/usb/BBB/DDD): claim the interface, bulk transfers by
ioctl. The printer, its interface and its endpoints are read from sysfs, never fixed,
because the two printers tried (POS-58 and BT58) differ in all three. Standard library
only: nothing is installed with apt or pip.

Installed by setup-kiosk.sh (INSTALL_RECEIPT_PRINTER=1) as
/usr/local/bin/comanda-receipt-printer and run by comanda-receipt-printer.service, as
its own user in the group lp, never as root. Settings come from the environment
(EnvironmentFile=/etc/default/comanda-receipt-printer, read by systemd as root).

Logs go to the journal, one line per event: order number and outcome, never the paper's
content, the token or the secret. A repeated state (printer absent, API unreachable,
paper held back) is logged when it changes, not at every poll.
"""

import codecs
import ctypes
import errno
import fcntl
import json
import os
import re
import signal
import struct
import sys
import threading
import time
import traceback
from collections import deque
from dataclasses import dataclass, field
from http.client import HTTPException
from urllib import error, parse, request

SYSFS_USB = "/sys/bus/usb/devices"
DEV_USB = "/dev/bus/usb"
PRINTER_CLASS = 0x07

# usbfs ioctls on 64-bit Linux. USBDEVFS_BULK takes struct usbdevfs_bulktransfer
# (endpoint, length, timeout in ms, data pointer); the call returns the byte count.
USBDEVFS_CLAIMINTERFACE = 0x8004550F
USBDEVFS_RELEASEINTERFACE = 0x80045510
USBDEVFS_BULK = 0xC0185502
BULK_STRUCT = "IIIP"

CHUNK_SIZE = 1024
WRITE_TIMEOUT_MS = 10000
READ_SIZE = 64
DRAIN_TIMEOUT_MS = 50
ANSWER_TIMEOUT_MS = 300
SETTLE_TIMEOUT_MS = 50
MAX_DRAIN_READS = 8
MAX_ANSWER_BYTES = 64
# A read that finds nothing (timeout) or a stalled endpoint is "no answer", not a failure.
NO_ANSWER_ERRNOS = (errno.ETIMEDOUT, errno.EPIPE, errno.EOVERFLOW)

# ESC/POS. FS . cancels double-byte (Chinese) mode, which some printers start in.
ESC_INIT = b"\x1b@"
FS_CANCEL_DOUBLE_BYTE = b"\x1c."
ESC_CODE_PAGE = b"\x1bt"
ESC_ALIGN = b"\x1ba"
ESC_BOLD = b"\x1bE"
GS_SIZE = b"\x1d!"
ESC_FEED = b"\x1bd"
DLE_EOT = b"\x10\x04"
ALIGN_BYTE = {"LEFT": b"\x00", "CENTER": b"\x01"}
SIZE_NORMAL = b"\x00"
SIZE_DOUBLE = b"\x11"
CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f-\x9f]")

# DLE EOT n answers. Every well-formed answer has bit 0 and 7 clear and bits 1 and 4 set.
STATUS_FIXED_MASK = 0x93
STATUS_FIXED_VALUE = 0x12
STATUS_PRINTER, STATUS_OFFLINE_CAUSE, STATUS_PAPER_SENSOR = 1, 2, 4
OFFLINE_COVER_OPEN = 0x04
OFFLINE_PAPER_END_STOP = 0x20
OFFLINE_ERROR = 0x40
OFFLINE_ERROR_BITS = OFFLINE_COVER_OPEN | OFFLINE_ERROR
PAPER_END_SENSOR_BITS = 0x60  # bits 5 and 6: roll paper not present (near-end is 0x0C)

# Seconds to wait before the next step, by what just happened.
POLL_IDLE = 2.0
RETRY_DELAY = 5.0
AUTH_RETRY_DELAY = 60.0
CONFIG_WAIT = 30.0
ERROR_DELAY = 5.0
CONFIRM_ATTEMPTS = 3
CONFIRM_PAUSE = 1.0

HTTP_TIMEOUT = 10
MAX_BODY_BYTES = 262144
RENEW_AFTER_SECONDS = 600
AUTH_PATH = "/v2/devices/auth"
# The contract's answers are JSON or problem+json. The confirm call has only problem+json
# (its 204 has no body), so an Accept without it is answered 500 by the real API.
ACCEPT = "application/json, application/problem+json"
ORDER_NUMBER = re.compile(r"[A-Za-z0-9._-]{1,40}")
USB_ID = re.compile(r"[0-9a-fA-F]{4}:[0-9a-fA-F]{4}")
REMEMBERED_ORDERS = 200


# --------------------------------------------------------------------------- discovery


@dataclass(frozen=True)
class Port:
    """One USB printer interface, as read from sysfs."""

    vendor: str
    product: str
    bus: int
    address: int
    interface: int
    out_endpoint: int
    in_endpoint: int | None
    node: str

    @property
    def usb_id(self):
        return f"{self.vendor}:{self.product}"


@dataclass(frozen=True)
class Selection:
    port: Port | None
    outcome: str
    detail: str = ""


def read_text(path):
    with open(path) as handle:
        return handle.read().strip()


def read_endpoints(interface_dir):
    """Returns (out, in) endpoint addresses: the first bulk OUT, the first bulk or interrupt IN."""
    out_endpoint = in_endpoint = None
    for entry in sorted(os.listdir(interface_dir)):
        if not entry.startswith("ep_"):
            continue
        directory = os.path.join(interface_dir, entry)
        direction = read_text(os.path.join(directory, "direction")).lower()
        kind = read_text(os.path.join(directory, "type")).lower()
        address = int(read_text(os.path.join(directory, "bEndpointAddress")), 16)
        if direction == "out" and kind == "bulk" and out_endpoint is None:
            out_endpoint = address
        elif direction == "in" and kind in ("bulk", "interrupt") and in_endpoint is None:
            in_endpoint = address
    return out_endpoint, in_endpoint


def read_port(sysfs, name, dev_root):
    """Reads one interface directory, or returns None when it is not a usable printer."""
    interface_dir = os.path.join(sysfs, name)
    if int(read_text(os.path.join(interface_dir, "bInterfaceClass")), 16) != PRINTER_CLASS:
        return None
    out_endpoint, in_endpoint = read_endpoints(interface_dir)
    if out_endpoint is None:
        return None
    device_dir = os.path.join(sysfs, name.split(":")[0])
    bus = int(read_text(os.path.join(device_dir, "busnum")))
    address = int(read_text(os.path.join(device_dir, "devnum")))
    return Port(
        vendor=read_text(os.path.join(device_dir, "idVendor")).lower(),
        product=read_text(os.path.join(device_dir, "idProduct")).lower(),
        bus=bus,
        address=address,
        interface=int(read_text(os.path.join(interface_dir, "bInterfaceNumber")), 16),
        out_endpoint=out_endpoint,
        in_endpoint=in_endpoint,
        node=f"{dev_root}/{bus:03d}/{address:03d}",
    )


def find_ports(sysfs=SYSFS_USB, dev_root=DEV_USB):
    """Every USB printer interface found in sysfs. An unreadable entry is skipped."""
    try:
        names = sorted(n for n in os.listdir(sysfs) if ":" in n)
    except OSError:
        return []
    ports = []
    for name in names:
        try:
            port = read_port(sysfs, name, dev_root)
        except (OSError, ValueError):
            continue
        if port is not None:
            ports.append(port)
    return ports


def select_port(ports, usb_id):
    """The printer to use: the configured vendor:product, else the only one found."""
    if usb_id:
        ports = [p for p in ports if p.usb_id == usb_id.lower()]
    if not ports:
        return Selection(None, "printer_absent")
    if len(ports) > 1:
        ids = ",".join(sorted({p.usb_id for p in ports}))
        return Selection(None, "printer_ambiguous", f"set COMANDA_PRINT_USB_ID to one of {ids}")
    return Selection(ports[0], "printer_ready", ports[0].usb_id)


# ------------------------------------------------------------------------------- paper


class ApiError(Exception):
    """A call to the API failed. `outcome` is the word that goes in the log, never a message."""

    def __init__(self, outcome, detail=""):
        super().__init__(outcome)
        self.outcome = outcome
        self.detail = detail


class AuthRefused(ApiError):
    """The API refused the device's credentials (wrong, or the device is disabled)."""


class PaperError(ApiError):
    """The API sent a paper that does not have the contract's shape."""

    def __init__(self, detail):
        super().__init__("unreadable_paper", detail)


@dataclass(frozen=True)
class Span:
    text: str
    bold: bool


@dataclass(frozen=True)
class Row:
    align: str
    large: bool
    spans: tuple


@dataclass(frozen=True)
class Paper:
    number: str
    rows: tuple


def parse_span(value):
    if not isinstance(value, dict) or not isinstance(value.get("text"), str):
        raise PaperError("span")
    if not isinstance(value.get("bold"), bool):
        raise PaperError("span")
    return Span(value["text"], value["bold"])


def parse_row(value):
    if not isinstance(value, dict) or value.get("align") not in ALIGN_BYTE:
        raise PaperError("row")
    if not isinstance(value.get("large"), bool) or not isinstance(value.get("spans"), list):
        raise PaperError("row")
    return Row(value["align"], value["large"], tuple(parse_span(s) for s in value["spans"]))


def parse_paper(value):
    """Checks the ReceiptPaper of the contract; raises PaperError when it does not fit."""
    if not isinstance(value, dict) or not isinstance(value.get("rows"), list):
        raise PaperError("paper")
    number = value.get("orderNumber")
    if not isinstance(number, str) or not ORDER_NUMBER.fullmatch(number):
        raise PaperError("order number")
    return Paper(number, tuple(parse_row(r) for r in value["rows"]))


def render_row(row, codec):
    out = ESC_ALIGN + ALIGN_BYTE[row.align] + GS_SIZE + (SIZE_DOUBLE if row.large else SIZE_NORMAL)
    for span in row.spans:
        text = CONTROL_CHARS.sub(" ", span.text).encode(codec, errors="replace")
        out += ESC_BOLD + (b"\x01" if span.bold else b"\x00") + text
    return out + b"\n"


def render(rows, code_page=2, codec="cp850", feed_lines=4):
    """Rows to ESC/POS bytes. Text is cleaned of control characters, then encoded."""
    out = ESC_INIT + FS_CANCEL_DOUBLE_BYTE + ESC_CODE_PAGE + bytes([code_page])
    for row in rows:
        out += render_row(row, codec)
    reset = ESC_BOLD + b"\x00" + GS_SIZE + SIZE_NORMAL + ESC_ALIGN + ALIGN_BYTE["LEFT"]
    return out + reset + ESC_FEED + bytes([feed_lines])


# --------------------------------------------------------------------------------- usb


class PrinterError(Exception):
    """A printer operation failed. `outcome` is the word that goes in the log."""

    def __init__(self, outcome, detail=""):
        super().__init__(outcome)
        self.outcome = outcome
        self.detail = detail


def errno_name(exc):
    """The errno of an OSError by name (EBUSY, ENODEV...), never its message."""
    return errno.errorcode.get(exc.errno, "OSError")


class UsbPrinter:
    """One claimed printer interface, driven through usbfs ioctls."""

    def __init__(self, port, ioctl=fcntl.ioctl, open_fn=os.open, close_fn=os.close):
        self.port = port
        self.ioctl = ioctl
        self.open_fn = open_fn
        self.close_fn = close_fn
        self.fd = None
        self.claimed = False

    def open(self):
        try:
            self.fd = self.open_fn(self.port.node, os.O_RDWR)
            self.ioctl(self.fd, USBDEVFS_CLAIMINTERFACE, struct.pack("I", self.port.interface))
        except OSError as exc:
            self.close()
            raise PrinterError("printer_unavailable", errno_name(exc)) from None
        self.claimed = True

    def close(self):
        """Releases the interface and the node. Safe to call twice, never raises."""
        fd, claimed = self.fd, self.claimed
        self.fd = None
        self.claimed = False
        if fd is None:
            return
        try:
            if claimed:
                self.ioctl(fd, USBDEVFS_RELEASEINTERFACE, struct.pack("I", self.port.interface))
        except OSError:
            pass
        try:
            self.close_fn(fd)
        except OSError:
            pass

    def bulk(self, endpoint, buffer, length, timeout_ms):
        """One bulk transfer; returns the number of bytes moved. The buffer must outlive the call."""
        arg = bytearray(
            struct.pack(BULK_STRUCT, endpoint, length, timeout_ms, ctypes.addressof(buffer))
        )
        # A mutable argument makes ioctl return the kernel's result (the byte count).
        return self.ioctl(self.fd, USBDEVFS_BULK, arg, True)

    def write(self, data):
        for start in range(0, len(data), CHUNK_SIZE):
            chunk = data[start : start + CHUNK_SIZE]
            buffer = ctypes.create_string_buffer(chunk, len(chunk))
            try:
                moved = self.bulk(self.port.out_endpoint, buffer, len(chunk), WRITE_TIMEOUT_MS)
            except OSError as exc:
                raise PrinterError("write_failed", errno_name(exc)) from None
            if moved != len(chunk):
                raise PrinterError("write_failed", f"partial {start + moved}/{len(data)}")

    def read(self, size, timeout_ms):
        """What the printer sent, or b"" when it said nothing (or has no IN endpoint)."""
        if self.port.in_endpoint is None:
            return b""
        buffer = ctypes.create_string_buffer(size)
        try:
            moved = self.bulk(self.port.in_endpoint, buffer, size, timeout_ms)
        except OSError as exc:
            if exc.errno in NO_ANSWER_ERRNOS:
                return b""
            raise PrinterError("status_failed", errno_name(exc)) from None
        return buffer.raw[:moved]


# ----------------------------------------------------------------------------- status


def well_formed(answer):
    """A DLE EOT answer counts only as exactly one byte with the fixed bits right."""
    return len(answer) == 1 and answer[0] & STATUS_FIXED_MASK == STATUS_FIXED_VALUE


def drain(printer):
    """Throws away what the printer sent before we asked anything."""
    for _ in range(MAX_DRAIN_READS):
        if not printer.read(READ_SIZE, DRAIN_TIMEOUT_MS):
            return


def read_answer(printer):
    """Everything the printer says after a question, up to a short silence."""
    answer = b""
    chunk = printer.read(READ_SIZE, ANSWER_TIMEOUT_MS)
    while chunk and len(answer) < MAX_ANSWER_BYTES:
        answer += chunk
        chunk = printer.read(READ_SIZE, SETTLE_TIMEOUT_MS)
    return answer


def ask_status(printer, number):
    drain(printer)
    printer.write(DLE_EOT + bytes([number]))
    return read_answer(printer)


def hold_reason(printer):
    """Why the paper must wait, or None to print it.

    Hold back only when a clear answer (one well-formed byte) says no paper or error or
    cover open. No clear answer, as with the BT58, means go ahead.
    """
    clear = {}
    for number in (STATUS_PRINTER, STATUS_OFFLINE_CAUSE, STATUS_PAPER_SENSOR):
        answer = ask_status(printer, number)
        if well_formed(answer):
            clear[number] = answer[0]
    offline = clear.get(STATUS_OFFLINE_CAUSE, 0)
    if clear.get(STATUS_PAPER_SENSOR, 0) & PAPER_END_SENSOR_BITS or offline & OFFLINE_PAPER_END_STOP:
        return "held_no_paper"
    if offline & OFFLINE_ERROR_BITS:
        return "held_printer_error"
    return None


# -------------------------------------------------------------------------- settings


@dataclass(frozen=True)
class Config:
    api_url: str
    device_id: str
    secret: str = field(repr=False)
    code_page: int = 2
    codec: str = "cp850"
    feed_lines: int = 4
    usb_id: str | None = None


KEY_URL = "COMANDA_PRINT_API_URL"
KEY_DEVICE = "COMANDA_PRINT_DEVICE_ID"
KEY_SECRET = "COMANDA_PRINT_DEVICE_SECRET"
KEY_CODE_PAGE = "COMANDA_PRINT_CODE_PAGE"
KEY_CODEC = "COMANDA_PRINT_CODEC"
KEY_FEED = "COMANDA_PRINT_FEED_LINES"
KEY_USB_ID = "COMANDA_PRINT_USB_ID"


def valid_url(url):
    """http or https, with a host and no credentials in it."""
    try:
        parts = parse.urlsplit(url)
        parts.port  # noqa: B018 - raises ValueError on a bad port
    except ValueError:
        return False
    return parts.scheme in ("http", "https") and bool(parts.hostname) and not parts.username


def valid_codec(name):
    try:
        "".encode(name)
    except LookupError:
        return False
    return True


def byte_setting(env, key, default, problems):
    text = env.get(key, "").strip()
    if not text:
        return default
    try:
        value = int(text)
    except ValueError:
        value = -1
    if not 0 <= value <= 255:
        problems.append(key)
        return default
    return value


def read_config(env):
    """Returns (Config, []) or (None, the names of the settings that are missing or wrong)."""
    text = {k: env.get(k, "").strip() for k in (KEY_URL, KEY_DEVICE, KEY_SECRET, KEY_CODEC)}
    problems = [k for k in (KEY_URL, KEY_DEVICE, KEY_SECRET) if not text[k]]
    if text[KEY_URL] and not valid_url(text[KEY_URL]):
        problems.append(KEY_URL)
    codec = text[KEY_CODEC] or "cp850"
    if not valid_codec(codec):
        problems.append(KEY_CODEC)
    code_page = byte_setting(env, KEY_CODE_PAGE, 2, problems)
    feed_lines = byte_setting(env, KEY_FEED, 4, problems)
    usb_id = env.get(KEY_USB_ID, "").strip() or None
    if usb_id and not USB_ID.fullmatch(usb_id):
        problems.append(KEY_USB_ID)
    if problems:
        return None, problems
    config = Config(
        text[KEY_URL], text[KEY_DEVICE], text[KEY_SECRET], code_page, codec, feed_lines, usb_id
    )
    return config, []


# ------------------------------------------------------------------------------- api


class NoRedirect(request.HTTPRedirectHandler):
    """Never follows a redirect, so the token and the secret cannot go to another host."""

    def redirect_request(self, *args, **kwargs):
        return None


def unexpected(status):
    if 300 <= status < 400:
        return ApiError("redirect_refused")
    return ApiError(f"http_{status}")


class ApiClient:
    """The three calls the program makes, with the device's token kept fresh."""

    def __init__(self, base_url, device_id, secret, clock=time.monotonic, timeout=HTTP_TIMEOUT):
        self.base_url = base_url.rstrip("/")
        self.device_id = device_id
        self.clock = clock
        self.timeout = timeout
        self.opener = request.build_opener(NoRedirect)
        self._secret = secret
        self._token = None
        self._renew_at = 0.0

    def next_receipt(self):
        """The oldest waiting Paper, or None when nothing waits."""
        status, body = self.authed("GET", "/v2/receipts/next")
        if status == 204:
            return None
        if status == 200:
            return parse_paper(self.json(body))
        raise unexpected(status)

    def confirm(self, number):
        """Marks a paper printed: "confirmed", or "not_found" when the API does not know it."""
        path = f"/v2/receipts/{parse.quote(number, safe='')}/printed"
        status, _ = self.authed("POST", path)
        if status in (200, 204):
            return "confirmed"
        if status == 404:
            return "not_found"
        raise unexpected(status)

    def authed(self, method, path):
        """A call with the token. A 401 on a cached token means it expired or was revoked:
        sign in again and retry once. A 401 on a token just issued is a refusal (a read-only
        or wrong-kind device): retrying would only pile up sign-ins."""
        for _ in range(2):
            fresh = self._token is None
            status, body = self.send(method, path, token=self.token())
            if status != 401:
                return status, body
            self._token = None
            if fresh:
                break
        raise AuthRefused("unauthorized")

    def token(self):
        if self._token is None or self.clock() >= self._renew_at:
            self.login()
        return self._token

    def login(self):
        credentials = {"deviceId": self.device_id, "deviceSecret": self._secret}
        status, body = self.send("POST", AUTH_PATH, payload=credentials)
        if status == 401:
            raise AuthRefused("invalid_credentials")
        if status == 403:
            raise AuthRefused("device_disabled")
        if status != 200:
            raise unexpected(status)
        data = self.json(body)
        token = data.get("accessToken") if isinstance(data, dict) else None
        expires = data.get("expiresIn") if isinstance(data, dict) else None
        if not isinstance(token, str) or not isinstance(expires, int) or expires <= 0:
            raise ApiError("bad_response")
        self._token = token
        self._renew_at = self.clock() + min(RENEW_AFTER_SECONDS, expires * 2 / 3)

    def send(self, method, path, token=None, payload=None):
        headers = {"Accept": ACCEPT, "User-Agent": "comanda-receipt-printer"}
        data = b"" if method == "POST" else None
        if payload is not None:
            data = json.dumps(payload).encode()
            headers["Content-Type"] = "application/json"
        if token is not None:
            headers["Authorization"] = f"Bearer {token}"
        req = request.Request(self.base_url + path, data=data, headers=headers, method=method)
        try:
            status, body = self.exchange(req)
        except (OSError, HTTPException) as exc:
            reason = getattr(exc, "reason", None)
            cause = reason if isinstance(reason, BaseException) else exc
            raise ApiError("unreachable", type(cause).__name__) from None
        if len(body) > MAX_BODY_BYTES:
            raise ApiError("bad_response")
        return status, body

    def exchange(self, req):
        """One round trip. A 4xx, 5xx or an unfollowed 3xx is an answer, not an exception."""
        try:
            with self.opener.open(req, timeout=self.timeout) as response:
                return response.status, response.read(MAX_BODY_BYTES + 1)
        except error.HTTPError as exc:
            with exc:
                return exc.code, exc.read(MAX_BODY_BYTES + 1)

    @staticmethod
    def json(body):
        try:
            return json.loads(body)
        except ValueError:
            raise ApiError("bad_response") from None


# ------------------------------------------------------------------------------- loop


def print_line(line):
    print(line, flush=True)


# sd-daemon priority prefixes, which journald turns into the entry's priority, so
# `journalctl -p warning` finds what needs attention. Normal states carry none.
NORMAL_OUTCOMES = ("printer_ready", "api_ok", "printed", "confirmed")
WARNING_OUTCOMES = (
    "printer_absent",
    "configuration_incomplete",
    "no_longer_offered",
    "confirm_not_found",
)


def priority_prefix(outcome):
    if outcome in NORMAL_OUTCOMES:
        return ""
    if outcome in WARNING_OUTCOMES or outcome.startswith("held_"):
        return "<4>"
    return "<3>"


class StateLog:
    """One line per event: the order number and what happened to it."""

    def __init__(self, out=print_line):
        self.out = out
        self.last = {}

    def event(self, order, outcome, detail=""):
        suffix = f" detail={detail}" if detail else ""
        self.out(f"{priority_prefix(outcome)}order={order} outcome={outcome}{suffix}")

    def change(self, channel, order, outcome, detail=""):
        """Logs only when this channel's state differs from the one logged last."""
        state = (order, outcome, detail)
        if self.last.get(channel) != state:
            self.last[channel] = state
            self.event(order, outcome, detail)

    def reset(self, channel):
        self.last.pop(channel, None)


class Service:
    """The loop: find the printer, fetch a paper, check the status, print, confirm."""

    def __init__(self, config, problems, api, discover, make_printer, stop, log):
        self.config = config
        self.problems = problems
        self.api = api
        self.discover = discover
        self.make_printer = make_printer
        self.stop = stop
        self.log = log
        self.printed = deque(maxlen=REMEMBERED_ORDERS)
        self.held_number = None  # the order whose paper is held back or failing now

    def run(self):
        while not self.stop.is_set():
            try:
                delay = self.step()
                self.log.reset("loop")
            except Exception as exc:  # the loop must outlive any one bad step
                self.log.change("loop", "-", f"error_{type(exc).__name__}", crash_site(exc))
                delay = ERROR_DELAY
            self.stop.wait(delay)

    def step(self):
        """One pass. Returns the seconds to wait before the next."""
        if self.problems:
            self.log.change("config", "-", "configuration_incomplete", ",".join(self.problems))
            return CONFIG_WAIT
        port = self.find_printer()
        if port is None:
            return RETRY_DELAY
        try:
            paper = self.api.next_receipt()
        except AuthRefused as exc:
            return self.api_failed(exc, AUTH_RETRY_DELAY)
        except ApiError as exc:
            return self.api_failed(exc, RETRY_DELAY)
        self.log.change("api", "-", "api_ok")
        if paper is None:
            self.drop_stale(None)
            return POLL_IDLE
        self.drop_stale(paper.number)
        return self.handle_paper(port, paper)

    def find_printer(self):
        selection = select_port(self.discover(), self.config.usb_id)
        self.log.change("printer", "-", selection.outcome, selection.detail)
        return selection.port

    def api_failed(self, exc, delay):
        self.log.change("api", "-", exc.outcome, exc.detail)
        return delay

    def drop_stale(self, current):
        """A paper that was held or failing and is not offered any more has aged out."""
        held = self.held_number
        if held is not None and held != current:
            self.log.event(held, "no_longer_offered")
            self.held_number = None
            self.log.reset("paper")

    def handle_paper(self, port, paper):
        number = paper.number
        if number not in self.printed:
            outcome, detail = self.print_paper(port, paper)
            if outcome != "printed":
                self.held_number = number
                self.log.change("paper", number, outcome, detail)
                return RETRY_DELAY
            self.held_number = None
            self.log.reset("paper")
            self.log.event(number, "printed")
            self.printed.append(number)
        return self.confirm(number)

    def print_paper(self, port, paper):
        """Prints one paper. Returns (outcome, detail): "printed", or why it was not."""
        printer = self.make_printer(port)
        try:
            printer.open()
            reason = hold_reason(printer)
            if reason:
                return reason, ""
            config = self.config
            printer.write(render(paper.rows, config.code_page, config.codec, config.feed_lines))
            return "printed", ""
        except PrinterError as exc:
            return exc.outcome, exc.detail
        finally:
            printer.close()

    def confirm(self, number):
        """Confirms a printed paper: 3 tries, except that a refusal is not worth retrying."""
        failure = None
        for attempt in range(CONFIRM_ATTEMPTS):
            try:
                result = self.api.confirm(number)
            except AuthRefused as exc:
                return self.confirm_failed(number, exc, AUTH_RETRY_DELAY)
            except ApiError as exc:
                failure = exc
            else:
                return self.confirmed(number, result)
            if attempt < CONFIRM_ATTEMPTS - 1 and self.stop.wait(CONFIRM_PAUSE):
                break
        return self.confirm_failed(number, failure, ERROR_DELAY)

    def confirmed(self, number, result):
        self.log.reset("confirm")
        self.log.event(number, "confirmed" if result == "confirmed" else "confirm_not_found")
        return POLL_IDLE

    def confirm_failed(self, number, exc, delay):
        cause = f"{exc.outcome}:{exc.detail}" if exc.detail else exc.outcome
        self.log.change("confirm", number, "confirm_failed", cause)
        return delay


def crash_site(exc):
    """Where an unexpected error was raised: function and line, never its message."""
    frame = traceback.extract_tb(exc.__traceback__)[-1]
    return f"{frame.name}:{frame.lineno}"


def install_signal_handlers(stop):
    for number in (signal.SIGTERM, signal.SIGINT):
        signal.signal(number, lambda *_: stop.set())


def main():
    config, problems = read_config(os.environ)
    stop = threading.Event()
    install_signal_handlers(stop)
    api = None
    if config:
        api = ApiClient(config.api_url, config.device_id, config.secret)
    Service(config, problems, api, find_ports, UsbPrinter, stop, StateLog()).run()
    return 0


if __name__ == "__main__":
    sys.exit(main())

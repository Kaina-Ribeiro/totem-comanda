"""Shared helpers for the receipt-printer tests: loader, sysfs fixtures, fakes."""

import importlib.util
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PROGRAM = Path(__file__).resolve().parent.parent / "receipt-printer.py"


def load_program():
    """Imports receipt-printer.py (its name has a hyphen) as a module."""
    if "receipt_printer" in sys.modules:
        return sys.modules["receipt_printer"]
    spec = importlib.util.spec_from_file_location("receipt_printer", PROGRAM)
    module = importlib.util.module_from_spec(spec)
    sys.modules["receipt_printer"] = module
    try:
        spec.loader.exec_module(module)
    except BaseException:
        del sys.modules["receipt_printer"]
        raise
    return module


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text + "\n")


def make_interface(
    root,
    device="1-1",
    config=1,
    number=0,
    klass="07",
    vendor="0416",
    product="5011",
    bus=1,
    address=5,
    endpoints=(("out", 0x01, "Bulk"), ("in", 0x81, "Bulk")),
):
    """Builds the sysfs entries of one USB interface and of its device."""
    write(root / device / "busnum", str(bus))
    write(root / device / "devnum", str(address))
    write(root / device / "idVendor", vendor)
    write(root / device / "idProduct", product)
    interface = root / f"{device}:{config}.{number}"
    write(interface / "bInterfaceClass", klass)
    write(interface / "bInterfaceNumber", f"{number:02x}")
    for direction, address_byte, kind in endpoints:
        endpoint = interface / f"ep_{address_byte:02X}"
        write(endpoint / "direction", direction)
        write(endpoint / "bEndpointAddress", f"{address_byte:02x}")
        write(endpoint / "type", kind)


class FakePrinter:
    """Same surface as UsbPrinter. `answers` maps a DLE EOT n to the reply."""

    def __init__(self, answers=None, fail_open=None, fail_write=None, part_fail=False):
        self.answers = answers if answers is not None else {1: b"\x16", 2: b"\x12", 4: b"\x12"}
        self.fail_open = fail_open
        self.fail_write = fail_write
        self.part_fail = part_fail
        self.opened = 0
        self.closed = 0
        self.jobs = []
        self.pending = []
        self.asked = []  # the n of every DLE EOT n, in order
        self.pending_at_ask = []  # unread answers at the moment of each ask

    def open(self):
        self.opened += 1
        if self.fail_open:
            raise self.fail_open

    def close(self):
        self.closed += 1

    def write(self, data):
        if len(data) == 3 and data[:2] == b"\x10\x04":
            self.asked.append(data[2])
            self.pending_at_ask.append(len(self.pending))
            self.pending.append(self.answers.get(data[2], b""))
            return
        if self.fail_write:
            if self.part_fail:
                self.jobs.append(data[: len(data) // 2])
            raise self.fail_write
        self.jobs.append(data)

    def read(self, size, timeout_ms):
        return self.pending.pop(0) if self.pending else b""


class FakeApiServer:
    """A localhost HTTP server with scripted answers; records every request."""

    def __init__(self):
        self.requests = []  # (method, path, authorization, body)
        self.accepts = []  # (method, path, accept header)
        self.routes = {}  # (method, path) -> list of (status, body_obj, headers)
        self.tokens_issued = 0
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def handle_any(self):
                length = int(self.headers.get("Content-Length") or 0)
                body = self.rfile.read(length) if length else b""
                outer.requests.append(
                    (self.command, self.path, self.headers.get("Authorization"), body)
                )
                accept = self.headers.get("Accept")
                outer.accepts.append((self.command, self.path, accept))
                scripted = outer.routes.get((self.command, self.path))
                status, payload, headers = outer.next_answer(self.command, self.path, scripted)
                if outer.is_confirm(self.command, self.path) and not accepts_problem(accept):
                    # The real API can only answer this call as application/problem+json
                    # (its 204 has no body), so any other Accept is a 500.
                    status, payload, headers = 500, None, {}
                if isinstance(payload, bytes):
                    data = payload
                else:
                    data = b"" if payload is None else json.dumps(payload).encode()
                self.send_response(status)
                for key, value in headers.items():
                    self.send_header(key, value)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            do_GET = handle_any
            do_POST = handle_any

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(
            target=self.server.serve_forever, kwargs={"poll_interval": 0.01}, daemon=True
        )
        self.thread.start()
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"

    @staticmethod
    def is_confirm(method, path):
        return method == "POST" and path.startswith("/v2/receipts/") and path.endswith("/printed")

    def next_answer(self, method, path, scripted):
        if (method, path) == ("POST", "/v2/devices/auth") and scripted is None:
            self.tokens_issued += 1
            token = {"accessToken": f"tok{self.tokens_issued}", "tokenType": "Bearer"}
            return 200, {**token, "expiresIn": 900}, {}
        if not scripted:
            return 404, None, {}
        answer = scripted[0] if len(scripted) == 1 else scripted.pop(0)
        return answer

    def script(self, method, path, *answers):
        self.routes[(method, path)] = [(a[0], a[1], a[2] if len(a) > 2 else {}) for a in answers]

    def calls(self, method, path):
        return [r for r in self.requests if r[0] == method and r[1] == path]

    def close(self):
        self.server.shutdown()
        self.server.server_close()


def accepts_problem(accept):
    """Whether an Accept header allows application/problem+json."""
    ranges = [part.split(";")[0].strip() for part in (accept or "*/*").split(",")]
    return any(r in ("application/problem+json", "application/*", "*/*") for r in ranges)


PAPER = {
    "orderNumber": "42",
    "rows": [{"align": "CENTER", "large": False, "spans": [{"text": "PEDIDO", "bold": True}]}],
}


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class FakeStop:
    """Stands in for threading.Event: records waits, never really sleeps."""

    def __init__(self, stop_after=None):
        self.waits = []
        self.flag = False
        self.stop_after = stop_after

    def is_set(self):
        return self.flag

    def set(self):
        self.flag = True

    def wait(self, timeout=None):
        self.waits.append(timeout)
        if self.stop_after is not None and len(self.waits) >= self.stop_after:
            self.flag = True
        return self.flag

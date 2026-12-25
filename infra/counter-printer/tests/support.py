"""Shared fakes: a Windows spooler, a clock and a localhost API."""

import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds

    sleep = advance


class FakeSpool:
    """Same surface as WindowsSpool.

    A job stays queued, showing `status`, for `polls` calls to state() (None = for ever) and is
    then gone. `absent` holds the ports whose USB printer is off or unplugged.
    """

    def __init__(self, ports=None):
        self.ports = dict(ports or {"BT58": "USB001"})
        self.absent = set()
        self.queued = {}  # job id -> polls left
        self.status = 0
        self.polls = 0
        self.cancel_removes = True
        self.jobs = []  # (printer, data)
        self.cancelled = []
        self.checked = []  # every port whose USB device was looked for
        self.on_start = lambda printer: None

    def printers(self):
        return list(self.ports)

    def port_of(self, printer):
        if printer not in self.ports:
            from spooler import PRINTER_NOT_FOUND, PrintError

            raise PrintError(PRINTER_NOT_FOUND)
        return self.ports[printer]

    def usb_present(self, port):
        self.checked.append(port)
        return port not in self.absent

    def pending(self, printer):
        return bool(self.queued)

    def start(self, printer, data):
        self.on_start(printer)
        self.jobs.append((printer, data))
        job = len(self.jobs)
        self.queued[job] = self.polls
        return job

    def state(self, printer, job):
        left = self.queued.get(job)
        if left is None and job not in self.queued:
            return None
        if left == 0:
            del self.queued[job]
            return None
        if left is not None:
            self.queued[job] = left - 1
        return self.status

    def cancel(self, printer, job):
        self.cancelled.append(job)
        if self.cancel_removes:
            self.queued.pop(job, None)


class FakeApiServer:
    """A localhost HTTP server with scripted answers; records every request."""

    def __init__(self):
        self.requests = []  # (method, path, headers, body)
        self.routes = {}  # (method, path) -> list of (status, body, headers)
        self.tokens_issued = 0
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def handle_any(self):
                length = int(self.headers.get("Content-Length") or 0)
                body = self.rfile.read(length) if length else b""
                outer.requests.append((self.command, self.path, self.headers, body))
                status, payload, headers = outer.next_answer(self.command, self.path)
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

    def next_answer(self, method, path):
        scripted = self.routes.get((method, path))
        if (method, path) == ("POST", "/v2/devices/auth") and scripted is None:
            self.tokens_issued += 1
            token = {"accessToken": f"tok{self.tokens_issued}", "tokenType": "Bearer"}
            return 200, {**token, "expiresIn": 900}, {}
        if not scripted:
            return 404, None, {}
        return scripted[0] if len(scripted) == 1 else scripted.pop(0)

    def script(self, method, path, *answers):
        self.routes[(method, path)] = [(a[0], a[1], a[2] if len(a) > 2 else {}) for a in answers]

    def calls(self, method, path):
        return [r for r in self.requests if r[0] == method and r[1] == path]

    def authorizations(self, method, path):
        return [r[2].get("Authorization") for r in self.calls(method, path)]

    def close(self):
        self.server.shutdown()
        self.server.server_close()

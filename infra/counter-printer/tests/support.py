"""Shared fakes: a Windows spooler, a clock, the API client and a localhost API."""

import json
import logging
import threading
import time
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
        self.owners = {}  # job id -> printer; a job put in by a test counts for every printer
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
        return [job for job in list(self.queued) if self.owners.get(job, printer) == printer]

    def start(self, printer, data):
        self.on_start(printer)
        self.jobs.append((printer, data))
        job = len(self.jobs)
        self.owners[job] = printer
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


class FakeStop:
    """Stands in for threading.Event: records waits, never really sleeps."""

    def __init__(self):
        self.waits = []

    def is_set(self):
        return False

    def wait(self, timeout=None):
        self.waits.append(timeout)
        return False


class FakeApi:
    """Same surface as ApiClient. A ticket is offered until it is confirmed."""

    def __init__(self, environments):
        self.environment_list = tuple(environments)
        self.waiting = {}  # environment id -> tickets, oldest first
        self.failures = {}  # method name -> exceptions to raise, one per call
        self.environment_calls = 0
        self.next_calls = []
        self.confirm_calls = []
        self.confirm_answer = "confirmed"

    def fail(self, method, *errors):
        self.failures.setdefault(method, []).extend(errors)

    def raise_scripted(self, method):
        if self.failures.get(method):
            raise self.failures[method].pop(0)

    def environments(self):
        self.environment_calls += 1
        self.raise_scripted("environments")
        return self.environment_list

    def next_ticket(self, environment_id):
        self.next_calls.append(environment_id)
        self.raise_scripted("next_ticket")
        return next(iter(self.waiting.get(environment_id, [])), None)

    def confirm(self, ticket_id):
        self.confirm_calls.append(ticket_id)
        self.raise_scripted("confirm")
        for tickets in self.waiting.values():
            tickets[:] = [ticket for ticket in tickets if ticket.id != ticket_id]
        return self.confirm_answer


class LogLines(logging.Handler):
    """Collects the program's log lines for one test."""

    def __init__(self, test):
        super().__init__()
        self.lines = []
        logger = logging.getLogger("comanda_impressao")
        level, propagate = logger.level, logger.propagate
        logger.addHandler(self)
        logger.setLevel(logging.INFO)
        logger.propagate = False

        def restore():
            logger.removeHandler(self)
            logger.setLevel(level)
            logger.propagate = propagate

        test.addCleanup(restore)

    def emit(self, record):
        self.lines.append(record.getMessage())


def windows_failure(code, kind=OSError):
    """An OSError as Windows raises it, with its error code."""
    error = kind("message that must stay out")
    error.winerror = code
    return error


def wait_until(condition, timeout=5):
    deadline = time.monotonic() + timeout
    while not condition():
        if time.monotonic() > deadline:
            return False
        time.sleep(0.005)
    return True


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

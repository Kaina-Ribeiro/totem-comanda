"""Fetches each environment's tickets and prints them, one thread per printer.

A printer's thread asks its environments in turn, so it gets one job at a time and a printer
that is off or slow never delays another. A ticket is confirmed only once it counts as
printed (spooler.send); until then the API keeps offering it.

The log has one line per change: order number, environment id and printer name, never the
device secret, the token or what a ticket says.
"""

import functools
import logging
import queue
import threading
import time
import traceback
from collections import deque
from dataclasses import dataclass, replace

import escpos
import spooler
from api_client import ApiError, AuthRefused, NotFound
from settings import LOGGER, log_line

POLL_SECONDS = 3
TICK_SECONDS = 3
RELOAD_SECONDS = 30
FAILED_JOB_WAIT_SECONDS = 10
API_RETRY_SECONDS = 5
AUTH_RETRY_SECONDS = 60
ERROR_WAIT_SECONDS = 5
CONFIRM_ATTEMPTS = 3
CONFIRM_PAUSE_SECONDS = 1
CLOSE_TIMEOUT_SECONDS = 25  # a job's 15 s, the 5 s to cancel it and a few for the confirm
REMEMBERED_TICKETS = 200

CONNECTING = "Conectando"
CONNECTED = "Conectado"
OFFLINE = "Sem conexão"
REFUSED = "Credenciais recusadas"
DISABLED = "Aparelho desativado"

READY = "Pronta"
CHOOSE_PRINTER = "Escolha a impressora"
PRINTER_MISSING = "Impressora não encontrada"
PRINTING_OFF = "Impressão desligada no painel"
STUCK_QUEUE = "há uma impressão parada na fila do Windows"
LEFTOVER_DROPPED = "havia uma impressão parada na fila; tentando de novo"
FAILURES = {
    spooler.PRINTER_NOT_FOUND: "impressora não encontrada",
    spooler.PRINTER_OFF: "impressora desligada ou desconectada",
    spooler.JOB_WAITING: LEFTOVER_DROPPED,
    spooler.JOB_STUCK: STUCK_QUEUE,
    spooler.JOB_ERROR: "o Windows recusou a impressão",
    spooler.JOB_TIMEOUT: "a impressora não respondeu",
    spooler.SPOOLER_ERROR: "falha no serviço de impressão do Windows",
}
PAPER_WIDTHS = {32: "56 mm", 48: "80 mm"}


class EventLog:
    def __init__(self):
        self.logger = logging.getLogger(LOGGER)
        self.last = {}

    def event(self, name, level=logging.INFO, **fields):
        self.logger.log(level, log_line(name, **fields))

    def change(self, channel, name, level=logging.INFO, **fields):
        """Logs only when this channel's state differs from the one logged last."""
        state = (name, fields)
        if self.last.get(channel) != state:
            self.last[channel] = state
            self.event(name, level, **fields)

    def forget(self, channel):
        self.last.pop(channel, None)


def crash_fields(exc):
    """What broke and where, never the message: it could quote a setting or a ticket."""
    site = traceback.extract_tb(exc.__traceback__)[-1]
    return {
        "outcome": "failure",
        "reason": type(exc).__name__,
        "at": f"{site.name}:{site.lineno}",
        "winerror": spooler.windows_code(exc),
    }


class Status:
    """What the window says about the API and about each printer's last job."""

    def __init__(self, log):
        self.log = log
        self.connection = CONNECTING
        self.failures = {}  # printer -> why its last job failed

    def api_ok(self, environment=""):
        self.connection = CONNECTED
        self.log.change(("api", environment), "api", outcome="ok", environment=environment)

    def api_failed(self, exc, environment="", **context):
        """Records why the API cannot be used; returns the seconds to wait before trying again.

        Each environment is its own log channel, so one that keeps failing does not take
        turns in the log with one that works."""
        refused = isinstance(exc, AuthRefused)
        if exc.outcome == "device_disabled":
            self.connection = DISABLED
        else:
            self.connection = REFUSED if refused else OFFLINE
        self.log.change(
            ("api", environment),
            "api",
            logging.ERROR,
            outcome="failure",
            environment=environment,
            **context,
            reason=exc.outcome,
            detail=exc.detail,
        )
        return AUTH_RETRY_SECONDS if refused else API_RETRY_SECONDS

    def environment_gone(self, environment):
        self.log.change(
            ("api", environment),
            "environment",
            logging.WARNING,
            outcome="gone",
            environment=environment,
        )

    def recovered(self, printer):
        self.failures.pop(printer, None)
        self.log.forget(("print", printer))

    def print_failed(self, printer, failure, **context):
        self.failures[printer] = failure.reason
        self.log.change(
            ("print", printer),
            "print",
            logging.ERROR,
            outcome="failure",
            printer=printer,
            **context,
            reason=failure.reason,
            detail=failure.detail,
        )


@dataclass(frozen=True)
class Row:
    environment_id: str
    name: str
    width: str
    printer: str
    state: str


@dataclass(frozen=True)
class Snapshot:
    connection: str
    printers: tuple
    rows: tuple


class PrinterDown(Exception):
    """The printer took no ticket, so every environment on it has to wait."""


class PrinterWorker:
    """One printer's loop. Only this thread sends jobs to the printer."""

    def __init__(self, service, printer):
        self.service = service
        self.printer = printer
        self.status = service.status
        self.log = service.log
        self.test_requests = queue.SimpleQueue()
        self.wake = threading.Event()
        self.queue_failed = False  # the last look at the queue reported a failure

    def request_test(self, environment):
        self.test_requests.put(environment)
        self.wake.set()

    def run(self):
        while not self.service.stop.is_set():
            self.wake.clear()
            self.wake.wait(self.service.guarded(("worker", self.printer), self.step))

    def step(self):
        """One pass over the environments of this printer. Returns the seconds to wait."""
        queue_clear = self.clear_leftovers()
        self.print_test_pages()
        if not queue_clear:
            return FAILED_JOB_WAIT_SECONDS
        wait = POLL_SECONDS
        for environment in self.service.environments_to_print(self.printer):
            if self.service.stop.is_set():
                break
            try:
                wait = max(wait, self.serve(environment))
            except PrinterDown:
                return max(wait, FAILED_JOB_WAIT_SECONDS)
        return wait

    def clear_leftovers(self):
        """A job left queued here would print by itself later, also when nothing is sent to
        this printer any more. False when there was one, or the queue cannot be read."""
        try:
            spooler.clear_leftovers(self.service.spool, self.printer)
        except spooler.PrintError as failure:
            self.status.print_failed(self.printer, failure)
            self.queue_failed = True
            return False
        if self.queue_failed:
            self.queue_failed = False
            self.status.recovered(self.printer)
        return True

    def print_test_pages(self):
        while not self.test_requests.empty():
            environment = self.test_requests.get()
            page = escpos.test_page(environment.name, environment.paper_columns)
            if self.send(page, environment=environment.id):
                self.log.event(
                    "test_page",
                    outcome="printed",
                    printer=self.printer,
                    environment=environment.id,
                )

    def serve(self, environment):
        """One ticket of one environment, from next to confirm. Returns the seconds to wait."""
        # After a change of printer, the old printer's thread may still be on this environment,
        # and two threads would print the same ticket.
        lock = self.service.environment_lock(environment.id)
        if not lock.acquire(blocking=False):
            return POLL_SECONDS
        try:
            if self.service.settings.printers.get(environment.id) != self.printer:
                return POLL_SECONDS
            return self.deliver(environment)
        finally:
            lock.release()

    def deliver(self, environment):
        try:
            ticket = self.service.api.next_ticket(environment.id)
        except NotFound:
            self.status.environment_gone(environment.id)
            self.service.reload_environments()
            return POLL_SECONDS
        except ApiError as exc:
            return self.status.api_failed(exc, environment.id, step="next")
        if ticket is None:
            self.status.api_ok(environment.id)
            return POLL_SECONDS
        already_printed = ticket.id in self.service.printed
        if not already_printed and not self.print_ticket(environment, ticket):
            self.status.api_ok(environment.id)
            raise PrinterDown
        return self.confirm(environment, ticket)

    def print_ticket(self, environment, ticket):
        data = escpos.ticket(ticket.title, ticket.text)
        if not self.send(data, environment=environment.id, order=ticket.order_number):
            return False
        self.service.printed.append(ticket.id)
        self.log.event(
            "ticket",
            outcome="printed",
            order=ticket.order_number,
            environment=environment.id,
            printer=self.printer,
        )
        return True

    def send(self, data, **context):
        try:
            spooler.send(self.service.spool, self.printer, data)
        except spooler.PrintError as failure:
            self.status.print_failed(self.printer, failure, **context)
            # The job is still queued: the pass that finds it gone must clear the error.
            self.queue_failed |= failure.reason == spooler.JOB_STUCK
            return False
        self.status.recovered(self.printer)
        return True

    def confirm(self, environment, ticket):
        """Confirms a printed ticket, 3 tries; a refusal is not worth retrying at once."""
        for attempt in range(CONFIRM_ATTEMPTS):
            if attempt and self.service.stop.wait(CONFIRM_PAUSE_SECONDS):
                break
            try:
                result = self.service.api.confirm(ticket.id)
            except AuthRefused as exc:
                failure = exc
                break
            except ApiError as exc:
                failure = exc
            else:
                self.status.api_ok(environment.id)
                self.log.event(
                    "ticket",
                    outcome="confirmed" if result == "confirmed" else "confirm_not_found",
                    order=ticket.order_number,
                    environment=environment.id,
                )
                return POLL_SECONDS
        return self.status.api_failed(
            failure, environment.id, step="confirm", order=ticket.order_number
        )


class Service:
    """Keeps the environments and printers up to date and runs a worker for each chosen printer."""

    def __init__(self, api, spool, settings, save_settings, clock=time.monotonic, stop=None):
        self.api = api
        self.spool = spool
        self.settings = settings  # replaced whole on a change, so threads can read it freely
        self.save_settings = save_settings
        self.clock = clock
        self.stop = stop or threading.Event()
        self.log = EventLog()
        self.status = Status(self.log)
        self.environments = ()
        self.printers = ()
        # Printed but perhaps not confirmed: offered again, they are only confirmed.
        self.printed = deque(maxlen=REMEMBERED_TICKETS)
        self.workers = {}
        self.workers_lock = threading.Lock()
        self.environment_locks = {}
        self.printer_threads = []
        self.running = False
        self.reload_at = 0

    def start(self):
        self.running = True
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        # Beside the loop: an unused printer that is slow or never answers (an unreachable shared
        # printer) must not hold back the mapped ones.
        sweep = ("restart", self.clear_unmapped_queues)
        threading.Thread(target=self.guarded, args=sweep, daemon=True).start()
        while not self.stop.is_set():
            self.stop.wait(self.guarded("service", self.tick))

    def clear_unmapped_queues(self):
        """Once at start: a job left by the last run may sit on a printer that nothing is mapped
        to any more, which gets no thread to clear it."""
        for printer in self.spool.printers():
            # A printer with a thread of its own is left to it: the sweep must not delete the job
            # that thread is sending. Both checks are made at this printer's turn, and the second
            # after the listing, for one mapped while its queue was being read.
            if printer in self.settings.printers.values():
                continue
            has_thread = functools.partial(self.workers.__contains__, printer)
            try:
                spooler.clear_leftovers(self.spool, printer, taken_over=has_thread)
            except spooler.PrintError as failure:
                self.log.event(
                    "print",
                    logging.ERROR,
                    outcome="failure",
                    printer=printer,
                    reason=failure.reason,
                    detail=failure.detail,
                )

    def close(self):
        """Stops the loops, waiting a while for a job in flight to be followed and confirmed."""
        self.stop.set()
        with self.workers_lock:
            for worker in self.workers.values():
                worker.wake.set()
            threads = list(self.printer_threads)
        deadline = time.monotonic() + CLOSE_TIMEOUT_SECONDS
        for thread in threads:
            thread.join(max(0, deadline - time.monotonic()))

    def guarded(self, channel, step):
        """A loop must outlive any one bad step. Returns the seconds the step asks to wait."""
        try:
            wait = step()
        except Exception as exc:
            self.log.change(channel, "program", logging.ERROR, **crash_fields(exc))
            return ERROR_WAIT_SECONDS
        self.log.forget(channel)
        return wait

    def tick(self):
        self.load_printers()
        if self.clock() >= self.reload_at:
            self.load_environments()
        for printer in set(self.settings.printers.values()):
            if printer:
                self.worker(printer)
        return TICK_SECONDS

    def load_printers(self):
        try:
            self.printers = tuple(self.spool.printers())
        except OSError as exc:
            self.log.change(
                "printers",
                "printers",
                logging.ERROR,
                outcome="failure",
                reason=type(exc).__name__,
                winerror=spooler.windows_code(exc),
            )
        else:
            self.log.forget("printers")

    def load_environments(self):
        try:
            environments = self.api.environments()
        except ApiError as exc:
            self.reload_at = self.clock() + self.status.api_failed(exc, step="environments")
            return
        self.status.api_ok()
        self.reload_at = self.clock() + RELOAD_SECONDS
        self.environments = environments
        self.log.change(
            "environments",
            "environments",
            outcome="loaded",
            ids=",".join(e.id for e in environments),
            printing=",".join(e.id for e in environments if e.print_tickets),
        )

    def reload_environments(self):
        self.reload_at = 0

    def environments_to_print(self, printer):
        chosen = self.settings.printers
        return [e for e in self.environments if e.print_tickets and chosen.get(e.id) == printer]

    def environment_lock(self, environment_id):
        return self.environment_locks.setdefault(environment_id, threading.Lock())

    def worker(self, printer):
        with self.workers_lock:
            worker = self.workers.get(printer)
            if worker is None:
                worker = self.workers[printer] = PrinterWorker(self, printer)
                if self.running:
                    thread = threading.Thread(target=worker.run, daemon=True)
                    thread.start()
                    self.printer_threads.append(thread)
            return worker

    def choose_printer(self, environment_id, printer):
        printers = {**self.settings.printers, environment_id: printer}
        self.settings = replace(self.settings, printers=printers)
        self.save_settings(self.settings)
        self.log.event("printer_chosen", environment=environment_id, printer=printer)
        self.worker(printer)

    def request_test(self, environment_id):
        printer = self.settings.printers.get(environment_id)
        for environment in self.environments:
            if printer and environment.id == environment_id:
                self.worker(printer).request_test(environment)

    def snapshot(self):
        """What the window shows right now."""
        rows = tuple(self.row(environment) for environment in self.environments)
        return Snapshot(self.status.connection, self.printers, rows)

    def row(self, environment):
        printer = self.settings.printers.get(environment.id, "")
        columns = environment.paper_columns
        width = PAPER_WIDTHS.get(columns, f"{columns} col")
        state = self.state_of(environment, printer)
        return Row(environment.id, environment.name, width, printer, state)

    def state_of(self, environment, printer):
        if not printer:
            return CHOOSE_PRINTER
        if printer not in self.printers:
            return PRINTER_MISSING
        failure = self.status.failures.get(printer)
        if failure:
            return f"Erro: {FAILURES[failure]}"
        return READY if environment.print_tickets else PRINTING_OFF

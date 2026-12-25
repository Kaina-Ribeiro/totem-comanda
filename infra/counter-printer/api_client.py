"""The calls the program makes on the Core API, with the device's token kept fresh.

Copied and trimmed from infra/kiosk/receipt-printer.py: the two programs ship apart.
"""

import json
import threading
import time
from dataclasses import dataclass
from http.client import HTTPException
from urllib import error, parse, request

HTTP_TIMEOUT = 10
MAX_BODY_BYTES = 262144
RENEW_AFTER_SECONDS = 600
AUTH_PATH = "/v2/devices/auth"
# The confirm call has only problem+json (its 204 has no body), so an Accept without it is
# answered 500 by the real API.
ACCEPT = "application/json, application/problem+json"
USER_AGENT = "comanda-ticket-printer"


class ApiError(Exception):
    """A call to the API failed. `outcome` is the word that goes in the log, never a message."""

    def __init__(self, outcome, detail=""):
        super().__init__(outcome)
        self.outcome = outcome
        self.detail = detail


class AuthRefused(ApiError):
    """The API refused the device's credentials (wrong, or the device is disabled)."""


class NotFound(ApiError):
    """What was asked about does not exist any more."""


@dataclass(frozen=True)
class Environment:
    id: str
    name: str
    paper_columns: int
    print_tickets: bool


@dataclass(frozen=True)
class Ticket:
    id: str
    order_number: str
    title: str
    text: str


def fields(value, **kinds):
    """The named fields of a JSON object, each of the type the contract gives it."""
    if not isinstance(value, dict) or any(
        not isinstance(value.get(name), kind) for name, kind in kinds.items()
    ):
        raise ApiError("bad_response")
    return [value[name] for name in kinds]


def parse_environment(value):
    return Environment(*fields(value, id=str, name=str, paperColumns=int, printTickets=bool))


def parse_ticket(value):
    return Ticket(*fields(value, id=str, orderNumber=str, title=str, text=str))


class NoRedirect(request.HTTPRedirectHandler):
    """Never follows a redirect, so the token and the secret cannot go to another host."""

    def redirect_request(self, *args, **kwargs):
        return None


def unexpected(status):
    if 300 <= status < 400:
        return ApiError("redirect_refused")
    return ApiError(f"http_{status}")


def decoded(body):
    try:
        return json.loads(body)
    except ValueError:
        raise ApiError("bad_response") from None


class ApiClient:
    """Shared by every printer's thread; the lock keeps them to one sign-in at a time."""

    def __init__(self, base_url, device_id, secret, clock=time.monotonic, timeout=HTTP_TIMEOUT):
        self.base_url = base_url.rstrip("/")
        self.device_id = device_id
        self.clock = clock
        self.timeout = timeout
        self.opener = request.build_opener(NoRedirect)
        self._secret = secret
        self._token = None
        self._renew_at = 0.0
        self._token_lock = threading.Lock()

    def environments(self):
        status, body = self.authed("GET", "/v2/kitchen/environments")
        if status != 200:
            raise unexpected(status)
        values = decoded(body)
        if not isinstance(values, list):
            raise ApiError("bad_response")
        return tuple(parse_environment(value) for value in values)

    def next_ticket(self, environment_id):
        """The oldest waiting Ticket of the environment, or None when nothing waits."""
        query = parse.urlencode({"environmentId": environment_id})
        status, body = self.authed("GET", f"/v2/kitchen/tickets/next?{query}")
        if status == 204:
            return None
        if status == 404:
            raise NotFound("environment_gone")
        if status != 200:
            raise unexpected(status)
        return parse_ticket(decoded(body))

    def confirm(self, ticket_id):
        """Marks a ticket printed: "confirmed", or "not_found" when the API does not know it."""
        path = f"/v2/kitchen/tickets/{parse.quote(ticket_id, safe='')}/printed"
        status, _ = self.authed("POST", path)
        if status in (200, 204):
            return "confirmed"
        if status == 404:
            return "not_found"
        raise unexpected(status)

    def authed(self, method, path):
        """A call with the token. A 401 on a cached token means it expired or was revoked:
        sign in again and retry once. A 401 on a token just issued is a refusal."""
        for _ in range(2):
            token, just_issued = self.current_token()
            status, body = self.send(method, path, token=token)
            if status == 403:
                raise AuthRefused("device_disabled")
            if status != 401:
                return status, body
            self.forget_token(token)
            if just_issued:
                break
        raise AuthRefused("unauthorized")

    def current_token(self):
        with self._token_lock:
            if self._token is not None and self.clock() < self._renew_at:
                return self._token, False
            self.sign_in()
            return self._token, True

    def forget_token(self, token):
        with self._token_lock:
            if self._token == token:
                self._token = None

    def sign_in(self):
        credentials = {"deviceId": self.device_id, "deviceSecret": self._secret}
        status, body = self.send("POST", AUTH_PATH, payload=credentials)
        if status == 401:
            raise AuthRefused("invalid_credentials")
        if status == 403:
            raise AuthRefused("device_disabled")
        if status != 200:
            raise unexpected(status)
        token, expires = fields(decoded(body), accessToken=str, expiresIn=int)
        if expires <= 0:
            raise ApiError("bad_response")
        self._token = token
        self._renew_at = self.clock() + min(RENEW_AFTER_SECONDS, expires * 2 / 3)

    def send(self, method, path, token=None, payload=None):
        headers = {"Accept": ACCEPT, "User-Agent": USER_AGENT}
        data = b"" if method == "POST" else None
        if payload is not None:
            data = json.dumps(payload).encode()
            headers["Content-Type"] = "application/json"
        if token is not None:
            headers["Authorization"] = f"Bearer {token}"
        try:
            req = request.Request(self.base_url + path, data=data, headers=headers, method=method)
            status, body = self.exchange(req)
        except (OSError, HTTPException, ValueError) as exc:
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

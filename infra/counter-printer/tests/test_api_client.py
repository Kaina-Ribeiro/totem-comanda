import unittest

import api_client

from .support import Clock, FakeApiServer

SECRET = "not-a-real-secret"
ENVIRONMENTS = ("GET", "/v2/kitchen/environments")
NEXT = ("GET", "/v2/kitchen/tickets/next?environmentId=BAR")
PRINTED = ("POST", "/v2/kitchen/tickets/t-1/printed")
AUTH = ("POST", "/v2/devices/auth")

BAR = {"id": "BAR", "name": "Bar", "paperColumns": 32, "printTickets": True, "isDefault": False}
TICKET = {
    "id": "t-1",
    "orderNumber": "20261225-0042",
    "environmentId": "BAR",
    "paperColumns": 32,
    "title": "PEDIDO 42",
    "text": "BAR",
}


class ApiClientTest(unittest.TestCase):
    def setUp(self):
        self.server = FakeApiServer()
        self.addCleanup(self.server.close)
        self.clock = Clock()

    def client(self, url=None):
        return api_client.ApiClient(
            url or self.server.url, "KITCHEN-TEST", SECRET, clock=self.clock, timeout=5
        )

    def test_signs_in_with_the_device_credentials_and_sends_the_bearer(self):
        self.server.script(*NEXT, (204, None))
        self.client().next_ticket("BAR")
        (login,) = self.server.calls(*AUTH)
        self.assertIn(b'"deviceId": "KITCHEN-TEST"', login[3])
        self.assertIn(SECRET.encode(), login[3])
        self.assertEqual(self.server.authorizations(*NEXT), ["Bearer tok1"])

    def test_the_token_is_reused_then_renewed_before_it_expires(self):
        self.server.script(*NEXT, (204, None))
        client = self.client()
        client.next_ticket("BAR")
        self.clock.advance(590)
        client.next_ticket("BAR")
        self.assertEqual(self.server.tokens_issued, 1)
        self.clock.advance(15)
        client.next_ticket("BAR")
        self.assertEqual(self.server.authorizations(*NEXT)[-1], "Bearer tok2")

    def test_a_401_signs_in_once_more_and_retries(self):
        self.server.script(*NEXT, (204, None), (401, None), (204, None))
        client = self.client()
        client.next_ticket("BAR")
        self.assertIsNone(client.next_ticket("BAR"))
        self.assertEqual(
            self.server.authorizations(*NEXT), ["Bearer tok1", "Bearer tok1", "Bearer tok2"]
        )

    def test_a_401_that_stays_is_a_refusal_with_one_new_sign_in(self):
        self.server.script(*NEXT, (204, None), (401, None))
        client = self.client()
        client.next_ticket("BAR")
        with self.assertRaises(api_client.AuthRefused) as ctx:
            client.next_ticket("BAR")
        self.assertEqual(ctx.exception.outcome, "unauthorized")
        self.assertEqual(self.server.tokens_issued, 2)

    def test_a_401_on_a_token_just_issued_does_not_sign_in_again(self):
        self.server.script(*NEXT, (401, None))
        with self.assertRaises(api_client.AuthRefused):
            self.client().next_ticket("BAR")
        self.assertEqual(self.server.tokens_issued, 1)

    def test_wrong_credentials_and_a_disabled_device_are_named(self):
        for answer, outcome in (
            ((401, None), "invalid_credentials"),
            ((403, {"code": "DEVICE_DISABLED"}), "device_disabled"),
        ):
            with self.subTest(outcome=outcome):
                self.server.script(*AUTH, answer)
                with self.assertRaises(api_client.AuthRefused) as ctx:
                    self.client().environments()
                self.assertEqual(ctx.exception.outcome, outcome)

    def test_a_device_disabled_after_sign_in_is_named_too(self):
        self.server.script(*ENVIRONMENTS, (403, {"code": "DEVICE_DISABLED"}))
        with self.assertRaises(api_client.AuthRefused) as ctx:
            self.client().environments()
        self.assertEqual(ctx.exception.outcome, "device_disabled")

    def test_the_environments(self):
        self.server.script(*ENVIRONMENTS, (200, [BAR]))
        self.assertEqual(
            self.client().environments(), (api_client.Environment("BAR", "Bar", 32, True),)
        )

    def test_the_next_ticket(self):
        self.server.script(*NEXT, (200, TICKET))
        self.assertEqual(
            self.client().next_ticket("BAR"),
            api_client.Ticket("t-1", "20261225-0042", "PEDIDO 42", "BAR"),
        )

    def test_204_means_no_ticket_waits(self):
        self.server.script(*NEXT, (204, None))
        self.assertIsNone(self.client().next_ticket("BAR"))

    def test_404_on_next_means_the_environment_is_gone(self):
        with self.assertRaises(api_client.NotFound):
            self.client().next_ticket("BAR")

    def test_ids_are_escaped_in_the_address(self):
        self.server.script("GET", "/v2/kitchen/tickets/next?environmentId=A%26B%2F1", (204, None))
        self.assertIsNone(self.client().next_ticket("A&B/1"))

    def test_confirm(self):
        self.server.script(*PRINTED, (204, None))
        self.assertEqual(self.client().confirm("t-1"), "confirmed")

    def test_confirm_of_a_ticket_that_is_gone(self):
        self.server.script(*PRINTED, (404, None))
        self.assertEqual(self.client().confirm("t-1"), "not_found")

    def test_a_server_error_is_named_by_its_status(self):
        self.server.script(*PRINTED, (503, None))
        with self.assertRaises(api_client.ApiError) as ctx:
            self.client().confirm("t-1")
        self.assertEqual(ctx.exception.outcome, "http_503")

    def test_an_answer_that_does_not_fit_the_contract_is_a_bad_response(self):
        cases = (
            (NEXT, lambda c: c.next_ticket("BAR"), b"<html>"),
            (NEXT, lambda c: c.next_ticket("BAR"), {**TICKET, "text": None}),
            (NEXT, lambda c: c.next_ticket("BAR"), "text"),
            (ENVIRONMENTS, lambda c: c.environments(), {"items": []}),
            (ENVIRONMENTS, lambda c: c.environments(), [{**BAR, "paperColumns": "32"}]),
            (ENVIRONMENTS, lambda c: c.environments(), [{**BAR, "printTickets": "yes"}]),
        )
        for route, call, body in cases:
            with self.subTest(body=body):
                self.server.script(*route, (200, body))
                with self.assertRaises(api_client.ApiError) as ctx:
                    call(self.client())
                self.assertEqual(ctx.exception.outcome, "bad_response")

    def test_a_body_over_the_size_limit_is_a_bad_response(self):
        self.server.script(*NEXT, (200, b" " * (api_client.MAX_BODY_BYTES + 1)))
        with self.assertRaises(api_client.ApiError) as ctx:
            self.client().next_ticket("BAR")
        self.assertEqual(ctx.exception.outcome, "bad_response")

    def test_every_call_accepts_json_and_problem_json(self):
        self.server.script(*ENVIRONMENTS, (200, [BAR]))
        self.server.script(*NEXT, (204, None))
        self.server.script(*PRINTED, (204, None))
        client = self.client()
        client.environments()
        client.next_ticket("BAR")
        client.confirm("t-1")
        accepted = {(method, path): headers.get("Accept")
                    for method, path, headers, _ in self.server.requests}
        self.assertEqual(
            accepted,
            dict.fromkeys(
                (AUTH, ENVIRONMENTS, NEXT, PRINTED), "application/json, application/problem+json"
            ),
        )

    def test_redirects_are_not_followed_so_nothing_reaches_another_host(self):
        other = FakeApiServer()
        self.addCleanup(other.close)
        for route in (AUTH, ENVIRONMENTS):
            with self.subTest(route=route):
                self.server.routes = {}
                self.server.script(*route, (307, None, {"Location": other.url + route[1]}))
                with self.assertRaises(api_client.ApiError) as ctx:
                    self.client().environments()
                self.assertEqual(ctx.exception.outcome, "redirect_refused")
                self.assertEqual(other.requests, [])

    def test_an_unreachable_api_names_the_exception_class(self):
        port = self.server.server.server_address[1]
        self.server.close()
        with self.assertRaises(api_client.ApiError) as ctx:
            self.client(f"http://127.0.0.1:{port}").environments()
        self.assertEqual(ctx.exception.outcome, "unreachable")
        self.assertEqual(ctx.exception.detail, "ConnectionRefusedError")

    def test_errors_never_carry_the_secret_or_the_token(self):
        for status in (500, 401, 302):
            self.server.script(*NEXT, (status, None))
            with self.subTest(status=status):
                client = self.client()
                with self.assertRaises(api_client.ApiError) as ctx:
                    client.next_ticket("BAR")
                text = f"{ctx.exception!s} {ctx.exception!r} {ctx.exception.detail} {client!r}"
                self.assertNotIn(SECRET, text)
                self.assertNotIn("tok", text)


if __name__ == "__main__":
    unittest.main()

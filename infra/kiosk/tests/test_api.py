import socket
import unittest

from .support import PAPER, Clock, FakeApiServer, load_program

program = load_program()

SECRET = "not-a-real-secret"
NEXT = ("GET", "/v2/receipts/next")


class ApiClientTest(unittest.TestCase):
    def setUp(self):
        self.server = FakeApiServer()
        self.addCleanup(self.server.close)
        self.clock = Clock()

    def client(self, url=None, timeout=5):
        return program.ApiClient(
            url or self.server.url, "KIOSK-TEST", SECRET, clock=self.clock, timeout=timeout
        )

    def test_signs_in_with_the_device_credentials_and_sends_the_bearer(self):
        self.server.script(*NEXT, (204, None))
        self.client().next_receipt()
        (login,) = self.server.calls("POST", "/v2/devices/auth")
        self.assertIn(b'"deviceId": "KIOSK-TEST"', login[3])
        self.assertIn(SECRET.encode(), login[3])
        (call,) = self.server.calls(*NEXT)
        self.assertEqual(call[2], "Bearer tok1")

    def test_the_token_is_reused(self):
        self.server.script(*NEXT, (204, None))
        client = self.client()
        for _ in range(3):
            client.next_receipt()
        self.assertEqual(self.server.tokens_issued, 1)

    def test_the_token_is_renewed_at_about_600_seconds_not_900(self):
        self.server.script(*NEXT, (204, None))
        client = self.client()
        client.next_receipt()
        self.clock.advance(590)
        client.next_receipt()
        self.assertEqual(self.server.tokens_issued, 1)
        self.clock.advance(15)
        client.next_receipt()
        self.assertEqual(self.server.tokens_issued, 2)
        self.assertEqual(self.server.calls(*NEXT)[-1][2], "Bearer tok2")

    def test_a_401_signs_in_again_and_retries_once(self):
        self.server.script(*NEXT, (401, None), (204, None))
        self.assertIsNone(self.client().next_receipt())
        self.assertEqual(self.server.tokens_issued, 2)
        self.assertEqual([c[2] for c in self.server.calls(*NEXT)], ["Bearer tok1", "Bearer tok2"])

    def test_two_401_in_a_row_is_an_error_not_a_loop(self):
        self.server.script(*NEXT, (401, None))
        with self.assertRaises(program.ApiError) as ctx:
            self.client().next_receipt()
        self.assertEqual(ctx.exception.outcome, "unauthorized")
        self.assertEqual(len(self.server.calls(*NEXT)), 2)

    def test_204_means_nothing_waits(self):
        self.server.script(*NEXT, (204, None))
        self.assertIsNone(self.client().next_receipt())

    def test_200_is_a_paper(self):
        self.server.script(*NEXT, (200, PAPER))
        paper = self.client().next_receipt()
        self.assertEqual(paper.number, "42")
        self.assertEqual(paper.rows[0].spans[0].text, "PEDIDO")

    def test_a_malformed_paper_is_a_paper_error(self):
        self.server.script(*NEXT, (200, {"orderNumber": "42"}))
        with self.assertRaises(program.PaperError):
            self.client().next_receipt()

    def test_a_non_json_body_is_a_bad_response(self):
        self.server.script(*NEXT, (200, "just text"))  # a JSON string, not an object
        with self.assertRaises(program.PaperError):
            self.client().next_receipt()

    def test_confirm_204(self):
        self.server.script("POST", "/v2/receipts/42/printed", (204, None))
        self.assertEqual(self.client().confirm("42"), "confirmed")

    def test_confirm_404_is_reported_not_raised(self):
        self.server.script("POST", "/v2/receipts/42/printed", (404, None))
        self.assertEqual(self.client().confirm("42"), "not_found")

    def test_confirm_server_error_raises(self):
        self.server.script("POST", "/v2/receipts/42/printed", (500, None))
        with self.assertRaises(program.ApiError) as ctx:
            self.client().confirm("42")
        self.assertEqual(ctx.exception.outcome, "http_500")

    def test_an_address_with_a_trailing_slash_works(self):
        self.server.script(*NEXT, (204, None))
        self.assertIsNone(self.client(self.server.url + "/").next_receipt())

    def test_wrong_credentials_are_refused_with_a_name(self):
        self.server.script("POST", "/v2/devices/auth", (401, None))
        with self.assertRaises(program.AuthRefused) as ctx:
            self.client().next_receipt()
        self.assertEqual(ctx.exception.outcome, "invalid_credentials")

    def test_a_disabled_device_is_refused_with_a_name(self):
        self.server.script("POST", "/v2/devices/auth", (403, {"code": "DEVICE_DISABLED"}))
        with self.assertRaises(program.AuthRefused) as ctx:
            self.client().next_receipt()
        self.assertEqual(ctx.exception.outcome, "device_disabled")

    def test_a_refused_port_is_unreachable(self):
        port = self.server.server.server_address[1]
        self.server.close()
        with self.assertRaises(program.ApiError) as ctx:
            self.client(f"http://127.0.0.1:{port}").next_receipt()
        self.assertEqual(ctx.exception.outcome, "unreachable")

    def test_a_server_that_never_answers_times_out(self):
        silent = socket.socket()
        self.addCleanup(silent.close)
        silent.bind(("127.0.0.1", 0))
        silent.listen(1)
        with self.assertRaises(program.ApiError) as ctx:
            self.client(f"http://127.0.0.1:{silent.getsockname()[1]}", timeout=0.3).next_receipt()
        self.assertEqual(ctx.exception.outcome, "unreachable")

    def test_a_redirect_is_not_followed_and_the_token_goes_nowhere_else(self):
        other = FakeApiServer()
        self.addCleanup(other.close)
        other.script(*NEXT, (200, PAPER))
        self.server.script(*NEXT, (302, None, {"Location": other.url + "/v2/receipts/next"}))
        with self.assertRaises(program.ApiError) as ctx:
            self.client().next_receipt()
        self.assertEqual(ctx.exception.outcome, "redirect_refused")
        self.assertEqual(other.requests, [])

    def test_a_redirect_on_sign_in_does_not_send_the_secret_elsewhere(self):
        other = FakeApiServer()
        self.addCleanup(other.close)
        self.server.script(
            "POST", "/v2/devices/auth", (307, None, {"Location": other.url + "/v2/devices/auth"})
        )
        with self.assertRaises(program.ApiError):
            self.client().next_receipt()
        self.assertEqual(other.requests, [])

    def test_errors_never_carry_the_secret_or_the_token(self):
        for status in (500, 401, 302):
            self.server.script(*NEXT, (status, None))
            with self.subTest(status=status):
                with self.assertRaises(program.ApiError) as ctx:
                    self.client().next_receipt()
                text = f"{ctx.exception!s} {ctx.exception!r}"
                self.assertNotIn(SECRET, text)
                self.assertNotIn("tok", text)

    def test_the_client_does_not_expose_the_secret_in_its_repr(self):
        self.assertNotIn(SECRET, repr(self.client()))


if __name__ == "__main__":
    unittest.main()

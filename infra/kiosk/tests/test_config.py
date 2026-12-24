import unittest

from .support import load_program

program = load_program()

FULL = {
    "COMANDA_PRINT_API_URL": "http://192.0.2.10:8080",
    "COMANDA_PRINT_DEVICE_ID": "KIOSK-TEST",
    "COMANDA_PRINT_DEVICE_SECRET": "not-a-real-secret",
}


class ConfigTest(unittest.TestCase):
    def test_defaults(self):
        config, problems = program.read_config(FULL)
        self.assertEqual(problems, [])
        self.assertEqual(config.api_url, "http://192.0.2.10:8080")
        self.assertEqual(config.device_id, "KIOSK-TEST")
        self.assertEqual(config.secret, "not-a-real-secret")
        self.assertEqual((config.code_page, config.codec, config.feed_lines), (2, "cp850", 4))
        self.assertIsNone(config.usb_id)

    def test_optional_settings(self):
        env = {
            **FULL,
            "COMANDA_PRINT_CODE_PAGE": "16",
            "COMANDA_PRINT_CODEC": "cp1252",
            "COMANDA_PRINT_FEED_LINES": "6",
            "COMANDA_PRINT_USB_ID": "0416:5011",
        }
        config, problems = program.read_config(env)
        self.assertEqual(problems, [])
        self.assertEqual((config.code_page, config.codec, config.feed_lines), (16, "cp1252", 6))
        self.assertEqual(config.usb_id, "0416:5011")

    def test_the_empty_template_is_incomplete_and_names_every_missing_key(self):
        env = {k: "" for k in FULL}
        config, problems = program.read_config(env)
        self.assertIsNone(config)
        self.assertEqual(sorted(problems), sorted(FULL))

    def test_an_empty_secret_alone_is_incomplete(self):
        config, problems = program.read_config({**FULL, "COMANDA_PRINT_DEVICE_SECRET": ""})
        self.assertIsNone(config)
        self.assertEqual(problems, ["COMANDA_PRINT_DEVICE_SECRET"])

    def test_empty_optional_values_fall_back_to_the_defaults(self):
        config, problems = program.read_config({**FULL, "COMANDA_PRINT_CODEC": ""})
        self.assertEqual(problems, [])
        self.assertEqual(config.codec, "cp850")

    def test_only_http_and_https_addresses_with_a_host_are_accepted(self):
        bad = [
            "ftp://host/x",
            "file:///etc/passwd",
            "host:8080",
            "192.0.2.10",
            "http://",
            "https:///path",
            "http://user:pw@host",
        ]
        for url in bad:
            with self.subTest(url=url):
                _, problems = program.read_config({**FULL, "COMANDA_PRINT_API_URL": url})
                self.assertEqual(problems, ["COMANDA_PRINT_API_URL"])

    def test_the_usb_id_pattern_refuses_a_trailing_newline(self):
        self.assertIsNone(program.USB_ID.fullmatch("0416:5011\n"))
        self.assertIsNotNone(program.USB_ID.fullmatch("0416:5011"))

    def test_https_is_accepted(self):
        env = {**FULL, "COMANDA_PRINT_API_URL": "https://api.example.test"}
        self.assertEqual(program.read_config(env)[1], [])

    def test_bad_optional_values_are_reported(self):
        cases = {
            "COMANDA_PRINT_CODE_PAGE": ["x", "-1", "256", "2.5"],
            "COMANDA_PRINT_CODEC": ["nope-codec"],
            "COMANDA_PRINT_FEED_LINES": ["x", "-1", "256"],
            "COMANDA_PRINT_USB_ID": ["0416", "0416:50", "zzzz:zzzz", "0416:5011:1"],
        }
        for key, values in cases.items():
            for value in values:
                with self.subTest(key=key, value=value):
                    _, problems = program.read_config({**FULL, key: value})
                    self.assertEqual(problems, [key])

    def test_the_secret_is_not_in_the_repr(self):
        config, _ = program.read_config(FULL)
        self.assertNotIn("not-a-real-secret", repr(config))
        self.assertNotIn("not-a-real-secret", str(config))


if __name__ == "__main__":
    unittest.main()

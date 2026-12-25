import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import settings

from .support import windows_failure

SECRET = "not-a-real-secret"


class ReversingProtector:
    """Stands in for DPAPI: reversible, and never leaves the text as it was."""

    def protect(self, data):
        return b"sealed:" + data[::-1]

    def unprotect(self, data):
        if not data.startswith(b"sealed:"):
            raise OSError("not sealed by this user")
        return data[len(b"sealed:") :][::-1]


class SettingsFileTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "ComandaImpressao" / "settings.json"
        self.protector = ReversingProtector()
        self.saved = settings.Settings(
            "https://api.example.test", "KITCHEN-TEST", SECRET, {"BAR": "BT58"}
        )

    def load(self):
        return settings.load(self.path, self.protector)

    def test_what_was_saved_comes_back(self):
        settings.save(self.path, self.saved, self.protector)
        self.assertEqual(self.load(), self.saved)

    def test_the_whole_draft_is_on_disk_before_it_replaces_the_file(self):
        steps = []
        fsync, replace = os.fsync, os.replace

        def recorded_fsync(descriptor):
            steps.append(("fsync", os.fstat(descriptor).st_size))
            fsync(descriptor)

        def recorded_replace(source, target):
            steps.append(("replace", os.path.getsize(source)))
            replace(source, target)

        with mock.patch.object(os, "fsync", recorded_fsync):
            with mock.patch.object(os, "replace", recorded_replace):
                settings.save(self.path, self.saved, self.protector)
        size = self.path.stat().st_size
        self.assertEqual(steps, [("fsync", size), ("replace", size)])

    def test_the_file_never_holds_the_plain_secret(self):
        settings.save(self.path, self.saved, self.protector)
        self.assertNotIn(SECRET, self.path.read_text(encoding="utf-8"))

    def test_the_settings_do_not_show_the_secret_in_their_repr(self):
        self.assertNotIn(SECRET, repr(self.saved))

    def test_no_file_means_not_configured(self):
        self.assertIsNone(self.load())

    def test_a_broken_file_means_not_configured_and_is_logged_without_its_content(self):
        settings.save(self.path, self.saved, self.protector)
        good = json.loads(self.path.read_text(encoding="utf-8"))
        broken = {
            "not json": "{",
            "not an object": "[]",
            "missing secret": json.dumps({**good, "secret": None}),
            "secret not base64": json.dumps({**good, "secret": "***"}),
            "secret of another user": json.dumps({**good, "secret": "aGVsbG8="}),
            "printers not a map": json.dumps({**good, "printers": ["BT58"]}),
            "printer not a name": json.dumps({**good, "printers": {"BAR": 3}}),
            "address not allowed": json.dumps({**good, "apiUrl": "http://api.example.test"}),
        }
        for case, content in broken.items():
            with self.subTest(case=case):
                self.path.write_text(content, encoding="utf-8")
                with self.assertLogs("comanda_impressao", "WARNING") as logs:
                    self.assertIsNone(self.load())
                self.assertIn("event=settings outcome=unreadable", logs.output[0])
                self.assertNotIn(good["secret"], logs.output[0])


    def test_a_secret_windows_cannot_open_is_logged_with_its_error_code(self):
        settings.save(self.path, self.saved, self.protector)

        def refused(data):
            raise windows_failure(13)

        self.protector.unprotect = refused
        with self.assertLogs("comanda_impressao", "WARNING") as logs:
            self.assertIsNone(self.load())
        self.assertEqual(
            logs.records[0].getMessage(),
            "event=settings outcome=unreadable reason=OSError winerror=13",
        )


class ApiUrlTest(unittest.TestCase):
    def test_https_and_local_http_are_allowed(self):
        for url in (
            "https://comanda.example.test",
            "https://comanda.example.test:8443/core",
            "http://localhost:4010",
            "http://127.0.0.1:4010",
        ):
            with self.subTest(url=url):
                self.assertTrue(settings.valid_api_url(url))

    def test_anything_else_is_refused(self):
        for url in (
            "",
            "comanda.example.test",
            "http://comanda.example.test",
            "http://192.168.0.10:8080",
            "ftp://localhost",
            "https://",
            "https://user:pass@comanda.example.test",
            "https://@comanda.example.test",
            "http://localhost@example.test",
            "https://comanda.example.test:port",
        ):
            with self.subTest(url=url):
                self.assertFalse(settings.valid_api_url(url))


if __name__ == "__main__":
    unittest.main()

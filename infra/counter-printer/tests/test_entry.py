import logging
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import comanda_impressao
from api_client import ApiError, AuthRefused

from .support import LogLines

SECRET = "not-a-real-secret"


class CheckCredentialsTest(unittest.TestCase):
    def setUp(self):
        self.signed_in = []
        self.failure = None

    def client(self, api_url, device_id, secret):
        test = self

        class Client:
            def environments(self):
                test.signed_in.append((api_url, device_id, secret))
                if test.failure:
                    raise test.failure
                return ()

        return Client()

    def check(self, api_url="https://api.example.test"):
        return comanda_impressao.check_credentials(api_url, "KITCHEN-TEST", SECRET, self.client)

    def test_accepted_credentials_have_no_problem(self):
        self.assertIsNone(self.check())
        self.assertEqual(self.signed_in, [("https://api.example.test", "KITCHEN-TEST", SECRET)])

    def test_an_address_that_is_not_allowed_is_never_called(self):
        self.assertEqual(
            self.check("http://api.example.test"), "Endereço inválido: use https://"
        )
        self.assertEqual(self.signed_in, [])

    def test_what_went_wrong_is_said_in_portuguese(self):
        for failure, problem in (
            (AuthRefused("invalid_credentials"), "Credenciais recusadas"),
            (AuthRefused("unauthorized"), "Credenciais recusadas"),
            (AuthRefused("device_disabled"), "Aparelho desativado"),
            (ApiError("unreachable", "TimeoutError"), "Sem conexão (TimeoutError)"),
            (ApiError("http_500"), "Sem conexão (http_500)"),
        ):
            with self.subTest(failure=failure.outcome):
                self.failure = failure
                self.assertEqual(self.check(), problem)


class CrashTest(unittest.TestCase):
    def test_a_crash_is_logged_by_type_and_place_never_by_its_message(self):
        log = LogLines(self)

        def broken(root):
            raise ValueError("message that must stay out")

        with self.assertRaises(ValueError):
            comanda_impressao.logged(broken, None)
        (line,) = log.lines
        self.assertRegex(line, r"^event=program outcome=failure reason=ValueError at=broken:\d+$")


class LoggingTest(unittest.TestCase):
    def test_lines_go_to_a_rotating_file(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        path = Path(folder.name) / "ComandaImpressao" / "program.log"
        logger = logging.getLogger("comanda_impressao")
        level, propagate = logger.level, logger.propagate
        handler = comanda_impressao.configure_logging(path)

        def restore():
            logger.removeHandler(handler)
            handler.close()
            logger.setLevel(level)
            logger.propagate = propagate

        self.addCleanup(restore)
        logger.info("event=program outcome=started")
        handler.flush()
        self.assertRegex(path.read_text(encoding="utf-8"), r"INFO event=program outcome=started\n$")
        self.assertGreater(handler.maxBytes, 0)
        self.assertGreater(handler.backupCount, 0)


class WindowIconTest(unittest.TestCase):
    def test_icon_path_uses_module_dir_when_not_frozen_and_file_exists(self):
        with mock.patch.object(sys, "_MEIPASS", None, create=True):
            path = comanda_impressao.icon_path()
        self.assertEqual(path, Path(comanda_impressao.__file__).resolve().parent / "icon.ico")
        self.assertTrue(path.is_file())

    def test_icon_path_uses_meipass_when_frozen(self):
        with mock.patch.object(sys, "_MEIPASS", "/tmp/frozen-bundle", create=True):
            self.assertEqual(comanda_impressao.icon_path(), Path("/tmp/frozen-bundle/icon.ico"))

    def test_apply_window_icon_sets_bitmap_and_logs_applied(self):
        log = LogLines(self)
        root = mock.Mock()
        path = Path(comanda_impressao.__file__).resolve().parent / "icon.ico"

        applied = comanda_impressao.apply_window_icon(root, path)

        self.assertTrue(applied)
        root.iconbitmap.assert_called_once_with(default=str(path))
        self.assertEqual(log.lines, ["event=window_icon outcome=applied"])

    def test_apply_window_icon_skips_when_file_is_missing(self):
        log = LogLines(self)
        root = mock.Mock()
        missing = Path(comanda_impressao.__file__).resolve().parent / "does-not-exist.ico"

        applied = comanda_impressao.apply_window_icon(root, missing)

        self.assertFalse(applied)
        root.iconbitmap.assert_not_called()
        self.assertEqual(log.lines, ["event=window_icon outcome=skipped reason=missing"])

    def test_apply_window_icon_logs_failure_type_when_tk_rejects_icon(self):
        log = LogLines(self)
        root = mock.Mock()
        root.iconbitmap.side_effect = RuntimeError("bitmap not supported")
        path = Path(comanda_impressao.__file__).resolve().parent / "icon.ico"

        applied = comanda_impressao.apply_window_icon(root, path)

        self.assertFalse(applied)
        self.assertEqual(log.lines, ["event=window_icon outcome=failure reason=RuntimeError"])

    def test_build_cmd_embeds_and_bundles_icon(self):
        script = (Path(comanda_impressao.__file__).resolve().parent / "build.cmd").read_text(
            encoding="utf-8"
        )
        self.assertIn("--icon icon.ico", script)
        self.assertIn('--add-data "icon.ico;."', script)


if __name__ == "__main__":
    unittest.main()

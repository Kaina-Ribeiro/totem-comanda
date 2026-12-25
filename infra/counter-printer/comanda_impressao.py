"""Prints the environment tickets (kitchen, bar, ...) on the counter PC.

Signs in to the Core API as a KITCHEN device, and prints each environment's tickets on the
Windows printer chosen for it in the window. Build ComandaImpressao.exe with build.cmd; it
starts with Windows. Setup: README.md.
"""

import ctypes
import logging
import logging.handlers
import os
import sys
from ctypes import wintypes
from pathlib import Path

import settings
import spooler
from api_client import ApiClient, ApiError, AuthRefused
from service import DISABLED, REFUSED, EventLog, Service, crash_fields

APP_NAME = "ComandaImpressao"
TITLE = "Comanda · Impressão"
# Global: one program per PC, also when a second Windows user signs in.
MUTEX_NAME = "Global\\ComandaImpressao"
ERROR_ALREADY_EXISTS = 183
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"
LOG_BYTES = 1_000_000
LOG_FILES = 3


def data_folder(variable):
    """The program's folder under %APPDATA% (settings) or %LOCALAPPDATA% (log)."""
    return Path(os.environ[variable]) / APP_NAME


def configure_logging(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    handler = logging.handlers.RotatingFileHandler(
        path, maxBytes=LOG_BYTES, backupCount=LOG_FILES, encoding="utf-8"
    )
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    logger = logging.getLogger(settings.LOGGER)
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    return handler


def check_credentials(api_url, device_id, secret, make_client=ApiClient):
    """None when the device can read the environments, else what to tell the user."""
    if not settings.valid_api_url(api_url):
        return "Endereço inválido: use https://"
    try:
        make_client(api_url, device_id, secret).environments()
    except AuthRefused as exc:
        return DISABLED if exc.outcome == "device_disabled" else REFUSED
    except ApiError as exc:
        return f"Sem conexão ({exc.detail or exc.outcome})"
    return None


def claim_single_instance():
    """False when the program already runs. The mutex lives as long as the process."""
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateMutexW.argtypes = [ctypes.c_void_p, wintypes.BOOL, wintypes.LPCWSTR]
    kernel32.CreateMutexW.restype = wintypes.HANDLE
    handle = kernel32.CreateMutexW(None, False, MUTEX_NAME)
    return bool(handle) and ctypes.get_last_error() != ERROR_ALREADY_EXISTS


def register_autostart():
    """Starts this .exe when the user signs in to Windows. No administrator rights."""
    import winreg

    with winreg.CreateKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as key:
        winreg.SetValueEx(key, APP_NAME, 0, winreg.REG_SZ, f'"{sys.executable}"')


def first_run(root, path, protector):
    """Asks for the address and the device, and saves them once the API accepts them."""
    import window

    answers = window.ask_settings(root, check_credentials)
    if answers is None:
        return None
    saved = settings.Settings(*answers)
    settings.save(path, saved, protector)
    logging.getLogger(settings.LOGGER).info("event=settings outcome=saved")
    return saved


def run(root):
    import window

    logger = logging.getLogger(settings.LOGGER)
    path = data_folder("APPDATA") / "settings.json"
    protector = settings.Dpapi()
    if getattr(sys, "frozen", False):
        register_autostart()
    saved = settings.load(path, protector) or first_run(root, path, protector)
    if saved is None:
        return
    service = Service(
        ApiClient(saved.api_url, saved.device_id, saved.secret),
        spooler.WindowsSpool(),
        saved,
        lambda changed: settings.save(path, changed, protector),
    )
    service.start()
    logger.info("event=program outcome=started")
    window.Window(root, service)
    root.mainloop()
    # The window is already gone, so waiting for a job in flight does not look like a freeze.
    service.close()
    logger.info("event=program outcome=stopped")


def log_crash(exc):
    EventLog().event("program", logging.ERROR, **crash_fields(exc))


def logged(step, root):
    """Runs `step`, leaving a trace in the log when it crashes."""
    try:
        step(root)
    except Exception as exc:
        log_crash(exc)
        raise


def icon_path():
    """Path to the bundled icon.ico (PyInstaller extraction dir when frozen)."""
    base = Path(getattr(sys, "_MEIPASS", None) or Path(__file__).resolve().parent)
    return base / "icon.ico"


def apply_window_icon(root, path=None):
    """Apply the Comanda window icon, logging instead of failing if unavailable."""
    target = Path(path) if path is not None else icon_path()
    logger = logging.getLogger(settings.LOGGER)
    if not target.is_file():
        logger.warning("event=window_icon outcome=skipped reason=missing")
        return False
    try:
        root.iconbitmap(default=str(target))
    except Exception as exc:
        logger.warning("event=window_icon outcome=failure reason=%s", type(exc).__name__)
        return False
    logger.info("event=window_icon outcome=applied")
    return True


def main():
    import tkinter
    from tkinter import messagebox

    root = tkinter.Tk()
    root.title(TITLE)
    if not claim_single_instance():
        root.withdraw()
        messagebox.showinfo(TITLE, "O programa já está aberto.")
        return 0
    configure_logging(data_folder("LOCALAPPDATA") / "program.log")
    apply_window_icon(root)
    # A window callback that fails would otherwise say so only on a console that is not there.
    root.report_callback_exception = lambda kind, error, trace: log_crash(error)
    logged(run, root)
    return 0


if __name__ == "__main__":
    sys.exit(main())

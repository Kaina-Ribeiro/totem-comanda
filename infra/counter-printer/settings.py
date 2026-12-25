"""What the program keeps on the PC: the API address, the device and its printers.

The device secret is stored protected by Windows for the signed-in user (DPAPI), so a copy
of the file is useless elsewhere.
"""

import base64
import ctypes
import json
import logging
import os
from ctypes import wintypes
from dataclasses import dataclass, field
from urllib import parse

LOGGER = "comanda_impressao"
LOCAL_HOSTS = ("localhost", "127.0.0.1")
CRYPTPROTECT_UI_FORBIDDEN = 0x1


def log_line(name, **fields):
    """A log line, `event=<name> key=value ...`; empty values are left out."""
    words = [f"event={name}"]
    for key, value in fields.items():
        text = str(value)
        if text:
            words.append(f"{key}={text!r}" if " " in text else f"{key}={text}")
    return " ".join(words)


@dataclass(frozen=True)
class Settings:
    api_url: str
    device_id: str
    secret: str = field(repr=False)
    printers: dict = field(default_factory=dict)  # environment id -> Windows printer name


def valid_api_url(url):
    """https, or http to this computer only; never with credentials in the address."""
    try:
        parts = parse.urlsplit(url)
        parts.port  # noqa: B018 - raises ValueError on a bad port
    except ValueError:
        return False
    if not parts.hostname or "@" in parts.netloc:
        return False
    return parts.scheme == "https" or (parts.scheme == "http" and parts.hostname in LOCAL_HOSTS)


def save(path, settings, protector):
    protected = protector.protect(settings.secret.encode())
    content = {
        "apiUrl": settings.api_url,
        "deviceId": settings.device_id,
        "secret": base64.b64encode(protected).decode(),
        "printers": settings.printers,
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    # Written aside and renamed, so a power cut never leaves half a file.
    draft = path.with_suffix(".tmp")
    with draft.open("w", encoding="utf-8") as file:
        file.write(json.dumps(content, indent=2))
        file.flush()
        os.fsync(file.fileno())
    os.replace(draft, path)


def load(path, protector):
    """The saved Settings, or None when the program is not configured (no file, or a broken one)."""
    try:
        return parse_settings(path.read_text(encoding="utf-8"), protector)
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        code = getattr(exc, "winerror", None)
        logging.getLogger(LOGGER).warning(
            "event=settings outcome=unreadable reason=%s%s",
            type(exc).__name__,
            f" winerror={code}" if code else "",
        )
        return None


def parse_settings(text, protector):
    content = json.loads(text)
    if not isinstance(content, dict):
        raise ValueError("not an object")
    api_url, device_id, secret = (content.get(key) for key in ("apiUrl", "deviceId", "secret"))
    printers = content.get("printers", {})
    if not all(isinstance(value, str) and value for value in (api_url, device_id, secret)):
        raise ValueError("a setting is missing")
    if not valid_api_url(api_url):
        raise ValueError("address not allowed")
    if not isinstance(printers, dict) or not all(isinstance(p, str) for p in printers.values()):
        raise ValueError("printers are not names")
    opened = protector.unprotect(base64.b64decode(secret, validate=True))
    return Settings(api_url, device_id, opened.decode(), printers)


class DataBlob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_char))]


class Dpapi:
    """Windows DPAPI: only the same user on the same PC can read the data back."""

    def protect(self, data):
        return self.call("CryptProtectData", data)

    def unprotect(self, data):
        return self.call("CryptUnprotectData", data)

    @staticmethod
    def call(name, data):
        crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.LocalFree.argtypes = [ctypes.c_void_p]
        kernel32.LocalFree.restype = ctypes.c_void_p
        function = getattr(crypt32, name)
        blob = ctypes.POINTER(DataBlob)
        unused = ctypes.c_void_p
        function.argtypes = [blob, unused, unused, unused, unused, wintypes.DWORD, blob]
        function.restype = wintypes.BOOL

        buffer = ctypes.create_string_buffer(data, len(data))
        source = DataBlob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))
        result = DataBlob()
        flags = CRYPTPROTECT_UI_FORBIDDEN
        if not function(
            ctypes.byref(source), None, None, None, None, flags, ctypes.byref(result)
        ):
            raise ctypes.WinError(ctypes.get_last_error())
        try:
            return ctypes.string_at(result.data, result.size)
        finally:
            kernel32.LocalFree(result.data)

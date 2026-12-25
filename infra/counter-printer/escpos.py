"""Order tickets and the test page as ESC/POS bytes for a 58 mm or 80 mm thermal printer."""

import re

ESC_INIT = b"\x1b@"
# Cancels the double-byte (Chinese) mode some printers start in.
FS_CANCEL_DOUBLE_BYTE = b"\x1c."
ESC_CODE_PAGE_CP850 = b"\x1bt\x02"
CODEC = "cp850"
ESC_ALIGN_LEFT = b"\x1ba\x00"
ESC_ALIGN_CENTER = b"\x1ba\x01"
GS_SIZE_NORMAL = b"\x1d!\x00"
GS_SIZE_DOUBLE = b"\x1d!\x11"
# Blank lines that bring the last line past the tear bar. Real line feeds, because the BT58
# ignores ESC d.
FEED_BLANK_LINES = 2
CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f-\x9f]")

TEST_TITLE = "TESTE"
TEST_ACCENTS = "ÁÀÂÃÉÊÍÓÔÕÚÇ áàâãéêíóôõúç"


def encode(line):
    return CONTROL_CHARS.sub(" ", line).encode(CODEC, errors="replace")


def ticket(title, text):
    """The title large and centred, then the text as is (the API centres it with spaces)."""
    header = ESC_INIT + FS_CANCEL_DOUBLE_BYTE + ESC_CODE_PAGE_CP850
    large_title = ESC_ALIGN_CENTER + GS_SIZE_DOUBLE + encode(title) + b"\n"
    body = GS_SIZE_NORMAL + ESC_ALIGN_LEFT + b"\n".join(encode(line) for line in text.split("\n"))
    close_and_feed = b"\n" + b"\n" * FEED_BLANK_LINES
    return header + large_title + body + close_and_feed


def test_page(environment_name, paper_columns):
    """Shows which environment it is, that accents print and that the width is right."""
    ruler = "".join(str(column % 10) for column in range(1, paper_columns + 1))
    lines = (environment_name.upper().center(paper_columns).rstrip(), TEST_ACCENTS, ruler)
    return ticket(TEST_TITLE, "\n".join(lines))

import unittest

from .support import load_program

program = load_program()
Row, Span = program.Row, program.Span

ESC_INIT = b"\x1b@"
CANCEL_DOUBLE_BYTE = b"\x1c."
CENTER, LEFT = b"\x1ba\x01", b"\x1ba\x00"
LARGE, NORMAL = b"\x1d!\x11", b"\x1d!\x00"
BOLD_ON, BOLD_OFF = b"\x1bE\x01", b"\x1bE\x00"
TAIL = BOLD_OFF + NORMAL + LEFT


def render(rows, **kwargs):
    return program.render(rows, **kwargs)


class RenderTest(unittest.TestCase):
    def test_starts_with_reset_double_byte_cancel_and_code_page(self):
        data = render([], code_page=2, feed_lines=0)
        self.assertTrue(data.startswith(ESC_INIT + CANCEL_DOUBLE_BYTE + b"\x1bt\x02"))

    def test_code_page_number_is_configurable(self):
        data = render([], code_page=16, feed_lines=0)
        self.assertIn(b"\x1bt\x10", data)

    def test_left_row_is_normal_size_not_bold_and_ends_with_line_feed(self):
        data = render([Row("LEFT", False, (Span("abc", False),))], feed_lines=0)
        self.assertIn(LEFT + NORMAL + BOLD_OFF + b"abc\n", data)

    def test_center_row(self):
        data = render([Row("CENTER", False, (Span("abc", False),))], feed_lines=0)
        self.assertIn(CENTER + NORMAL + BOLD_OFF + b"abc\n", data)

    def test_large_row_uses_double_width_and_height(self):
        data = render([Row("CENTER", True, (Span("42", True),))], feed_lines=0)
        self.assertIn(CENTER + LARGE + BOLD_ON + b"42\n", data)

    def test_bold_applies_only_to_its_span(self):
        row = Row("LEFT", False, (Span("Sem:", True), Span(" Alface", False)))
        data = render([row], feed_lines=0)
        self.assertIn(BOLD_ON + b"Sem:" + BOLD_OFF + b" Alface\n", data)

    def test_a_row_with_no_spans_is_a_blank_line(self):
        data = render([Row("LEFT", False, ())], feed_lines=0)
        self.assertIn(LEFT + NORMAL + b"\n", data)

    def test_accents_use_the_configured_codec(self):
        row = Row("LEFT", False, (Span("Hambúrguer ção", False),))
        data = render([row], codec="cp850", feed_lines=0)
        self.assertIn("Hambúrguer ção".encode("cp850") + b"\n", data)
        data860 = render([row], codec="cp860", feed_lines=0)
        self.assertIn("Hambúrguer ção".encode("cp860"), data860)

    def test_unencodable_character_is_replaced_not_an_error(self):
        row = Row("LEFT", False, (Span("ok \u2603 \U0001f354", False),))
        data = render([row], codec="cp850", feed_lines=0)
        self.assertIn(b"ok ? ?\n", data)

    def test_control_characters_in_text_cannot_inject_printer_commands(self):
        row = Row("LEFT", False, (Span("a\x1b@\x1d!\x77b\nc", False),))
        data = render([row], feed_lines=0)
        body, tail = data.split(BOLD_OFF + b"a", 1)[1].split(b"c\n", 1)
        self.assertEqual(body, b" @ !wb ")
        self.assertEqual(tail, TAIL + b"\x1bd\x00")

    def test_ends_with_style_reset_and_the_configured_feed(self):
        data = render([Row("LEFT", False, (Span("x", False),))], feed_lines=4)
        self.assertTrue(data.endswith(TAIL + b"\x1bd\x04"))

    def test_feed_lines_is_configurable(self):
        self.assertTrue(render([], feed_lines=7).endswith(b"\x1bd\x07"))

    def test_rows_keep_their_order(self):
        rows = [Row("LEFT", False, (Span(t, False),)) for t in ("one", "two", "three")]
        data = render(rows, feed_lines=0)
        self.assertLess(data.index(b"one"), data.index(b"two"))
        self.assertLess(data.index(b"two"), data.index(b"three"))


class ParsePaperTest(unittest.TestCase):
    good = {
        "orderNumber": "42",
        "rows": [
            {"align": "CENTER", "large": True, "spans": [{"text": "42", "bold": True}]},
            {"align": "LEFT", "large": False, "spans": []},
        ],
    }

    def test_parses_the_contract_shape(self):
        paper = program.parse_paper(self.good)
        self.assertEqual(paper.number, "42")
        self.assertEqual(paper.rows[0], Row("CENTER", True, (Span("42", True),)))
        self.assertEqual(paper.rows[1], Row("LEFT", False, ()))

    def test_rejects_malformed_papers(self):
        bad = [
            None,
            [],
            {"rows": []},
            {"orderNumber": 42, "rows": []},
            {"orderNumber": "4 2", "rows": []},
            {"orderNumber": "42\n", "rows": []},
            {"orderNumber": "", "rows": []},
            {"orderNumber": "../x", "rows": []},
            {"orderNumber": "42", "rows": "x"},
            {"orderNumber": "42", "rows": [{"align": "RIGHT", "large": False, "spans": []}]},
            {"orderNumber": "42", "rows": [{"align": "LEFT", "large": 1, "spans": []}]},
            {"orderNumber": "42", "rows": [{"align": "LEFT", "large": False, "spans": [{"text": 1, "bold": False}]}]},
            {"orderNumber": "42", "rows": [{"align": "LEFT", "large": False, "spans": [{"text": "a"}]}]},
        ]
        for value in bad:
            with self.subTest(value=value):
                with self.assertRaises(program.PaperError):
                    program.parse_paper(value)


if __name__ == "__main__":
    unittest.main()

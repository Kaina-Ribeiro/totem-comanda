import unittest

import escpos

HEADER = b"\x1b@\x1c.\x1bt\x02"
TITLE_ON = b"\x1ba\x01\x1d!\x11"
TITLE_OFF = b"\x1d!\x00\x1ba\x00"
CLOSE_AND_FEED = b"\n" + b"\n" * escpos.FEED_BLANK_LINES


class TicketTest(unittest.TestCase):
    def test_title_is_large_and_centred_and_the_text_follows_at_normal_size(self):
        data = escpos.ticket("PEDIDO 42", "   BAR\n1x Suco")
        self.assertEqual(
            data,
            HEADER + TITLE_ON + b"PEDIDO 42\n" + TITLE_OFF + b"   BAR\n1x Suco" + CLOSE_AND_FEED,
        )

    def test_two_blank_lines_feed_the_paper_and_esc_d_is_never_sent(self):
        self.assertEqual(escpos.FEED_BLANK_LINES, 2)
        data = escpos.ticket("PEDIDO 42", "1x Suco")
        self.assertTrue(data.endswith(b"1x Suco\n\n\n"))
        self.assertNotIn(b"\x1bd", data)

    def test_text_is_cp850_so_accents_survive(self):
        line = "Este pedido também tem: BALCÃO, AÇAÍ"
        data = escpos.ticket("PEDIDO 1", line)
        self.assertIn(line.encode("cp850"), data)

    def test_a_character_outside_cp850_becomes_a_question_mark(self):
        self.assertIn(b"Suco ?", escpos.ticket("PEDIDO 1", "Suco \u20ac"))

    def test_control_characters_are_removed_from_the_title_and_every_line(self):
        data = escpos.ticket("PEDIDO\x1b@ 1", "a\x1dV\x00\nb\r\x9bc")
        self.assertIn(b"PEDIDO @ 1\n", data)
        self.assertIn(b"a V \nb  c\n", data)


class TestPageTest(unittest.TestCase):
    def page(self, columns):
        data = escpos.test_page("Balcão", columns)
        body = data.split(TITLE_OFF, 1)[1]
        return data, body.decode("cp850").rstrip("\n").split("\n")

    def test_it_names_the_environment_shows_accents_and_a_ruler_of_the_paper_width(self):
        for columns in (32, 48):
            with self.subTest(columns=columns):
                data, lines = self.page(columns)
                self.assertIn(b"TESTE\n", data)
                self.assertEqual(lines[0].strip(), "BALCÃO")
                self.assertIn("áàâãéêíóôõúç", lines[1])
                self.assertIn("ÁÀÂÃÉÊÍÓÔÕÚÇ", lines[1])
                self.assertEqual(len(lines[-1]), columns)
                self.assertTrue(lines[-1].startswith("1234567890"))
                self.assertTrue(all(len(line) <= columns for line in lines))


if __name__ == "__main__":
    unittest.main()

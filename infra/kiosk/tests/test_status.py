import unittest

from .support import FakePrinter, load_program

program = load_program()

POS58 = {1: b"\x16", 2: b"\x12", 4: b"\x12"}
BT58_NOISE = {1: b"\x9f\x26\x43\x0a\xca\x55\x25\x37", 2: b"\x00\x12\x00", 4: b"\x00\x12\x00"}


class WellFormedTest(unittest.TestCase):
    def test_one_byte_with_bit0_and_bit7_clear_and_bits_1_and_4_set(self):
        for answer in (b"\x16", b"\x12", b"\x72", b"\x1e", b"\x56"):
            with self.subTest(answer=answer):
                self.assertTrue(program.well_formed(answer))

    def test_everything_else_is_no_clear_answer(self):
        bad = [b"", b"\x00", b"\x93", b"\x13", b"\x92", b"\x02", b"\x10", b"\x12\x12", b"\x00\x12\x00"]
        for answer in bad:
            with self.subTest(answer=answer):
                self.assertFalse(program.well_formed(answer))


class HoldReasonTest(unittest.TestCase):
    def reason(self, **answers):
        printer = FakePrinter(answers={**POS58, **{int(k[1:]): v for k, v in answers.items()}})
        return program.hold_reason(printer), printer

    def test_pos58_idle_answers_go_ahead(self):
        reason, printer = self.reason()
        self.assertIsNone(reason)
        self.assertEqual(printer.asked, [1, 2, 4])

    def test_no_paper_holds_back(self):
        for answer in (b"\x72", b"\x32", b"\x52"):
            with self.subTest(answer=answer):
                self.assertEqual(self.reason(n4=answer)[0], "held_no_paper")

    def test_paper_near_end_still_prints(self):
        self.assertIsNone(self.reason(n4=b"\x1e")[0])
        self.assertIsNone(self.reason(n4=b"\x16")[0])

    def test_cover_open_holds_back(self):
        self.assertEqual(self.reason(n2=b"\x16")[0], "held_printer_error")

    def test_error_holds_back(self):
        self.assertEqual(self.reason(n2=b"\x52")[0], "held_printer_error")

    def test_paper_end_stop_in_the_offline_answer_means_no_paper(self):
        self.assertEqual(self.reason(n2=b"\x32")[0], "held_no_paper")

    def test_feed_button_alone_does_not_hold_back(self):
        self.assertIsNone(self.reason(n2=b"\x1a")[0])

    def test_printer_status_answer_is_asked_but_never_holds_back(self):
        self.assertIsNone(self.reason(n1=b"\x1e")[0])  # offline bit set in DLE EOT 1

    def test_bt58_noise_goes_ahead(self):
        printer = FakePrinter(answers=BT58_NOISE)
        self.assertIsNone(program.hold_reason(printer))

    def test_a_single_malformed_byte_goes_ahead_even_with_paper_end_bits(self):
        self.assertIsNone(self.reason(n4=b"\x60")[0])
        self.assertIsNone(self.reason(n2=b"\x44")[0])

    def test_several_bytes_go_ahead_even_if_one_looks_like_no_paper(self):
        self.assertIsNone(self.reason(n4=b"\x72\x72")[0])
        self.assertIsNone(self.reason(n4=b"\x00\x72\x00")[0])

    def test_no_answer_goes_ahead(self):
        printer = FakePrinter(answers={})
        self.assertIsNone(program.hold_reason(printer))

    def test_leftover_input_is_drained_before_each_question(self):
        printer = FakePrinter()
        printer.pending = [b"\x72"]  # a stale "no paper" left from before
        self.assertIsNone(program.hold_reason(printer))
        self.assertEqual(printer.pending_at_ask, [0, 0, 0])

    def test_one_request_at_a_time(self):
        reason, printer = self.reason()
        self.assertEqual(printer.asked, [1, 2, 4])
        self.assertEqual(printer.pending_at_ask, [0, 0, 0])


if __name__ == "__main__":
    unittest.main()

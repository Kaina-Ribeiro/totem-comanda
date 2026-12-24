import tempfile
import unittest
from pathlib import Path

from .support import load_program, make_interface

program = load_program()

POS58 = dict(vendor="0416", product="5011", device="1-1", bus=1, address=5, number=0)
BT58 = dict(
    vendor="0483",
    product="5720",
    device="1-2",
    bus=1,
    address=7,
    number=1,
    endpoints=(("out", 0x02, "Bulk"), ("in", 0x81, "Interrupt")),
)


class DiscoveryTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)

    def ports(self):
        return program.find_ports(sysfs=str(self.root), dev_root="/dev/bus/usb")

    def test_pos58_interface_zero_with_bulk_in(self):
        make_interface(self.root, **POS58)
        (port,) = self.ports()
        self.assertEqual(port.usb_id, "0416:5011")
        self.assertEqual((port.interface, port.out_endpoint, port.in_endpoint), (0, 0x01, 0x81))
        self.assertEqual(port.node, "/dev/bus/usb/001/005")

    def test_bt58_interface_one_with_interrupt_in(self):
        make_interface(self.root, **BT58)
        (port,) = self.ports()
        self.assertEqual(port.usb_id, "0483:5720")
        self.assertEqual((port.interface, port.out_endpoint, port.in_endpoint), (1, 0x02, 0x81))
        self.assertEqual(port.node, "/dev/bus/usb/001/007")

    def test_other_interfaces_and_hubs_are_ignored(self):
        make_interface(self.root, klass="03", device="1-3", vendor="27c0", product="0859")
        (self.root / "usb1").mkdir()
        self.assertEqual(self.ports(), [])

    def test_interface_without_bulk_out_is_ignored(self):
        make_interface(self.root, endpoints=(("in", 0x81, "Bulk"),))
        self.assertEqual(self.ports(), [])

    def test_port_without_any_in_endpoint_is_kept_with_none(self):
        make_interface(self.root, endpoints=(("out", 0x01, "Bulk"),))
        (port,) = self.ports()
        self.assertIsNone(port.in_endpoint)

    def test_unreadable_entry_is_skipped_not_fatal(self):
        make_interface(self.root, **POS58)
        broken = self.root / "1-9:1.0"
        broken.mkdir()
        (broken / "bInterfaceClass").write_text("07\n")
        self.assertEqual(len(self.ports()), 1)

    def test_missing_sysfs_root_means_no_printer(self):
        self.assertEqual(program.find_ports(sysfs=str(self.root / "nope")), [])


class SelectionTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)

    def ports(self):
        return program.find_ports(sysfs=str(self.root))

    def test_none_found_is_absent(self):
        sel = program.select_port([], None)
        self.assertEqual((sel.port, sel.outcome), (None, "printer_absent"))

    def test_the_single_printer_is_used_without_a_configured_id(self):
        make_interface(self.root, **POS58)
        sel = program.select_port(self.ports(), None)
        self.assertEqual(sel.outcome, "printer_ready")
        self.assertEqual(sel.port.usb_id, "0416:5011")

    def test_two_printers_without_id_print_nothing_and_name_both(self):
        make_interface(self.root, **POS58)
        make_interface(self.root, **BT58)
        sel = program.select_port(self.ports(), None)
        self.assertEqual((sel.port, sel.outcome), (None, "printer_ambiguous"))
        self.assertIn("0416:5011", sel.detail)
        self.assertIn("0483:5720", sel.detail)

    def test_configured_id_picks_one_of_two(self):
        make_interface(self.root, **POS58)
        make_interface(self.root, **BT58)
        sel = program.select_port(self.ports(), "0483:5720")
        self.assertEqual(sel.outcome, "printer_ready")
        self.assertEqual(sel.port.usb_id, "0483:5720")

    def test_configured_id_is_case_insensitive(self):
        make_interface(self.root, vendor="abcd", product="0001")
        sel = program.select_port(self.ports(), "ABCD:0001")
        self.assertEqual(sel.outcome, "printer_ready")

    def test_configured_id_that_is_not_plugged_is_absent(self):
        make_interface(self.root, **POS58)
        sel = program.select_port(self.ports(), "0483:5720")
        self.assertEqual((sel.port, sel.outcome), (None, "printer_absent"))


if __name__ == "__main__":
    unittest.main()

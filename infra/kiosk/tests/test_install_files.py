import re
import shutil
import subprocess
import unittest
from pathlib import Path

KIOSK = Path(__file__).resolve().parent.parent
UNIT = KIOSK / "comanda-receipt-printer.service"
SETUP = KIOSK / "setup-kiosk.sh"
GUARD = 'if [ "$INSTALL_RECEIPT_PRINTER" = "1" ]; then'
CONFIG_FILE = "/etc/default/comanda-receipt-printer"


def unit_settings():
    settings = {}
    for line in UNIT.read_text().splitlines():
        if "=" in line and not line.startswith(("#", "[")):
            key, value = line.split("=", 1)
            settings.setdefault(key.strip(), []).append(value.strip())
    return settings


def split_setup():
    """Returns (the lines inside the printer block, the lines outside it)."""
    inside, outside, in_block = [], [], False
    for line in SETUP.read_text().splitlines():
        if line == GUARD:
            in_block = True
        elif in_block and line == "fi":
            in_block = False
        else:
            (inside if in_block else outside).append(line)
    return "\n".join(inside), "\n".join(outside)


class UnitFileTest(unittest.TestCase):
    def test_runs_as_its_own_user_in_group_lp_never_root(self):
        settings = unit_settings()
        self.assertEqual(settings["User"], ["comanda-printer"])
        self.assertEqual(settings["SupplementaryGroups"], ["lp"])
        self.assertNotIn("root", settings["User"])

    def test_reads_the_root_only_file_through_environment_file(self):
        self.assertEqual(unit_settings()["EnvironmentFile"], [CONFIG_FILE])

    def test_restarts_always_and_runs_the_installed_program(self):
        settings = unit_settings()
        self.assertEqual(settings["Restart"], ["always"])
        self.assertIn("/usr/local/bin/comanda-receipt-printer", settings["ExecStart"][0])

    def test_has_light_hardening_that_keeps_usb_and_sysfs_usable(self):
        settings = unit_settings()
        for key in ("NoNewPrivileges", "ProtectSystem", "ProtectHome", "PrivateTmp"):
            self.assertIn(key, settings)
        # usbfs nodes (/dev/bus/usb) and sysfs must stay visible
        self.assertNotIn("PrivateDevices", settings)
        self.assertNotIn("ProtectKernelTunables", settings)
        self.assertNotIn("InaccessiblePaths", settings)
        self.assertNotIn("DevicePolicy", settings)

    def test_is_wanted_by_multi_user_target(self):
        self.assertIn("WantedBy=multi-user.target", UNIT.read_text())

    def test_holds_no_address_or_secret(self):
        self.assertIsNone(re.search(r"\d+\.\d+\.\d+\.\d+|secret=|password", UNIT.read_text(), re.I))


class SetupScriptTest(unittest.TestCase):
    def test_the_printer_part_is_a_single_block_guarded_by_the_option(self):
        inside, outside = split_setup()
        self.assertTrue(inside, "no INSTALL_RECEIPT_PRINTER block")
        code = [l for l in outside.splitlines() if not l.lstrip().startswith("#")]
        leaks = [l for l in code if re.search(r"receipt-printer|comanda-printer", l)]
        self.assertEqual(leaks, [])

    def test_the_option_defaults_to_off(self):
        self.assertIn('INSTALL_RECEIPT_PRINTER="${INSTALL_RECEIPT_PRINTER:-0}"', SETUP.read_text())

    def test_the_option_is_documented_in_the_header(self):
        header = SETUP.read_text().split("set -euo pipefail")[0]
        self.assertIn("INSTALL_RECEIPT_PRINTER=1", header)

    def test_installs_the_program_the_unit_and_the_user(self):
        inside, _ = split_setup()
        self.assertIn('"$HERE/receipt-printer.py" /usr/local/bin/comanda-receipt-printer', inside)
        self.assertIn('"$HERE/comanda-receipt-printer.service"', inside)
        self.assertIn("/etc/systemd/system/comanda-receipt-printer.service", inside)
        self.assertRegex(inside, r"useradd .*comanda-printer")
        self.assertIn("lp", inside)
        self.assertIn("systemctl enable comanda-receipt-printer.service", inside)

    def test_the_program_is_not_run_by_root(self):
        inside, _ = split_setup()
        self.assertNotIn("User=root", inside)

    def test_the_configuration_file_is_written_only_when_missing(self):
        inside, _ = split_setup()
        self.assertRegex(inside, r'if \[ ! -e "\$printer_conf" \]')
        self.assertEqual(inside.count('>"$printer_conf"'), 1)
        self.assertNotIn('>>"$printer_conf"', inside)
        self.assertIn(f'printer_conf="{CONFIG_FILE}"', inside)

    def test_the_template_is_root_only_with_an_empty_secret_and_no_address(self):
        inside, _ = split_setup()
        self.assertIn("umask 077", inside)
        self.assertIn('chown root:root "$printer_conf"', inside)
        self.assertIn('chmod 600 "$printer_conf"', inside)
        self.assertRegex(inside, r"(?m)^COMANDA_PRINT_DEVICE_SECRET=$")
        self.assertRegex(inside, r"(?m)^COMANDA_PRINT_API_URL=$")
        self.assertRegex(inside, r"(?m)^COMANDA_PRINT_DEVICE_ID=$")
        self.assertIsNone(re.search(r"\d+\.\d+\.\d+\.\d+|https?://", inside))

    def test_nothing_asks_for_the_secret_on_a_command_line(self):
        inside, _ = split_setup()
        self.assertNotRegex(inside, r"read -[a-z]*s|\$\{?COMANDA_PRINT_DEVICE_SECRET")

    def test_bash_accepts_the_script(self):
        subprocess.run(["bash", "-n", str(SETUP)], check=True)

    @unittest.skipUnless(shutil.which("shellcheck"), "shellcheck not installed")
    def test_shellcheck_has_nothing_to_say_about_the_printer_block(self):
        result = subprocess.run(
            ["shellcheck", "--severity=warning", str(SETUP)], capture_output=True, text=True
        )
        self.assertEqual(result.returncode, 0, result.stdout)


if __name__ == "__main__":
    unittest.main()

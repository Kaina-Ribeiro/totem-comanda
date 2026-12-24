#!/usr/bin/env bash
# Turns a fresh Debian (arm64) board into a Comanda kiosk: autologin on tty1,
# Cage (a single-app Wayland compositor) and Chromium in kiosk mode, no desktop.
#
# Usage, as root on the board, from this folder:
#   KIOSK_URL=https://kiosk.example.com/kiosk ./setup-kiosk.sh
#
# Optional:
#   ROTATE=90|180|270     rotate the screen if it does not report portrait natively;
#                         touch input is rotated to match (udev calibration matrix).
#                         Changing it later means re-running this script.
#   TOUCH_MATRIX="a b c d e f"
#                         override the touch calibration matrix if the default for
#                         ROTATE puts taps in the wrong place
#   INSECURE_ORIGIN=http://192.168.1.23:3000
#                         LAN tests without HTTPS: lets Chromium treat that origin
#                         as secure, so the service worker can register
#   DEBUG=1               Chromium remote debugging on port 9222 (measurements)
#   DISPLAY_SERVER=cage|xorg
#                         default: keep the current one, else cage; gpu-orangepi-bxm.sh
#                         sets xorg on the Orange Pi 4 Pro
#   INSTALL_RECEIPT_PRINTER=1
#                         also install the print service that prints the guest's order
#                         paper on a USB thermal printer. It writes a settings template to
#                         /etc/default/comanda-receipt-printer only when that file does not
#                         exist; fill it in by hand and restart the service. Without this
#                         option nothing about the printer is touched.
#
# Re-running is safe: it rewrites the same files.
set -euo pipefail

: "${KIOSK_URL:?Set KIOSK_URL, e.g. KIOSK_URL=https://kiosk.example.com/kiosk}"
KIOSK_USER="${KIOSK_USER:-kiosk}"
ROTATE="${ROTATE:-0}"
TOUCH_MATRIX="${TOUCH_MATRIX:-}"
INSECURE_ORIGIN="${INSECURE_ORIGIN:-}"
DEBUG="${DEBUG:-0}"
INSTALL_RECEIPT_PRINTER="${INSTALL_RECEIPT_PRINTER:-0}"
# Keep the display server gpu-orangepi-bxm.sh may have chosen, unless given.
if [ -z "${DISPLAY_SERVER:-}" ] && [ -f /etc/default/comanda-kiosk ]; then
  DISPLAY_SERVER="$(sed -n 's/^DISPLAY_SERVER="\{0,1\}\([a-z]*\)"\{0,1\}$/\1/p' /etc/default/comanda-kiosk)"
fi
DISPLAY_SERVER="${DISPLAY_SERVER:-cage}"
HERE="$(cd "$(dirname "$0")" && pwd)"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

echo "==> Packages"
apt-get update
apt-get install -y --no-install-recommends cage chromium wlr-randr seatd fonts-noto-color-emoji \
  python3-evdev

echo "==> User ${KIOSK_USER}"
if ! id -u "$KIOSK_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$KIOSK_USER"
fi
for group in video render input _seatd; do
  if getent group "$group" >/dev/null; then usermod -aG "$group" "$KIOSK_USER"; fi
done
systemctl enable --now seatd

echo "==> Settings in /etc/default/comanda-kiosk"
cat >/etc/default/comanda-kiosk <<EOF
KIOSK_URL="${KIOSK_URL}"
ROTATE="${ROTATE}"
INSECURE_ORIGIN="${INSECURE_ORIGIN}"
DEBUG="${DEBUG}"
DISPLAY_SERVER="${DISPLAY_SERVER}"
EOF

echo "==> Chromium policies"
# Managed policies win over flags and profile state: no "save password",
# no translate bubble, no autofill prompts over the guest's screen.
mkdir -p /etc/chromium/policies/managed
cat >/etc/chromium/policies/managed/comanda-kiosk.json <<'EOF'
{
  "PasswordManagerEnabled": false,
  "TranslateEnabled": false,
  "AutofillAddressEnabled": false,
  "AutofillCreditCardEnabled": false,
  "SpellcheckEnabled": false,
  "BrowserSignin": 0,
  "DefaultBrowserSettingEnabled": false,
  "PromotionsEnabled": false
}
EOF

echo "==> Session launcher"
install -m 755 "$HERE/kiosk-session.sh" /usr/local/bin/comanda-kiosk
install -m 755 "$HERE/clear-cache.sh" /usr/local/bin/comanda-kiosk-clear-cache

echo "==> Autologin on tty1"
mkdir -p /etc/systemd/system/getty@tty1.service.d
rm -f /etc/systemd/system/getty@tty1.service.d/autologin.conf
# Drop-ins apply in filename order across directories, so "zz-" sorts after any
# vendor override (Orange Pi images ship getty@.service.d/override.conf, which
# autologins their own user after a 10 s sleep). Clear both settings here.
cat >/etc/systemd/system/getty@tty1.service.d/zz-comanda-kiosk.conf <<EOF
[Service]
ExecStartPre=
ExecStart=
ExecStart=-/sbin/agetty --autologin ${KIOSK_USER} --noclear %I \$TERM
EOF

# Start the kiosk only on the physical console, never on SSH logins.
cat >"/home/${KIOSK_USER}/.bash_profile" <<'EOF'
if [ "$(tty)" = "/dev/tty1" ]; then
  exec /usr/local/bin/comanda-kiosk
fi
EOF
chown "${KIOSK_USER}:" "/home/${KIOSK_USER}/.bash_profile"

# No console messages over the kiosk screen.
systemctl set-default multi-user.target

echo "==> Touch rotation"
# Rotate touch with the screen. libinput applies the matrix only to absolute
# devices (touchscreens, and touch panels that report as an absolute mouse,
# like the USB-C portable monitors), so relative mice and keyboards ignore it.
# 90 was measured on the first board (Orange Pi 4 Pro + 15.6" wch.cn panel).
if [ -z "$TOUCH_MATRIX" ]; then
  case "$ROTATE" in
    90) TOUCH_MATRIX="0 -1 1 1 0 0" ;;
    180) TOUCH_MATRIX="-1 0 1 0 -1 1" ;;
    270) TOUCH_MATRIX="0 1 0 -1 0 1" ;;
  esac
fi
if [ -n "$TOUCH_MATRIX" ]; then
  cat >/etc/udev/rules.d/99-comanda-touch.rules <<EOF
ACTION=="add|change", KERNEL=="event*", ENV{ID_INPUT}=="1", ENV{LIBINPUT_CALIBRATION_MATRIX}="${TOUCH_MATRIX}"
EOF
else
  rm -f /etc/udev/rules.d/99-comanda-touch.rules
fi
udevadm control --reload-rules
udevadm trigger --subsystem-match=input --action=change

echo "==> uinput (for the touch bridge)"
# Vendor kernels (Orange Pi 6.6.98-sun60iw2) ship without uinput. Build it from
# the kernel.org source of the running version against the vendor headers,
# which Orange Pi images keep in /opt.
if ! modprobe uinput 2>/dev/null; then
  kver="$(uname -r)"
  if [ ! -d "/lib/modules/${kver}/build" ]; then
    headers_deb="$(find /opt -maxdepth 1 -name 'linux-headers-*.deb' | head -n 1)"
    if [ -n "$headers_deb" ]; then
      dpkg -i "$headers_deb"
    else
      echo "No uinput and no kernel headers: the touch bridge cannot run." >&2
    fi
  fi
  if [ -d "/lib/modules/${kver}/build" ]; then
    apt-get install -y --no-install-recommends build-essential bc flex bison libssl-dev libelf-dev curl
    src="$(mktemp -d)"
    mkdir -p "$src/misc"
    base="https://git.kernel.org/pub/scm/linux/kernel/git/stable/linux.git/plain"
    tag="v${kver%%-*}"
    curl -fsSL -o "$src/misc/uinput.c" "$base/drivers/input/misc/uinput.c?h=${tag}"
    curl -fsSL -o "$src/input-compat.h" "$base/drivers/input/input-compat.h?h=${tag}"
    echo "obj-m += uinput.o" >"$src/misc/Makefile"
    make -C "/lib/modules/${kver}/build" M="$src/misc" modules
    install -D -m 644 "$src/misc/uinput.ko" "/lib/modules/${kver}/extra/uinput.ko"
    depmod -a
    rm -rf "$src"
    modprobe uinput
  fi
fi
echo uinput >/etc/modules-load.d/comanda-uinput.conf

echo "==> Touch bridge"
# Touch panels stuck in "mouse" mode (no hid-multitouch in the kernel) make a
# drag select text instead of scrolling. The bridge replays them as a real
# touchscreen; with no such panel plugged in it only rescans every 5 s.
install -m 755 "$HERE/touch-bridge.py" /usr/local/bin/comanda-touch-bridge
cat >/etc/systemd/system/comanda-touch-bridge.service <<'EOF'
[Unit]
Description=Comanda: absolute-mouse touch panels as a real touchscreen
Before=getty@tty1.service

[Service]
ExecStart=/usr/bin/python3 /usr/local/bin/comanda-touch-bridge
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable comanda-touch-bridge.service
systemctl restart comanda-touch-bridge.service

echo "==> Invisible cursor"
# Touch panels that report as a mouse make Cage and Chromium draw a pointer.
# The kiosk user's default cursor theme is a single transparent 1x1 Xcursor,
# linked under every name Cage or Chromium may ask for.
cursor_dir="/home/${KIOSK_USER}/.icons/default/cursors"
mkdir -p "$cursor_dir"
printf '[Icon Theme]\nName=default\n' >"/home/${KIOSK_USER}/.icons/default/index.theme"
printf 'Xcur\x10\x00\x00\x00\x00\x00\x01\x00\x01\x00\x00\x00\x02\x00\xfd\xff\x18\x00\x00\x00\x1c\x00\x00\x00\x24\x00\x00\x00\x02\x00\xfd\xff\x18\x00\x00\x00\x01\x00\x00\x00\x01\x00\x00\x00\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00' \
  >"$cursor_dir/left_ptr"
for name in default arrow top_left_arrow pointer hand1 hand2 text xterm wait watch \
  progress left_ptr_watch crosshair move grab grabbing all-scroll not-allowed no-drop \
  help context-menu cell vertical-text alias copy zoom-in zoom-out col-resize row-resize \
  ns-resize ew-resize nesw-resize nwse-resize n-resize s-resize e-resize w-resize \
  ne-resize nw-resize se-resize sw-resize sb_h_double_arrow sb_v_double_arrow fleur; do
  ln -sf left_ptr "$cursor_dir/$name"
done
chown -R "${KIOSK_USER}:" "/home/${KIOSK_USER}/.icons"

if [ "$INSTALL_RECEIPT_PRINTER" = "1" ]; then
  echo "==> Receipt printer service"
  # The printer is driven through usbfs (this kernel has no usblp), so the service
  # user only needs the group lp, which owns the USB device nodes.
  printer_conf="/etc/default/comanda-receipt-printer"
  if ! id -u comanda-printer >/dev/null 2>&1; then
    useradd --system --no-create-home --shell /usr/sbin/nologin comanda-printer
  fi
  usermod -aG lp comanda-printer
  install -m 755 "$HERE/receipt-printer.py" /usr/local/bin/comanda-receipt-printer
  install -m 644 "$HERE/comanda-receipt-printer.service" \
    /etc/systemd/system/comanda-receipt-printer.service
  # Never overwrite settings someone filled in. The secret is typed into this file by
  # hand, so it never passes through a command line or the shell history.
  if [ ! -e "$printer_conf" ]; then
    (
      umask 077
      cat >"$printer_conf" <<'EOF'
# Settings of comanda-receipt-printer. Mode 0600, owned by root: systemd reads this file
# before the service drops to its own user.
# Fill in the three lines below with an editor, then:
#   systemctl restart comanda-receipt-printer

# Address of the Core API, http or https (plain http only for a bench test).
COMANDA_PRINT_API_URL=
# The kiosk device this board is paired with.
COMANDA_PRINT_DEVICE_ID=
# Its secret.
COMANDA_PRINT_DEVICE_SECRET=

# Optional. The values shown are the defaults.
# COMANDA_PRINT_CODE_PAGE=2
# COMANDA_PRINT_CODEC=cp850
# COMANDA_PRINT_FEED_LINES=4
# Needed only when more than one USB printer is plugged in: vendor:product from lsusb.
# COMANDA_PRINT_USB_ID=
EOF
    )
    chown root:root "$printer_conf"
    chmod 600 "$printer_conf"
  else
    echo "Keeping the existing $printer_conf"
  fi
  systemctl daemon-reload
  systemctl enable comanda-receipt-printer.service
  systemctl restart comanda-receipt-printer.service
fi

echo "==> Done. Reboot to start the kiosk: systemctl reboot"

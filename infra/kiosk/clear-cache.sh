#!/usr/bin/env bash
# Clears the kiosk Chromium's caches (service worker, HTTP, code and GPU caches)
# and restarts the kiosk, so a new opening photo or app shell shows at once.
# Keeps cookies, so the device stays paired. Installed by setup-kiosk.sh as
# /usr/local/bin/comanda-kiosk-clear-cache; run as root.
set -euo pipefail

KIOSK_USER="${KIOSK_USER:-kiosk}"
profile="/home/${KIOSK_USER}/.config/comanda-chromium"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root (sudo)." >&2
  exit 1
fi

systemctl stop getty@tty1
pkill -u "$KIOSK_USER" chromium || true
pkill -x Xorg || true
sleep 1
rm -rf "$profile/Default/Service Worker" "$profile/Default/Cache" "$profile/Default/Code Cache" \
  "$profile/Default/GPUCache" "$profile/GrShaderCache" "$profile/GraphiteDawnCache" \
  "/home/${KIOSK_USER}/.cache/comanda-chromium"
systemctl start getty@tty1
echo "Caches cleared; the kiosk is starting again."

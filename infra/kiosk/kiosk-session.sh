#!/usr/bin/env bash
# Runs on tty1 after autologin (installed as /usr/local/bin/comanda-kiosk).
# Starts Chromium in kiosk mode on a bare display server and restarts it if it
# ever exits. DISPLAY_SERVER picks the server:
#   cage  Cage (Wayland), the default. Software rendering on boards whose GPU
#         stack has no Wayland support.
#   xorg  Xorg, no window manager. Used with the Orange Pi PowerVR BXM stack
#         (gpu-orangepi-bxm.sh): its GBM refuses the scanout buffers Chromium
#         asks for on Wayland, while X11 + EGL runs on the GPU.
set -u

# shellcheck source=/dev/null
. /etc/default/comanda-kiosk

PROFILE_DIR="$HOME/.config/comanda-chromium"
DISPLAY_SERVER="${DISPLAY_SERVER:-cage}"

# The invisible cursor theme written by setup-kiosk.sh (~/.icons/default).
export XCURSOR_THEME=default XCURSOR_SIZE=24

# shellcheck disable=SC2054 # the comma belongs to --disable-features' value
chromium_args=(
  --kiosk
  --user-data-dir="$PROFILE_DIR"
  --no-first-run
  --noerrdialogs
  --disable-infobars
  --disable-session-crashed-bubble
  --disable-features=Translate,TouchpadOverscrollHistoryNavigation
  --overscroll-history-navigation=0
  --disable-pinch
  --password-store=basic
  --check-for-update-interval=31536000
)
if [ -n "${INSECURE_ORIGIN:-}" ]; then
  chromium_args+=(--unsafely-treat-insecure-origin-as-secure="$INSECURE_ORIGIN")
fi
if [ "${DEBUG:-0}" = "1" ]; then
  chromium_args+=(--remote-debugging-port=9222 --remote-allow-origins=*)
fi

if [ "$DISPLAY_SERVER" = "xorg" ]; then
  # ANGLE on EGL + OpenGL ES: "gles" alone still goes through GLX, which is the
  # system's software Mesa. The blocklist does not know this GPU.
  chromium_args+=(--ozone-platform=x11 --use-gl=angle --use-angle=gles-egl --ignore-gpu-blocklist)

  # Inside X: no blanking, rotate, then size the window to the screen, since
  # there is no window manager to honour --kiosk. ROTATE keeps its Wayland
  # meaning (wlr-randr transform, counter-clockwise), so 90 is xrandr's "left"
  # (checked on the Orange Pi: "right" showed the screen upside down).
  # shellcheck disable=SC2016 # expanded by the inner shell, inside X
  inner='
    xset s off s noblank -dpms
    case "${ROTATE:-0}" in
      90) xrandr -o left ;;
      180) xrandr -o inverted ;;
      270) xrandr -o right ;;
    esac
    size="$(xrandr | sed -n "s/^Screen 0:.*current \([0-9]*\) x \([0-9]*\),.*/\1,\2/p")"
    exec chromium --window-position=0,0 --window-size="${size:-1080,1920}" "$@"
  '
  while true; do
    # Same restart and journal as with Cage below.
    ROTATE="${ROTATE:-0}" xinit /bin/sh -c "$inner" chromium "${chromium_args[@]}" "$KIOSK_URL" \
      -- :0 vt1 -keeptty -nocursor -nolisten tcp 2>&1 | systemd-cat -t comanda-kiosk
    sleep 2
  done
fi

chromium_args+=(--ozone-platform=wayland)
# Inside Cage: rotate the output if asked, then hand over to Chromium.
# shellcheck disable=SC2016 # expanded by the inner shell, inside Cage
inner='
  if [ "${ROTATE:-0}" != "0" ]; then
    output="$(wlr-randr | head -n 1 | cut -d " " -f 1)"
    wlr-randr --output "$output" --transform "$ROTATE"
  fi
  exec chromium "$@"
'

while true; do
  # A crash or a closed window brings Chromium back after 2 s; the guest never
  # sees a desktop. What Cage and Chromium print goes to the journal, so a start
  # that fails can be read over SSH: journalctl -t comanda-kiosk -b
  ROTATE="${ROTATE:-0}" cage -- sh -c "$inner" chromium "${chromium_args[@]}" "$KIOSK_URL" 2>&1 |
    systemd-cat -t comanda-kiosk
  sleep 2
done

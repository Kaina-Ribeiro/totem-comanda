# Kiosk board setup (COM-11, COM-200)

Turns an ARM board (Orange Pi or Raspberry Pi) with Debian into the Comanda kiosk: it boots
straight into Chromium in kiosk mode, inside Cage, with no desktop. The app itself stays on the
server (thin client, see `docs/plan.md`): updating it never means re-flashing a card.

First run on real hardware: 9 Dec 2026, Orange Pi 4 Pro (Allwinner A733, 4 GB) with the vendor
image `Orangepi4pro_1.1.0_debian_trixie_server_linux6.6.98` and a 15.6" USB-C portable touch
monitor (XXIIXXII SP125, panel USB id `27c0:0859`). The full field note, with every problem and
how it was found, is in the Core API repository: `notes/2026-12-09-kiosk-board-orange-pi-touch-monitor.md`.

## 1. Install

1. Flash Debian (arm64) for the board. For the Orange Pi 4 Pro use the vendor **server** image
   (Armbian has none that boots reliably yet); check its `.img.sha`, then on a Mac:
   `diskutil unmountDisk /dev/diskN` and
   `sudo dd if=<image>.img of=/dev/rdiskN bs=4m status=progress && sync && diskutil eject /dev/diskN`.
2. First boot with HDMI and a USB keyboard (vendor login `orangepi` / `orangepi`): `passwd`,
   connect the network (`sudo nmcli dev wifi connect "SSID" password "PASS"`, or a cable),
   note `hostname -I`. From the dev machine, `ssh-copy-id orangepi@<board-ip>`.
3. Copy this folder to the board and run, as root:

   ```bash
   sudo env KIOSK_URL=https://comanda-itodev.13-140-33-41.sslip.io/kiosk ROTATE=90 DEBUG=1 ./setup-kiosk.sh
   ```

   - `KIOSK_URL`: the Next.js server as the board sees it (itodev for tests, prod later).
   - `ROTATE=90|180|270`: the screen's rotation; touch is rotated to match through a udev
     calibration matrix. Measured on the Orange Pi + SP125: `90`. 180 and 270 are untested;
     `TOUCH_MATRIX="a b c d e f"` overrides the matrix if taps land in the wrong place.
     Changing `ROTATE` later means re-running the script.
   - `INSECURE_ORIGIN`: only while testing over plain HTTP on the LAN, so the service worker
     can register. Leave it empty with HTTPS.
   - `DEBUG=1` opens Chromium remote debugging on port 9222 (localhost) for the measurements
     below. Turn it off for real use.
   - `DISPLAY_SERVER=cage|xorg`: Cage (Wayland) by default; re-runs keep the current value.
4. **Orange Pi 4 Pro only:** turn on the GPU with `sudo ./gpu-orangepi-bxm.sh` (section 3).
   Without it Chromium draws everything on the CPU and the kiosk is slow.
5. `systemctl reboot`. The board lands on `/setup` the first time: type the device id and secret
   (USB keyboard). The pairing cookie survives reboots.

Settings live in `/etc/default/comanda-kiosk`; edit and `systemctl restart getty@tty1` to apply
(except `ROTATE`, see above). SSH logins get a normal shell; only the physical console (tty1)
starts the kiosk. Re-running the script is safe.

## 2. What the script sets up

| Piece | Where | Why |
|:--|:--|:--|
| Chromium session on Cage (Wayland) or Xorg (`DISPLAY_SERVER`), restarted 2 s after any exit | `/usr/local/bin/comanda-kiosk` | single app, no desktop, no window manager |
| Cache cleaner | `/usr/local/bin/comanda-kiosk-clear-cache` | section 4 |
| Autologin of `kiosk` on tty1 | `/etc/systemd/system/getty@tty1.service.d/zz-comanda-kiosk.conf` | `zz-` sorts after vendor drop-ins: Orange Pi ships `getty@.service.d/override.conf`, which autologins its own user after a 10 s sleep |
| Chromium managed policies | `/etc/chromium/policies/managed/comanda-kiosk.json` | no "save password", translate, autofill or spellcheck prompts (the `Translate` feature flag alone did not stop the bubble) |
| Touch rotation | `/etc/udev/rules.d/99-comanda-touch.rules` | `LIBINPUT_CALIBRATION_MATRIX` for `ROTATE`; libinput applies it to absolute devices only |
| Touch bridge | `/usr/local/bin/comanda-touch-bridge`, `comanda-touch-bridge.service` | see below |
| uinput module, built if the kernel lacks it | `/lib/modules/<kver>/extra/uinput.ko`, `/etc/modules-load.d/comanda-uinput.conf` | the bridge needs it; tied to the running kernel, so re-run the script after a kernel update |
| Invisible cursor theme for `kiosk` | `~kiosk/.icons/default` | panels that report as a mouse make Cage draw a pointer |

### Touch panels stuck in mouse mode

Cheap USB-C portable touch monitors expose a multitouch interface and an absolute-mouse
interface. Without `hid-multitouch` in the kernel (the Orange Pi vendor kernel has
`# CONFIG_HID_MULTITOUCH is not set`) the panel sends every touch as a mouse, and Chromium reads a
drag as a mouse drag: it selects text instead of scrolling. Building `hid-multitouch` for the
vendor kernel did not help: the SP125 firmware kept sending on the mouse interface.

`touch-bridge.py` grabs every absolute pointer (ABS_X/ABS_Y + BTN_LEFT, no BTN_TOUCH) and replays
it through uinput as a single-touch, direct touchscreen, so Chromium scrolls like on a phone and
there is no pointer. It is an input shim of the operating system, not a Comanda service: it does
not talk to the network or the app. With no such panel plugged in it only rescans every 5 s.
Prefer a production monitor whose touch works as a standard multitouch device; then the bridge
finds nothing to do.

## 3. GPU on the Orange Pi 4 Pro

The vendor **server** image ships no GPU driver (no `pvrsrvkm`, no `/dev/dri/renderD*`, no
PowerVR user libraries), so Chromium renders on the CPU (`llvmpipe`). `gpu-orangepi-bxm.sh`:

1. builds `pvrsrvkm` (DDK 24.2.6603887) from Orange Pi's kernel tree, at the commit the 1.1.0
   image was built from, against the headers the image keeps in `/opt`; loaded at boot by
   `/etc/modules-load.d/comanda-gpu.conf`;
2. installs Orange Pi's user stack (firmware `rgx.fw.36.56.104.183`, Mesa-PVR EGL/GLES/GBM in
   `/usr/local/lib`, Xorg `modesetting` + `glamor` modules) from their packages repository,
   pinned and checked by SHA-256, and puts it before the system's Mesa
   (`/etc/ld.so.conf.d/00-pvr-priority.conf`; Chromium's GPU process drops `LD_LIBRARY_PATH`).
   The two Xorg modules replace Debian's through `dpkg-divert`, so upgrades keep them;
3. sets `DISPLAY_SERVER=xorg`. On Cage, the PVR GBM refuses the scanout buffers Chromium asks
   for and the browser dies; on Xorg, Chromium runs with
   `--use-gl=angle --use-angle=gles-egl --ignore-gpu-blocklist` (plain `gles` still goes through
   GLX, the system's software Mesa).

Checks: `chrome://gpu` (or CDP `SystemInfo.getInfo`) shows
`ANGLE (Imagination Technologies, PowerVR B-Series BXM-4-64, OpenGL ES 3.2 …)`, with compositing,
rasterization, WebGL and video decode enabled. The module is tied to the kernel: re-run the
script after a kernel update. The user stack is Imagination's proprietary driver: never ship it
in an image for others. Undo: delete the two `.conf` files above, `ldconfig`, set
`DISPLAY_SERVER=cage`, reboot.

On Xorg, `ROTATE` keeps its Wayland meaning: `90` is xrandr's `left` (with `right` the screen
was upside down), and the window is sized to the screen, since nothing honours `--kiosk`.

## 4. Operate

- Restart the kiosk: `sudo systemctl restart getty@tty1`.
- Clear Chromium's caches (after a new opening photo or app shell) without losing the pairing:
  `sudo comanda-kiosk-clear-cache`. It deletes the service worker, HTTP, code and GPU caches,
  keeps the cookies and restarts the kiosk.
- Change Wi-Fi on site: USB keyboard, `Ctrl+Alt+F2`, log in, `sudo nmtui`.

## 5. Measure

**DevTools on the board** (with `DEBUG=1`): on the dev machine, open an SSH tunnel
`ssh -L 9333:localhost:9222 orangepi@<board-ip>` (any free local port), then `chrome://inspect` →
Configure → `localhost:9333` → inspect the kiosk tab.

| What | How | Software (Cage) | GPU (Xorg) |
|:--|:--|:--|:--|
| JS shipped to the kiosk | `npm run analyze` in `apps/web` (route `/kiosk`, client) | Baseline 2026-10-30: ~181 KB gzip | same |
| Boot | `systemd-analyze` | 13.4 s to `multi-user.target` | 12.9 s |
| Attract, first load after boot | `performance.getEntriesByType('navigation')` | `load` 14.5 s | 1.9 s |
| Attract, reload | same | 1.6 s | 0.6 s |
| Idle frames | `requestAnimationFrame` counter, 3 s | 60 fps, worst 33 ms | 60 fps, worst 17 ms |
| Scrolling a menu with photos | DevTools → Rendering → FPS meter | felt slow | smooth to the eye (owner); not measured |
| Memory | `free -m` | 661 MB used of 3.8 GB | 723 MB |
| Renderer | `chrome://gpu` | `llvmpipe`, all `disabled_software` | PowerVR BXM-4-64, all enabled |

Measured on 9 Dec 2026, Orange Pi 4 Pro, itodev, Wi-Fi.

## 6. Done when

The board boots straight into the kiosk with no desktop visible, touch works (tap and scroll),
Chromium renders on the GPU, and the table above is filled in (the scroll frame rate is still to
measure).

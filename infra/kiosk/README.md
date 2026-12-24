# Kiosk board setup, step by step (COM-11, COM-200, COM-219)

Turns an ARM board (Orange Pi or Raspberry Pi) with Debian into the Comanda kiosk: it boots
straight into Chromium in kiosk mode, inside Cage (a compositor that shows one app and nothing
else) or a bare Xorg, with no desktop. The board is a thin client that opens the Next.js app's
address (see `docs/plan.md`), so updating the app never means re-flashing a card. Two small
services run beside Chromium: the touch bridge, an input shim that has nothing to do with the app
(section 4), and the optional print service (section 4), which prints the guest's order paper on a
USB thermal printer; a board without a printer does not install the latter.

This guide is for whoever has the board on the desk. It goes from an empty SD card to an order
placed on the board against the `itodev` stage.

> **First run on real hardware: 9 Dec 2026.** Orange Pi 4 Pro (Allwinner A733, 4 GB), vendor
> image `Orangepi4pro_1.1.0_debian_trixie_server_linux6.6.98`, and a 15.6" USB-C portable touch
> monitor (XXIIXXII SP125, touch panel USB id `27c0:0859`). Everything that broke there is fixed in
> this folder. The full field note, with how each problem was found, is in the Core API
> repository: `notes/2026-12-09-kiosk-board-orange-pi-touch-monitor.md`.

## 1. What you need

- The board, its power supply and a microSD card.
- The touch screen, connected as it will be in the shop: video (mini-HDMI on the SP125) and the
  touch's USB cable (its USB-C **data** port to a USB-A port of the board; without it there is no
  touch at all).
- A USB keyboard, used once to pair the device.
- Network on the board (a cable is simpler for the first run; Wi-Fi works too, section 3).
- A computer on the same network, with this repository checked out and an SSH client.

## 2. Put Debian on the card

1. Download a **Debian** image for the exact board model, arm64, **server or minimal** (no
   desktop). Debian 12 (bookworm) or 13 (trixie).
   - Not an Ubuntu-based image: there `chromium` is a snap, and the script is not made for it.
   - Orange Pi 4 Pro: the vendor **server** image (Armbian has none that boots reliably yet). Its
     kernel lacks the GPU driver, `uinput` and `hid-multitouch`; the scripts build what is needed
     (sections 4 and 5).
   - Other boards: prefer an image with a recent kernel. Cage needs the kernel's display driver
     (DRM/KMS); some vendor images with an old kernel do not have it (section 8).
2. Check the image's checksum (`.sha` next to it), then write it to the card (balenaEtcher,
   Raspberry Pi Imager or `dd`). On a Mac: `diskutil unmountDisk /dev/diskN`, then
   `sudo dd if=<image>.img of=/dev/rdiskN bs=4m status=progress && sync && diskutil eject /dev/diskN`.
3. Boot the board with the screen, the keyboard and the network connected. Log in with the user
   and password of the image's manual (Orange Pi: `orangepi` / `orangepi`), and change the
   password with `passwd`.
4. Write down the board model, the image's file name and the output of `uname -a`. Section 10
   asks for them.

## 3. Reach the board over SSH

On the board:

```bash
sudo nmcli dev wifi connect "SSID" password "PASS"   # only for Wi-Fi
ip -4 addr            # the board's address on the network
timedatectl           # "System clock synchronized: yes", or HTTPS fails later
systemctl enable --now ssh   # "Unit ssh.service not found": apt-get install -y openssh-server
```

On your computer, `ssh-copy-id <user>@<board-ip>`, then `ssh <user>@<board-ip>` must open a shell
without a password. Everything from here on is typed over SSH: after the next reboot the board's
own screen shows only the kiosk.

## 4. Install the kiosk

1. From your computer, at the root of this repository, copy this folder to the board:

   ```bash
   scp -r infra/kiosk <user>@<board-ip>:kiosk
   ```

2. On the board, as root, run the setup pointing at `itodev`:

   ```bash
   cd kiosk
   sudo env KIOSK_URL=https://comanda-itodev.13-140-33-41.sslip.io/kiosk ROTATE=90 DEBUG=1 bash ./setup-kiosk.sh
   ```

   Already root, or the image has no `sudo`: the same line without `sudo`.

   It installs Cage and Chromium, creates the user `kiosk`, makes it log in by itself on the
   board's screen and start the kiosk there. Running it again is safe: it rewrites the same files.

3. **Orange Pi 4 Pro:** turn on the GPU before rebooting (section 5).
4. `sudo systemctl reboot`.

What each setting does (they are saved in `/etc/default/comanda-kiosk`):

| Setting | Value | When |
|:--|:--|:--|
| `KIOSK_URL` | The kiosk's address as the board sees it, ending in `/kiosk` | Always |
| `ROTATE` | `90`, `180` or `270` | The picture comes up sideways or upside down. The touch is rotated with it (udev calibration matrix). Orange Pi + SP125: `90`; 180 and 270 are untested |
| `TOUCH_MATRIX` | Six numbers, `"a b c d e f"` | Only if taps still land in the wrong place after `ROTATE`: overrides the matrix |
| `DISPLAY_SERVER` | `cage` (default) or `xorg` | `gpu-orangepi-bxm.sh` sets `xorg`. Re-runs of the setup keep the current value |
| `DEBUG` | `1` opens Chromium remote debugging on port 9222, for section 9 | Only while testing. `0` in the shop |
| `INSECURE_ORIGIN` | `http://<dev-machine-ip>:3000` | Only when `KIOSK_URL` is plain HTTP on the LAN (below) |
| `INSTALL_RECEIPT_PRINTER` | `1` | Only on a board that has the thermal printer: also installs the print service (below). Not saved in `/etc/default/comanda-kiosk`; leave it out and nothing about the printer changes |

To change one later: edit `/etc/default/comanda-kiosk` and `sudo systemctl restart getty@tty1`.
`ROTATE` and `TOUCH_MATRIX` are the exception: re-run the setup with the new value (the touch
rotation is written to a udev rule).

**Against a dev machine instead of `itodev`.** With `npm run dev` and the mock running on a
computer of the same network (root `README.md`), use
`KIOSK_URL=http://<dev-machine-ip>:3000/kiosk INSECURE_ORIGIN=http://<dev-machine-ip>:3000`.
`INSECURE_ORIGIN` lets the service worker (the offline screen) register without HTTPS.

### What the setup puts on the board

| Piece | Where | Why |
|:--|:--|:--|
| Chromium session on Cage or Xorg (`DISPLAY_SERVER`), restarted 2 s after any exit | `/usr/local/bin/comanda-kiosk` | One app, no desktop, no window manager |
| Cache cleaner | `/usr/local/bin/comanda-kiosk-clear-cache` | Section 8 |
| Autologin of `kiosk` on tty1 | `/etc/systemd/system/getty@tty1.service.d/zz-comanda-kiosk.conf` | `zz-` sorts after vendor drop-ins: Orange Pi ships `getty@.service.d/override.conf`, which logs its own user in after a 10 s sleep |
| Chromium managed policies | `/etc/chromium/policies/managed/comanda-kiosk.json` | No "save password", translate, autofill or spellcheck prompts (the `Translate` feature flag alone did not stop the bubble) |
| Touch rotation | `/etc/udev/rules.d/99-comanda-touch.rules` | `LIBINPUT_CALIBRATION_MATRIX` for `ROTATE`; libinput applies it to absolute devices only |
| Touch bridge | `/usr/local/bin/comanda-touch-bridge`, `comanda-touch-bridge.service` | Below |
| `uinput` module, built if the kernel lacks it | `/lib/modules/<kver>/extra/uinput.ko`, `/etc/modules-load.d/comanda-uinput.conf` | The bridge needs it. Tied to the running kernel: re-run the setup after a kernel update |
| Invisible cursor theme for `kiosk` | `~kiosk/.icons/default` | Panels that report as a mouse make Cage draw a pointer |
| Print service, only with `INSTALL_RECEIPT_PRINTER=1` | `/usr/local/bin/comanda-receipt-printer`, `comanda-receipt-printer.service`, user `comanda-printer`, settings in `/etc/default/comanda-receipt-printer` | Below |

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

### The print service (optional)

`receipt-printer.py` prints the guest's order paper. The Core API keeps a queue of papers for each
kiosk device; the service signs in as the kiosk device the board is paired with, fetches the oldest
waiting paper, checks the printer, prints it, and only then tells the API it is printed. A paper
that was not confirmed is offered again, so a printer that is off or out of paper loses nothing
while the paper is younger than 10 minutes (older ones are dropped on purpose: the guest has left).

- **Standard library only.** Nothing is installed with `apt`. It runs as its own user
  `comanda-printer`, in the group `lp`, never as root.
- **Why usbfs.** The Orange Pi 4 Pro's vendor kernel has no `usblp` (`CONFIG_USB_PRINTER` is not
  set): there is no `/dev/usb/lp0`. The service finds the printer in sysfs (the USB interface of
  class 07, its number and its endpoints are read, never fixed), claims the interface and writes
  through `/dev/bus/usb/BBB/DDD`, which is `root:lp 0664`.
- **Printers.** USB only. The POS-58 (`0416:5011`) answers the status commands, so the service
  holds a paper back when the roll is out or the cover is open. The BT58 (`0483:5720`) prints over
  USB too, but its status answers are noise, so it prints even with no paper. The paper is 32
  columns wide.
- **What it prints, and when.** One paper per new kiosk order, as soon as the API queues it. The API
  only queues papers when its destination is set to the local printer; until then nothing arrives
  and the service only polls.

**Install.** Plug the printer into a USB port, then run the setup with the option (re-running is
safe; the settings file is never overwritten):

```bash
sudo env KIOSK_URL=https://comanda-itodev.13-140-33-41.sslip.io/kiosk ROTATE=90 INSTALL_RECEIPT_PRINTER=1 bash ./setup-kiosk.sh
```

**Configure.** The setup writes `/etc/default/comanda-receipt-printer` (mode `0600`, owner root,
empty) only if it does not exist. systemd reads it as root before the service drops to its own user,
so the service user cannot read it. Edit it with an editor (`sudo nano`): never put the secret on a
command line. Then `sudo systemctl restart comanda-receipt-printer`; the settings are read once, at
start.

| Key | Needed | Meaning |
|:--|:--|:--|
| `COMANDA_PRINT_API_URL` | yes | Base address of the Core API, `http` or `https` (plain `http` for a bench test only). Redirects are not followed |
| `COMANDA_PRINT_DEVICE_ID` | yes | The kiosk device the board is paired with (section 6) |
| `COMANDA_PRINT_DEVICE_SECRET` | yes | Its secret. Several tokens per device are allowed, so the kiosk page and the service do not disturb each other |
| `COMANDA_PRINT_CODE_PAGE` | no, `2` | The ESC/POS code page number (`ESC t n`) |
| `COMANDA_PRINT_CODEC` | no, `cp850` | The Python codec that matches the code page; characters it cannot encode print as `?` |
| `COMANDA_PRINT_FEED_LINES` | no, `4` | Lines fed after the paper (there is no cutter) |
| `COMANDA_PRINT_USB_ID` | only with two printers | `vendor:product` from `lsusb` |

**Check.** Everything goes to the journal, one line per event, `order=<number> outcome=<word>`
(`-` when no order is involved). Never the paper's text, the token or the secret. A state that
repeats (printer absent, API unreachable, paper held back) is logged once, when it starts and when it
ends; an idle poll logs nothing. A line that needs attention may end in `detail=<cause>`: an errno
name (`EACCES`, `EBUSY`, `ENODEV`, `ETIMEDOUT`), `partial <sent>/<total>` for a short write, the
exception class for an unreachable API, or the function and line (`step:123`) of an unexpected
error. Never a message, address, token, secret or paper text. Failures are written at the journal's
error priority and holds, an absent printer and lost papers at warning priority, so
`sudo journalctl -u comanda-receipt-printer -p warning` shows only what needs attention.

```bash
systemctl status comanda-receipt-printer
sudo journalctl -u comanda-receipt-printer -b      # add -f to follow it live
lsusb                                              # the printer must be listed
```

A healthy start reads `printer_ready detail=<vendor:product>`, then `api_ok`. For an order:
`printed`, then `confirmed`. The other words are in the troubleshooting table of section 8.

## 5. Turn on the GPU (Orange Pi 4 Pro)

The vendor **server** image ships no GPU driver (no `pvrsrvkm`, no `/dev/dri/renderD*`, no
PowerVR user libraries), so Chromium draws every pixel on the CPU (`llvmpipe`): 14.5 s to the
opening screen after boot, and the photo stays blurred meanwhile. After section 4, on the board:

```bash
cd kiosk
sudo ./gpu-orangepi-bxm.sh      # about 5 min: it builds a kernel module
sudo systemctl reboot
```

What it does:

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

Check: `chrome://gpu` (or CDP `SystemInfo.getInfo`) shows
`ANGLE (Imagination Technologies, PowerVR B-Series BXM-4-64, OpenGL ES 3.2 …)`, with compositing,
rasterization, WebGL and video decode enabled.

- The module is tied to the kernel: re-run the script after a kernel update.
- The user stack is Imagination's proprietary driver: never ship it in an image for others.
- On Xorg, `ROTATE` keeps its Wayland meaning: `90` is xrandr's `left` (with `right` the screen
  was upside down). The window is sized to the screen, since nothing honours `--kiosk`.
- Undo: delete the two `.conf` files above, `sudo ldconfig`, set `DISPLAY_SERVER=cage`, reboot.

## 6. Pair the device

After the reboot the board shows **"Conectar aparelho"** (`/setup`), because this Chromium has
never been paired.

1. With the USB keyboard, type the **ID do aparelho** and the **Código secreto** of a kiosk device.
   On `itodev` the devices come from the Core API's seed: use the kiosk test login of the root
   `README.md` ("To pair a browser by hand").
2. Press **"Conectar aparelho"**. The opening screen of the kiosk appears.
3. Unplug the keyboard.

Pairing is done once. It is kept in a cookie of the Chromium profile
(`/home/kiosk/.config/comanda-chromium`) for 400 days and renewed on every visit, so it survives
reboots. It is lost when that folder is deleted or when `KIOSK_URL` moves to another host: pair
again.

What the screen says when pairing fails:

| Message | Meaning | What to do |
|:--|:--|:--|
| "ID ou código secreto incorretos." | The Core API refused the pair | Check both against the seed; the ID is upper case |
| "Este aparelho é de outro tipo." | The ID is of a kitchen screen | Use the kiosk device |
| "Este aparelho está desativado no back office." | The device is disabled | Enable it, or use another device |
| "Não foi possível falar com o servidor. Tente de novo." | The Next.js app did not reach the Core API | Check the stage from your computer: is the Core API app up? |

## 7. Check that it works

- [ ] Power on with no keyboard: the board reaches the kiosk's opening screen by itself, and no
      desktop, terminal or browser bar shows on the way.
- [ ] The picture is in portrait and fills the screen (1080x1920).
- [ ] A touch lands where the finger is, in the four corners too, and no pointer shows.
- [ ] Dragging a finger over the menu scrolls it (it does not select text).
- [ ] A whole order: touch to start, choose an item, pay (payment is simulated on `itodev`), see
      the order number.
- [ ] The order shows up on the kitchen screen: on another computer, open
      `https://comanda-itodev.13-140-33-41.sslip.io/setup` and pair it with the kitchen test login.
- [ ] Pull the network cable: the kiosk shows the offline screen. Plug it back: it returns.
- [ ] Reboot: it comes back to the kiosk, still paired.

On the Orange Pi 4 Pro (9 Dec 2026): boot, portrait, touch, scroll, no pointer and reboot checked;
the order, the kitchen and the offline screen not yet.

- [ ] Only with the print service and a printer, and the API's destination set to the local
      printer: an order placed on the board prints its paper (accents right, 32 columns), and the
      journal shows `printed` then `confirmed`. Not checked on the board yet (COM-219).

The payment terminal is not in this kit yet (phase 4, after the board).

## 8. Day to day, and when something breaks

- Restart the kiosk: `sudo systemctl restart getty@tty1`.
- Clear Chromium's caches (after a new opening photo or app shell) without losing the pairing:
  `sudo comanda-kiosk-clear-cache`. It deletes the service worker, HTTP, code and GPU caches,
  keeps the cookies and restarts the kiosk.
- Change Wi-Fi on site: USB keyboard, `Ctrl+Alt+F2`, log in, `sudo nmtui`.

The board's screen shows only the kiosk, so look from SSH. What Cage (or Xorg) and Chromium print
goes to the journal:

```bash
sudo journalctl -t comanda-kiosk -b      # this boot; add -f to follow it live
cat /etc/default/comanda-kiosk           # the settings in use
```

| What you see | Likely cause | What to do |
|:--|:--|:--|
| `apt-get` cannot install `chromium` or `cage` | The image is not Debian, or has no network | `cat /etc/os-release`; use a Debian image |
| A login prompt or a blinking cursor, no kiosk | Cage could not start | Read the journal. `ls /dev/dri` must list a `card0`: without it the image's kernel has no display driver, so try another image for the board (a mainline kernel, for example Armbian's Debian). `systemctl status seatd` must be active |
| The vendor's user logs in on the screen instead of the kiosk | A vendor autologin drop-in wins | `ls /etc/systemd/system/getty@tty1.service.d/`: the kiosk's `zz-comanda-kiosk.conf` must sort last |
| The kiosk starts and restarts every few seconds | Chromium exits right away | Read the journal for Chromium's last lines |
| Picture sideways or upside down | The screen reports landscape | Re-run the setup with `ROTATE=90` (or `270`) |
| Touches land in the wrong place | The calibration matrix does not fit this panel | Re-run the setup with `TOUCH_MATRIX` (the field note shows how it was measured with `evtest`) |
| No touch at all | The touch's USB cable is missing, or on the power-only port | `lsusb` must list the panel |
| Dragging selects text instead of scrolling, or a pointer shows | The panel is in mouse mode and the bridge is not running | `systemctl status comanda-touch-bridge`; `lsmod \| grep uinput` |
| Slow, the opening photo blurred for seconds | Software rendering | `chrome://gpu`; on the Orange Pi 4 Pro run section 5 |
| Chromium's "This site can't be reached" | No network or no DNS on the board | `curl -I "$KIOSK_URL"` over SSH. Some routers refuse `sslip.io` names: set the board's DNS to `1.1.1.1` |
| A certificate or privacy error page | The board's clock is wrong (no battery) | `timedatectl` must say the clock is synchronized |
| The kiosk asks to pair again after a reboot | The profile folder is not being kept | Check that `/home/kiosk/.config/comanda-chromium` exists and belongs to `kiosk` |
| An old opening photo or app version | Chromium's caches | `sudo comanda-kiosk-clear-cache` |
| No `/dev/usb/lp0` for the printer | Expected: this kernel has no `usblp`. The print service uses usbfs (`/dev/bus/usb`) instead | Nothing to fix; read the service's journal instead |
| `configuration_incomplete detail=<keys>` | The settings file still has an empty key (the template is empty on purpose) or a wrong value | Fill in the keys named, then `sudo systemctl restart comanda-receipt-printer` |
| `printer_absent` | The printer is off, unplugged, or not a USB printer interface | `lsusb`; `grep -l 07 /sys/bus/usb/devices/*:*/bInterfaceClass` must list an interface |
| `printer_ambiguous` | Two printers plugged in and no `COMANDA_PRINT_USB_ID` | Set it to one of the ids in the log line, restart the service |
| `printer_unavailable` | The interface cannot be opened or claimed | `id comanda-printer` must list `lp`; `ls -l /dev/bus/usb/*/*` must show `root lp`; unplug and plug the printer, and restart the service |
| `invalid_credentials`, `device_disabled` | The device id or secret is wrong, or the device was disabled in the back office | Check the file against the device (section 6); it retries once a minute |
| `unauthorized` | The API refuses a token it just issued: the device is read-only, or it is not a kiosk device (for example a kitchen screen's credentials) | Use the kiosk device the board is paired with and make sure it is not read-only; it retries once a minute, and a paper already printed is never printed again |
| `unreachable detail=<Class>`, `http_<code>`, `redirect_refused`, `bad_response` | The Core API did not answer, or answered something that is not what the contract says (`detail` names the exception class) | `curl -s -o /dev/null -w '%{http_code}\n' "<COMANDA_PRINT_API_URL>/v2/receipts/next"` should print 401 (no token); use the final `https` address, as redirects are not followed |
| `held_no_paper`, `held_printer_error` | The printer says the roll is out, the cover is open or it has an error (only a clear answer holds a paper back) | Fix the printer: the same paper prints by itself while it is under 10 minutes old; later it shows `no_longer_offered` |
| `write_failed`, `status_failed` | The printer stopped answering mid-job | It tries again every few seconds while the paper is young. A torn paper may come out before a whole one |
| `unreadable_paper detail=<part>` | The API sent a paper that does not have the contract's shape (`detail` names the part: `paper`, `row`, `span`, `order number`) | Nothing prints. Compare the API and the program versions; report it with the order number if the log has one |
| `error_<Type> detail=<function>:<line>` | A bug or something unforeseen in the program | It waits 5 s and goes on. Send the line to whoever maintains the program |
| `confirm_failed detail=<cause>` | Printed, but the API did not confirm (`detail` is the API outcome of the last try) | It confirms on the next poll without printing again; a restart before that prints one duplicate |
| `confirm_not_found` | The API does not know the order (another device's, or deleted) | Nothing: it stops retrying and goes on |
| Paper prints with the roll out | The printer gives no clear status (BT58) | Expected for that model; use the POS-58 |
| Accents come out wrong | Code page and codec do not match the printer | Try `COMANDA_PRINT_CODE_PAGE=3` with `COMANDA_PRINT_CODEC=cp860`, or `16` with `cp1252`, then restart the service |

To get the normal login prompt back on the board's screen, remove
`/etc/systemd/system/getty@tty1.service.d/zz-comanda-kiosk.conf` and reboot. Running
`setup-kiosk.sh` again puts the kiosk back.

## 9. Measure

These numbers decide whether this board is good enough before buying more.

**DevTools on the board** (with `DEBUG=1`): on your computer, open an SSH tunnel
`ssh -L 9333:localhost:9222 <user>@<board-ip>` (any free local port), then `chrome://inspect` →
Configure → `localhost:9333` → inspect the kiosk tab.

| What | How | Orange Pi 4 Pro, software (Cage) | Orange Pi 4 Pro, GPU (Xorg) |
|:--|:--|:--|:--|
| JS shipped to the kiosk | `npm run build` in `apps/web`, then `npm run analyze` (route `/kiosk`, client) | Baseline 2026-10-30: ~181 KB gzip (584 KB raw) | same |
| Boot | `systemd-analyze` | 13.4 s to `multi-user.target` | 12.9 s |
| Opening screen, first load after boot | `performance.getEntriesByType('navigation')`, `load` | 14.5 s | 1.9 s |
| Opening screen, reload | same | 1.6 s | 0.6 s |
| Idle frames | `requestAnimationFrame` counter, 3 s | 60 fps, worst 33 ms | 60 fps, worst 17 ms |
| Scrolling a menu with photos | DevTools → Rendering → FPS meter, scroll the menu screen | felt slow | smooth to the eye; not measured |
| Memory | `free -m` over SSH | 661 MB used of 3.8 GB | 723 MB; after 1 h not measured |
| GPU acceleration | `chrome://gpu` | `llvmpipe`, all `disabled_software` | PowerVR BXM-4-64, all enabled |

Measured on 9 Dec 2026, against `itodev`, over Wi-Fi.

## 10. What to send back

After the first run of a new board, send Kai (or put in the PR that fixes the kit):

1. Board model, image file name, `uname -a`.
2. Each thing that broke, the journal lines that showed it, and what fixed it.
3. Sections 7 and 9 filled in.
4. A photo of the kiosk running on the screen.

## 11. Done when

The board boots straight into the kiosk with no desktop visible, touch works (tap and scroll),
Chromium renders on the GPU, an order placed on it reaches the kitchen screen, and the table of
section 9 is filled in. On the Orange Pi 4 Pro the order, the kitchen, the offline screen and the
scroll frame rate are still to check.

# Kiosk board setup, step by step (COM-11)

Turns an ARM board (Orange Pi or Raspberry Pi) with Debian into the Comanda kiosk: it boots
straight into Chromium in kiosk mode, inside Cage (a compositor that shows one app and nothing
else), with no desktop. Nothing else of Comanda runs on the board: it is a thin client that opens
the Next.js app's address (see `docs/plan.md`).

This guide is for whoever has the board on the desk. It goes from an empty SD card to an order
placed on the board against the `itodev` stage.

> **Never run on a real board yet.** The scripts pass `bash -n` and ShellCheck, and their five
> packages exist in Debian 12 and 13 for arm64 (checked in containers, 9 Dec 2026). The first run
> on the Orange Pi is part of COM-11: expect something to break, fix it in this folder and update
> this file. Section 7 says how to see what broke; section 9 says what to send back.

## 1. What you need

- The board, its power supply and a microSD card.
- The touch screen, connected as it will be in the shop (video and the USB cable of the touch).
- A USB keyboard, used once to pair the device.
- Network on the board (cable is simpler for the first run).
- A computer on the same network, with this repository checked out and an SSH client.

## 2. Put Debian on the card

1. Download a **Debian** image for the exact board model, arm64, **server or minimal** (no
   desktop). Debian 12 (bookworm) or 13 (trixie).
   - Not an Ubuntu-based image: there `chromium` is a snap, and the script is not made for it.
   - Prefer an image with a recent kernel. Cage needs the kernel's display driver (DRM/KMS); some
     vendor images with an old kernel do not have it (see section 7).
2. Write it to the card (balenaEtcher, Raspberry Pi Imager or `dd`).
3. Boot the board with the screen, the keyboard and the network cable connected. Log in with the
   user and password of the image's manual, and change the password.
4. Write down the board model, the image's file name and the output of `uname -a`. Section 9
   asks for them.

## 3. Reach the board over SSH

On the board:

```bash
ip -4 addr            # the board's address on the network
timedatectl           # "System clock synchronized: yes", or HTTPS fails later
systemctl enable --now ssh   # "Unit ssh.service not found": apt-get install -y openssh-server
```

On your computer, `ssh <user>@<board-ip>` must open a shell. Everything from here on is typed over
SSH: after the next reboot the board's own screen shows only the kiosk.

## 4. Install the kiosk

1. From your computer, at the root of this repository, copy this folder to the board:

   ```bash
   scp -r infra/kiosk <user>@<board-ip>:kiosk
   ```

2. On the board, as root, run the setup pointing at `itodev`:

   ```bash
   cd kiosk
   sudo KIOSK_URL=https://comanda-itodev.13-140-33-41.sslip.io/kiosk DEBUG=1 bash ./setup-kiosk.sh
   ```

   Already root, or the image has no `sudo`: the same line without `sudo`.

   It installs Cage and Chromium, creates the user `kiosk`, makes it log in by itself on the
   board's screen and start the kiosk there. Running it again is safe: it rewrites the same files.

3. `sudo systemctl reboot`.

What each setting does (they are saved in `/etc/default/comanda-kiosk`):

| Setting | Value | When |
|:--|:--|:--|
| `KIOSK_URL` | The kiosk's address as the board sees it, ending in `/kiosk` | Always |
| `ROTATE` | `90`, `180` or `270` | The picture comes up sideways or upside down |
| `DEBUG` | `1` opens Chromium remote debugging on port 9222, for section 8 | Only while testing. `0` in the shop |
| `INSECURE_ORIGIN` | `http://<dev-machine-ip>:3000` | Only when `KIOSK_URL` is plain HTTP on the LAN (below) |

To change one later: edit `/etc/default/comanda-kiosk` and reboot.

**Against a dev machine instead of `itodev`.** With `npm run dev` and the mock running on a
computer of the same network (root `README.md`), use
`KIOSK_URL=http://<dev-machine-ip>:3000/kiosk INSECURE_ORIGIN=http://<dev-machine-ip>:3000`.
`INSECURE_ORIGIN` lets the service worker (the offline screen) register without HTTPS.

## 5. Pair the device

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

## 6. Check that it works

- [ ] Power on with no keyboard: the board reaches the kiosk's opening screen by itself, and no
      desktop, terminal or browser bar shows on the way.
- [ ] The picture is in portrait and fills the screen (1080x1920).
- [ ] A touch lands where the finger is, in the four corners too.
- [ ] A whole order: touch to start, choose an item, pay (payment is simulated on `itodev`), see
      the order number.
- [ ] The order shows up on the kitchen screen: on another computer, open
      `https://comanda-itodev.13-140-33-41.sslip.io/setup` and pair it with the kitchen test login.
- [ ] Pull the network cable: the kiosk shows the offline screen. Plug it back: it returns.
- [ ] Reboot: it comes back to the kiosk, still paired.

The payment terminal and the printers are not in this kit yet (phase 4, after the board).

## 7. When something breaks

The board's screen shows only the kiosk, so look from SSH. What Cage and Chromium print goes to
the journal:

```bash
sudo journalctl -t comanda-kiosk -b      # this boot; add -f to follow it live
cat /etc/default/comanda-kiosk           # the settings in use
```

| What you see | Likely cause | What to do |
|:--|:--|:--|
| `apt-get` cannot install `chromium` or `cage` | The image is not Debian, or has no network | `cat /etc/os-release`; use a Debian image |
| A login prompt or a blinking cursor, no kiosk | Cage could not start | Read the journal. `ls /dev/dri` must list a `card0`: without it the image's kernel has no display driver, so try another image for the board (a mainline kernel, for example Armbian's Debian). `systemctl status seatd` must be active |
| The kiosk starts and restarts every few seconds | Chromium exits right away | Read the journal for Chromium's last lines |
| Picture sideways or upside down | The screen reports landscape | `ROTATE=90` (or `270`) in `/etc/default/comanda-kiosk`, reboot |
| Touches land in the wrong place after `ROTATE` | The touch is not rotated with the picture | Not solved in this kit yet: report it (section 9) |
| Chromium's "This site can't be reached" | No network or no DNS on the board | `curl -I "$KIOSK_URL"` over SSH. Some routers refuse `sslip.io` names: set the board's DNS to `1.1.1.1` |
| A certificate or privacy error page | The board's clock is wrong (no battery) | `timedatectl` must say the clock is synchronized |
| The kiosk asks to pair again after a reboot | The profile folder is not being kept | Check that `/home/kiosk/.config/comanda-chromium` exists and belongs to `kiosk` |

To get the normal login prompt back on the board's screen, remove
`/etc/systemd/system/getty@tty1.service.d/autologin.conf` and reboot. Running `setup-kiosk.sh`
again puts the kiosk back.

## 8. Measure

These numbers decide whether this board is good enough before buying more. Fill them in here.

| What | How | Result |
|:--|:--|:--|
| JS shipped to the kiosk | `npm run build` in `apps/web`, then `npm run analyze` (route `/kiosk`, client) | Baseline 2026-10-30: ~181 KB gzip (584 KB raw) |
| Boot to opening screen | Stopwatch from power on to the photo on screen | |
| Opening screen → interactive | DevTools (below) → Performance → reload; time to `load` and first interaction | |
| Scrolling a menu with photos | DevTools → Rendering → FPS meter, scroll the menu screen | |
| Memory after 1 h on the opening screen | DevTools → Memory, or `free -m` over SSH | |
| GPU acceleration | Open `chrome://gpu` from DevTools, check "Hardware accelerated" | |

**DevTools on the board** (with `DEBUG=1`): on your computer, open an SSH tunnel
`ssh -L 9222:localhost:9222 <user>@<board-ip>`, then `chrome://inspect` → Configure →
`localhost:9222` → inspect the kiosk tab.

## 9. What to send back

After the first run, send Kai (or put in the PR that fixes the kit):

1. Board model, image file name, `uname -a`.
2. Each thing that broke, the journal lines that showed it, and what fixed it.
3. Sections 6 and 8 filled in.
4. A photo of the kiosk running on the screen.

## 10. Done when

The board boots straight into the kiosk with no desktop visible, an order placed on it reaches the
kitchen screen, and the table of section 8 is filled in.

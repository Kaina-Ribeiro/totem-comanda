#!/usr/bin/env python3
"""Turns a touch panel that reports as an absolute mouse into a real touchscreen.

Cheap USB-C portable touch monitors often fall back to a "mouse" HID interface
when the kernel has no hid-multitouch driver (the Orange Pi vendor kernel ships
without it). Chromium then reads a drag as a mouse drag and selects text
instead of scrolling. This bridge grabs every absolute pointer (ABS_X/ABS_Y +
BTN_LEFT, no BTN_TOUCH) and replays it as a single-touch, direct touchscreen
through uinput, so Cage and Chromium get touch events and draw no pointer.

Installed by setup-kiosk.sh as /usr/local/bin/comanda-touch-bridge and run by
comanda-touch-bridge.service (root). The udev calibration matrix written by
setup-kiosk.sh also applies to the virtual device, so screen rotation holds.
"""

import select
import sys
import time

from evdev import AbsInfo, InputDevice, UInput, ecodes as e, list_devices

RESCAN_SECONDS = 5
VIRTUAL_NAME = "Comanda touch bridge"


def is_absolute_pointer(dev):
    caps = dev.capabilities()
    abs_codes = {code for code, _ in caps.get(e.EV_ABS, [])}
    keys = set(caps.get(e.EV_KEY, []))
    return (
        dev.name != VIRTUAL_NAME
        and {e.ABS_X, e.ABS_Y} <= abs_codes
        and e.BTN_LEFT in keys
        and e.BTN_TOUCH not in keys
    )


def find_pointers():
    found = []
    for path in list_devices():
        try:
            dev = InputDevice(path)
        except OSError:
            continue
        if is_absolute_pointer(dev):
            found.append(dev)
        else:
            dev.close()
    return found


def make_touchscreen(source):
    absinfo = dict(source.capabilities(absinfo=True)[e.EV_ABS])
    x, y = absinfo[e.ABS_X], absinfo[e.ABS_Y]
    caps = {
        e.EV_KEY: [e.BTN_TOUCH],
        e.EV_ABS: [
            (e.ABS_X, x),
            (e.ABS_Y, y),
            (e.ABS_MT_SLOT, AbsInfo(0, 0, 0, 0, 0, 0)),
            (e.ABS_MT_TRACKING_ID, AbsInfo(0, 0, 65535, 0, 0, 0)),
            (e.ABS_MT_POSITION_X, x),
            (e.ABS_MT_POSITION_Y, y),
        ],
    }
    return UInput(caps, name=VIRTUAL_NAME, input_props=[e.INPUT_PROP_DIRECT])


class Bridge:
    """One physical absolute pointer → one virtual touchscreen."""

    def __init__(self, source):
        self.source = source
        self.out = make_touchscreen(source)
        self.source.grab()  # Cage stops seeing the mouse: no pointer, no clicks
        self.x = self.y = 0
        self.down = False
        self.pending_down = None
        self.moved = False
        self.tracking_id = 0

    def handle(self, ev):
        if ev.type == e.EV_ABS and ev.code == e.ABS_X:
            self.x, self.moved = ev.value, True
        elif ev.type == e.EV_ABS and ev.code == e.ABS_Y:
            self.y, self.moved = ev.value, True
        elif ev.type == e.EV_KEY and ev.code == e.BTN_LEFT:
            self.pending_down = ev.value != 0
        elif ev.type == e.EV_SYN and ev.code == e.SYN_REPORT:
            self.flush()

    def flush(self):
        # The panel sends the press and its position in the same frame, in any
        # order, so act only on a complete frame.
        w = self.out.write
        if self.pending_down is True and not self.down:
            self.down = True
            self.tracking_id = (self.tracking_id + 1) % 65536
            w(e.EV_ABS, e.ABS_MT_SLOT, 0)
            w(e.EV_ABS, e.ABS_MT_TRACKING_ID, self.tracking_id)
            self.write_position()
            w(e.EV_KEY, e.BTN_TOUCH, 1)
            self.out.syn()
        elif self.pending_down is False and self.down:
            self.down = False
            w(e.EV_ABS, e.ABS_MT_SLOT, 0)
            w(e.EV_ABS, e.ABS_MT_TRACKING_ID, -1)
            w(e.EV_KEY, e.BTN_TOUCH, 0)
            self.out.syn()
        elif self.down and self.moved:
            w(e.EV_ABS, e.ABS_MT_SLOT, 0)
            self.write_position()
            self.out.syn()
        # Hover moves (finger up) are dropped: a touchscreen has no hover.
        self.pending_down = None
        self.moved = False

    def write_position(self):
        w = self.out.write
        w(e.EV_ABS, e.ABS_MT_POSITION_X, self.x)
        w(e.EV_ABS, e.ABS_MT_POSITION_Y, self.y)
        w(e.EV_ABS, e.ABS_X, self.x)
        w(e.EV_ABS, e.ABS_Y, self.y)

    def close(self):
        for closer in (self.source.ungrab, self.source.close, self.out.close):
            try:
                closer()
            except OSError:
                pass


def run():
    bridges = {}
    while True:
        if not bridges:
            for dev in find_pointers():
                print(f"bridging {dev.path} ({dev.name})", flush=True)
                bridges[dev.fd] = Bridge(dev)
            if not bridges:
                time.sleep(RESCAN_SECONDS)
                continue
        readable, _, _ = select.select(list(bridges), [], [], RESCAN_SECONDS)
        for fd in readable:
            bridge = bridges[fd]
            try:
                for ev in bridge.source.read():
                    bridge.handle(ev)
            except OSError:  # unplugged
                print(f"lost {bridge.source.path}", flush=True)
                bridge.close()
                del bridges[fd]


if __name__ == "__main__":
    try:
        run()
    except KeyboardInterrupt:
        sys.exit(0)

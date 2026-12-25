"""Night mode: dim or switch off the screen's backlight on a schedule."""

import glob
import logging
import os
import threading
import time
from datetime import datetime

log = logging.getLogger(__name__)


def is_night(now_hhmm, start, end):
    """True if now is within [start, end), handling ranges that cross midnight."""
    if start == end:
        return False
    if start < end:
        return start <= now_hhmm < end
    return now_hhmm >= start or now_hhmm < end


class Backlight:
    """Controls /sys/class/backlight/* if present (the Pi DSI display exposes one)."""

    def __init__(self):
        override = os.environ.get("FAMILYCAL_BACKLIGHT")
        paths = [override] if override else sorted(glob.glob("/sys/class/backlight/*"))
        self.path = paths[0] if paths and os.path.isdir(paths[0]) else None
        self.max = 255
        self.last = None
        if self.path:
            try:
                with open(os.path.join(self.path, "max_brightness")) as f:
                    self.max = int(f.read().strip()) or 255
            except (OSError, ValueError):
                pass

    @property
    def available(self):
        return bool(self.path) and os.access(os.path.join(self.path, "brightness"), os.W_OK)

    def set_percent(self, pct):
        if not self.available or pct == self.last:
            return
        value = 0 if pct <= 0 else max(1, round(self.max * pct / 100))
        try:
            with open(os.path.join(self.path, "brightness"), "w") as f:
                f.write(str(value))
            bl_power = os.path.join(self.path, "bl_power")
            if os.access(bl_power, os.W_OK):
                with open(bl_power, "w") as f:
                    f.write("4" if pct <= 0 else "0")  # 4 = powered down
            self.last = pct
        except OSError as e:
            log.warning("Could not set backlight: %s", e)


class NightController:
    def __init__(self, config_store, backlight=None):
        self.config_store = config_store
        self.backlight = backlight or Backlight()
        self.wake_until = 0
        self.kiosk_seen = 0   # last time the on-screen calendar page checked in
        self._lock = threading.Lock()

    def kiosk_alive(self):
        """The calendar page polls every 20 s. If it hasn't for 90 s, it isn't on
        screen (still booting, or the browser crashed) and nothing could catch a
        touch to wake the screen, so night mode must not turn the backlight off."""
        return time.time() - self.kiosk_seen < 90

    def kiosk_checked_in(self):
        self.kiosk_seen = time.time()

    def state(self, now=None):
        cfg = self.config_store.get()["night"]
        now = now or datetime.now()
        night = cfg["enabled"] and is_night(now.strftime("%H:%M"), cfg["start"], cfg["end"])
        with self._lock:
            awake = night and time.time() < self.wake_until
        return {"night": night, "awake": awake, "mode": cfg["mode"],
                "dim_level": cfg["dim_level"], "hardware": self.backlight.available}

    def wake(self):
        minutes = self.config_store.get()["night"]["wake_minutes"]
        with self._lock:
            self.wake_until = time.time() + minutes * 60
        self.apply()

    def apply(self):
        cfg = self.config_store.get()["night"]
        s = self.state()
        if not s["night"] or s["awake"] or not self.kiosk_alive():
            self.backlight.set_percent(cfg["day_level"])
        elif cfg["mode"] == "dim":
            self.backlight.set_percent(cfg["dim_level"])
        else:
            self.backlight.set_percent(0)

    def restore(self):
        """Turn the screen back on (used when the server stops)."""
        self.backlight.last = None
        self.backlight.set_percent(self.config_store.get()["night"]["day_level"])

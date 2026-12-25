"""Loading, validating and saving the calendar's settings (data/config.json)."""

import copy
import json
import os
import re
import threading
import uuid

DATA_DIR = os.environ.get(
    "FAMILYCAL_DATA",
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data"),
)
CONFIG_PATH = os.path.join(DATA_DIR, "config.json")

HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def _id():
    return uuid.uuid4().hex[:10]


DEFAULTS = {
    "calendars": [],
    "tags": [
        {"id": "johnny", "enabled": True, "type": "prefix", "match": "Johnny",
         "color": "#8ecae6", "strip": False},
        {"id": "brittney", "enabled": True, "type": "prefix", "match": "Brittney",
         "color": "#f4a6c6", "strip": False},
    ],
    "display": {
        "week_start": "sunday",      # sunday | monday
        "time_format": "12h",        # 12h | 24h
        "temp_unit": "F",            # F | C
        "default_view": "week",      # day | week | month
        "idle_minutes": 3,
        "theme": "light",            # light | dark
        "rotation": 0,               # 0 | 90 | 180 | 270 degrees, for screens mounted upside down/sideways
        "default_event_color": "#9aa5b1",
        "seasonal": True,            # monthly themes (Christmas in December, ...)
        "seasonal_months": list(range(1, 13)),
        "holidays": True,            # small icons on holidays
    },
    "night": {
        "enabled": True,
        "start": "22:00",
        "end": "06:00",
        "mode": "off",               # off (screen dark) | dim
        "dim_level": 15,             # percent backlight in dim mode
        "day_level": 100,            # percent backlight during the day
        "wake_minutes": 2,           # how long a touch wakes the screen at night
    },
    "location": {"name": "", "latitude": None, "longitude": None},
    "refresh": {"calendar_minutes": 5, "weather_minutes": 30},
    "security": {"settings_password": ""},
}


class ConfigError(ValueError):
    pass


def _choice(value, options, default):
    return value if value in options else default


def _int(value, lo, hi, default):
    try:
        v = int(value)
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, v))


def _color(value, default):
    return value if isinstance(value, str) and HEX_COLOR.match(value) else default


def _float_or_none(value, lo, hi):
    if value in (None, ""):
        return None
    try:
        v = float(value)
    except (TypeError, ValueError):
        raise ConfigError("Latitude/longitude must be numbers")
    if not lo <= v <= hi:
        raise ConfigError("Latitude/longitude out of range")
    return v


def normalize(raw):
    """Return a complete, validated config built from `raw` (missing keys get defaults)."""
    if not isinstance(raw, dict):
        raise ConfigError("Config must be an object")
    d = DEFAULTS
    out = {}

    cals = []
    for c in raw.get("calendars", d["calendars"]) or []:
        if not isinstance(c, dict):
            continue
        url = str(c.get("url", "")).strip()
        if url.startswith("webcal://"):
            url = "https://" + url[len("webcal://"):]
        cals.append({
            "id": str(c.get("id") or _id()),
            "name": str(c.get("name", "")).strip() or "Calendar",
            "url": url,
            "color": _color(c.get("color"), "#4f86c6"),
            "enabled": bool(c.get("enabled", True)),
        })
    out["calendars"] = cals

    tags = []
    for t in raw.get("tags", d["tags"]) or []:
        if not isinstance(t, dict):
            continue
        match = str(t.get("match", "")).strip()
        if not match:
            continue
        tags.append({
            "id": str(t.get("id") or _id()),
            "enabled": bool(t.get("enabled", True)),
            "type": _choice(t.get("type"), ("prefix", "contains", "calendar"), "prefix"),
            "match": match,
            "color": _color(t.get("color"), "#9aa5b1"),
            "strip": bool(t.get("strip", False)),
        })
    out["tags"] = tags

    rd = raw.get("display", {}) or {}
    dd = d["display"]
    out["display"] = {
        "week_start": _choice(rd.get("week_start"), ("sunday", "monday"), dd["week_start"]),
        "time_format": _choice(rd.get("time_format"), ("12h", "24h"), dd["time_format"]),
        "temp_unit": _choice(rd.get("temp_unit"), ("F", "C"), dd["temp_unit"]),
        "default_view": _choice(rd.get("default_view"), ("day", "week", "month"), dd["default_view"]),
        "idle_minutes": _int(rd.get("idle_minutes"), 1, 120, dd["idle_minutes"]),
        "theme": _choice(rd.get("theme"), ("light", "dark"), dd["theme"]),
        "rotation": _choice(_int(rd.get("rotation"), 0, 270, 0), (0, 90, 180, 270), 0),
        "default_event_color": _color(rd.get("default_event_color"), dd["default_event_color"]),
        "seasonal": bool(rd.get("seasonal", dd["seasonal"])),
        "seasonal_months": sorted({int(m) for m in rd.get("seasonal_months", dd["seasonal_months"])
                                   if str(m).isdigit() and 1 <= int(m) <= 12}),
        "holidays": bool(rd.get("holidays", dd["holidays"])),
    }

    rn = raw.get("night", {}) or {}
    dn = d["night"]
    out["night"] = {
        "enabled": bool(rn.get("enabled", dn["enabled"])),
        "start": rn.get("start") if HHMM.match(str(rn.get("start", ""))) else dn["start"],
        "end": rn.get("end") if HHMM.match(str(rn.get("end", ""))) else dn["end"],
        "mode": _choice(rn.get("mode"), ("off", "dim"), dn["mode"]),
        "dim_level": _int(rn.get("dim_level"), 1, 100, dn["dim_level"]),
        "day_level": _int(rn.get("day_level"), 5, 100, dn["day_level"]),
        "wake_minutes": _int(rn.get("wake_minutes"), 1, 60, dn["wake_minutes"]),
    }

    rl = raw.get("location", {}) or {}
    out["location"] = {
        "name": str(rl.get("name", "")).strip(),
        "latitude": _float_or_none(rl.get("latitude"), -90, 90),
        "longitude": _float_or_none(rl.get("longitude"), -180, 180),
    }

    rr = raw.get("refresh", {}) or {}
    out["refresh"] = {
        "calendar_minutes": _int(rr.get("calendar_minutes"), 1, 1440, d["refresh"]["calendar_minutes"]),
        "weather_minutes": _int(rr.get("weather_minutes"), 10, 1440, d["refresh"]["weather_minutes"]),
    }

    rs = raw.get("security", {}) or {}
    out["security"] = {"settings_password": str(rs.get("settings_password", ""))}
    return out


class ConfigStore:
    """Thread-safe holder of the current config, persisted to disk."""

    def __init__(self, path=CONFIG_PATH):
        self.path = path
        self._lock = threading.Lock()
        self.rev = 1
        self._config = self._load()

    def _load(self):
        if os.path.exists(self.path):
            with open(self.path, encoding="utf-8") as f:
                return normalize(json.load(f))
        cfg = normalize(copy.deepcopy(DEFAULTS))
        self._write(cfg)
        return cfg

    def _write(self, cfg):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(cfg, f, indent=2)
        os.replace(tmp, self.path)
        try:
            os.chmod(self.path, 0o600)  # holds secret calendar URLs
        except OSError:
            pass

    def get(self):
        with self._lock:
            return copy.deepcopy(self._config)

    def save(self, raw):
        cfg = normalize(raw)
        with self._lock:
            self._write(cfg)
            self._config = cfg
            self.rev += 1
        return copy.deepcopy(cfg)

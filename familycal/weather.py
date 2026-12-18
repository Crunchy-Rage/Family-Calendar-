"""Weather forecast from Open-Meteo (free, no API key needed)."""

import logging
import math
import threading
import time
from datetime import date, datetime, timedelta

import requests

log = logging.getLogger(__name__)

FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"

# WMO weather codes -> (description, icon name used by the web page)
WMO = {
    0: ("Clear", "clear"), 1: ("Mostly clear", "clear"), 2: ("Partly cloudy", "partly"),
    3: ("Cloudy", "cloudy"), 45: ("Fog", "fog"), 48: ("Freezing fog", "fog"),
    51: ("Light drizzle", "drizzle"), 53: ("Drizzle", "drizzle"), 55: ("Heavy drizzle", "drizzle"),
    56: ("Freezing drizzle", "sleet"), 57: ("Freezing drizzle", "sleet"),
    61: ("Light rain", "rain"), 63: ("Rain", "rain"), 65: ("Heavy rain", "rain"),
    66: ("Freezing rain", "sleet"), 67: ("Freezing rain", "sleet"),
    71: ("Light snow", "snow"), 73: ("Snow", "snow"), 75: ("Heavy snow", "snow"),
    77: ("Snow grains", "snow"), 80: ("Rain showers", "rain"), 81: ("Rain showers", "rain"),
    82: ("Heavy showers", "rain"), 85: ("Snow showers", "snow"), 86: ("Snow showers", "snow"),
    95: ("Thunderstorm", "storm"), 96: ("Thunderstorm, hail", "storm"),
    99: ("Thunderstorm, hail", "storm"),
}


def describe(code):
    return WMO.get(int(code) if code is not None else -1, ("Unknown", "cloudy"))


def _r(v):
    return None if v is None else round(v)


def parse_forecast(data):
    """Reshape Open-Meteo's column arrays into per-day records."""
    out = {"current": None, "daily": {}, "hourly": {}}
    cur = data.get("current") or {}
    if cur:
        text, icon = describe(cur.get("weather_code"))
        out["current"] = {
            "temp": _r(cur.get("temperature_2m")),
            "feels_like": _r(cur.get("apparent_temperature")),
            "humidity": _r(cur.get("relative_humidity_2m")),
            "wind": _r(cur.get("wind_speed_10m")),
            "text": text, "icon": icon, "is_day": bool(cur.get("is_day", 1)),
        }
    dly = data.get("daily") or {}
    for i, day in enumerate(dly.get("time", [])):
        def g(key):
            arr = dly.get(key) or []
            return arr[i] if i < len(arr) else None
        text, icon = describe(g("weather_code"))
        out["daily"][day] = {
            "high": _r(g("temperature_2m_max")), "low": _r(g("temperature_2m_min")),
            "precip_chance": _r(g("precipitation_probability_max")),
            "precip_amount": g("precipitation_sum"),
            "wind": _r(g("wind_speed_10m_max")), "uv": g("uv_index_max"),
            "sunrise": (g("sunrise") or "")[11:16], "sunset": (g("sunset") or "")[11:16],
            "text": text, "icon": icon,
        }
    hr = data.get("hourly") or {}
    for i, ts in enumerate(hr.get("time", [])):
        def h(key):
            arr = hr.get(key) or []
            return arr[i] if i < len(arr) else None
        text, icon = describe(h("weather_code"))
        out["hourly"].setdefault(ts[:10], []).append({
            "time": ts[11:16], "temp": _r(h("temperature_2m")),
            "precip_chance": _r(h("precipitation_probability")),
            "icon": icon, "is_day": bool(h("is_day") if h("is_day") is not None else 1),
        })
    return out


def geocode(query):
    """Search for a city name or postal code. Returns a short list of matches."""
    r = requests.get(GEOCODE_URL, params={"name": query, "count": 8, "format": "json"}, timeout=15)
    r.raise_for_status()
    results = []
    for p in r.json().get("results", []) or []:
        label = ", ".join(x for x in (p.get("name"), p.get("admin1"), p.get("country_code")) if x)
        results.append({"name": label, "latitude": p["latitude"], "longitude": p["longitude"]})
    return results


class WeatherStore:
    def __init__(self, config_store, demo=False):
        self.config_store = config_store
        self.demo = demo
        self._lock = threading.Lock()
        self.data = None
        self.error = ""
        self.last_fetch = 0
        self.rev = 0
        self._key = None

    def refresh(self):
        cfg = self.config_store.get()
        loc, unit = cfg["location"], cfg["display"]["temp_unit"]
        try:
            if self.demo and loc["latitude"] is None:
                data = demo_weather(unit)
            elif loc["latitude"] is None or loc["longitude"] is None:
                with self._lock:
                    self.data, self.error = None, "Set your location in Settings to see weather"
                    self.rev += 1
                return
            else:
                params = {
                    "latitude": loc["latitude"], "longitude": loc["longitude"],
                    "current": "temperature_2m,apparent_temperature,relative_humidity_2m,"
                               "weather_code,wind_speed_10m,is_day",
                    "hourly": "temperature_2m,precipitation_probability,weather_code,is_day",
                    "daily": "weather_code,temperature_2m_max,temperature_2m_min,"
                             "precipitation_probability_max,precipitation_sum,sunrise,sunset,"
                             "wind_speed_10m_max,uv_index_max",
                    "temperature_unit": "fahrenheit" if unit == "F" else "celsius",
                    "wind_speed_unit": "mph" if unit == "F" else "kmh",
                    "precipitation_unit": "inch" if unit == "F" else "mm",
                    "timezone": "auto", "forecast_days": 16, "past_days": 7,
                }
                r = requests.get(FORECAST_URL, params=params, timeout=25)
                r.raise_for_status()
                data = parse_forecast(r.json())
            data["units"] = {"temp": unit, "wind": "mph" if unit == "F" else "km/h",
                             "precip": "in" if unit == "F" else "mm"}
            with self._lock:
                self.data, self.error, self.last_fetch = data, "", time.time()
                self._key = (loc["latitude"], loc["longitude"], unit)
                self.rev += 1
        except Exception as e:
            log.warning("Weather update failed: %s", e)
            with self._lock:
                # keep the old forecast on screen; just remember the error
                self.error = "Weather update failed (will retry)"
                self.rev += 1

    def settings_changed(self):
        cfg = self.config_store.get()
        key = (cfg["location"]["latitude"], cfg["location"]["longitude"], cfg["display"]["temp_unit"])
        return key != self._key

    def get(self):
        with self._lock:
            return {"data": self.data, "error": self.error, "last_fetch": self.last_fetch}


def demo_weather(unit):
    """Plausible made-up forecast for --demo mode."""
    today = date.today()
    codes = [0, 2, 3, 61, 2, 0, 71, 1, 3, 80, 0, 2, 45, 63, 1, 0]
    out = {"current": None, "daily": {}, "hourly": {}}
    conv = (lambda f: f) if unit == "F" else (lambda f: (f - 32) * 5 / 9)
    for i in range(-7, 16):
        d = today + timedelta(days=i)
        hi, lo = 44 + 8 * math.sin(i / 2.0), 30 + 6 * math.sin(i / 2.0 + 1)
        code = codes[i % len(codes)]
        text, icon = describe(code)
        chance = {61: 80, 63: 90, 71: 70, 80: 60, 3: 20, 45: 10}.get(code, 0)
        out["daily"][d.isoformat()] = {
            "high": round(conv(hi)), "low": round(conv(lo)), "precip_chance": chance,
            "precip_amount": 0.2 if chance > 50 else 0, "wind": 9 + i % 5, "uv": 2,
            "sunrise": "07:18", "sunset": "16:42", "text": text, "icon": icon,
        }
        hours = []
        for hh in range(24):
            t = lo + (hi - lo) * max(0.0, math.sin((hh - 6) / 16 * math.pi))
            hours.append({"time": f"{hh:02d}:00", "temp": round(conv(t)),
                          "precip_chance": chance if 10 <= hh <= 18 else chance // 3,
                          "icon": icon if 8 <= hh <= 17 or icon not in ("clear", "partly") else icon,
                          "is_day": 7 <= hh <= 16})
        out["hourly"][d.isoformat()] = hours
    now = datetime.now()
    nowtemp = out["hourly"][today.isoformat()][now.hour]["temp"]
    t0 = out["daily"][today.isoformat()]
    out["current"] = {"temp": nowtemp, "feels_like": nowtemp - 4, "humidity": 62, "wind": 8,
                      "text": t0["text"], "icon": t0["icon"], "is_day": 7 <= now.hour <= 16}
    return out

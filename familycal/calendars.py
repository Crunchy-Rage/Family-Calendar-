"""Download Google Calendar iCal feeds, expand recurring events, and serve them."""

import hashlib
import html
import logging
import os
import re
import threading
import time
from datetime import date, datetime, timedelta

import icalendar
import recurring_ical_events
import requests

from .tags import apply_tags

log = logging.getLogger(__name__)

# How much of each calendar is expanded ahead of time after every sync.
WINDOW_BACK_DAYS = 70
WINDOW_AHEAD_DAYS = 400

_TAG_RE = re.compile(r"<[^>]+>")
_BR_RE = re.compile(r"<\s*(br|/p|/div|/li)\s*/?>", re.I)


def clean_text(value):
    """Google descriptions are often HTML. Turn them into plain text."""
    if not value:
        return ""
    s = str(value)
    s = _BR_RE.sub("\n", s)
    s = _TAG_RE.sub("", s)
    s = html.unescape(s).replace("\r", "")
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def _local_midnight_ts(d):
    return time.mktime(datetime(d.year, d.month, d.day).timetuple())


def _is_all_day(v):
    return isinstance(v, date) and not isinstance(v, datetime)


def normalize_event(comp):
    """Turn one expanded VEVENT into a plain dict, or None to skip it."""
    if str(comp.get("STATUS", "")).upper() == "CANCELLED":
        return None
    if "DTSTART" not in comp:
        return None
    start = comp["DTSTART"].dt
    if "DTEND" in comp:
        end = comp["DTEND"].dt
    elif "DURATION" in comp:
        end = start + comp["DURATION"].dt
    else:
        end = start + timedelta(days=1) if _is_all_day(start) else start

    all_day = _is_all_day(start)
    if all_day:
        if isinstance(end, datetime):
            end = end.date()
        if end <= start:
            end = start + timedelta(days=1)
        start_ts, end_ts = _local_midnight_ts(start), _local_midnight_ts(end)
        start_s, end_s = start.isoformat(), end.isoformat()
    else:
        if not isinstance(end, datetime):
            end = datetime(end.year, end.month, end.day)
        # astimezone() with no argument converts to the Pi's local time (DST-aware);
        # naive "floating" times are treated as already local.
        start, end = start.astimezone(), end.astimezone()
        if end < start:
            end = start
        start_ts, end_ts = start.timestamp(), end.timestamp()
        start_s, end_s = start.isoformat(timespec="minutes"), end.isoformat(timespec="minutes")

    uid = str(comp.get("UID", ""))
    return {
        "uid": uid,
        "id": hashlib.sha1(f"{uid}|{start_s}".encode()).hexdigest()[:16],
        "title": str(comp.get("SUMMARY", "")).strip() or "(No title)",
        "start": start_s,
        "end": end_s,
        "all_day": all_day,
        "location": clean_text(comp.get("LOCATION")),
        "description": clean_text(comp.get("DESCRIPTION")),
        "_start_ts": start_ts,
        "_end_ts": end_ts,
    }


def expand(cal, range_start, range_end):
    """Expand a parsed calendar between two dates into normalized event dicts."""
    out = []
    for comp in recurring_ical_events.of(cal, skip_bad_series=True).between(range_start, range_end):
        try:
            ev = normalize_event(comp)
        except Exception:  # one odd event should never break the whole calendar
            log.exception("Skipping event that could not be read")
            continue
        if ev:
            out.append(ev)
    return out


def fetch_ics(url, timeout=25):
    """Get the .ics text from a URL (or a local file path / file:// URL)."""
    if url.startswith("file://"):
        url = url[len("file://"):]
    if url.startswith("/") or os.path.exists(url):
        with open(url, "rb") as f:
            return f.read()
    r = requests.get(url, timeout=timeout, headers={"User-Agent": "family-calendar/1.0"})
    r.raise_for_status()
    return r.content


class CalendarStore:
    def __init__(self, config_store, demo=False):
        self.config_store = config_store
        self.demo = demo
        self._lock = threading.Lock()
        self._parsed = {}      # calendar id -> icalendar.Calendar
        self._expanded = {}    # calendar id -> list of events in the cached window
        self._window = (None, None)
        self.status = {}       # calendar id -> {ok, error, last_sync, count}
        self.rev = 0
        self.last_sync = 0

    # ---- syncing -----------------------------------------------------------
    def _window_now(self):
        today = date.today()
        return today - timedelta(days=WINDOW_BACK_DAYS), today + timedelta(days=WINDOW_AHEAD_DAYS)

    def sync(self):
        cfg = self.config_store.get()
        calendars = [c for c in cfg["calendars"] if c["enabled"] and c["url"]]
        if self.demo and not calendars:
            calendars = [{"id": "demo", "name": "Demo", "url": "demo:", "color": "#4f86c6"}]
        ws, we = self._window_now()
        parsed, expanded, status = {}, {}, {}
        for c in calendars:
            cid = c["id"]
            try:
                raw = demo_ics() if c["url"] == "demo:" else fetch_ics(c["url"])
                cal = icalendar.Calendar.from_ical(raw)
                events = expand(cal, ws, we)
                parsed[cid], expanded[cid] = cal, events
                status[cid] = {"ok": True, "error": "", "last_sync": time.time(), "count": len(events)}
            except Exception as e:
                log.warning("Calendar %s failed to sync: %s", c["name"], e)
                prev = self.status.get(cid, {})
                # Keep showing the last good copy if we have one (e.g. Wi-Fi blip).
                if cid in self._parsed:
                    parsed[cid], expanded[cid] = self._parsed[cid], self._expanded.get(cid, [])
                status[cid] = {"ok": False, "error": _short_error(e),
                               "last_sync": prev.get("last_sync"), "count": len(expanded.get(cid, []))}
        with self._lock:
            changed = _signature(expanded) != _signature(self._expanded)
            self._parsed, self._expanded, self._window = parsed, expanded, (ws, we)
            self.status = status
            self.last_sync = time.time()
            if changed:
                self.rev += 1
        return status

    # ---- reading -----------------------------------------------------------
    def events_between(self, start, end):
        """Events overlapping [start, end) (dates), with colors from the tag rules."""
        cfg = self.config_store.get()
        cal_info = {c["id"]: c for c in cfg["calendars"]}
        if self.demo:
            cal_info.setdefault("demo", {"name": "Demo", "color": "#4f86c6"})
        with self._lock:
            ws, we = self._window
            parsed, expanded = dict(self._parsed), dict(self._expanded)
        lo, hi = _local_midnight_ts(start), _local_midnight_ts(end)
        in_window = ws is not None and start >= ws and end <= we

        out = []
        for cid, cal in parsed.items():
            info = cal_info.get(cid)
            if not info:
                continue
            events = expanded.get(cid, []) if in_window else expand(cal, start, end)
            for ev in events:
                if ev["_start_ts"] < hi and (ev["_end_ts"] > lo or
                                             (ev["_end_ts"] == ev["_start_ts"] == lo)):
                    color, shown, tag_id = apply_tags(
                        ev["title"], info["name"], info["color"], cfg["tags"],
                        cfg["display"]["default_event_color"])
                    item = {k: v for k, v in ev.items() if not k.startswith("_")}
                    item.update(calendar=info["name"], color=color, display_title=shown, tag=tag_id)
                    out.append((ev["_start_ts"], not ev["all_day"], shown.lower(), item))
        out.sort(key=lambda x: (x[0], x[1], x[2]))  # start time, all-day first, title
        return [x[3] for x in out]


def _signature(expanded):
    h = hashlib.sha1()
    for cid in sorted(expanded):
        for ev in expanded[cid]:
            h.update(f"{cid}{ev['id']}{ev['title']}{ev['end']}{ev['location']}{ev['description']}".encode())
    return h.hexdigest()


def _short_error(e):
    if isinstance(e, requests.HTTPError) and e.response is not None:
        code = e.response.status_code
        if code in (401, 403, 404):
            return f"HTTP {code}: check that the secret iCal address is correct"
        return f"HTTP {code}"
    if isinstance(e, requests.ConnectionError):
        return "Could not connect (no internet?)"
    if isinstance(e, requests.Timeout):
        return "Timed out"
    if isinstance(e, ValueError):
        return "Not a valid iCal (.ics) feed"
    return str(e)[:200]


# ---- demo data ----------------------------------------------------------------
def demo_ics():
    """A small calendar relative to today, used with --demo for trying the UI."""
    t = date.today()
    sun = t - timedelta(days=(t.weekday() + 1) % 7)

    def d(offset):
        return (sun + timedelta(days=offset)).strftime("%Y%m%d")

    def ev(uid, summary, start, end=None, extra="", all_day=False):
        if all_day:
            lines = [f"DTSTART;VALUE=DATE:{start}", f"DTEND;VALUE=DATE:{end}"]
        else:
            lines = [f"DTSTART:{start}", f"DTEND:{end}"]
        return "\r\n".join(["BEGIN:VEVENT", f"UID:{uid}@demo", f"SUMMARY:{summary}", *lines,
                            *([extra] if extra else []), "END:VEVENT"])

    events = [
        ev("soccer", "Johnny Soccer practice", f"{d(1)}T163000", f"{d(1)}T180000",
           "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=20\r\nLOCATION:Riverside Park Field 3\r\n"
           "DESCRIPTION:Bring shin guards and a water bottle."),
        ev("dentist", "Brittney Dentist", f"{d(2)}T090000", f"{d(2)}T100000",
           "LOCATION:Smile Dental\\, 123 Main St\r\nDESCRIPTION:Cleaning. Insurance card is in the glovebox."),
        ev("grocery", "Grocery run", f"{d(2)}T173000", f"{d(2)}T183000"),
        ev("trash", "Trash night", f"{d(0)}T190000", f"{d(0)}T193000", "RRULE:FREQ=WEEKLY;COUNT=30"),
        ev("trip", "Grandma visiting", d(4), d(7), all_day=True,
           extra="DESCRIPTION:Arrives Thursday afternoon. Guest room needs fresh sheets."),
        ev("piano", "Brittney Piano lesson", f"{d(4)}T153000", f"{d(4)}T161500",
           "RRULE:FREQ=WEEKLY;COUNT=20"),
        ev("date", "Date night", f"{d(5)}T190000", f"{d(5)}T220000", "LOCATION:Luigi's"),
        ev("bday", "Johnny's birthday party", f"{d(6)}T130000", f"{d(6)}T160000",
           "LOCATION:Bounce World\r\nDESCRIPTION:Pick up cake at 11:30.\\nRSVPs: 12 kids."),
        ev("pta", "PTA meeting", f"{d(3)}T183000", f"{d(3)}T200000"),
        ev("work", "Team offsite", f"{d(3)}T080000", f"{d(3)}T170000"),
        ev("swim", "Johnny Swim", f"{d(3)}T160000", f"{d(3)}T170000"),
        ev("holiday", "No school", d(8), d(9), all_day=True),
        ev("vet", "Vet - Max checkup", f"{d(10)}T110000", f"{d(10)}T113000"),
        ev("recital", "Brittney Recital", f"{d(13)}T180000", f"{d(13)}T193000"),
    ]
    return ("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//familycal//demo//EN\r\n"
            + "\r\n".join(events) + "\r\nEND:VCALENDAR\r\n").encode()

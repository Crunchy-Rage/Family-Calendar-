import json
from datetime import date, datetime, timedelta

import icalendar
import pytest

from familycal.app import create_app
from familycal.calendars import clean_text, demo_ics, expand
from familycal.config import ConfigError, normalize
from familycal.display import is_night
from familycal.tags import apply_tags

RULES = normalize({"tags": [
    {"id": "j", "type": "prefix", "match": "Johnny", "color": "#8ecae6", "strip": True},
    {"id": "b", "type": "prefix", "match": "Brittney", "color": "#f4a6c6"},
    {"id": "s", "type": "contains", "match": "soccer", "color": "#00aa00"},
    {"id": "w", "type": "calendar", "match": "Work", "color": "#777777"},
]})["tags"]


# ---- tags -------------------------------------------------------------------
@pytest.mark.parametrize("title,cal,color,shown", [
    ("Johnny: Dentist", "Family", "#8ecae6", "Dentist"),
    ("johnny - swim", "Family", "#8ecae6", "swim"),
    ("Johnny's party", "Family", "#8ecae6", "Johnny's party"),
    ("Johnnyboy", "Family", "#123456", "Johnnyboy"),          # not a whole word
    ("Brittney Piano", "Family", "#f4a6c6", "Brittney Piano"),  # no strip
    ("Team soccer game", "Family", "#00aa00", "Team soccer game"),
    ("Johnny soccer", "Family", "#8ecae6", "soccer"),           # first rule wins
    ("Standup", "work", "#777777", "Standup"),
    ("Dinner", "Family", "#123456", "Dinner"),
])
def test_tag_rules(title, cal, color, shown):
    c, s, _ = apply_tags(title, cal, "#123456", RULES)
    assert (c, s) == (color, shown)


def test_disabled_rule_skipped():
    rules = [dict(RULES[0], enabled=False)]
    assert apply_tags("Johnny x", "F", "#111111", rules)[0] == "#111111"


def test_strip_whole_title_keeps_title():
    assert apply_tags("Johnny", "F", None, RULES)[1] == "Johnny"


# ---- config -------------------------------------------------------------------
def test_config_defaults_and_validation():
    cfg = normalize({"display": {"week_start": "friday", "idle_minutes": 999},
                     "calendars": [{"url": "webcal://x/basic.ics", "color": "red"}]})
    assert cfg["display"]["week_start"] == "sunday"
    assert cfg["display"]["idle_minutes"] == 120
    assert cfg["calendars"][0]["url"] == "https://x/basic.ics"
    assert cfg["calendars"][0]["color"] == "#4f86c6"
    with pytest.raises(ConfigError):
        normalize({"location": {"latitude": "abc"}})


# ---- night mode -----------------------------------------------------------------
@pytest.mark.parametrize("now,start,end,expected", [
    ("23:00", "22:00", "06:00", True), ("05:59", "22:00", "06:00", True),
    ("06:00", "22:00", "06:00", False), ("12:00", "22:00", "06:00", False),
    ("13:30", "13:00", "14:00", True), ("14:00", "13:00", "14:00", False),
    ("10:00", "10:00", "10:00", False),
])
def test_is_night(now, start, end, expected):
    assert is_night(now, start, end) is expected


# ---- calendar parsing --------------------------------------------------------------
ICS = """BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:a
SUMMARY:Weekly
DTSTART:20260105T150000Z
DTEND:20260105T160000Z
RRULE:FREQ=WEEKLY;COUNT=4
EXDATE:20260112T150000Z
END:VEVENT
BEGIN:VEVENT
UID:a
RECURRENCE-ID:20260119T150000Z
SUMMARY:Weekly (moved)
DTSTART:20260119T170000Z
DTEND:20260119T180000Z
END:VEVENT
BEGIN:VEVENT
UID:b
SUMMARY:Trip
DTSTART;VALUE=DATE:20260110
DTEND;VALUE=DATE:20260113
DESCRIPTION:<b>Pack</b><br>passports &amp; snacks
END:VEVENT
BEGIN:VEVENT
UID:c
SUMMARY:Cancelled thing
STATUS:CANCELLED
DTSTART:20260107T150000Z
DTEND:20260107T160000Z
END:VEVENT
END:VCALENDAR
"""


def test_expand_recurrence_exceptions_and_all_day():
    cal = icalendar.Calendar.from_ical(ICS.replace("\n", "\r\n"))
    evs = expand(cal, date(2026, 1, 1), date(2026, 2, 1))
    titles = sorted(e["title"] for e in evs)
    assert titles == ["Trip", "Weekly", "Weekly", "Weekly (moved)"]  # EXDATE removed one
    trip = next(e for e in evs if e["title"] == "Trip")
    assert trip["all_day"] and trip["start"] == "2026-01-10" and trip["end"] == "2026-01-13"
    assert trip["description"] == "Pack\npassports & snacks"


def test_clean_text():
    assert clean_text('<a href="x">Zoom</a><br/>Line 2') == "Zoom\nLine 2"
    assert clean_text(None) == ""


# ---- web app ---------------------------------------------------------------------
@pytest.fixture
def client(tmp_path):
    ics = tmp_path / "c.ics"
    ics.write_bytes(demo_ics())
    cfg = tmp_path / "config.json"
    cfg.write_text(json.dumps({"calendars": [{"id": "fam", "name": "Family", "url": str(ics), "color": "#4f86c6"}]}))
    app = create_app(config_path=str(cfg), start_scheduler=False)
    app.extensions["familycal"]["calendars"].sync()
    return app.test_client()


def test_events_api_colors_and_range(client):
    t = date.today()
    start = t - timedelta(days=(t.weekday() + 1) % 7)
    r = client.get(f"/api/events?start={start}&end={start + timedelta(days=7)}")
    assert r.status_code == 200
    evs = r.get_json()["events"]
    by_title = {e["title"]: e for e in evs}
    assert by_title["Brittney Dentist"]["color"] == "#f4a6c6"
    assert by_title["Johnny's birthday party"]["color"] == "#8ecae6"
    assert by_title["Date night"]["color"] == "#4f86c6"
    assert "url" not in json.dumps(evs)
    assert client.get("/api/events?start=bad&end=x").status_code == 400


def test_far_future_range_expands_on_demand(client):
    far = date.today() + timedelta(days=800)
    assert client.get(f"/api/events?start={far}&end={far + timedelta(days=35)}").status_code == 200


def test_settings_password(client):
    cfg = client.get("/api/config").get_json()
    cfg["security"]["settings_password"] = "s3cret"
    assert client.put("/api/config", json=cfg).status_code == 200
    assert client.get("/api/config").status_code == 401
    assert client.get("/settings").status_code == 401
    ok = client.get("/api/config", auth=("", "s3cret"))
    assert ok.status_code == 200
    # the kiosk endpoints stay open and never expose calendar URLs
    disp = client.get("/api/display").get_json()
    assert "calendars" not in disp and client.get("/api/state").status_code == 200


def test_config_rev_bumps_on_save(client):
    rev = client.get("/api/state").get_json()["config_rev"]
    cfg = client.get("/api/config").get_json()
    cfg["display"]["time_format"] = "24h"
    client.put("/api/config", json=cfg)
    assert client.get("/api/state").get_json()["config_rev"] == rev + 1


def test_seasonal_settings():
    d = normalize({})["display"]
    assert d["seasonal"] is True and d["holidays"] is True and d["seasonal_months"] == list(range(1, 13))
    d = normalize({"display": {"seasonal": False, "seasonal_months": [12, 7, 7, 13, "6", "x"]}})["display"]
    assert d["seasonal"] is False and d["seasonal_months"] == [6, 7, 12]


def test_rotation_setting():
    assert normalize({})["display"]["rotation"] == 0
    assert normalize({"display": {"rotation": "180"}})["display"]["rotation"] == 180
    assert normalize({"display": {"rotation": 45}})["display"]["rotation"] == 0


class FakeBacklight:
    available = True
    last = None

    def set_percent(self, pct):
        self.last = pct


def test_night_keeps_screen_on_until_kiosk_is_showing(tmp_path):
    from familycal.config import ConfigStore
    from familycal.display import NightController
    store = ConfigStore(str(tmp_path / "c.json"))
    cfg = store.get()
    cfg["night"].update(start="00:00", end="23:59")
    store.save(cfg)
    night = NightController(store, FakeBacklight())
    night.apply()
    assert night.backlight.last == 100        # no kiosk yet: stay on
    night.kiosk_checked_in()
    night.apply()
    assert night.backlight.last == 0          # kiosk showing: night mode applies
    night.restore()
    assert night.backlight.last == 100

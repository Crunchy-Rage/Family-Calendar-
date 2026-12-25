"""The web server: the kiosk page, the settings page, and a small JSON API."""

import hmac
import logging
import socket
import threading
import time
from datetime import date, timedelta
from functools import wraps

from flask import Flask, Response, abort, jsonify, request, send_from_directory

from .calendars import CalendarStore
from .config import ConfigError, ConfigStore
from .display import NightController
from .tags import apply_tags
from .weather import WeatherStore, geocode

log = logging.getLogger(__name__)
SERVER_ID = str(int(time.time()))  # the kiosk reloads itself when this changes


class Scheduler(threading.Thread):
    """Background loop: re-sync calendars and weather, and run night mode."""

    def __init__(self, config, calendars, weather, night):
        super().__init__(daemon=True, name="scheduler")
        self.config, self.calendars, self.weather, self.night = config, calendars, weather, night
        self.wakeup = threading.Event()
        self.force_calendars = True
        self.force_weather = True

    def poke(self, calendars=False, weather=False):
        self.force_calendars |= calendars
        self.force_weather |= weather
        self.wakeup.set()

    def run(self):
        last_cal = last_wx = 0
        while True:
            cfg = self.config.get()
            now = time.time()
            try:
                if self.force_calendars or now - last_cal >= cfg["refresh"]["calendar_minutes"] * 60:
                    self.force_calendars = False
                    self.calendars.sync()
                    last_cal = time.time()
                if (self.force_weather or self.weather.settings_changed()
                        or now - last_wx >= cfg["refresh"]["weather_minutes"] * 60):
                    self.force_weather = False
                    self.weather.refresh()
                    last_wx = time.time()
                self.night.apply()
            except Exception:
                log.exception("Background update failed")
            self.wakeup.wait(15)
            self.wakeup.clear()


def _lan_address():
    """This Pi's address on the home network, to show where the settings page is."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))  # no packet is sent for UDP connect
            return s.getsockname()[0]
    except OSError:
        return socket.gethostname() + ".local"


def _parse_date(s, name):
    try:
        return date.fromisoformat(s)
    except (TypeError, ValueError):
        abort(400, f"bad {name} date")


def create_app(config_path=None, demo=False, start_scheduler=True):
    app = Flask(__name__, static_folder="static", static_url_path="/static")
    config = ConfigStore(config_path) if config_path else ConfigStore()
    calendars = CalendarStore(config, demo=demo)
    weather = WeatherStore(config, demo=demo)
    night = NightController(config)
    scheduler = Scheduler(config, calendars, weather, night)
    app.extensions["familycal"] = dict(config=config, calendars=calendars, weather=weather,
                                       night=night, scheduler=scheduler)
    if start_scheduler:
        scheduler.start()

    def protected(fn):
        """Optional password on the settings page (HTTP Basic auth, any username)."""
        @wraps(fn)
        def wrapper(*a, **kw):
            pw = config.get()["security"]["settings_password"]
            if pw:
                auth = request.authorization
                given = (auth.password or "") if auth else ""
                if not hmac.compare_digest(given.encode(), pw.encode()):
                    return Response("Password required", 401,
                                    {"WWW-Authenticate": 'Basic realm="Family Calendar settings"'})
            return fn(*a, **kw)
        return wrapper

    @app.after_request
    def no_cache(resp):
        resp.headers["Cache-Control"] = "no-store"
        return resp

    # ---- pages -------------------------------------------------------------
    @app.get("/")
    def kiosk():
        return send_from_directory(app.static_folder, "index.html")

    @app.get("/settings")
    @protected
    def settings_page():
        return send_from_directory(app.static_folder, "settings.html")

    # ---- kiosk API (no secrets here) --------------------------------------
    @app.get("/api/state")
    def api_state():
        if request.args.get("kiosk") and request.remote_addr in ("127.0.0.1", "::1"):
            night.kiosk_checked_in()
        return jsonify(server_id=SERVER_ID, config_rev=config.rev, events_rev=calendars.rev,
                       weather_rev=weather.rev, night=night.state(), today=date.today().isoformat())

    @app.get("/api/display")
    def api_display():
        cfg = config.get()
        has_cals = demo or any(c["enabled"] and c["url"] for c in cfg["calendars"])
        return jsonify(display=cfg["display"], night=cfg["night"], has_calendars=has_cals,
                       location=cfg["location"]["name"], config_rev=config.rev,
                       settings_url=f"http://{_lan_address()}:{request.host.rsplit(':', 1)[-1] if ':' in request.host else 80}/settings")

    @app.get("/api/events")
    def api_events():
        start = _parse_date(request.args.get("start"), "start")
        end = _parse_date(request.args.get("end"), "end")
        if end <= start or (end - start).days > 120:
            abort(400, "bad range")
        return jsonify(events=calendars.events_between(start, end), rev=calendars.rev,
                       errors=[s["error"] for s in calendars.status.values() if not s["ok"]])

    @app.get("/api/weather")
    def api_weather():
        return jsonify(weather.get())

    @app.post("/api/wake")
    def api_wake():
        night.wake()
        return jsonify(night.state())

    # ---- settings API --------------------------------------------------------
    @app.get("/api/config")
    @protected
    def api_config_get():
        return jsonify(config.get())

    @app.put("/api/config")
    @protected
    def api_config_put():
        try:
            cfg = config.save(request.get_json(force=True))
        except ConfigError as e:
            return jsonify(error=str(e)), 400
        scheduler.poke(calendars=True, weather=True)
        return jsonify(cfg)

    @app.get("/api/status")
    @protected
    def api_status():
        cfg = config.get()
        cals = []
        for c in cfg["calendars"]:
            s = calendars.status.get(c["id"], {})
            cals.append({"id": c["id"], "name": c["name"], **s})
        w = weather.get()
        return jsonify(calendars=cals, last_sync=calendars.last_sync,
                       weather={"error": w["error"], "last_fetch": w["last_fetch"]},
                       backlight=night.backlight.available)

    @app.post("/api/sync")
    @protected
    def api_sync():
        calendars.sync()
        weather.refresh()
        return api_status()

    @app.get("/api/geocode")
    @protected
    def api_geocode():
        q = (request.args.get("q") or "").strip()
        if len(q) < 2:
            return jsonify(results=[])
        try:
            return jsonify(results=geocode(q))
        except Exception as e:
            return jsonify(error=f"Lookup failed: {e}"), 502

    @app.post("/api/tag-test")
    @protected
    def api_tag_test():
        body = request.get_json(force=True) or {}
        cfg = config.get()
        tags = body.get("tags", cfg["tags"])
        color, shown, tag_id = apply_tags(str(body.get("title", "")), str(body.get("calendar", "")),
                                          None, tags, cfg["display"]["default_event_color"])
        return jsonify(color=color, display_title=shown, tag=tag_id)

    return app

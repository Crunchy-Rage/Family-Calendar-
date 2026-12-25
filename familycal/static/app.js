/* Family Calendar kiosk page. Plain JavaScript, no build step. */
(function () {
  "use strict";

  var DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
                "September", "October", "November", "December"];

  var S = {
    view: "week",
    anchor: today(),
    display: { week_start: "sunday", time_format: "12h", temp_unit: "F", default_view: "week",
               idle_minutes: 3, theme: "light" },
    settingsUrl: "",
    events: [], eventsRange: "", eventErrors: [],
    weather: null, weatherError: "",
    revs: {}, serverId: null, night: null,
    lastActivity: Date.now(), offline: false, focusEvent: null
  };

  var $ = function (id) { return document.getElementById(id); };
  var main = $("main");

  // ---- dates (kept as local Date objects at midnight) -----------------------
  function today() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); x.setHours(0, 0, 0, 0); return x; }
  function iso(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function fromIso(s) { var p = s.split("-"); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function sameDay(a, b) { return iso(a) === iso(b); }
  function weekStart(d) {
    var first = S.display.week_start === "monday" ? 1 : 0;
    return addDays(d, -((d.getDay() - first + 7) % 7));
  }
  function monthGrid(d) {
    var first = new Date(d.getFullYear(), d.getMonth(), 1);
    var start = weekStart(first);
    var days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    var lead = Math.round((first - start) / 864e5);
    return { start: start, rows: Math.ceil((lead + days) / 7) };
  }
  function viewRange() {
    if (S.view === "day") return [S.anchor, addDays(S.anchor, 1)];
    if (S.view === "week") { var w = weekStart(S.anchor); return [w, addDays(w, 7)]; }
    var g = monthGrid(S.anchor);
    return [g.start, addDays(g.start, g.rows * 7)];
  }

  function fmtTime(date, compact) {
    var h = date.getHours(), m = date.getMinutes();
    if (S.display.time_format === "24h") return pad(h) + ":" + pad(m);
    var ap = h < 12 ? "a" : "p", h12 = h % 12 || 12;
    if (compact) return h12 + (m ? ":" + pad(m) : "") + ap;
    return h12 + ":" + pad(m) + (h < 12 ? " AM" : " PM");
  }
  function fmtHHMM(s, compact) {
    if (!s) return "";
    var p = s.split(":"), d = new Date(); d.setHours(+p[0], +p[1], 0, 0);
    return fmtTime(d, compact);
  }

  // ---- events per day --------------------------------------------------------
  function eventsOn(day) {
    var dayIso = iso(day), dStart = day.getTime(), dEnd = addDays(day, 1).getTime();
    var list = S.events.filter(function (e) {
      if (e.all_day) return e.start <= dayIso && e.end > dayIso;
      var s = e._s, en = e._e;
      return (s < dEnd && en > dStart) || (s === en && s >= dStart && s < dEnd);
    });
    list.sort(function (a, b) {
      if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
      return (a._s || 0) - (b._s || 0) || a.display_title.localeCompare(b.display_title);
    });
    return list;
  }
  function textColor(hex) {
    var r = parseInt(hex.substr(1, 2), 16), g = parseInt(hex.substr(3, 2), 16), b = parseInt(hex.substr(5, 2), 16);
    var lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.6 ? "#1b1f24" : "#ffffff";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function chipStyle(e) { return 'style="background:' + e.color + ";color:" + textColor(e.color) + '"'; }
  function isOver(e) { return !e.all_day && e._e < Date.now(); }
  function chipTime(e, day) {
    if (e.all_day) return "";
    var startsToday = e._s >= day.getTime();
    return startsToday ? fmtTime(new Date(e._s), true) : "cont.";
  }
  function timeRange(e, day) {
    if (e.all_day) {
      var days = Math.round((fromIso(e.end) - fromIso(e.start)) / 864e5);
      if (days <= 1) return "All day";
      var last = addDays(fromIso(e.end), -1);
      return "All day · " + MONTHS[fromIso(e.start).getMonth()].slice(0, 3) + " " + fromIso(e.start).getDate() +
             " – " + MONTHS[last.getMonth()].slice(0, 3) + " " + last.getDate();
    }
    var s = new Date(e._s), en = new Date(e._e);
    var txt = sameDay(s, day) ? fmtTime(s) : "(from " + DAY_NAMES[s.getDay()].slice(0, 3) + ") " + fmtTime(s);
    if (e._e !== e._s) txt += " – " + (sameDay(en, day) || en.getTime() === addDays(day, 1).getTime()
      ? fmtTime(en) : fmtTime(en) + " " + DAY_NAMES[en.getDay()].slice(0, 3));
    return txt;
  }

  // ---- weather helpers -------------------------------------------------------
  function wxDay(day) { var w = S.weather; return w && w.daily ? w.daily[iso(day)] : null; }
  function deg(v) { return v == null ? "–" : v + "°"; }

  // ---- rendering -------------------------------------------------------------
  function render() {
    document.documentElement.className = "rot-" + (S.display.rotation || 0);
    var dark = S.display.theme === "dark";
    document.body.className = "theme-" + (dark ? "dark" : "light") + " view-" + S.view;
    var month = themeMonth(), months = S.display.seasonal_months || [];
    Seasonal.apply(S.display.seasonal !== false && months.indexOf(month) >= 0 ? month : null, dark);
    var btns = document.querySelectorAll(".seg button");
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("on", btns[i].dataset.view === S.view);
    var t = document.body.classList.contains("seasonal") && Seasonal.theme(themeMonth());
    var ic = t ? Seasonal.motif(t.icon[0], t.icon[1], 26) : "";
    $("title").innerHTML = ic + '<span class="ttext">' + esc(titleText()) + "</span>" + ic;
    if (S.view === "week") renderWeek();
    else if (S.view === "month") renderMonth();
    else renderDay();
    renderClock();
  }

  // The month whose theme is shown: the middle of the week in week view.
  function themeMonth() {
    var d = S.view === "week" ? addDays(weekStart(S.anchor), 3) : S.anchor;
    return d.getMonth() + 1;
  }
  function holiday(d) { return S.display.holidays === false ? null : Seasonal.holiday(d); }

  function titleText() {
    var a = S.anchor;
    if (S.view === "day") return DAY_NAMES[a.getDay()] + ", " + MONTHS[a.getMonth()] + " " + a.getDate();
    if (S.view === "month") return MONTHS[a.getMonth()] + " " + a.getFullYear();
    var s = weekStart(a), e = addDays(s, 6), m = function (d) { return MONTHS[d.getMonth()].slice(0, 3); };
    if (s.getFullYear() !== e.getFullYear())
      return m(s) + " " + s.getDate() + ", " + s.getFullYear() + " – " + m(e) + " " + e.getDate() + ", " + e.getFullYear();
    if (s.getMonth() !== e.getMonth())
      return m(s) + " " + s.getDate() + " – " + m(e) + " " + e.getDate() + ", " + e.getFullYear();
    return m(s) + " " + s.getDate() + " – " + e.getDate() + ", " + e.getFullYear();
  }

  function emptyNotice() {
    if (S.events.length || S.eventsRange === "") return "";
    if (S.noCalendars) {
      return '<div class="notice">No calendars set up yet. On your phone or computer, open<br><b>' +
             esc(S.settingsUrl || "http://<this-pi>:8080/settings") + "</b></div>";
    }
    return "";
  }

  function renderWeek() {
    var start = weekStart(S.anchor), t = today(), html = '<div class="week">';
    for (var i = 0; i < 7; i++) {
      var d = addDays(start, i), w = wxDay(d), evs = eventsOn(d);
      var cls = "wcol" + (sameDay(d, t) ? " today" : "") + (d < t ? " past" : "");
      html += '<section class="' + cls + '" data-day="' + iso(d) + '">';
      var hol = holiday(d);
      html += '<div class="whead" data-goto="' + iso(d) + '">' +
              (hol ? '<div class="hol" title="' + esc(hol.name) + '">' + Seasonal.holidayIcon(hol, 24) + "</div>" : "") +
              '<div class="wname">' +
              DAY_NAMES[d.getDay()].slice(0, 3) + '</div><div class="wnum">' + d.getDate() + "</div>";
      if (w) {
        html += '<div class="wwx">' + weatherIcon(w.icon, true, 26) + '<span class="hi">' + deg(w.high) +
                '</span><span class="lo">' + deg(w.low) + "</span></div>";
        html += '<div class="wrain">' + (w.precip_chance >= 20 ? w.precip_chance + "% " + (w.icon === "snow" ? "snow" : "rain") : "&nbsp;") + "</div>";
      } else {
        html += '<div class="wwx none">&nbsp;</div><div class="wrain">&nbsp;</div>';
      }
      html += '</div><div class="wevents">';
      evs.forEach(function (e) {
        var tm = chipTime(e, d);
        html += '<div class="chip' + (e.all_day ? " allday" : "") + (isOver(e) ? " over" : "") +
                '" data-goto="' + iso(d) + '" data-ev="' + e.id + '" ' + chipStyle(e) + ">" +
                (tm ? '<span class="ct">' + tm + "</span> " : "") + esc(e.display_title) + "</div>";
      });
      html += "</div></section>";
    }
    main.innerHTML = html + "</div>" + emptyNotice();
  }

  function renderMonth() {
    var g = monthGrid(S.anchor), t = today(), cap = g.rows === 6 ? 3 : 4;
    var html = '<div class="month rows' + g.rows + '"><div class="mhead">';
    for (var i = 0; i < 7; i++) html += "<div>" + DAY_NAMES[addDays(g.start, i).getDay()].slice(0, 3) + "</div>";
    html += '</div><div class="mgrid">';
    for (var c = 0; c < g.rows * 7; c++) {
      var d = addDays(g.start, c), evs = eventsOn(d);
      var cls = "mcell" + (d.getMonth() !== S.anchor.getMonth() ? " other" : "") +
                (sameDay(d, t) ? " today" : "") + (d < t ? " past" : "");
      var mh = holiday(d);
      html += '<div class="' + cls + '" data-goto="' + iso(d) + '"><div class="mnum">' + d.getDate() +
              (mh ? Seasonal.holidayIcon(mh, 15) : "") + "</div>";
      var show = evs.length > cap ? cap - 1 : evs.length;
      for (var k = 0; k < show; k++) {
        html += '<div class="mchip" ' + chipStyle(evs[k]) + ">" + esc(evs[k].display_title) + "</div>";
      }
      if (evs.length > show) html += '<div class="more">+' + (evs.length - show) + " more</div>";
      html += "</div>";
    }
    main.innerHTML = html + "</div></div>" + emptyNotice();
  }

  function renderDay() {
    var d = S.anchor, w = wxDay(d), evs = eventsOn(d), isToday = sameDay(d, today());
    var html = '<div class="day"><aside class="dwx">';
    if (w) {
      var cur = isToday && S.weather.current;
      html += '<div class="dwx-top">' + weatherIcon(cur ? cur.icon : w.icon, cur ? cur.is_day : true, 72) +
              '<div><div class="dtemp">' + deg(cur ? cur.temp : w.high) + "</div>" +
              '<div class="dcond">' + esc(cur ? cur.text : w.text) + "</div></div></div>";
      html += '<div class="dhl">High <b>' + deg(w.high) + "</b> &nbsp; Low <b>" + deg(w.low) + "</b></div>";
      var u = S.weather.units || {};
      html += '<table class="dstats">';
      if (cur) html += "<tr><td>Feels like</td><td>" + deg(cur.feels_like) + "</td></tr>";
      html += "<tr><td>Rain/snow</td><td>" + (w.precip_chance == null ? "–" : w.precip_chance + "%") +
              (w.precip_amount ? " · " + w.precip_amount + " " + (u.precip || "") : "") + "</td></tr>";
      html += "<tr><td>Wind</td><td>" + (cur ? cur.wind : w.wind) + " " + (u.wind || "") + "</td></tr>";
      if (cur && cur.humidity != null) html += "<tr><td>Humidity</td><td>" + cur.humidity + "%</td></tr>";
      html += "<tr><td>Sunrise</td><td>" + fmtHHMM(w.sunrise) + "</td></tr>";
      html += "<tr><td>Sunset</td><td>" + fmtHHMM(w.sunset) + "</td></tr></table>";
      html += '<div class="hourly">' + hourly(d, isToday) + "</div>";
    } else {
      html += '<div class="nowx">' + esc(S.weatherError || "No forecast for this day yet") + "</div>";
    }
    html += '</aside><div class="devents">';
    var dh = holiday(d);
    if (dh) html += '<div class="holiday">' + Seasonal.holidayIcon(dh, 30) + "<span>" + esc(dh.name) + "</span></div>";
    if (!evs.length) html += '<div class="nothing">Nothing scheduled</div>';
    evs.forEach(function (e) {
      html += '<article class="card' + (isOver(e) ? " over" : "") + (S.focusEvent === e.id ? " focus" : "") +
              '" id="ev-' + e.id + '"><div class="bar" style="background:' + e.color + '"></div><div class="cbody">' +
              '<div class="ctime">' + esc(timeRange(e, d)) + '<span class="ccal">' + esc(e.calendar) + "</span></div>" +
              '<div class="ctitle">' + esc(e.display_title) + "</div>" +
              (e.location ? '<div class="cloc">' + esc(e.location) + "</div>" : "") +
              (e.description ? '<div class="cnotes">' + esc(e.description) + "</div>" : "") +
              "</div></article>";
    });
    main.innerHTML = html + "</div></div>" + emptyNotice();
    if (S.focusEvent) {
      var el = $("ev-" + S.focusEvent);
      if (el) el.scrollIntoView({ block: "center" });
      S.focusEvent = null;
    }
  }

  function hourly(d, isToday) {
    var w = S.weather, hours = (w.hourly[iso(d)] || []).slice(), picks = [];
    if (isToday) {
      hours = hours.concat(w.hourly[iso(addDays(d, 1))] || []);
      var now = new Date().getHours();
      for (var i = now; i < hours.length && picks.length < 6; i += 2) picks.push(hours[i]);
    } else {
      [6, 9, 12, 15, 18, 21].forEach(function (h) { if (hours[h]) picks.push(hours[h]); });
    }
    return picks.map(function (h) {
      return '<div class="hr"><div class="ht">' + fmtHHMM(h.time, true) + "</div>" + weatherIcon(h.icon, h.is_day, 26) +
             '<div class="htemp">' + deg(h.temp) + '</div><div class="hp">' +
             (h.precip_chance >= 10 ? h.precip_chance + "%" : "&nbsp;") + "</div></div>";
    }).join("");
  }

  function renderClock() {
    var warn = S.offline ? "Offline" : (S.eventErrors.length ? "Sync issue" : "");
    $("clock").innerHTML = '<span class="time">' + fmtTime(new Date()) + "</span>" +
      (warn ? '<span class="warn">' + warn + "</span>" : "");
  }

  // ---- data loading ----------------------------------------------------------
  function getJSON(url, opts) {
    return fetch(url, opts).then(function (r) {
      if (!r.ok) throw new Error(url + " " + r.status);
      return r.json();
    });
  }

  function loadEvents(force) {
    var r = viewRange(), key = iso(r[0]) + "/" + iso(r[1]);
    if (!force && key === S.eventsRange) return Promise.resolve();
    return getJSON("/api/events?start=" + iso(r[0]) + "&end=" + iso(r[1])).then(function (res) {
      if (key !== iso(viewRange()[0]) + "/" + iso(viewRange()[1])) return; // view moved on
      res.events.forEach(function (e) {
        if (!e.all_day) { e._s = new Date(e.start).getTime(); e._e = new Date(e.end).getTime(); }
      });
      S.events = res.events; S.eventsRange = key; S.eventErrors = res.errors || [];
      render();
    });
  }

  function loadWeather() {
    return getJSON("/api/weather").then(function (res) {
      S.weather = res.data; S.weatherError = res.error;
      render();
    });
  }

  function loadDisplay() {
    return getJSON("/api/display").then(function (res) {
      var firstLoad = !S.displayLoaded;
      S.display = res.display; S.settingsUrl = res.settings_url; S.noCalendars = !res.has_calendars;
      S.displayLoaded = true;
      if (firstLoad) S.view = S.display.default_view;
      S.eventsRange = "";
      render();
      return loadEvents(true);
    });
  }

  function poll() {
    getJSON("/api/state" + KIOSK).then(function (st) {
      if (S.serverId && st.server_id !== S.serverId) { location.reload(); return; }
      var wasOffline = S.offline;
      S.serverId = st.server_id; S.offline = false;
      var r = S.revs, first = r.config === undefined;
      if (!first) {
        if (r.config !== st.config_rev) loadDisplay();
        else if (r.events !== st.events_rev || wasOffline) loadEvents(true);
        if (r.weather !== st.weather_rev) loadWeather();
      }
      if (r.today && r.today !== st.today) render();
      S.revs = { config: st.config_rev, events: st.events_rev, weather: st.weather_rev, today: st.today };
      setNight(st.night);
    }).catch(function () { S.offline = true; renderClock(); });
  }

  // ---- night mode ------------------------------------------------------------
  function setNight(n) {
    S.night = n;
    var el = $("night");
    var asleep = n && n.night && !n.awake;
    el.classList.toggle("hidden", !asleep);
    if (asleep) {
      // With a controllable backlight the hardware does the dimming; the overlay
      // just catches the first touch. Without one, the overlay darkens the page.
      el.style.opacity = n.mode === "off" ? 1 : (n.hardware ? 0 : 0.75);
    }
  }
  $("night").addEventListener("pointerdown", function (ev) {
    ev.preventDefault(); ev.stopPropagation();
    $("night").classList.add("hidden");
    S.lastActivity = Date.now();
    getJSON("/api/wake", { method: "POST" }).then(setNight).catch(function () {});
  });

  // ---- navigation ------------------------------------------------------------
  function go(view, anchor, focusEvent) {
    S.view = view || S.view;
    S.anchor = anchor || S.anchor;
    S.focusEvent = focusEvent || null;
    render();
    loadEvents();
  }
  function step(dir) {
    var a = S.anchor;
    if (S.view === "day") go(null, addDays(a, dir));
    else if (S.view === "week") go(null, addDays(a, 7 * dir));
    else go(null, new Date(a.getFullYear(), a.getMonth() + dir, 1));
  }

  $("prev").addEventListener("click", function () { step(-1); });
  $("next").addEventListener("click", function () { step(1); });
  $("today").addEventListener("click", function () { go(null, today()); });
  Array.prototype.forEach.call(document.querySelectorAll(".seg button"), function (b) {
    b.addEventListener("click", function () {
      var a = S.anchor, t = today();
      // Keep "today" in view when switching if it is inside the period shown now.
      var r = viewRange(); if (t >= r[0] && t < r[1]) a = t;
      go(b.dataset.view, a);
    });
  });
  $("clock").addEventListener("click", function () {
    var info = $("info");
    if (!info.classList.contains("hidden")) { info.classList.add("hidden"); return; }
    info.innerHTML = "<b>Settings:</b> " + esc(S.settingsUrl || "") +
      (S.eventErrors.length ? "<br><b>Problems:</b> " + S.eventErrors.map(esc).join("<br>") : "") +
      (S.weatherError ? "<br>" + esc(S.weatherError) : "");
    info.classList.remove("hidden");
    setTimeout(function () { info.classList.add("hidden"); }, 15000);
  });

  // Swipe left/right to move; tap a day or item to open the day view.
  var touch = null, swipedAt = 0;
  main.addEventListener("pointerdown", function (e) { touch = { x: e.clientX, y: e.clientY }; });
  main.addEventListener("pointerup", function (e) {
    if (!touch) return;
    var vx = e.clientX - touch.x, vy = e.clientY - touch.y, dx = vx, dy = vy;
    touch = null;
    // Touch positions come in screen coordinates; turn them into the rotated page's.
    var rot = S.display.rotation || 0;
    if (rot === 180) { dx = -vx; dy = -vy; }
    else if (rot === 90) { dx = vy; dy = -vx; }
    else if (rot === 270) { dx = -vy; dy = vx; }
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { swipedAt = Date.now(); step(dx < 0 ? 1 : -1); }
  });
  main.addEventListener("pointercancel", function () { touch = null; });
  main.addEventListener("click", function (e) {
    if (Date.now() - swipedAt < 400) return;
    var el = e.target.closest("[data-goto]");
    if (!el || S.view === "day") return;
    var ev = e.target.closest("[data-ev]");
    go("day", fromIso(el.dataset.goto), ev ? ev.dataset.ev : null);
  });

  // ---- idle: go back to the default view -------------------------------------
  document.addEventListener("pointerdown", function () { S.lastActivity = Date.now(); }, true);
  setInterval(function () {
    var idleMs = (S.display.idle_minutes || 3) * 60000;
    if (Date.now() - S.lastActivity < idleMs) return;
    var t = today(), def = S.display.default_view || "week";
    var r = viewRange();
    if (S.view !== def || !(t >= r[0] && t < r[1]) || main.scrollTop) {
      $("info").classList.add("hidden");
      go(def, t);
    }
  }, 10000);

  setInterval(renderClock, 10000);
  setInterval(function () {
    // re-render once a minute so finished events fade and "today" moves at midnight
    if (Date.now() - S.lastActivity > 5000) render();
  }, 60000);
  setInterval(poll, 20000);
  // Tell the server this page is on screen (only counts from the Pi itself).
  var KIOSK = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "?kiosk=1" : "";

  render();
  loadDisplay().then(loadWeather).then(poll).catch(function () { S.offline = true; renderClock(); poll(); });
})();

(function () {
  "use strict";
  var cfg = null, status = {}, dirty = false;
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function uid() { return Math.random().toString(16).slice(2, 12); }
  function get(path) { return path.split(".").reduce(function (o, k) { return o[k]; }, cfg); }
  function set(path, v) {
    var ks = path.split("."), last = ks.pop();
    ks.reduce(function (o, k) { return o[k]; }, cfg)[last] = v;
  }
  function msg(text, bad) { $("msg").textContent = text; $("msg").className = bad ? "bad" : ""; }
  function changed() { dirty = true; msg("Unsaved changes"); }
  function api(url, opts) {
    return fetch(url, opts).then(function (r) {
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || r.status); return j; });
    });
  }
  function ago(ts) {
    if (!ts) return "never";
    var s = Math.round(Date.now() / 1000 - ts);
    return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : Math.round(s / 3600) + " h ago";
  }

  // ---- simple fields ----------------------------------------------------------
  function bindFields() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-k]"), function (el) {
      var v = get(el.dataset.k);
      if (el.type === "checkbox") el.checked = !!v; else el.value = v == null ? "" : v;
      el.oninput = el.onchange = function () {
        var val = el.type === "checkbox" ? el.checked
          : (el.type === "number" || el.dataset.num) ? Number(el.value) : el.value;
        set(el.dataset.k, val); changed();
      };
    });
  }

  // ---- calendars --------------------------------------------------------------
  function renderCalendars() {
    var box = $("calendars");
    if (!cfg.calendars.length) { box.innerHTML = '<p class="muted">No calendars yet.</p>'; }
    else box.innerHTML = "";
    cfg.calendars.forEach(function (c, i) {
      var st = status[c.id], badge = "";
      if (st && st.ok) badge = '<span class="ok">✓ ' + st.count + " events · synced " + ago(st.last_sync) + "</span>";
      else if (st && st.error) badge = '<span class="bad">✗ ' + esc(st.error) + "</span>";
      else if (c.url) badge = '<span class="muted">Not synced yet: press Save</span>';
      var div = document.createElement("div");
      div.className = "item";
      div.innerHTML =
        '<div class="row"><input type="color" class="col" value="' + c.color + '">' +
        '<input class="name" placeholder="Name (e.g. Family)" value="' + esc(c.name) + '">' +
        '<label class="check small"><input type="checkbox" class="en"' + (c.enabled ? " checked" : "") + "> On</label>" +
        '<button class="del" title="Remove">✕</button></div>' +
        '<input class="url" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" value="' + esc(c.url) + '">' +
        '<div class="status">' + badge + "</div>";
      div.querySelector(".col").oninput = function (e) { c.color = e.target.value; changed(); };
      div.querySelector(".name").oninput = function (e) { c.name = e.target.value; changed(); refreshTestCals(); };
      div.querySelector(".en").onchange = function (e) { c.enabled = e.target.checked; changed(); };
      div.querySelector(".url").oninput = function (e) { c.url = e.target.value.trim(); changed(); };
      div.querySelector(".del").onclick = function () {
        if (!confirm("Remove calendar \"" + c.name + "\"?")) return;
        cfg.calendars.splice(i, 1); changed(); renderCalendars(); refreshTestCals();
      };
      box.appendChild(div);
    });
  }
  $("addCal").onclick = function () {
    var palette = ["#4f86c6", "#43a372", "#e07a3f", "#8e6bbf", "#d4a017", "#c0504d"];
    cfg.calendars.push({ id: uid(), name: "", url: "", color: palette[cfg.calendars.length % palette.length], enabled: true });
    changed(); renderCalendars(); refreshTestCals();
  };

  // ---- tags -------------------------------------------------------------------
  function renderTags() {
    var box = $("tags");
    box.innerHTML = cfg.tags.length ? "" : '<p class="muted">No tag rules. Events use their calendar\'s color.</p>';
    cfg.tags.forEach(function (t, i) {
      var div = document.createElement("div");
      div.className = "item tag";
      div.innerHTML =
        '<div class="row"><input type="color" class="col" value="' + t.color + '">' +
        '<select class="type"><option value="prefix">Starts with</option><option value="contains">Contains</option>' +
        '<option value="calendar">Calendar</option></select>' +
        '<input class="match" placeholder="Text to match" value="' + esc(t.match) + '"></div>' +
        '<div class="row small"><label class="check"><input type="checkbox" class="en"' + (t.enabled ? " checked" : "") + "> On</label>" +
        '<label class="check strip"><input type="checkbox" class="st"' + (t.strip ? " checked" : "") + "> Hide name in title</label>" +
        '<span class="spacer"></span><span class="preview" style="background:' + t.color + '">' + esc(t.match || "Example") + "</span>" +
        '<button class="mv" data-d="-1" title="Move up">▲</button><button class="mv" data-d="1" title="Move down">▼</button>' +
        '<button class="del" title="Remove">✕</button></div>';
      var type = div.querySelector(".type");
      type.value = t.type;
      div.querySelector(".strip").style.visibility = t.type === "prefix" ? "visible" : "hidden";
      div.querySelector(".col").oninput = function (e) {
        t.color = e.target.value; div.querySelector(".preview").style.background = t.color; changed(); runTest();
      };
      type.onchange = function () { t.type = type.value; changed(); renderTags(); runTest(); };
      div.querySelector(".match").oninput = function (e) {
        t.match = e.target.value; div.querySelector(".preview").textContent = t.match || "Example"; changed(); runTest();
      };
      div.querySelector(".en").onchange = function (e) { t.enabled = e.target.checked; changed(); runTest(); };
      div.querySelector(".st").onchange = function (e) { t.strip = e.target.checked; changed(); runTest(); };
      Array.prototype.forEach.call(div.querySelectorAll(".mv"), function (b) {
        b.onclick = function () {
          var j = i + Number(b.dataset.d);
          if (j < 0 || j >= cfg.tags.length) return;
          cfg.tags.splice(j, 0, cfg.tags.splice(i, 1)[0]); changed(); renderTags(); runTest();
        };
      });
      div.querySelector(".del").onclick = function () { cfg.tags.splice(i, 1); changed(); renderTags(); runTest(); };
      box.appendChild(div);
    });
  }
  $("addTag").onclick = function () {
    cfg.tags.push({ id: uid(), enabled: true, type: "prefix", match: "", color: "#a3d977", strip: false });
    changed(); renderTags();
    var inputs = document.querySelectorAll("#tags .match"); inputs[inputs.length - 1].focus();
  };

  function refreshTestCals() {
    var sel = $("testCal"), cur = sel.value;
    sel.innerHTML = '<option value="">(any)</option>' + cfg.calendars.map(function (c) {
      return '<option value="' + esc(c.name) + '">' + esc(c.name || "(unnamed)") + "</option>";
    }).join("");
    sel.value = cur;
  }
  var testTimer;
  function runTest() {
    clearTimeout(testTimer);
    testTimer = setTimeout(function () {
      var title = $("testTitle").value;
      if (!title) { $("testOut").innerHTML = ""; return; }
      var calName = $("testCal").value;
      var cal = cfg.calendars.filter(function (c) { return c.name === calName; })[0];
      api("/api/tag-test", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title, calendar: calName, tags: cfg.tags.filter(function (t) { return t.match; }) }) })
        .then(function (r) {
          var color = r.tag ? r.color : (cal ? cal.color : cfg.display.default_event_color);
          $("testOut").innerHTML = '<span class="preview big" style="background:' + color + '">' + esc(r.display_title) +
            "</span> " + (r.tag ? "matched a tag rule" : "no rule matched: uses the calendar color");
        });
    }, 250);
  }
  $("testTitle").oninput = runTest;
  $("testCal").onchange = runTest;

  // ---- seasonal months -------------------------------------------------------
  var MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August",
                     "September", "October", "November", "December"];
  function renderMonths() {
    var box = $("months");
    box.innerHTML = "";
    MONTH_NAMES.forEach(function (name, i) {
      var m = i + 1, t = Seasonal.theme(m), on = cfg.display.seasonal_months.indexOf(m) >= 0;
      var lab = document.createElement("label");
      lab.className = "check month";
      lab.innerHTML = '<input type="checkbox"' + (on ? " checked" : "") + ">" +
        Seasonal.motif(t.icon[0], t.icon[1], 22) + "<span><b>" + name + "</b><br><small>" + esc(t.name) + "</small></span>" +
        '<i class="swatch" style="background:' + t.stripe + '"></i>';
      lab.querySelector("input").onchange = function (e) {
        var list = cfg.display.seasonal_months.filter(function (x) { return x !== m; });
        if (e.target.checked) list.push(m);
        cfg.display.seasonal_months = list.sort(function (a, b) { return a - b; });
        changed();
      };
      box.appendChild(lab);
    });
  }

  // ---- location search ------------------------------------------------------
  $("locsearch").onclick = function () {
    var q = $("locq").value.trim();
    if (!q) return;
    $("locresults").innerHTML = '<p class="muted">Searching…</p>';
    api("/api/geocode?q=" + encodeURIComponent(q)).then(function (r) {
      if (!r.results.length) { $("locresults").innerHTML = '<p class="muted">No matches. Try a nearby city.</p>'; return; }
      $("locresults").innerHTML = "";
      r.results.forEach(function (p) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "result"; b.textContent = p.name;
        b.onclick = function () {
          cfg.location = { name: p.name, latitude: p.latitude, longitude: p.longitude };
          bindFields(); changed(); $("locresults").innerHTML = "";
        };
        $("locresults").appendChild(b);
      });
    }).catch(function (e) { $("locresults").innerHTML = '<p class="bad">' + esc(e.message) + "</p>"; });
  };
  $("locq").onkeydown = function (e) { if (e.key === "Enter") $("locsearch").click(); };

  // ---- save / status ----------------------------------------------------------
  function showStatus(s) {
    status = {};
    s.calendars.forEach(function (c) { status[c.id] = c; });
    $("syncinfo").textContent = "Calendars synced " + ago(s.last_sync) +
      (s.weather.error ? " · " + s.weather.error : s.weather.last_fetch ? " · weather " + ago(s.weather.last_fetch) : "");
    $("blnote").textContent = s.backlight
      ? "The screen's backlight is controllable, so night mode really turns the screen off or dims it."
      : "No controllable backlight found here, so night mode will darken the page instead. (Normal when viewing on a computer; see the README if this is the Pi.)";
    renderCalendars();
  }
  function loadStatus() { return api("/api/status").then(showStatus).catch(function () {}); }

  $("save").onclick = function () {
    cfg.tags = cfg.tags.filter(function (t) { return t.match.trim(); });
    msg("Saving…");
    api("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) })
      .then(function (saved) {
        cfg = saved; dirty = false; renderAll(); msg("Saved. Syncing…");
        setTimeout(function () { loadStatus().then(function () { msg("Saved"); }); }, 4000);
      })
      .catch(function (e) { msg("Not saved: " + e.message, true); });
  };
  $("syncnow").onclick = function () {
    if (dirty) { msg("Save your changes first", true); return; }
    msg("Syncing…");
    api("/api/sync", { method: "POST" }).then(function (s) { showStatus(s); msg("Synced"); })
      .catch(function (e) { msg("Sync failed: " + e.message, true); });
  };
  window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

  function renderAll() { bindFields(); renderCalendars(); renderTags(); refreshTestCals(); renderMonths(); }

  api("/api/config").then(function (c) { cfg = c; renderAll(); loadStatus(); })
    .catch(function (e) { msg("Could not load settings: " + e.message, true); });
  setInterval(function () { if (!dirty) loadStatus(); }, 30000);
})();

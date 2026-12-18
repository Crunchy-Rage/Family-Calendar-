/* Monthly seasonal themes and holiday icons. Everything is static SVG/CSS (no animation),
   so it costs the Pi almost nothing to draw. */
(function () {
  "use strict";

  // ---- small motifs, each drawn in a 40x40 box -------------------------------
  function arms(c, w) {
    var s = "";
    for (var a = 0; a < 360; a += 60) {
      s += '<path transform="rotate(' + a + ' 20 20)" d="M20 20V4M15 8l5 4 5-4"/>';
    }
    return '<g stroke="' + c + '" stroke-width="' + (w || 2.6) + '" stroke-linecap="round" fill="none">' + s + "</g>";
  }
  function starPts(cx, cy, R, r) {
    var p = [];
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 ? r : R, a = -Math.PI / 2 + i * Math.PI / 5;
      p.push((cx + Math.cos(a) * rad).toFixed(1) + "," + (cy + Math.sin(a) * rad).toFixed(1));
    }
    return p.join(" ");
  }
  var M = {
    snowflake: function (c) { return arms(c); },
    sparkle: function (c) { return '<path fill="' + c + '" d="M20 3L23.5 16.5L37 20L23.5 23.5L20 37L16.5 23.5L3 20L16.5 16.5Z"/>'; },
    star: function (c) { return '<polygon fill="' + c + '" points="' + starPts(20, 21, 17, 7) + '"/>'; },
    heart: function (c) { return '<path fill="' + c + '" d="M20 35C2 22 6 5 20 13C34 5 38 22 20 35Z"/>'; },
    shamrock: function (c) {
      return '<g fill="' + c + '"><path d="M20 19C11 17 9 5 15 4C18 3 20 6 20 9C20 6 22 3 25 4C31 5 29 17 20 19Z"/>' +
        '<path transform="rotate(120 20 20)" d="M20 19C11 17 9 5 15 4C18 3 20 6 20 9C20 6 22 3 25 4C31 5 29 17 20 19Z"/>' +
        '<path transform="rotate(240 20 20)" d="M20 19C11 17 9 5 15 4C18 3 20 6 20 9C20 6 22 3 25 4C31 5 29 17 20 19Z"/></g>' +
        '<path d="M21 22Q25 30 31 36" stroke="' + c + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
    },
    coin: function (c) { return '<circle cx="20" cy="20" r="11" fill="' + c + '"/><circle cx="20" cy="20" r="7" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>'; },
    flower: function (c) {
      var s = '<g fill="' + c + '">';
      for (var a = 0; a < 360; a += 72) s += '<circle transform="rotate(' + a + ' 20 20)" cx="20" cy="10" r="7"/>';
      return s + '</g><circle cx="20" cy="20" r="5.5" fill="#f5c542"/>';
    },
    leafsprig: function (c) {
      return '<g fill="' + c + '"><ellipse cx="13" cy="15" rx="9" ry="4.5" transform="rotate(35 13 15)"/>' +
        '<ellipse cx="27" cy="23" rx="9" ry="4.5" transform="rotate(-35 27 23)"/></g>' +
        '<path d="M8 8Q20 18 22 36" stroke="' + c + '" stroke-width="2.4" fill="none"/>';
    },
    egg: function (c) {
      return '<ellipse cx="20" cy="21" rx="11" ry="14" fill="' + c + '"/>' +
        '<path d="M9.5 19l3.5-3 3.5 3 3.5-3 3.5 3 3.5-3 3.5 3 2-1.6" stroke="#fff" stroke-width="2.2" fill="none" stroke-linejoin="round"/>' +
        '<path d="M10 26h20" stroke="#fff" stroke-opacity=".7" stroke-width="2.2"/>';
    },
    rainbow: function () {
      var cols = ["#e40303", "#ff8c00", "#ffed00", "#008026", "#004dff", "#750787"], s = '<g fill="none" stroke-width="3">';
      cols.forEach(function (col, i) {
        var r = 17 - i * 3;
        s += '<path stroke="' + col + '" d="M' + (20 - r) + ' 32A' + r + " " + r + " 0 0 1 " + (20 + r) + ' 32"/>';
      });
      return s + "</g>";
    },
    firework: function (c) {
      var s = '<g stroke="' + c + '" stroke-width="2.4" stroke-linecap="round">';
      for (var a = 0; a < 360; a += 30) {
        var r = a * Math.PI / 180;
        s += '<line x1="' + (20 + Math.cos(r) * 6).toFixed(1) + '" y1="' + (20 + Math.sin(r) * 6).toFixed(1) +
             '" x2="' + (20 + Math.cos(r) * 15).toFixed(1) + '" y2="' + (20 + Math.sin(r) * 15).toFixed(1) + '"/>';
      }
      return s + '</g><circle cx="20" cy="20" r="2.6" fill="' + c + '"/>';
    },
    sun: function (c) {
      var s = '<g stroke="' + c + '" stroke-width="3" stroke-linecap="round">';
      for (var a = 0; a < 360; a += 45) s += '<line transform="rotate(' + a + ' 20 20)" x1="20" y1="3" x2="20" y2="8"/>';
      return s + '</g><circle cx="20" cy="20" r="9" fill="' + c + '"/>';
    },
    wave: function (c) {
      return '<path d="M2 17q4.5-7 9 0t9 0t9 0t9 0M2 27q4.5-7 9 0t9 0t9 0t9 0" stroke="' + c + '" stroke-width="3" fill="none" stroke-linecap="round"/>';
    },
    apple: function (c) {
      return '<path fill="' + c + '" d="M20 13C15 9 6 10 6 21C6 30 12 37 16 36C18 35.5 19 35 20 35S22 35.5 24 36C28 37 34 30 34 21C34 10 25 9 20 13Z"/>' +
        '<path d="M20 13Q19 8 22 5" stroke="#6b4423" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
        '<ellipse cx="26" cy="7" rx="5" ry="2.6" transform="rotate(-25 26 7)" fill="#5aa04a"/>';
    },
    pencil: function () {
      return '<g transform="rotate(-40 20 20)"><rect x="7" y="16" width="21" height="8" fill="#f2c230"/>' +
        '<path d="M28 16L36 20L28 24Z" fill="#f1d2a8"/><path d="M33.5 18.8L36 20L33.5 21.2Z" fill="#333"/>' +
        '<rect x="3" y="16" width="4" height="8" fill="#e98a8a"/><rect x="6" y="16" width="2" height="8" fill="#aaa"/></g>';
    },
    pumpkin: function (c) {
      return '<rect x="18" y="6" width="4" height="7" rx="1.5" fill="#5a7d2a"/>' +
        '<ellipse cx="20" cy="23" rx="15" ry="12" fill="' + c + '"/>' +
        '<path d="M20 11.5v23M13 12.5q-6 10.5 0 21M27 12.5q6 10.5 0 21" stroke="#000" stroke-opacity=".18" stroke-width="2" fill="none"/>';
    },
    bat: function (c) {
      return '<path fill="' + c + '" d="M20 15C18.5 15 17.5 16.5 17.5 16.5L16 14.5L15.5 18C12 15 6 15 2 18C5 19 6 22 6 25C8 23 11 23 13 25C14 23 16 23 18 25L20 28L22 25C24 23 26 23 27 25C29 23 32 23 34 25C34 22 35 19 38 18C34 15 28 15 24.5 18L24 14.5L22.5 16.5C22.5 16.5 21.5 15 20 15Z"/>';
    },
    leaf: function (c) {
      return '<path fill="' + c + '" d="M20 3L23 11L30 8L28 16L37 17L30 23L33 28L24 27L21 35H19L16 27L7 28L10 23L3 17L12 16L10 8L17 11Z"/>' +
        '<path d="M20 12V38" stroke="#000" stroke-opacity=".2" stroke-width="1.6"/>';
    },
    acorn: function () {
      return '<ellipse cx="20" cy="25" rx="8.5" ry="10.5" fill="#c47f3c"/><path d="M9 20Q20 6 31 20Z" fill="#6b4226"/>' +
        '<path d="M20 9V5" stroke="#6b4226" stroke-width="2.6" stroke-linecap="round"/>';
    },
    tree: function (c) {
      return '<path fill="' + c + '" d="M20 5L29 17H24.5L32 28H8L15.5 17H11Z"/><rect x="17.5" y="28" width="5" height="7" fill="#7a4b26"/>' +
        '<polygon fill="#e8b931" points="' + starPts(20, 5, 5, 2.2) + '"/>' +
        '<circle cx="17" cy="21" r="1.8" fill="#e23b3b"/><circle cx="24" cy="24" r="1.8" fill="#e8b931"/><circle cx="21" cy="14" r="1.6" fill="#e23b3b"/>';
    },
    holly: function (c) {
      return '<g fill="' + c + '"><ellipse cx="12.5" cy="24" rx="10" ry="5" transform="rotate(-28 12.5 24)"/>' +
        '<ellipse cx="27.5" cy="24" rx="10" ry="5" transform="rotate(28 27.5 24)"/></g>' +
        '<g fill="#d42a2a"><circle cx="16.5" cy="17" r="4"/><circle cx="23.5" cy="17" r="4"/><circle cx="20" cy="11" r="4"/></g>';
    },
    ornament: function (c) {
      return '<circle cx="20" cy="23" r="12" fill="' + c + '"/><rect x="16" y="7.5" width="8" height="5" rx="1" fill="#c9a227"/>' +
        '<path d="M9 21q11 6 22 0" stroke="#fff" stroke-opacity=".55" stroke-width="2.2" fill="none"/>';
    },
    confetti: function () {
      return '<rect x="6" y="8" width="6" height="3" fill="#e8b931" transform="rotate(30 9 9)"/>' +
        '<rect x="24" y="6" width="6" height="3" fill="#4a90c2" transform="rotate(-20 27 7)"/>' +
        '<rect x="14" y="22" width="6" height="3" fill="#d6336c" transform="rotate(60 17 23)"/>' +
        '<rect x="28" y="26" width="6" height="3" fill="#2e9e5b" transform="rotate(10 31 27)"/>' +
        '<circle cx="10" cy="32" r="2" fill="#9b5de5"/><circle cx="33" cy="15" r="2" fill="#e8b931"/>';
    },
    turkey: function () {
      var s = "", cols = ["#c0392b", "#e67e22", "#f1c40f", "#e67e22", "#c0392b"];
      cols.forEach(function (col, i) {
        s += '<ellipse cx="20" cy="11" rx="4.5" ry="10" fill="' + col + '" transform="rotate(' + (-60 + i * 30) + ' 20 22)"/>';
      });
      return s + '<circle cx="20" cy="24" r="9" fill="#8b5a2b"/><circle cx="20" cy="15" r="5" fill="#a0693a"/>' +
        '<path d="M20 16l3 1.5-3 1.5z" fill="#f1c40f"/><circle cx="19" cy="14" r="1" fill="#000"/>';
    }
  };

  function motif(name, color, size) {
    return '<svg class="tmi" width="' + size + '" height="' + size + '" viewBox="0 0 40 40" aria-hidden="true">' +
      M[name](color) + "</svg>";
  }

  // ---- themes ------------------------------------------------------------------
  function stripes(cols, w, angle) {
    var s = [], n = cols.length;
    cols.forEach(function (c, i) { s.push(c + " " + (i * w) + "px " + ((i + 1) * w) + "px"); });
    return "repeating-linear-gradient(" + (angle || 90) + "deg," + s.join(",") + ")";
  }
  var RAINBOW = "linear-gradient(90deg,#e40303 0 16.66%,#ff8c00 0 33.33%,#ffed00 0 50%,#008026 0 66.66%,#004dff 0 83.33%,#750787 0)";

  var THEMES = {
    1: { name: "Winter & New Year", tint: "#4a90c2", tint2: "#c9a227", accent: "#2f6fb5",
         stripe: stripes(["#c9a227", "#dfe6ee", "#9fb8d9", "#dfe6ee"], 14),
         icon: ["sparkle", "#c9a227"], pattern: [["snowflake", "#5b8fc7"], ["sparkle", "#c9a227"], ["snowflake", "#9fb8d9"], ["confetti"]] },
    2: { name: "Valentine's", tint: "#e0457b", tint2: "#f7a1c0", accent: "#d6336c",
         stripe: stripes(["#d6336c", "#ffffff", "#f7a1c0", "#ffffff"], 12),
         icon: ["heart", "#e0457b"], pattern: [["heart", "#e0457b"], ["heart", "#f49ab9"], ["sparkle", "#f7a1c0"]] },
    3: { name: "St. Patrick's", tint: "#2e9e5b", tint2: "#e8b931", accent: "#23874c",
         stripe: stripes(["#23874c", "#5cbf7d", "#a6dfb3", "#5cbf7d"], 12),
         icon: ["shamrock", "#2e9e5b"], pattern: [["shamrock", "#2e9e5b"], ["coin", "#e8b931"], ["shamrock", "#6cc08a"]] },
    4: { name: "Spring", tint: "#9b7fd1", tint2: "#f6a6bd", accent: "#7c5cc4",
         stripe: stripes(["#f9c6d3", "#c9e7c4", "#c7d8f5", "#fbe6a2", "#dccbf2"], 14),
         icon: ["egg", "#b79ae6"], pattern: [["egg", "#b79ae6"], ["flower", "#f6a6bd"], ["egg", "#8fd0a0"], ["egg", "#f5c26b"], ["leafsprig", "#7cbf6e"]] },
    5: { name: "May flowers", tint: "#e86a92", tint2: "#63a35c", accent: "#c94f7c",
         stripe: stripes(["#e86a92", "#f7c6d6", "#63a35c", "#f7c6d6"], 12),
         icon: ["flower", "#e86a92"], pattern: [["flower", "#e86a92"], ["leafsprig", "#63a35c"], ["flower", "#f2a65a"], ["flower", "#a78bdb"]] },
    6: { name: "Pride", tint: "#9b5de5", tint2: "#ff8c00", accent: "#7b3fe4", stripe: RAINBOW,
         icon: ["rainbow"], pattern: [["heart", "#e40303"], ["heart", "#ff8c00"], ["star", "#ffd500"], ["heart", "#008026"],
                                      ["heart", "#004dff"], ["heart", "#750787"], ["rainbow"]] },
    7: { name: "4th of July", tint: "#c8102e", tint2: "#1d4e9e", accent: "#1d4e9e",
         stripe: "linear-gradient(90deg,#1d4e9e 0 18%,transparent 18%)," + stripes(["#c8102e", "#ffffff"], 12),
         icon: ["firework", "#c8102e"], pattern: [["star", "#1d4e9e"], ["firework", "#c8102e"], ["star", "#c8102e"], ["firework", "#1d4e9e"]] },
    8: { name: "Summer", tint: "#14a3b8", tint2: "#f4b942", accent: "#0e8a9c",
         stripe: stripes(["#0e8a9c", "#5fd0de", "#f4e3b5", "#5fd0de"], 14),
         icon: ["sun", "#f4b942"], pattern: [["sun", "#f4b942"], ["wave", "#14a3b8"], ["star", "#f08a6c"], ["wave", "#5fd0de"]] },
    9: { name: "Back to school", tint: "#d9822b", tint2: "#c0392b", accent: "#c0602b",
         stripe: stripes(["#f2c230", "#e8a33a", "#c0392b", "#e8a33a"], 12),
         icon: ["apple", "#d63a2f"], pattern: [["apple", "#d63a2f"], ["pencil"], ["leaf", "#e09a3a"], ["apple", "#7bb342"]] },
    10: { name: "Halloween", tint: "#f07f13", tint2: "#6b3fa0", accent: "#e06c00",
          stripe: stripes(["#f07f13", "#1f1f1f"], 12, 135),
          icon: ["pumpkin", "#f07f13"], pattern: [["pumpkin", "#f07f13"], ["bat", "#3a2a4d"], ["star", "#a77ad8"], ["bat", "#6b3fa0"]] },
    11: { name: "Autumn & Thanksgiving", tint: "#b5562b", tint2: "#d99a2b", accent: "#a34a22",
          stripe: stripes(["#a34a22", "#d99a2b", "#7a5230", "#d9772b"], 12),
          icon: ["leaf", "#d9772b"], pattern: [["leaf", "#d9772b"], ["acorn"], ["leaf", "#c0392b"], ["leaf", "#d9a52b"]] },
    12: { name: "Christmas", tint: "#c8102e", tint2: "#1f7a3a", accent: "#b3122e",
          stripe: stripes(["#c8102e", "#ffffff"], 10, 135),
          icon: ["tree", "#1f7a3a"], pattern: [["snowflake", "#7fa8d6"], ["holly", "#1f7a3a"], ["ornament", "#c8102e"], ["tree", "#2e8b4a"], ["ornament", "#c9a227"]] }
  };

  // Scatter positions for the background tile: x, y, size, rotation.
  var SPOTS = [[12, 14, 34, -15], [104, 22, 26, 20], [52, 84, 30, 10], [146, 118, 36, -25], [92, 156, 24, 35],
               [8, 140, 22, 0], [160, 52, 22, 12], [44, 192, 30, -8], [150, 200, 24, 25]];

  function patternUrl(theme, opacity) {
    var body = "";
    SPOTS.forEach(function (s, i) {
      var m = theme.pattern[i % theme.pattern.length], k = s[2] / 40;
      body += '<g transform="translate(' + s[0] + " " + s[1] + ") rotate(" + s[3] + " " + s[2] / 2 + " " + s[2] / 2 +
              ") scale(" + k + ')">' + M[m[0]](m[1]) + "</g>";
    });
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="230"><g opacity="' + opacity + '">' + body + "</g></svg>";
    return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }

  // ---- holidays (US) -------------------------------------------------------------
  function nthWeekday(y, m, weekday, n) {      // n-th weekday of month (n = -1 for last)
    if (n > 0) {
      var d = new Date(y, m, 1), off = (weekday - d.getDay() + 7) % 7;
      return new Date(y, m, 1 + off + (n - 1) * 7);
    }
    var last = new Date(y, m + 1, 0);
    return new Date(y, m, last.getDate() - ((last.getDay() - weekday + 7) % 7));
  }
  function easter(y) {                          // anonymous Gregorian algorithm
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
        f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
        i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7,
        m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31),
        da = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mo - 1, da);
  }
  var holidayCache = {};
  function holidaysFor(y) {
    if (holidayCache[y]) return holidayCache[y];
    var list = [
      [new Date(y, 0, 1), "New Year's Day", "confetti"],
      [new Date(y, 1, 14), "Valentine's Day", "heart", "#e0457b"],
      [new Date(y, 2, 17), "St. Patrick's Day", "shamrock", "#2e9e5b"],
      [easter(y), "Easter", "egg", "#b79ae6"],
      [nthWeekday(y, 4, 0, 2), "Mother's Day", "flower", "#e86a92"],
      [nthWeekday(y, 4, 1, -1), "Memorial Day", "star", "#1d4e9e"],
      [nthWeekday(y, 5, 0, 3), "Father's Day", "star", "#2f6fb5"],
      [new Date(y, 5, 19), "Juneteenth", "star", "#c8102e"],
      [new Date(y, 6, 4), "Independence Day", "firework", "#c8102e"],
      [nthWeekday(y, 8, 1, 1), "Labor Day", "star", "#1d4e9e"],
      [new Date(y, 9, 31), "Halloween", "pumpkin", "#f07f13"],
      [nthWeekday(y, 10, 4, 4), "Thanksgiving", "turkey"],
      [new Date(y, 11, 24), "Christmas Eve", "star", "#e8b931"],
      [new Date(y, 11, 25), "Christmas", "tree", "#1f7a3a"],
      [new Date(y, 11, 31), "New Year's Eve", "sparkle", "#c9a227"]
    ];
    var map = {};
    list.forEach(function (h) {
      var d = h[0], key = d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
      map[key] = { name: h[1], icon: h[2], color: h[3] };
    });
    return (holidayCache[y] = map);
  }

  window.Seasonal = {
    THEMES: THEMES,
    theme: function (month) { return THEMES[month]; },
    motif: motif,
    holiday: function (d) {
      return holidaysFor(d.getFullYear())[d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate()] || null;
    },
    holidayIcon: function (h, size) { return motif(h.icon, h.color, size); },
    /** Apply the theme for `month` (1-12), or clear it when month is null. */
    apply: function (month, dark) {
      var b = document.body.style, t = month && THEMES[month];
      if (!t) {
        ["--accent", "--t-tint", "--t-tint2", "--t-stripe", "--t-pattern"].forEach(function (k) { b.removeProperty(k); });
        document.body.classList.remove("seasonal");
        return;
      }
      b.setProperty("--accent", dark ? t.tint : t.accent);
      b.setProperty("--t-tint", t.tint);
      b.setProperty("--t-tint2", t.tint2);
      b.setProperty("--t-stripe", t.stripe);
      var key = month + (dark ? "d" : "l");
      t._pat = t._pat || {};
      b.setProperty("--t-pattern", t._pat[key] || (t._pat[key] = patternUrl(t, dark ? 0.16 : 0.13)));
      document.body.classList.add("seasonal");
    }
  };
})();

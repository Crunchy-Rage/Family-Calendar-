/* Small inline SVG weather icons, so the Pi needs no icon fonts or emoji fonts. */
(function () {
  var SUN = "#f5b301", MOON = "#c9b458", RAIN = "#3b82f6", SNOW = "#7fb3e6", BOLT = "#f59e0b";

  function cloud(dy, fill) {
    return '<g transform="translate(0,' + dy + ')" fill="' + fill + '">' +
      '<circle cx="23" cy="36" r="10"/><circle cx="35" cy="29" r="13"/>' +
      '<circle cx="46" cy="37" r="9"/><rect x="13" y="36" width="42" height="10" rx="5"/></g>';
  }
  function sun(cx, cy, r) {
    var rays = "";
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4, x1 = cx + Math.cos(a) * (r + 4), y1 = cy + Math.sin(a) * (r + 4),
          x2 = cx + Math.cos(a) * (r + 9), y2 = cy + Math.sin(a) * (r + 9);
      rays += '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) +
              '" y2="' + y2.toFixed(1) + '"/>';
    }
    return '<g stroke="' + SUN + '" stroke-width="3.5" stroke-linecap="round">' + rays + '</g>' +
           '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + SUN + '"/>';
  }
  function moon(cx, cy, r) {
    return '<path fill="' + MOON + '" d="M' + (cx + r * 0.3) + ' ' + (cy - r) +
      'A' + r + ' ' + r + ' 0 1 0 ' + (cx + r) + ' ' + (cy + r * 0.4) +
      'A' + (r * 0.8) + ' ' + (r * 0.8) + ' 0 0 1 ' + (cx + r * 0.3) + ' ' + (cy - r) + 'z"/>';
  }
  function drops(color, n, len) {
    var s = '<g stroke="' + color + '" stroke-width="3.5" stroke-linecap="round">';
    var xs = n === 2 ? [27, 41] : [22, 34, 46];
    xs.forEach(function (x) { s += '<line x1="' + x + '" y1="46" x2="' + (x - 3) + '" y2="' + (46 + len) + '"/>'; });
    return s + '</g>';
  }
  function flakes() {
    var s = '<g fill="' + SNOW + '">';
    [[22, 50], [34, 56], [46, 50]].forEach(function (p) { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.5"/>'; });
    return s + '</g>';
  }

  window.weatherIcon = function (name, isDay, size) {
    var c = "var(--cloud)", body;
    if (isDay === undefined) isDay = true;
    switch (name) {
      case "clear": body = isDay ? sun(32, 32, 12) : moon(30, 32, 15); break;
      case "partly": body = (isDay ? sun(24, 22, 9) : moon(22, 20, 10)) + cloud(6, c); break;
      case "cloudy": body = cloud(0, c); break;
      case "fog":
        body = cloud(-6, c) + '<g stroke="var(--cloud)" stroke-width="3.5" stroke-linecap="round">' +
               '<line x1="14" y1="48" x2="50" y2="48"/><line x1="20" y1="56" x2="54" y2="56"/></g>'; break;
      case "drizzle": body = cloud(-6, c) + drops(RAIN, 2, 6); break;
      case "rain": body = cloud(-6, c) + drops(RAIN, 3, 11); break;
      case "sleet": body = cloud(-6, c) + drops(RAIN, 2, 8) + '<circle cx="34" cy="56" r="3.5" fill="' + SNOW + '"/>'; break;
      case "snow": body = cloud(-8, c) + flakes(); break;
      case "storm":
        body = cloud(-8, c) + '<path fill="' + BOLT + '" d="M33 38 L24 52 H31 L28 62 L40 46 H33 L37 38z"/>'; break;
      default: body = cloud(0, c);
    }
    size = size || 24;
    return '<svg class="wxi" width="' + size + '" height="' + size + '" viewBox="0 0 64 64" aria-hidden="true">' + body + '</svg>';
  };
})();

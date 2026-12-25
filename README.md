# Family Calendar

A touchscreen wall/counter calendar for a Raspberry Pi with the 7" 800×480 DSI display.
It shows several Google Calendars together, colors events by who they're for, and shows the
weather forecast.

- **Week view** (the home view): each day's events plus the forecast high/low and chance of rain.
- **Month view**: the events on each day, at a glance.
- **Day view**: detailed weather (now, feels-like, wind, humidity, sunrise/sunset, hourly) and
  each event's full details: time, location and notes.
- **Touch**: swipe left/right to move, tap **Day / Week / Month** to switch, tap a day or an
  event to open that day. A few minutes after the last touch it goes back to this week.
- **Tag colors**: e.g. titles starting with "Johnny" are light blue, "Brittney" pink. Rules can
  also match text anywhere in the title, or a whole calendar.
- **Night mode**: turns the screen off (or dims it) on a schedule; touch to wake it briefly.
- **Monthly themes**: Christmas in December, 4th of July in July, Pride in June, Halloween in
  October and a theme for every other month, plus icons on holidays. They can be turned off,
  as a whole or month by month.
- **Settings** are a web page you open on your phone or computer. The Pi screen stays a clean calendar.

Calendars are read using Google's *secret iCal address*, so nothing needs a Google Cloud
project or sign-in. It's read-only: add and edit events on your phone as usual and they show
up within a few minutes. Weather comes from [Open-Meteo](https://open-meteo.com), which is free
and needs no API key.

## Setting up the Pi

You need a Raspberry Pi 3B+ (or newer), the DSI touchscreen, and a microSD card.

1. **Flash Raspberry Pi OS Lite (64-bit)** with Raspberry Pi Imager. The desktop version
   isn't needed and Lite leaves more memory for the calendar on a 1 GB Pi. In the Imager's
   settings, set the hostname (e.g. `familycal`), your username, Wi-Fi, time zone and enable SSH.
2. **Connect the screen** to the DSI port and boot. If the screen stays blank, add this line to
   `/boot/firmware/config.txt` and reboot:
   ```
   dtoverlay=vc4-kms-dsi-7inch
   ```
   Upside down or sideways? Fix the calendar itself in **Settings → Display → Screen rotation**
   once it's installed (see [Screen orientation](#screen-orientation)).
3. **Check the time zone** is right: `timedatectl` (change with `sudo raspi-config` →
   Localisation Options). Events are shown in the Pi's time zone.
4. **Install** over SSH:
   ```bash
   sudo apt-get install -y git
   git clone https://github.com/Crunchy-Rage/family-calendar-.git ~/family-calendar
   cd ~/family-calendar
   ./deploy/install.sh
   sudo reboot
   ```
   The installer sets up the server as a service (`familycal`), sets up auto-login on the
   console, and starts Chromium full-screen in the [cage](https://github.com/cage-kiosk/cage)
   kiosk on the touchscreen. It also lets the app control the backlight for night mode.
5. **Open the settings page** on your phone: `http://familycal.local:8080/settings` (or the
   Pi's IP address; the calendar shows the address while no calendars are set up, and tapping
   the clock shows it any time).

### Adding Google Calendars

For each calendar (yours, your partner's, the kids', shared family calendars…):

1. On a computer, open [Google Calendar](https://calendar.google.com) → ⚙ **Settings**.
2. Under *Settings for my calendars* on the left, click the calendar.
3. Scroll to **Integrate calendar** and copy **Secret address in iCal format**
   (it ends in `basic.ics`).
4. In the Family Calendar settings, **+ Add calendar**, give it a name, paste the address, and
   **Save**. A ✓ with the number of events appears once it syncs.

Calendars that other people shared with you work too, as long as you can see their secret
address (or they share it with you). Treat these addresses like passwords; you can set a
settings password to keep them private on your network.

> Google can take a little while to update the iCal feed after you change an event on your
> phone (often a few minutes, occasionally longer). The calendar checks every 5 minutes by default.

### Tag colors

Rules are checked top to bottom; the first match decides the color:

| Type        | Example match | Colors                                      |
|-------------|---------------|---------------------------------------------|
| Starts with | `Johnny`      | "Johnny soccer", "Johnny's party", "johnny: dentist" |
| Contains    | `soccer`      | "Team soccer game"                          |
| Calendar    | `Work`        | every event from the calendar named "Work"  |

"Starts with" matches whole words, so `Ann` won't color "Anniversary". Tick **Hide name in
title** to show "Johnny: Dentist" as just "Dentist" (the color already says who it's for).
Events that match no rule use their calendar's color. Use the **Try a title** box to check
your rules.

### Monthly themes

Each month has its own colors, a stripe under the top bar, small icons beside the title and a
faint pattern behind the calendar. The theme follows the month you're looking at, so swiping
ahead to July shows the July theme. Holidays (New Year's, Valentine's, St. Patrick's, Easter,
Mother's/Father's Day, Memorial Day, Juneteenth, Independence Day, Labor Day, Halloween,
Thanksgiving, Christmas Eve/Day, New Year's Eve) get an icon on their day. In **Seasonal
themes** in settings you can switch off all themes, single months, or the holiday icons.

| Month | Theme | Month | Theme |
|---|---|---|---|
| January | Winter & New Year | July | 4th of July |
| February | Valentine's | August | Summer |
| March | St. Patrick's | September | Back to school |
| April | Spring | October | Halloween |
| May | May flowers | November | Autumn & Thanksgiving |
| June | Pride | December | Christmas |

The themes live in `familycal/static/themes.js` if you want to change colors or add your own.

## Day-to-day

- **Update** after pulling new code: `cd ~/family-calendar && git pull && ./deploy/install.sh`.
  The screen reloads itself when the server restarts.
- **Logs**: `journalctl -u familycal -f`
- **Restart**: `sudo systemctl restart familycal`
- **Settings file**: `data/config.json` in the app folder (back it up if you like).
- **Exit the kiosk** for maintenance: SSH in and run `sudo systemctl stop getty@tty1` (or just
  work over SSH; the kiosk doesn't need to stop).

## Screen orientation

Depending on the case, the screen can come up upside down or sideways.

- **The calendar:** open the settings page on your phone and pick **Display → Screen rotation**
  (*Upside down (180°)* is the usual one). The calendar is rotated in the browser, so touches
  are rotated with it; nothing else needs changing.
- **The boot text and console (optional):** add this to the end of the single line in
  `/boot/firmware/cmdline.txt` (a space before it) and reboot:
  ```
  video=DSI-1:800x480@60,rotate=180
  ```
  If the calendar is upside down again after that, set Screen rotation back to *Normal*.

## Troubleshooting

- **Screen goes black right after installing, or after a reboot at night:** that's night mode
  (default 10 PM–6 AM, screen off). Touch the screen to wake it, or change the hours in
  settings. Night mode only switches the screen off while the calendar is actually on screen,
  so if the kiosk isn't running you'll see the console instead of a black screen.
- **Kiosk log says "Found 0 GPUs" / `/dev/dri` is missing:** the Pi's KMS graphics driver
  isn't loaded. In `/boot/firmware/config.txt`, under `[all]`, make sure `dtoverlay=vc4-kms-v3d`
  is present and not commented out, and remove `dtoverlay=vc4-fkms-v3d` / `dtoverlay=rpi-backlight`
  lines (old screen instructions sometimes add these). Reboot and check `ls /dev/dri`.
- **Calendar doesn't appear on the screen:** the kiosk prints its progress and errors on the
  screen. For the full picture, run `./deploy/diagnose.sh` over SSH; it collects the kiosk log
  (`~/.cache/familycal-kiosk.log`), the server status and the startup settings in one place.

- **"Sync issue" under the clock**: tap the clock to see which calendar failed. "HTTP 404"
  usually means the secret address was reset in Google; copy it again.
- **Night mode darkens the page but the backlight stays on**: the settings page says whether a
  controllable backlight was found. Check `ls /sys/class/backlight/`; if it's empty, the
  display's driver doesn't expose one, and the calendar falls back to a black screen.
- **No weather**: set the location in settings (search for your city or ZIP code).
- **Screen goes blank during the day**: the kiosk doesn't blank by itself; check that night
  mode times are right in settings.

## Developing

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt pytest
.venv/bin/python -m familycal --demo --port 8080   # sample events and weather
.venv/bin/python -m pytest
```

Open <http://localhost:8080> in a browser window sized 800×480 to see what the Pi shows.

Layout: `familycal/` is the Python server (Flask + waitress). `calendars.py` fetches and
expands the iCal feeds (including repeating events), `tags.py` holds the color rules,
`weather.py` talks to Open-Meteo, `display.py` handles night mode and the backlight, `static/themes.js` holds the monthly themes and holidays. The
pages are plain HTML/JS in `familycal/static/` with no build step. `deploy/` holds the Pi
install script, service and kiosk launcher.

#!/usr/bin/env bash
# Shows the calendar full screen on the touchscreen using the "cage" kiosk
# compositor and Chromium. Started from ~/.bash_profile after auto-login on tty1.
# Progress and errors are printed on the screen and saved to ~/.cache/familycal-kiosk.log.
PORT="${PORT:-8080}"
URL="http://localhost:$PORT/"
LOG="$HOME/.cache/familycal-kiosk.log"
mkdir -p "$HOME/.cache"

say() { echo "[family calendar] $*"; echo "$(date '+%F %T') $*" >> "$LOG"; }

say "Starting kiosk on $(tty)"
for prog in cage curl; do
  command -v "$prog" >/dev/null || say "ERROR: '$prog' is not installed. Run ./deploy/install.sh again."
done
CHROMIUM="$(command -v chromium || command -v chromium-browser)"
[ -n "$CHROMIUM" ] || say "ERROR: Chromium is not installed. Run ./deploy/install.sh again."

say "Waiting for the calendar server at $URL ..."
for _ in $(seq 1 120); do
  curl -fs -o /dev/null "$URL" && break
  sleep 1
done
curl -fs -o /dev/null "$URL" && say "Server is up." || say "WARNING: server not answering; starting anyway (check: journalctl -u familycal)"

# cage needs the Pi's KMS graphics driver (/dev/dri). Without it, explain how to fix it.
if ! ls /dev/dri/card* >/dev/null 2>&1; then
  say "ERROR: the graphics driver (KMS) is not loaded: /dev/dri is missing, so the"
  say "       calendar can't be shown. In /boot/firmware/config.txt, under [all], make sure"
  say "       'dtoverlay=vc4-kms-v3d' is present and not commented out, and remove any"
  say "       'dtoverlay=vc4-fkms-v3d' or 'dtoverlay=rpi-backlight' lines. Then reboot."
  say "       (Also check /boot/firmware/cmdline.txt doesn't contain 'nomodeset'.)"
  until ls /dev/dri/card* >/dev/null 2>&1; do sleep 30; done
fi

PROFILE_DIR="$HOME/.cache/familycal-chromium"
# Chromium complains about "did not shut down correctly" after a power cut; clear it.
sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' \
  "$PROFILE_DIR/Default/Preferences" 2>/dev/null || true

fails=0
while true; do
  say "Launching $CHROMIUM in cage"
  started=$(date +%s)
  cage -d -- "$CHROMIUM" \
    --user-data-dir="$PROFILE_DIR" \
    --kiosk --app="$URL" \
    --ozone-platform=wayland \
    --noerrdialogs --disable-infobars --no-first-run \
    --disable-session-crashed-bubble --disable-translate \
    --disable-features=Translate,MediaRouter,OptimizationHints \
    --overscroll-history-navigation=0 --disable-pinch \
    --check-for-update-interval=31536000 \
    --renderer-process-limit=2 --disk-cache-size=10000000 >> "$LOG" 2>&1
  code=$?
  say "Kiosk stopped (exit code $code). Last messages:"
  tail -n 12 "$LOG" | grep -v '^\S* \S* Launching' | sed 's/^/    /'
  tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
  # If it keeps failing straight away, slow down so the error stays readable.
  if [ $(( $(date +%s) - started )) -lt 30 ]; then fails=$((fails + 1)); else fails=0; fi
  if [ "$fails" -ge 3 ]; then
    say "Failed $fails times in a row; retrying in 60 seconds. Details: ~/.cache/familycal-kiosk.log"
    sleep 60
  else
    sleep 3
  fi
done

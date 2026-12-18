#!/usr/bin/env bash
# Shows the calendar full screen on the touchscreen using the "cage" kiosk
# compositor and Chromium. Started from ~/.bash_profile after auto-login on tty1.
PORT="${PORT:-8080}"
URL="http://localhost:$PORT/"

# Wait (up to ~2 minutes) for the calendar server to answer.
for _ in $(seq 1 120); do
  curl -fs -o /dev/null "$URL" && break
  sleep 1
done

CHROMIUM="$(command -v chromium || command -v chromium-browser)"
PROFILE_DIR="$HOME/.cache/familycal-chromium"
# Chromium complains about "did not shut down correctly" after a power cut; clear it.
sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' \
  "$PROFILE_DIR/Default/Preferences" 2>/dev/null || true

# Keep restarting if the browser ever exits.
while true; do
  cage -d -- "$CHROMIUM" \
    --user-data-dir="$PROFILE_DIR" \
    --kiosk --app="$URL" \
    --ozone-platform=wayland \
    --noerrdialogs --disable-infobars --no-first-run \
    --disable-session-crashed-bubble --disable-translate \
    --disable-features=Translate,MediaRouter,OptimizationHints \
    --overscroll-history-navigation=0 --disable-pinch \
    --check-for-update-interval=31536000 \
    --renderer-process-limit=2 --disk-cache-size=10000000
  sleep 3
done

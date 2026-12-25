#!/usr/bin/env bash
# Family Calendar installer for Raspberry Pi OS Lite (Bookworm or newer).
# Run as your normal user (e.g. "pi") from the repository folder:
#     ./deploy/install.sh
# It will use sudo where needed. Safe to run again after a "git pull".
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_USER="$(id -un)"
PORT="${PORT:-8080}"

if [ "$APP_USER" = "root" ]; then
  echo "Run this as your normal user (not with sudo); it calls sudo itself." >&2
  exit 1
fi

echo "==> Installing system packages"
sudo apt-get update
if apt-cache show chromium >/dev/null 2>&1; then CHROMIUM_PKG=chromium; else CHROMIUM_PKG=chromium-browser; fi
sudo apt-get install -y --no-install-recommends \
  python3-venv python3-pip curl cage "$CHROMIUM_PKG" fonts-dejavu-core
sudo apt-get install -y --no-install-recommends fonts-roboto-unhinted || \
  echo "   (Roboto font not available; using the default font)"

echo "==> Creating Python environment"
python3 -m venv "$APP_DIR/.venv"
"$APP_DIR/.venv/bin/pip" install --upgrade pip >/dev/null
"$APP_DIR/.venv/bin/pip" install -r "$APP_DIR/requirements.txt"

echo "==> Installing the calendar server as a service (port $PORT)"
sed -e "s|@APP_DIR@|$APP_DIR|g" -e "s|@APP_USER@|$APP_USER|g" -e "s|@PORT@|$PORT|g" \
  "$APP_DIR/deploy/familycal.service" | sudo tee /etc/systemd/system/familycal.service >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable familycal.service
sudo systemctl restart familycal.service

echo "==> Letting the app control the screen backlight (night mode)"
sudo cp "$APP_DIR/deploy/99-familycal-backlight.rules" /etc/udev/rules.d/
sudo udevadm control --reload-rules
sudo udevadm trigger --subsystem-match=backlight || true

echo "==> Setting up the full-screen kiosk on the touchscreen"
chmod +x "$APP_DIR/deploy/kiosk.sh"
# Log in automatically on the console (tty1); .bash_profile then starts the kiosk.
if command -v raspi-config >/dev/null; then
  sudo raspi-config nonint do_boot_behaviour B2
fi
PROFILE="$HOME/.bash_profile"
touch "$PROFILE"
if ! grep -q "familycal kiosk" "$PROFILE"; then
  cat >> "$PROFILE" <<EOF

# familycal kiosk: start the calendar on the touchscreen after auto-login on tty1
if [ -z "\${WAYLAND_DISPLAY:-}" ] && [ "\$(tty)" = "/dev/tty1" ]; then
  PORT=$PORT exec "$APP_DIR/deploy/kiosk.sh"
fi
EOF
fi

if ! ls /dev/dri/card* >/dev/null 2>&1; then
  echo
  echo "WARNING: the Pi's KMS graphics driver isn't loaded (/dev/dri is missing), so the"
  echo "kiosk can't start. Edit /boot/firmware/config.txt: under [all], make sure"
  echo "'dtoverlay=vc4-kms-v3d' is present and not commented out, and remove any"
  echo "'dtoverlay=vc4-fkms-v3d' or 'dtoverlay=rpi-backlight' lines. Current settings:"
  grep -nE '^\s*#?\s*(dtoverlay|display_auto_detect|ignore_lcd|lcd_rotate|display_lcd_rotate)|^\[' \
    /boot/firmware/config.txt 2>/dev/null | sed 's/^/    /'
fi

IP="$(hostname -I | awk '{print $1}')"
echo
echo "Done! Reboot to start the kiosk:  sudo reboot"
echo "Then open the settings page from your phone or computer:"
echo "    http://$IP:$PORT/settings     (or http://$(hostname).local:$PORT/settings)"

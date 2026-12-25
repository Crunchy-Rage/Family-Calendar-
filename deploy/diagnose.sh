#!/usr/bin/env bash
# Collects what's needed to see why the kiosk isn't showing. Run over SSH:
#     ~/family-calendar/deploy/diagnose.sh
# and paste the whole output.
PORT="${PORT:-8080}"
section() { echo; echo "===== $* ====="; }

section "System"
grep -E '^(PRETTY_NAME|VERSION_CODENAME)=' /etc/os-release
uname -r; { tr -d '\0' < /proc/device-tree/model; } 2>/dev/null; echo
free -m | head -2

section "Programs"
for c in cage curl chromium chromium-browser; do printf '%-17s %s\n' "$c" "$(command -v $c || echo MISSING)"; done
dpkg -l cage chromium chromium-browser 2>/dev/null | awk '/^ii/ {print $2, $3}'

section "Calendar server"
systemctl is-active familycal
curl -s -o /dev/null -w "http://localhost:$PORT/ -> HTTP %{http_code}\n" "http://localhost:$PORT/"

section "Auto-login and startup"
systemctl get-default
cat /etc/systemd/system/getty@tty1.service.d/*.conf 2>/dev/null | grep -i exec
ls -la ~/.bash_profile ~/.bash_login ~/.profile 2>&1 | sed 's/^/  /'
echo "--- end of ~/.bash_profile:"; tail -n 8 ~/.bash_profile 2>/dev/null
echo "--- login shell: $(getent passwd "$(id -un)" | cut -d: -f7)"

section "Running processes"
ps -eo pid,tty,etime,args | grep -E 'kiosk|cage|chrom' | grep -v grep | cut -c1-150 | head -15
loginctl list-sessions --no-legend 2>/dev/null

section "Display"
ls -l /dev/dri/ 2>&1; id
ls /sys/class/backlight/ 2>&1

section "Boot display settings"
grep -nE '^\s*#?\s*(dtoverlay|dtparam|display_|ignore_lcd|lcd_|gpu_mem|max_framebuffers|disable_fw_kms)|^\[' \
  /boot/firmware/config.txt 2>/dev/null
echo "--- cmdline.txt:"; cat /boot/firmware/cmdline.txt 2>/dev/null
lsmod | grep -E '^(vc4|drm|panel|rpi_backlight)' || echo "(no vc4/drm kernel modules loaded)"

section "Kiosk log (last 60 lines)"
tail -n 60 ~/.cache/familycal-kiosk.log 2>/dev/null || echo "NO KIOSK LOG: kiosk.sh has never run (auto-login didn't start it)"

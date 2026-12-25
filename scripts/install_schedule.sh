#!/bin/bash
# Installs a macOS launchd job that runs the Garmin sync every day at sync_time from config.json
# (default 07:00). If the Mac is asleep then, it runs when it wakes. Re-run after moving the folder.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PY="$ROOT/.venv/bin/python"
[ -x "$PY" ] || { echo "No virtualenv at $ROOT/.venv. Create it first (see README)."; exit 1; }
TIME="$("$PY" -c 'import json,sys; print(json.load(open(sys.argv[1])).get("sync_time","07:00"))' "$ROOT/config.json" 2>/dev/null || echo 07:00)"
HOUR=$((10#${TIME%%:*})); MIN=$((10#${TIME##*:}))
LABEL="com.user.garmin-sync"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/garmin-sync.log"
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>$PY</string><string>$ROOT/sync_garmin.py</string><string>--days</string><string>3</string></array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>$MIN</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
PL
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
printf 'Daily sync scheduled at %02d:%02d. Log: %s\n' "$HOUR" "$MIN" "$LOG"

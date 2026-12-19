#!/bin/sh
# Phone lab on one booted emulator: installs the lab APK, then for each screen "label:WxH:density:rotation[:throttle]"
# resizes the emulator's screen (adb wm), relaunches the app fresh and runs tools/phone-lab.cjs android.
# Usage (from eggscape/): sh tools/phone-lab-run.sh <apk> <outDir> label:720x1600:280:0:3 label2:...
set -u
APK="$1"; OUT="$2"; shift 2
adb install -r -g "$APK" || exit 1
adb shell settings put system accelerometer_rotation 0
# no system pop-ups over the game: the "Viewing full screen" tip and "isn't responding" dialogs of a busy emulator
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell settings put global hide_error_dialogs 1
adb shell settings put secure anr_show_background 0
sleep 20  # the launcher finishes starting before the game takes the screen
for spec in "$@"; do
  IFS=: read -r name size dens rot thr <<EOS
$spec
EOS
  echo "=== $name: ${size} @ ${dens}dpi, rotation ${rot}, cpu throttle ${thr:-1}"
  adb shell pm clear com.eggscape.game >/dev/null  # a new player every time: fresh save, the opening plays
  adb shell wm size "$size"; adb shell wm density "$dens"
  adb shell settings put system user_rotation "$rot"
  adb shell cmd window user-rotation lock "$rot" 2>/dev/null || adb shell wm user-rotation lock "$rot" 2>/dev/null  # the setting alone did not turn the screen
  sleep 3
  # one retry: on a cold emulator the first launch can lose its page (the game's slow-drawing watchdog restarts the app)
  THROTTLE="${thr:-1}" node tools/phone-lab.cjs android "$name" "$OUT" || { echo "[phone-lab] $name: retry once"; adb shell am force-stop com.eggscape.game; sleep 5; THROTTLE="${thr:-1}" node tools/phone-lab.cjs android "$name" "$OUT" || echo "[phone-lab] $name FAILED"; }
done
adb shell wm size reset; adb shell wm density reset; adb shell settings put system user_rotation 0; adb shell cmd window user-rotation free 2>/dev/null
exit 0

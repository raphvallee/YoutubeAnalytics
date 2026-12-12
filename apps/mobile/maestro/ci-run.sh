#!/usr/bin/env bash
# CI entry for the Maestro job: install the release APK, push the fixtures,
# check the app reaches its first screen, run every flow. On the way it saves
# a screenshot, the view tree and logcat under maestro-debug/ so a failure on
# the runner can be read from the uploaded artifact.
#
#   bash apps/mobile/maestro/ci-run.sh <apk> [adb serial]
set -uo pipefail
apk="$1"
serial="${2:-emulator-5554}"
app=io.github.raphvallee.musalytics
out=maestro-debug
mkdir -p "$out"
here="$(cd "$(dirname "$0")" && pwd)"

snapshot() {
	adb -s "$serial" exec-out screencap -p >"$out/$1.png" || true
	adb -s "$serial" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 &&
		adb -s "$serial" shell cat /sdcard/ui.xml >"$out/$1.xml" || true
}

adb -s "$serial" install -r "$apk" || exit 1
bash "$here/push-fixtures.sh" "$serial" || exit 1

# Smoke launch: the first cold start on the runner's software GPU is the slow
# one. Wait for the tab bar before Maestro starts its own 30s clocks.
adb -s "$serial" logcat -c
adb -s "$serial" shell monkey -p "$app" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
for _ in $(seq 1 60); do
	adb -s "$serial" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
	adb -s "$serial" shell cat /sdcard/ui.xml 2>/dev/null | grep -q 'text="Library"' && break
	sleep 3
done
snapshot launch
adb -s "$serial" logcat -d >"$out/logcat-launch.txt"

maestro test "$here" --format junit --output maestro-report.xml --debug-output "$out"
status=$?
snapshot end
adb -s "$serial" logcat -d >"$out/logcat-end.txt"
exit "$status"

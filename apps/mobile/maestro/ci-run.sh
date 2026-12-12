#!/usr/bin/env bash
# CI entry for the Maestro job: install the release APK, push the fixtures,
# check the app reaches its first screen, run every flow. On the way it saves
# a screenshot, the view tree and logcat under maestro-debug/ so a failure on
# the runner can be read from the uploaded artifact.
#
#   bash apps/mobile/maestro/ci-run.sh <apk> [adb serial] [shard total]
#
# With a shard (1-based) and a total, runs every total-th flow in name order
# from the shard-th: mobile-native.yml spreads the flows over parallel
# emulators that way. A new flow joins a shard without any listing to update.
set -uo pipefail
apk="$1"
serial="${2:-emulator-5554}"
shard="${3:-1}"
total="${4:-1}"
app=io.github.raphvallee.musalytics
out=maestro-debug
mkdir -p "$out"
here="$(cd "$(dirname "$0")" && pwd)"

snapshot() {
	adb -s "$serial" exec-out screencap -p >"$out/$1.png" || true
	adb -s "$serial" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 &&
		adb -s "$serial" shell cat /sdcard/ui.xml >"$out/$1.xml" || true
}

# On the runner's software GPU, system apps (Pixel Launcher, System UI) hit
# ANRs, and their "isn't responding" dialog covers the app under test. Turn
# those dialogs off, and press "Wait" on any that still shows.
adb -s "$serial" shell settings put global hide_error_dialogs 1
dismiss_anr() {
	local xml bounds x1 y1 x2 y2
	xml="$(adb -s "$serial" shell cat /sdcard/ui.xml 2>/dev/null)"
	grep -q "isn't responding" <<<"$xml" || return 0
	bounds="$(grep -oE 'text="Wait"[^>]*bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' <<<"$xml" |
		grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | head -1)"
	[ -n "$bounds" ] || return 0
	read -r x1 y1 x2 y2 <<<"$(tr -c '0-9' ' ' <<<"$bounds")"
	adb -s "$serial" shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
	echo "dismissed a system ANR dialog"
}

adb -s "$serial" install -r "$apk" || exit 1
bash "$here/push-fixtures.sh" "$serial" || exit 1

# Smoke launch: the first cold start on the runner's software GPU is the slow
# one. Wait for the tab bar before Maestro starts its own 30s clocks.
adb -s "$serial" logcat -c
adb -s "$serial" shell monkey -p "$app" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
for _ in $(seq 1 60); do
	adb -s "$serial" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
	dismiss_anr
	adb -s "$serial" shell cat /sdcard/ui.xml 2>/dev/null | grep -q "isn't responding" && continue
	adb -s "$serial" shell cat /sdcard/ui.xml 2>/dev/null | grep -q 'text="Library"' && break
	sleep 3
done
snapshot launch
adb -s "$serial" logcat -d >"$out/logcat-launch.txt"

# The flows of this shard, copied next to flows/ so their ../subflows paths
# still resolve.
suite="$here"
if [ "$total" -gt 1 ]; then
	suite="$here/.shard"
	rm -rf "$suite" && mkdir -p "$suite"
	i=0
	for flow in "$here"/flows/*.yaml; do
		[ $((i % total + 1)) -eq "$shard" ] && cp "$flow" "$suite/"
		i=$((i + 1))
	done
	echo "shard $shard/$total: $(cd "$suite" && echo *.yaml)"
fi

maestro test "$suite" --format junit --output maestro-report.xml --debug-output "$out"
status=$?
snapshot end
adb -s "$serial" logcat -d >"$out/logcat-end.txt"
exit "$status"

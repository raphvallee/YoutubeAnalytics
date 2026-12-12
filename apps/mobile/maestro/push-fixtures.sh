#!/usr/bin/env bash
# Push the small import fixtures (the ones the Playwright specs use) to the
# device's Download folder, under names the flows pick in the system picker,
# and ask the media scanner to index them so the picker lists them.
#
#   bash apps/mobile/maestro/push-fixtures.sh [adb serial]
set -euo pipefail
export MSYS_NO_PATHCONV=1
# `pwd -W` gives a Windows path under Git Bash, where adb.exe needs one.
here="$(cd "$(dirname "$0")" && (pwd -W 2>/dev/null || pwd))"
fixtures="$here/../../../packages/core/src/test/fixtures"
serial="${1:-${ANDROID_SERIAL:-emulator-5554}}"
adb_cmd="${ADB:-adb}"
dest=/sdcard/Download
"$adb_cmd" -s "$serial" shell "rm -rf $dest/e2e-*" >/dev/null
for name in takeout-fixture.json takeout-fixture-second-export.json \
	search-history-fixture.json liked-music-fixture.csv; do
	"$adb_cmd" -s "$serial" push "$fixtures/$name" "$dest/e2e-$name" >/dev/null
done
# An identical copy, and three different files all called watch-history.json
# in separate folders (what repeated Takeout downloads look like).
"$adb_cmd" -s "$serial" push "$fixtures/takeout-fixture.json" "$dest/e2e-copy-takeout-fixture.json" >/dev/null
"$adb_cmd" -s "$serial" shell rm -rf "$dest/e2e-a" "$dest/e2e-b" "$dest/e2e-c" >/dev/null
i=0
for name in takeout-fixture.json takeout-fixture-second-export.json search-history-fixture.json; do
	folder=$(echo a b c | cut -d" " -f$((i + 1)))
	"$adb_cmd" -s "$serial" push "$fixtures/$name" "$dest/e2e-$folder/watch-history.json" >/dev/null
	i=$((i + 1))
done
# A Takeout-shaped zip built from the same fixtures (Python's zipfile;
# PYTHON overrides the interpreter, CI sets python3).
tmp="$(cd "$(mktemp -d)" && (pwd -W 2>/dev/null || pwd))"
mkdir -p "$tmp/Takeout/YouTube and YouTube Music/history" \
	"$tmp/Takeout/YouTube and YouTube Music/playlists"
cp "$fixtures/takeout-fixture.json" \
	"$tmp/Takeout/YouTube and YouTube Music/history/watch-history.json"
cp "$fixtures/search-history-fixture.json" \
	"$tmp/Takeout/YouTube and YouTube Music/history/search-history.json"
cp "$fixtures/liked-music-fixture.csv" \
	"$tmp/Takeout/YouTube and YouTube Music/playlists/Liked music.csv"
(cd "$tmp" && "${PYTHON:-python}" -c "import shutil; shutil.make_archive('e2e-takeout', 'zip', '.', 'Takeout')")
"$adb_cmd" -s "$serial" push "$tmp/e2e-takeout.zip" "$dest/e2e-takeout.zip" >/dev/null
rm -r "$tmp"
"$adb_cmd" -s "$serial" shell content call --method scan_volume \
	--uri content://media --arg external_primary >/dev/null
echo "fixtures pushed to $serial:$dest"

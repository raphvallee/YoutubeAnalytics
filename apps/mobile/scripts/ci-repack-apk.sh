#!/usr/bin/env bash
# CI only (.github/workflows/mobile-native.yml). Turns a release APK built
# earlier for the same native fingerprint into one for this commit by
# replacing only its JS: bundle with Expo the way the React Native Gradle
# plugin does (`export:embed`, then hermesc), swap assets/index.android.bundle
# inside the APK, align and sign with a throwaway debug key. About a minute,
# against 13 for a Gradle release build.
#
# The images the JS requires are compiled into res/ by the Gradle build, so
# they cannot be swapped in: when they differ from the ones the cached APK was
# built with (assets.sha, written by `manifest`), the script exits 3 and the
# caller runs the full build instead.
#
#   bash scripts/ci-repack-apk.sh repack <cache dir> <out.apk>
#   bash scripts/ci-repack-apk.sh manifest <exported res dir>   # prints assets.sha
#
# Run from apps/mobile. Needs node, python3, java and the Android build-tools
# (ANDROID_HOME), all on the GitHub Ubuntu runner.
set -euo pipefail

manifest() {
	(cd "$1" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum)
}

if [ "${1:-}" = manifest ]; then
	manifest "$2"
	exit 0
fi
[ "${1:-}" = repack ] || {
	echo "usage: $0 repack <cache dir> <out.apk> | manifest <res dir>" >&2
	exit 2
}
cache="$2"
out="$3"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Same entry, CLI and hermesc as android/app/build.gradle resolves them.
entry="$(node -e "require('expo/scripts/resolveAppEntry')" "$PWD" android absolute)"
cli="$(node --print "require.resolve('@expo/cli', { paths: [require.resolve('expo/package.json')] })")"
hermes_dir="$(dirname "$(node --print "require.resolve('hermes-compiler/package.json', { paths: [require.resolve('react-native/package.json')] })")")"
hermesc="$hermes_dir/hermesc/linux64-bin/hermesc"

# BundleHermesCTask: --minify false when Hermes is on, then hermesc -O.
node "$cli" export:embed --platform android --dev false --reset-cache \
	--entry-file "$entry" \
	--bundle-output "$work/index.android.bundle" \
	--assets-dest "$work/res" \
	--sourcemap-output "$work/index.android.bundle.map" \
	--minify false
"$hermesc" -w -emit-binary -max-diagnostic-width=80 -O \
	-out "$work/index.android.bundle.hbc" "$work/index.android.bundle"

mkdir -p "$work/res"
if ! diff <(manifest "$work/res") "$cache/assets.sha" >/dev/null; then
	echo "JS-required images differ from the cached build; a full build is needed."
	exit 3
fi

# Copy every entry but the bundle and the old v1 signature, then add the new
# bundle stored (enableBundleCompression is off in the Gradle build too).
python3 - "$cache/app-release.apk" "$work/index.android.bundle.hbc" "$work/unsigned.apk" <<'PY'
import sys, zipfile
src, bundle, dst = sys.argv[1:4]
name = "assets/index.android.bundle"
signature = (".SF", ".RSA", ".DSA", ".EC", ".MF")
with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w") as zout:
    if name not in zin.namelist():
        sys.exit(f"{src} has no {name}")
    for info in zin.infolist():
        if info.filename == name:
            continue
        if info.filename.startswith("META-INF/") and info.filename.upper().endswith(signature):
            continue
        zout.writestr(info, zin.read(info.filename))
    zout.write(bundle, name, compress_type=zipfile.ZIP_STORED)
PY

build_tools="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -n 1)"
# 16 KB page alignment for the stored .so files, as AGP does.
"$build_tools/zipalign" -f -P 16 4 "$work/unsigned.apk" "$work/aligned.apk"
keytool -genkeypair -keystore "$work/debug.keystore" -storepass android \
	-alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 \
	-validity 10000 -dname "CN=Android Debug,O=Android,C=US" >/dev/null 2>&1
"$build_tools/apksigner" sign --ks "$work/debug.keystore" \
	--ks-pass pass:android --key-pass pass:android \
	--out "$out" "$work/aligned.apk"
echo "repacked $out with this commit's JS"

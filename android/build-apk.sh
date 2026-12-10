#!/usr/bin/env bash
# Dependency-free Android SDK build for the checked-out web game.
set -euo pipefail

HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd -- "$HERE/.." && pwd)"
WEB="$ROOT/app"
SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
PLATFORM="${BLOCKZ_ANDROID_PLATFORM:-36}"
BUILD_TOOLS="${BLOCKZ_ANDROID_BUILD_TOOLS:-36.0.0}"
SDK_TOOLS="$SDK/build-tools/$BUILD_TOOLS"
ANDROID_JAR="$SDK/platforms/android-$PLATFORM/android.jar"
OUT="${1:-$HERE/.build/BlockZ-Blackout-Campaign-1.6.1-Android-test.apk}"
WEB_ROOT="${BLOCKZ_WEB_DIST:-$WEB/dist}"
BUILD_WEB="${BLOCKZ_BUILD_WEB:-1}"
CACHE="$HERE/.build"
KEYSTORE="${BLOCKZ_DEBUG_KEYSTORE:-$CACHE/debug.keystore}"

fail() { printf 'BlockZ APK: %s\n' "$*" >&2; exit 1; }
[[ -n "$SDK" && -r "$ANDROID_JAR" ]] || fail "Set ANDROID_SDK_ROOT; install platform android-$PLATFORM."
for tool in aapt2 d8 apksigner zipalign; do
  [[ -x "$SDK_TOOLS/$tool" ]] || fail "Missing Android Build Tools $BUILD_TOOLS ($tool)."
done
if [[ -n "${JAVA_HOME:-}" ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
for tool in javac java keytool zip npm python3; do command -v "$tool" >/dev/null || fail "Missing $tool."; done

[[ "$OUT" == *.apk ]] || fail "Output path must end in .apk."
if [[ -n "${BLOCKZ_DEBUG_KEYSTORE:-}" && ! -s "$KEYSTORE" ]]; then
  fail "BLOCKZ_DEBUG_KEYSTORE must name an existing test key; refusing to silently issue an incompatible signer."
fi
mkdir -p -- "$CACHE" "$(dirname -- "$OUT")" "$(dirname -- "$KEYSTORE")"
OUT="$(cd -- "$(dirname -- "$OUT")" && pwd)/$(basename -- "$OUT")"
WORK="$(mktemp -d "$CACHE/build-XXXXXXXX")"
trap 'rm -rf -- "$WORK"' EXIT

if [[ "$BUILD_WEB" == "1" ]]; then
  WEB_ROOT="$WORK/web-dist"
  (
    cd -- "$WEB"
    [[ -x node_modules/.bin/vite ]] || npm ci
    npm run build -- --outDir "$WEB_ROOT"
  )
fi
[[ -f "$WEB_ROOT/index.html" && -d "$WEB_ROOT/assets" ]] ||
  fail "No production web assets at $WEB_ROOT; expected index.html and assets/."
mkdir -p -- "$WORK/assets/game" "$WORK/classes" "$WORK/dex"
python3 "$HERE/pack-offline.py" "$WEB_ROOT" "$WORK/assets/game/index.html"
mkdir -p "$WORK/assets/notices"
FONT_LICENSE="$WEB/node_modules/@fontsource/vazirmatn/LICENSE"
[[ -s "$FONT_LICENSE" ]] || fail "Missing Vazirmatn OFL notice; run npm ci in app/."
cp -- "$FONT_LICENSE" "$WORK/assets/notices/Vazirmatn-OFL.txt"
[[ ! -s "$ROOT/LICENSE" ]] || cp -- "$ROOT/LICENSE" "$WORK/assets/notices/BlockZ-LICENSE.txt"

"$SDK_TOOLS/aapt2" compile --dir "$HERE/res" -o "$WORK/res.zip"
"$SDK_TOOLS/aapt2" link -I "$ANDROID_JAR" --manifest "$HERE/AndroidManifest.xml" \
  -A "$WORK/assets" -o "$WORK/unsigned.apk" "$WORK/res.zip"

javac -source 8 -target 8 -encoding UTF-8 -bootclasspath "$ANDROID_JAR" \
  -d "$WORK/classes" "$HERE/src/com/blockz/arena/survival/MainActivity.java"
classes=()
while IFS= read -r -d '' p; do classes+=("$p"); done < <(find "$WORK/classes" -name '*.class' -print0)
"$SDK_TOOLS/d8" --min-api 30 --lib "$ANDROID_JAR" --output "$WORK/dex" "${classes[@]}"
(cd -- "$WORK/dex" && zip -q -j "$WORK/unsigned.apk" classes.dex)
"$SDK_TOOLS/zipalign" -f -P 16 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"

if [[ ! -s "$KEYSTORE" ]]; then
  (umask 077; keytool -genkeypair -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 \
    -keystore "$KEYSTORE" -storepass android -keypass android -alias androiddebugkey \
    -dname "CN=Android Debug,O=BlockZ Blackout Test,C=US" >/dev/null)
fi
"$SDK_TOOLS/apksigner" sign --ks "$KEYSTORE" --ks-key-alias androiddebugkey \
  --ks-pass pass:android --key-pass pass:android --v2-signing-enabled true --v4-signing-enabled false \
  --out "$WORK/signed.apk" "$WORK/aligned.apk"
"$SDK_TOOLS/zipalign" -c -P 16 4 "$WORK/signed.apk"
"$SDK_TOOLS/apksigner" verify --verbose --print-certs "$WORK/signed.apk"
"$SDK_TOOLS/aapt2" dump badging "$WORK/signed.apk" > "$WORK/badging.txt"
grep -q "^package: name='com.blockz.arena.blackout.campaignfix' versionCode='1' versionName='1.6.1-campaign-test'" "$WORK/badging.txt" \
  || fail "APK is not the expected side-by-side Blackout package/version."
grep -q "^launchable-activity: name='com.blockz.arena.survival.MainActivity'" "$WORK/badging.txt" \
  || fail "Blackout launch activity missing."
"$SDK_TOOLS/aapt2" dump permissions "$WORK/signed.apk" > "$WORK/permissions.txt"
if grep -q '^uses-permission' "$WORK/permissions.txt"; then
  fail "Offline Blackout APK declares an unexpected Android permission."
fi
"$SDK_TOOLS/aapt2" dump xmltree --file AndroidManifest.xml "$WORK/signed.apk" > "$WORK/manifest.txt"
grep -Eq 'android:screenOrientation[^=]*=(6|(\(type 0x10\))?0x0*6)[[:space:]]*$' "$WORK/manifest.txt" \
  || fail "Compiled launch activity isn't sensorLandscape."
sed -n '1,12p' "$WORK/badging.txt"
# Do not replace a previously verified output with a failed/non-APK candidate.
mv -f -- "$WORK/signed.apk" "$OUT"
if command -v sha256sum >/dev/null; then
  (cd -- "$(dirname -- "$OUT")" && sha256sum -- "$(basename -- "$OUT")") > "$OUT.sha256"
else
  (cd -- "$(dirname -- "$OUT")" && shasum -a 256 "$(basename -- "$OUT")") > "$OUT.sha256"
fi
printf '\nVerified APK: %s\n' "$OUT"

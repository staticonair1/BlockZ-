# BlockZ Blackout for Android

This wrapper builds a small standalone, **offline test APK** from the same
React/Vite canvas game in `app/`. It requires no account. Changing the native
container does not change the game or desktop/browser release.

- Package: `com.blockz.arena.blackout.campaignfix`; minimum Android 11 (API 30), target API 34.
- Blackout installs alongside the original BlockZ, Eclipse, Survival, Blackout Neon and Blackout Siege and Campaign 1.6.0 APKs. Those apps and saves stay intact; local profiles are separate and do not migrate automatically.
- There is no Internet permission, no remote page, no JavaScript bridge, no
  native architecture-specific library. One APK covers supported devices.
- The Vite JS and CSS are packaged into the local HTML with a restrictive CSP.
  A fixed HTTPS base gives profiles and checkpoints a persistent local storage
  namespace. It is not a request to an external server. Browser/desktop saves do
  not migrate to the Android app automatically.
- The activity is landscape-only and follows the sensor in both horizontal orientations.
  Immersive mode preserves the safe rectangle outside display cutouts; the game pauses in the background. Android Back pauses active play, resumes the pause view or backs
  out of a game menu; at the title it backgrounds the app without wiping saves.

## Build and verify

Requirements: Linux/macOS shell (or WSL on Windows), JDK 17+, Node.js 20.19+,
Python 3, ZIP tools, Android SDK Platform 36 and Android Build Tools 36.0.0.
Set `JAVA_HOME` and `ANDROID_SDK_ROOT` to your own installation. The Android SDK
Manager names are `platforms;android-36` and `build-tools;36.0.0`.

```bash
export JAVA_HOME=/path/to/jdk
export ANDROID_SDK_ROOT=/path/to/android/sdk
bash android/build-apk.sh /path/to/BlockZ-Blackout-Campaign-1.6.1-Android-test.apk
```

The build runs the web production configuration first, unless explicitly given
an already-built bundle:

```bash
BLOCKZ_BUILD_WEB=0 BLOCKZ_WEB_DIST=/absolute/path/to/dist \
  bash android/build-apk.sh /path/to/BlockZ-Blackout-Campaign-1.6.1-Android-test.apk
```

The script verifies signature and alignment, prints APK metadata and creates a
companion `.sha256`. This is a sideload build, not a Play production signature.
To install: open the APK on an Android 11+ test phone and, if Android asks, allow
installation from the app that opened the file. Or use `adb install -r APK`.
An update needs the same signing certificate; preserve the per-checkout test key
at `android/.build/debug.keystore` (or set `BLOCKZ_DEBUG_KEYSTORE` to a
persistent test keystore with alias `androiddebugkey` and standard debug
credentials). An explicit key path must exist; the build will not silently create a different signer. Do not publish or share that keystore. Removing the app instead
of updating it also removes local profiles and checkpoints.

Run the exact packaged web document in mobile-size Chromium after installation
of app dependencies and Playwright's Chromium (or set `CHROMIUM_PATH`):

```bash
node android/verify-packaged-web.mjs /path/to/BlockZ-Blackout-Campaign-1.6.1-Android-test.apk
```

This checks startup from the actual canvas menu, simultaneous touch movement and
aim, touch cancellation, Escape-as-Back, menu continue after settings or talents, and title-screen checkpoint restore across three
mobile landscape viewports. It also checks start-of-wave save/restore across
reloads, preventing reward duplication, respecting locked maps, the three
wave-100 bosses, campaign completion and an orbital HUD tap. Late boss
progression uses controlled combat fixtures, not a 300-wave human playthrough. It is not a substitute for testing the
APK on Android. With a device/emulator, use airplane mode and verify launch,
touch movement/aim/Dash, Back pause, both landscape orientations, safe cutout
spacing, and storage after closing/reopening.

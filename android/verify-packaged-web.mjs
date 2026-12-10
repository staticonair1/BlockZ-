/** Exercises the exact HTML bytes stored in the signed APK with a mobile Chromium viewport.
 * This is a packaged-web test, not a native Android/WebView or physical phone test.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "../app/node_modules/playwright/index.mjs";

const apk = process.argv[2];
if (!apk) throw new Error("Usage: node android/verify-packaged-web.mjs path/to/BlockZ.apk");
const content = execFileSync("unzip", ["-p", apk, "assets/game/index.html"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
assert.match(content, /Content-Security-Policy/);
const origin = "https://appassets.androidplatform.net/";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  const context = await browser.newContext({ offline: true, isMobile: true, hasTouch: true, viewport: { width: 844, height: 390 } });
  // Supply the bytes the way Android's loadDataWithBaseURL does: synthetic
  // document at a stable HTTPS origin with no other resource requests allowed.
  const unexpected = [];
  await context.route("**/*", route => {
    const url = route.request().url();
    if (url === origin && route.request().isNavigationRequest()) {
      return route.fulfill({ contentType: "text/html; charset=utf-8", body: content, status: 200 });
    }
    unexpected.push(url);
    return route.abort();
  });
  const errors = [];
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(origin);
  await page.waitForFunction(() => window.__GAME_READY__ && window.__game);
  assert.match(await page.title(), /BlockZ/);
  assert(await page.evaluate(() => innerWidth > innerHeight), "packaged web smoke must use landscape");
  const created = await page.evaluate(() => {
    const g = window.__game;
    g.newName = "APK QA";
    g.createProfile();
    g.state = "select";
    return g.profileName;
  });
  assert.equal(created, "APK QA");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => window.__game.state === "playing" && window.__game.wave === 1);
  // Matches the Android BACK_JS branch for an active game.
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape" }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", code: "Escape" }));
  });
  await page.waitForFunction(() => window.__game.state === "paused");
  await page.reload();
  await page.waitForFunction(() => window.__GAME_READY__ && window.__game?.profiles?.current?.name === "APK QA");
  assert.deepEqual(unexpected, [], "the packaged offline game attempted to fetch an external resource");
  assert.deepEqual(errors, [], "browser errors, including any CSP failures");
  console.log("PASS APK HTML: landscape viewport, offline CSP, renders game, wave 1, simulated Android Back pauses, local profile persists, zero outbound loads/errors.");
} finally {
  await browser.close();
}

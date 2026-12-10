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
  for (const [width, height] of [[640, 360], [844, 390], [1024, 432]]) {
    const context = await browser.newContext({ offline: true, isMobile: true, hasTouch: true, viewport: { width, height } });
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
    // Use Chromium's touchscreen input instead of invoking fire or mutating input state.
    const touch = await context.newCDPSession(page);
    await page.waitForFunction(() => window.__game.input.isTouchDevice);
    const position = await page.evaluate(() => window.__gameProbe());
    const leftX = Math.round(width * 0.19), rightX = Math.round(width * 0.70), midY = Math.round(height * 0.43);
    const getAmmo = () => page.evaluate(() => window.__game.activeSlot().ammo);
    const initialAmmo = await getAmmo();
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: leftX, y: midY, id: 1 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: leftX, y: midY, id: 1 }, { x: rightX, y: midY, id: 2 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: leftX + 43, y: midY, id: 1 }, { x: rightX + 60, y: midY - 7, id: 2 }] });
    await page.waitForFunction(({ x, ammo }) => window.__gameProbe().x > x + 3 && window.__game.activeSlot().ammo < ammo, { x: position.x, ammo: initialAmmo });
    await touch.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await page.waitForFunction(() => !window.__game.input.stick.active && !window.__game.input.aim.active);
    const canceledAmmo = await getAmmo();
    await page.waitForTimeout(330);
    assert.equal(await getAmmo(), canceledAmmo, "touch cancellation must not leave the gun firing");
    // Matches the Android BACK_JS branch for an active game.
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape" }));
      window.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", code: "Escape" }));
    });
    await page.waitForFunction(() => window.__game.state === "paused");
    await page.reload();
    await page.waitForFunction(() => window.__GAME_READY__ && window.__game?.profiles?.current?.name === "APK QA");
    if (width === 844) {
      // Fixture jumps: exercise real checkpoint restoration, boss spawn and rendering
      // at representative late waves without implying a complete organic playthrough.
      const bossIds = [];
      for (const wave of [20, 25, 30, 35, 40, 100]) {
        const fixture = await page.evaluate(wave => {
          const g = window.__game;
          g.state = "title";
          g.setCheckpoint({
            version: 1, wave, seed: 89131, charId: g.selectedChar, weaponId: g.selectedWeapon,
            secondaryId: null, secondaryAmmo: 0, secondarySelected: false,
            hp: 100, maxHp: 120, score: 20000, kills: 650,
            upgrades: { dmg: 4, fire_rate: 3 }, perks: [], powerRoute: "safe",
          });
          return { ok: g.resumeRun(), wave: g.wave, id: g.bossRef?.boss?.id, queued: g.zombiesLeft };
        }, wave);
        assert.equal(fixture.ok, true, `wave ${wave} checkpoint did not resume`);
        assert.equal(fixture.wave, wave);
        assert.ok(fixture.id && fixture.queued > 0, `wave ${wave} missing boss or wave budget`);
        bossIds.push(fixture.id);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      }
      assert.ok(new Set(bossIds.slice(0, 5)).size >= 4, "late waves lost variety");
      console.log(`PASS late-wave checkpoint fixtures: ${bossIds.join(", ")}`);
      // Keep the wave-100 boss, charge the orbital fixture, and press the
      // canvas-drawn mobile button through the real touch input path.
      await page.evaluate(() => { window.__game.orbitalCharge = 34; });
      await page.waitForFunction(() => window.__game.canActivateOrbital() &&
        window.__game.buttons.some(b => b.w === 76 && b.h === 48 && b.x > innerWidth * 0.6));
      const orbital = await page.evaluate(() => {
        const g = window.__game;
        const b = g.buttons.find(b => b.w === 76 && b.h === 48 && b.x > innerWidth * 0.6);
        return { x: b.x + b.w / 2, y: b.y + b.h / 2, ammo: g.activeSlot().ammo, kills: g.kills };
      });
      await page.touchscreen.tap(orbital.x, orbital.y);
      await page.waitForFunction(() => window.__game.orbitalUsed);
      const blast = await page.evaluate(() => {
        const g = window.__game;
        return { boss: g.bossRef?.alive, ammo: g.activeSlot().ammo, kills: g.kills, charge: g.orbitalCharge };
      });
      assert.equal(blast.boss, true, "orbital must not kill the boss");
      assert.equal(blast.ammo, orbital.ammo, "orbital tap must not fire the gun");
      assert.equal(blast.charge, 0, "orbital must consume its charge");
      assert.ok(blast.kills > orbital.kills, "orbital did not clear any active enemies");
      console.log("PASS orbital HUD tap: clears active enemies, retains boss, spends no gun ammo.");
    }
    assert.deepEqual(unexpected, [], "the packaged offline game attempted to fetch an external resource");
    assert.deepEqual(errors, [], "browser errors, including any CSP failures");
    await context.close();
    console.log(`PASS APK HTML ${width}×${height}: landscape viewport, offline CSP, renders game, wave 1, two-finger movement/fire and touch cancellation, simulated Android Back pauses, local profile persists, zero outbound loads/errors.`);
  }
} finally {
  await browser.close();
}

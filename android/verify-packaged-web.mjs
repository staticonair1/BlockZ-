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
    const tapButton = async (index, count = index + 1) => {
      await page.waitForFunction(count => window.__game.buttons.length >= count, count);
      const b = await page.evaluate(index => {
        const { x, y, w, h } = window.__game.buttons[index];
        return { x: x + w / 2, y: y + h / 2 };
      }, index);
      await page.touchscreen.tap(b.x, b.y);
    };
    await tapButton(0);
    await page.waitForFunction(() => window.__game.state === "profileNew");
    await page.locator("#mobile-profile-name").fill("APK QA");
    await page.locator("#mobile-profile-name").press("Enter");
    await page.waitForFunction(() => window.__game.state === "title" && window.__game.profileName === "APK QA");
    await tapButton(0, 5);
    await page.waitForFunction(() => window.__game.state === "select");
    assert.equal(await page.evaluate(() => window.__game.selectCampaignMap(2)), false, "map 2 must start locked");
    assert.equal(await page.evaluate(() => window.__game.selectCampaignMap(3)), false, "map 3 must start locked");
    await tapButton(4, 5); // map 1, two character arrows, Back, Start
    await page.waitForFunction(() => window.__game.state === "playing" && window.__game.wave === 1);
    assert.equal(await page.evaluate(() => window.__game.checkpointWave()), 1);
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
    // A real menu tap following a submenu must continue the live wave, not get stuck paused.
    for (const [index, screen] of [[1, "settings"], [3, "talents"]]) {
      await tapButton(index, 5);
      await page.waitForFunction(screen => window.__game.state === screen, screen);
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => window.__game.state === "paused");
      const before = await getAmmo();
      await tapButton(0, 5);
      await page.waitForFunction(() => window.__game.state === "playing" && window.__game.wave === 1);
      assert.equal(await getAmmo(), before, "pause continue must not restart or fire");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => window.__game.state === "paused");
    }
    await tapButton(4, 5);
    await page.waitForFunction(() => window.__game.state === "title");
    await tapButton(1, 8);
    await page.waitForFunction(() => window.__game.state === "playing" && window.__game.wave === 1);
    await page.reload();
    await page.waitForFunction(() => window.__GAME_READY__ && window.__game?.profiles?.current?.name === "APK QA");
    await tapButton(1, 8);
    await page.waitForFunction(() => window.__game.state === "playing" && window.__game.wave === 1);
    if (width === 844) {
      const fixture = async (wave, map) => {
        await page.evaluate(({ wave, map }) => {
          const g = window.__game;
          const id = g.profiles.current.id;
          const save = g.profiles.readSave(id);
          g.profiles.writeSave(id, { ...save, campaignCheckpoint: {
            version: 2, campaignMap: map, wave, seed: 89131, charId: "ranger", weaponId: "pistol",
            secondaryId: null, secondaryAmmo: 0, secondarySelected: false, primaryAmmo: 6,
            hp: 82, maxHp: 120, score: 20000, kills: 650,
            upgrades: { dmg: 4, fire_rate: 3 }, perks: [], powerRoute: "safe",
          } });
        }, { wave, map });
        await page.reload();
        await page.waitForFunction(({ wave, map }) => window.__GAME_READY__ && window.__game.state === "title" &&
          window.__game.checkpointWave() === wave && window.__game.checkpointMap() === map, { wave, map });
      };
      const resume = async (wave, map) => {
        await tapButton(1, 7);
        await page.waitForFunction(({ wave, map }) => window.__game.state === "playing" &&
          window.__game.wave === wave && window.__game.campaignMap === map, { wave, map });
      };
      const clearFixture = () => page.evaluate(() => {
        const g = window.__game;
        g.zombiesLeft = 0;
        // Accelerate the combat result while exercising the game's real advancement and reward paths.
        if (g.bossRef?.alive) g.killZombie(g.bossRef);
        for (const z of g.zombies) z.alive = false;
        g.update(1 / 60);
        return g.state;
      });

      await fixture(99, 1);
      await tapButton(0, 7);
      await page.waitForFunction(() => window.__game.state === "select");
      await tapButton(5, 6);
      await page.waitForFunction(() => window.__game.state === "confirmRestart");
      await tapButton(0, 2);
      await page.waitForFunction(() => window.__game.state === "select");
      assert.equal(await page.evaluate(() => window.__game.checkpointWave()), 99, "canceling must preserve the save");
      await page.reload();
      await page.waitForFunction(() => window.__GAME_READY__ && window.__game.checkpointWave() === 99);
      await resume(99, 1);
      const snapshot = await page.evaluate(() => {
        const g = window.__game;
        const before = { hp: g.hp, ammo: g.activeSlot().ammo, coins: g.wallet.coins };
        g.hp -= 20; g.activeSlot().ammo--; g.wallet.coins += 999; g.save();
        return before;
      });
      assert.equal(snapshot.hp, 82); assert.equal(snapshot.ammo, 6);
      await page.reload();
      await page.waitForFunction(() => window.__GAME_READY__ && window.__game.checkpointWave() === 99);
      await resume(99, 1);
      assert.deepEqual(await page.evaluate(() => {
        const g = window.__game; return { hp: g.hp, ammo: g.activeSlot().ammo, coins: g.wallet.coins };
      }), snapshot, "closing the app must restore the start-of-wave loadout and prevent mid-wave reward duplication");
      assert.ok(["perk", "shop"].includes(await clearFixture()));
      await page.evaluate(() => {
        const g = window.__game;
        if (g.state === "perk") g.pickPerk(g.perkChoices[0]);
        g.closeShop();
      });
      await page.waitForFunction(() => window.__game.wave === 100 && window.__game.bossRef?.alive);
      const bosses = [];
      for (let map = 1; map <= 3; map++) {
        if (map !== 1) { await fixture(100, map); await resume(100, map); }
        const boss = await page.evaluate(() => {
          const g = window.__game; return { id: g.bossRef?.boss.id, hp: g.bossRef?.hp, unlocked: g.maxCampaignMap() };
        });
        assert.ok(boss.id && boss.hp > 1000, "missing final boss");
        assert.equal(boss.unlocked, map, "the next map opened before the finale was cleared");
        bosses.push(boss.id);
        assert.equal(await clearFixture(), "gameover");
        await page.waitForFunction(() => window.__game.campaignWon);
        assert.equal(await page.evaluate(() => window.__game.maxCampaignMap()), Math.min(3, map + 1));
        await page.reload();
        await page.waitForFunction(() => window.__GAME_READY__ && window.__game.state === "title");
        assert.equal(await page.evaluate(() => window.__game.maxCampaignMap()), Math.min(3, map + 1));
        assert.equal(await page.evaluate(() => window.__game.checkpointWave()), 0);
      }
      assert.equal(new Set(bosses).size, 3, "finals must be distinct");
      console.log(`PASS campaign checkpoints and sequential progression (wave-99/100 fixtures): ${bosses.join(", ")}`);
      await fixture(45, 1);
      await resume(45, 1);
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
    console.log(`PASS APK HTML ${width}×${height}: landscape viewport, offline CSP, renders game, wave 1, two-finger movement/fire and touch cancellation, pause/continue after settings and talents, title continue after exit and reload, zero outbound loads/errors.`);
  }
  const desktop = await browser.newContext({ offline: true, viewport: { width: 1280, height: 720 } });
  await desktop.route(origin, route => route.fulfill({ contentType: "text/html; charset=utf-8", body: content }));
  const page = await desktop.newPage();
  const desktopErrors = [];
  page.on("pageerror", e => desktopErrors.push(e.message));
  await page.goto(origin);
  await page.waitForFunction(() => window.__GAME_READY__);
  await page.evaluate(() => { const g = window.__game; g.newName = "PC QA"; g.createProfile(); });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__game.state === "select");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => window.__game.state === "playing" && window.__game.wave === 1);
  const x = await page.evaluate(() => window.__gameProbe().x);
  await page.keyboard.down("KeyD");
  await page.waitForFunction(x => window.__gameProbe().x > x + 7, x);
  await page.keyboard.up("KeyD");
  await page.mouse.move(900, 340);
  const ammo = await page.evaluate(() => window.__game.activeSlot().ammo);
  await page.mouse.down();
  await page.waitForFunction(ammo => window.__game.activeSlot().ammo < ammo, ammo);
  await page.mouse.up();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__game.state === "paused");
  assert.deepEqual(desktopErrors, []);
  await desktop.close();
  console.log("PASS desktop offline bundle: keyboard map entry, movement, mouse fire and pause.");
} finally {
  await browser.close();
}

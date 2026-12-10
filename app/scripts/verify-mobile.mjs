/** CSS-pixel hit geometry and real CDP multi-touch regression coverage. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const dist = new URL("../dist/", import.meta.url);
const types = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const relative = new URL(req.url, "http://localhost").pathname.replace(/^\/+/, "") || "index.html";
  try {
    const target = new URL(relative, dist);
    if (!target.href.startsWith(dist.href)) { res.writeHead(403).end(); return; }
    res.setHeader("Content-Type", types[path.extname(relative)] || "application/octet-stream");
    res.end(await fs.readFile(target));
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}`;
let browser;
const errors = [];
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
  for (const [width, height] of [[320, 568], [390, 844], [568, 320], [853, 393]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const page = await context.newPage();
    page.on("pageerror", e => { errors.push(e.message); console.error(e); }); page.setDefaultTimeout(7500);
    await page.goto(url);
    await page.waitForFunction(() => window.__GAME_READY__ && window.__game?.buttons.length > 0);
    const buttons = () => page.evaluate(() => window.__game.buttons.map(({x, y, w, h}) => ({x, y, w, h})));
    const tap = async ({ x, y, w, h }) => page.touchscreen.tap(x + w / 2, y + h / 2);
    const until = async (state) => {
      await page.waitForFunction(s => window.__game.state === s && window.__game.buttons.length > 0, state);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const geometry = async (label) => {
      const bs = await buttons();
      assert(bs.length, `${label}: no controls`);
      for (const [i, a] of bs.entries()) {
        assert(a.x >= 0 && a.y >= 0 && a.x + a.w <= width + 0.1 && a.y + a.h <= height + 0.1,
          `${width}×${height} ${label}: offscreen button ${i} ${JSON.stringify(a)}`);
        assert(a.w >= 42 && a.h >= 42, `${label}: tiny touch target ${JSON.stringify(a)}`);
        for (const b of bs.slice(i + 1)) {
          assert(!(a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h),
            `${width}×${height} ${label}: buttons overlap ${JSON.stringify([a,b])}`);
        }
      }
      return bs;
    };
    await tap((await geometry("profile")).at(-1));
    await until("profileNew");
    await page.locator("#mobile-profile-name").fill("تستر موبایل");
    await tap((await geometry("profileNew"))[0]);
    await until("title");
    assert.equal(await page.evaluate(() => window.__game.profileName), "تستر موبایل");
    await tap((await geometry("title"))[0]);
    await until("select");
    const selection = await geometry("select");
    await tap(selection.at(-2));
    await until("playing");
    const hud = await geometry("playing");
    const [pause] = hud;
    const dash = hud.find(b => b.y > height / 2 && b.x + b.w > width - 18);
    assert(dash, "touch Dash missing");

    const cdp = await context.newCDPSession(page);
    const pt = (id, x, y) => ({ id, x, y });
    const move = pt(0, 40, height * 0.56);
    const aim = pt(1, width - 46, height * 0.56);
    const action = pt(2, dash.x + dash.w / 2, dash.y + dash.h / 2);
    const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await send("touchStart", [move]);
    await send("touchStart", [move, aim]);
    const moved = pt(0, move.x + 27, move.y);
    const aimed = pt(1, aim.x - 26, aim.y + 9);
    await send("touchMove", [moved, aimed]);
    await page.waitForFunction(() => window.__game.input.moveX > 0.1 && window.__game.input.aim.active);
    await send("touchStart", [moved, aimed, action]);
    await page.waitForFunction(() => window.__game.dashCd > 0);
    assert(await page.evaluate(() => window.__game.input.stick.active && window.__game.input.aim.active),
      "dash tap stole another thumb");
    await send("touchCancel", []);
    await page.waitForFunction(() => !window.__game.input.stick.active && !window.__game.input.aim.active && window.__game.input.moveX === 0);
    await tap(pause);
    await until("paused");
    await geometry("paused");
    // Open each overlay using the real renderer and check all actual hit rectangles.
    for (const state of ["talents", "arsenal", "shop", "gameover"]) {
      await page.evaluate(s => { window.__game.state = s; window.__game.buttons = []; }, state);
      await until(state);
      await geometry(state);
    }
    await page.evaluate(() => {
      const g = window.__game;
      g.secondary = { ...g.primary };
      g.state = "playing";
      g.buttons = [];
    });
    await until("playing");
    await geometry("playing with secondary");
    await context.close();
    console.log(`PASS ${width}×${height}: profile entry, HUD/overlays, 3-touch move/aim/dash, cancellation`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

/** Fixed scene screenshot evidence and no aim/ground-guide regression. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { chromium } from "playwright";

const dist = new URL("../dist/", import.meta.url);
const out = process.env.BLOCKZ_VISUAL_DIR || "/tmp/blockz-eclipse-visual";
await fs.mkdir(out, { recursive: true });
const html = process.env.BLOCKZ_BASELINE || "";
const spec = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const incoming = new URL(req.url, "http://localhost");
  const relative = incoming.pathname.replace(/^\/+/, "") || "index.html";
  const target = new URL(relative, dist);
  try {
    if (!target.href.startsWith(dist.href)) { res.writeHead(403).end(); return; }
    res.setHeader("Content-Type", spec[path.extname(relative)] || "application/octet-stream");
    res.end(await fs.readFile(relative === "index.html" && incoming.searchParams.has("baseline") && html ? html : target));
  } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}`;
const fixture = async (p, state, wave = 5, pose = "coil") => {
  await p.evaluate(({ state, wave, pose }) => {
    const g = window.__game;
    if (!g.profiles.current) { g.newName = "قهرمان آزمایش"; g.createProfile(); }
    g.time = 8; g.update = () => {};
    g.state = state;
    if (state !== "playing") return;
    g.startRun();
    g.time = 8; g.wave = wave; g.stage = Math.ceil(wave / 5);
    g.zombiesLeft = 0;
    for (const z of g.zombies) z.alive = false;
    g.waveBannerT = g.stageBannerT = g.shakeT = 0;
    const w = innerWidth, h = innerHeight;
    g.px = 1060; g.py = 730; g.camX = g.px - w * 0.48; g.camY = g.py - h * 0.68;
    g.spawnBoss();
    const z = g.bossRef;
    z.x = g.px + w * 0.11; z.y = g.py - h * 0.25; z.spawnT = 0;
    z.bossPose = pose; z.poseT = 0.54; z.angle = 0; z.mode = 1;
    g.aim = -Math.PI / 3;
  }, { state, wave, pose });
  await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
};
const sha = (s) => createHash("sha256").update(s).digest("hex");
const capture = async (p, name) => p.locator("canvas").screenshot({ path: path.join(out, `${name}.png`) });
const pixels = (p) => p.evaluate(() => document.querySelector("canvas").toDataURL());
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
  for (const mobile of [false, true]) {
    const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
      hasTouch: mobile, isMobile: mobile, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const key = mobile ? "portrait" : "desktop";
    for (const baseline of html ? [true, false] : [false]) {
      await page.goto(url + (baseline ? "/?baseline=1" : "/"));
      await page.waitForFunction(() => window.__GAME_READY__ && window.__game);
      await fixture(page, "title");
      await capture(page, `${baseline ? "before" : "eclipse"}-${key}-title`);
      await fixture(page, "playing", 5);
      await capture(page, `${baseline ? "before" : "eclipse"}-${key}-arena`);
      if (baseline) continue;
      const before = sha(await pixels(page));
      if (!mobile) {
        await page.mouse.move(1100, 320);
        await page.mouse.move(200, 300);
        assert.equal(await page.locator("canvas").evaluate(e => getComputedStyle(e).cursor), "none");
      } else {
        const cdp = await context.newCDPSession(page);
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 1, x: 304, y: 460 }] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ id: 1, x: 336, y: 410 }] });
        assert(await page.evaluate(() => window.__game.input.aim.active), "test must hold a live aiming finger");
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(sha(await pixels(page)), before, `${key}: aiming graphics altered the frozen frame`);
      assert.deepEqual(errors, []);
      console.log(`PASS ${key}: active aiming adds zero visible pixels`);
    }
    if (!mobile) {
      const poses = [];
      for (const wave of [5, 10, 15, 20, 25]) {
        await fixture(page, "playing", wave, "coil");
        poses.push(sha(await capture(page, `eclipse-boss-${wave}`)));
      }
      assert.equal(new Set(poses).size, 5, "distinct rendered boss fixtures missing");
      // A boss coil changes body pixels. It must not alter any pixel on its attack line past its sprite.
      await fixture(page, "playing", 10, "idle");
      const sample = () => page.evaluate(() => {
        const g = window.__game, z = g.bossRef, canvas = document.querySelector("canvas");
        const startX = Math.floor(z.x - g.camX + 105), startY = Math.floor(z.y - g.camY - 38);
        return Array.from(canvas.getContext("2d").getImageData(startX, startY, 138, 76).data).join(",");
      });
      const ground = sha(await sample());
      await fixture(page, "playing", 10, "coil");
      assert.equal(sha(await sample()), ground, "boss targeting graphics leaked outside boss silhouette");
      console.log("PASS five boss silhouettes; charge coil paints no ground guide");
    }
    await context.close();
  }
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}

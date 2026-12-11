// Headless harness: runs the real game code against @napi-rs/canvas for layout screenshots + crash fuzzing.
import { createCanvas } from "@napi-rs/canvas";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const shotDir = new URL("../verification-shots/", import.meta.url);

const store: Record<string, string> = {};
const W0 = { innerWidth: 844, innerHeight: 390, devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} } as any;
(globalThis as any).window = W0;
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
Object.defineProperty(globalThis, "navigator", { value: { maxTouchPoints: 5, hardwareConcurrency: 8 }, configurable: true });
(globalThis as any).document = { createElement: () => createCanvas(10, 10), addEventListener() {}, hidden: false };

const { setCanvasFactory } = await import("../src/game/canvasUtil");
setCanvasFactory((w, h) => createCanvas(w, h) as any);
const { Game } = await import("../src/game/game");
const { render } = await import("../src/game/render");
const D = await import("../src/game/data");

const noop = () => {};
const audio: any = new Proxy({}, { get: () => noop });
function makeInput(touch: boolean): any {
  return { moveX: 0, moveY: 0, mouseX: null, mouseY: null, mouseDown: false, actions: new Set(), stick: { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 },
    aim: { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 }, uiHitTest: null, menuMode: false, leftHanded: false, captureText: false, textEvents: [], isTouchDevice: touch, stickRadius: 56,
    consume(c: string) { if (this.actions.has(c)) { this.actions.delete(c); return true; } return false; }, endStep() { this.actions.clear(); }, setMenuMode(v: boolean) { this.menuMode = v; } };
}

function resize(w: number, h: number) { W0.innerWidth = w; W0.innerHeight = h; }
function shot(g: any, name: string, w: number, h: number) {
  resize(w, h);
  const cv = createCanvas(w, h);
  const ctx = cv.getContext("2d") as any;
  g.safeInsets = { l: 0, r: 0, t: 0, b: 0 };
  for (let i = 0; i < 2; i++) { g.update(1 / 60); }
  render(ctx, g, 1 / 60);
  fs.mkdirSync(shotDir, { recursive: true });
  fs.writeFileSync(fileURLToPath(new URL(`${name}_${w}x${h}.png`, shotDir)), cv.toBuffer("image/png"));
}

const mode = process.argv[2] ?? "shots";
const mkGame = (touch: boolean) => {
  const g: any = new Game(makeInput(touch), audio);
  g.profiles.create("تست", "#35e0b0"); g.loadProfile(); g.go("title");
  g.wallet.coins = 99999; g.wallet.gems = 99;
  return g;
};

if (mode === "shots") {
  const sizes: Array<[number, number, boolean]> = [[844, 390, true], [390, 844, true], [1280, 720, false]];
  for (const [w, h, touch] of sizes) {
    const g = mkGame(touch);
    resize(w, h);
    for (const st of ["title", "select", "arsenal", "talents", "missions", "settings", "profile"] as const) { g.go(st); g.talentPoints = 4; shot(g, st, w, h); }
    g.go("store"); for (let t = 0; t < 4; t++) { g.tab = t; shot(g, `store${t}`, w, h); }
    g.go("profileNew"); shot(g, "profileNew", w, h);
    g.startRun(); g.wave = 11; g.nextWave();
    for (let i = 0; i < 240; i++) { g.input.moveX = Math.cos(i / 20); g.input.moveY = Math.sin(i / 25); g.input.mouseDown = true; g.update(1 / 60); }
    g.hp = g.maxHp * 0.6;
    shot(g, "play", w, h);
    // boss wave
    g.wave = 19; g.nextWave(); for (let i = 0; i < 200; i++) { g.hp = g.maxHp; g.update(1 / 60); }
    shot(g, "boss", w, h);
    g.state = "perk"; g.offerPerks(); shot(g, "perk", w, h);
    g.go("shop"); g.makeOffers(); for (let t = 0; t < 3; t++) { g.tab = t; shot(g, `shop${t}`, w, h); }
    g.go("paused"); shot(g, "paused", w, h);
    g.state = "gameover"; shot(g, "gameover", w, h);
  }
  console.log("shots done");
} else if (mode === "fuzz") {
  // play many waves with an invulnerable bot to shake out runtime errors
  const g = mkGame(true);
  resize(844, 390);
  g.startRun();
  let steps = 0, maxWave = 0;
  const kindsSeen = new Set<string>();
  const mutSeen = new Set<string>();
  const start = Date.now();
  while (g.wave < 52 && steps < 60 * 60 * 25 && Date.now() - start < 200000) {
    steps++;
    g.input.moveX = Math.cos(steps / 40); g.input.moveY = Math.sin(steps / 53);
    g.input.aim.active = true; g.input.aim.ox = 0; g.input.aim.oy = 0; g.input.aim.x = 40; g.input.aim.y = 0;
    g.input.mouseDown = true;
    if (g.state === "playing") { g.hp = g.maxHp; g.powerDmgT = 2; if (g.skillCd <= 0) g.useSkill(); if (steps % 200 === 0) g.dash(); }
    if (g.state === "perk") g.pickPerk(g.perkChoices[0]);
    else if (g.state === "shop") { for (const u of D.UPGRADES) g.buyUpgrade(u); g.closeShop(); }
    else if (g.state === "gameover") g.startRun();
    g.update(1 / 60);
    if (steps % 45 === 0) { const cv = createCanvas(844, 390); render(cv.getContext("2d") as any, g, 1 / 60); }
    for (const z of g.zombies) if (z.alive) kindsSeen.add(z.kind);
    if (g.mutator) mutSeen.add(g.mutator);
    // fast-forward: kill remaining zombies after 40s of wave to keep fuzz moving
    if (g.state === "playing" && steps % (60 * 25) === 0) for (const z of g.zombies) if (z.alive && !z.boss) g.killZombie(z);
    if (g.state === "playing" && g.bossRef && steps % (60 * 14) === 0) g.bossRef.hp = Math.max(1, g.bossRef.hp * 0.5);
    maxWave = Math.max(maxWave, g.wave);
    if (steps % 3000 === 0) console.log("progress", steps, "wave", g.wave, "state", g.state);
  }
  console.log("fuzz ok", { steps, maxWave, ms: Date.now() - start, kinds: [...kindsSeen].length, muts: [...mutSeen].length, bosses: g.bossesKilled });
} else if (mode === "perf") {
  const g = mkGame(true); resize(844, 390); g.startRun(); g.wave = 24; g.nextWave();
  let t = 0, tr = 0; const cv = createCanvas(844, 390); const ctx = cv.getContext("2d") as any;
  for (let i = 0; i < 600; i++) { g.hp = g.maxHp; g.input.mouseDown = true; g.input.moveX = Math.cos(i / 30); g.input.moveY = Math.sin(i / 40); const a = performance.now(); g.update(1 / 60); t += performance.now() - a; const b = performance.now(); render(ctx, g, 1 / 60); tr += performance.now() - b; }
  console.log("avg update ms", (t / 600).toFixed(2), "avg render ms", (tr / 600).toFixed(2));
}

if (mode === "bot") {
  for (const diffId of ["normal", "hard"]) {
    const results: number[] = [];
    for (let run = 0; run < 3; run++) {
      const g = mkGame(true); resize(844, 390);
      g.difficultyId = diffId; g.selectedChar = "ranger"; g.wallet.coins = 300;
      g.startRun();
      let steps = 0, lastDeath = false;
      while (steps < 60 * 60 * 14 && !lastDeath) {
        steps++;
        // flee from nearest zombie, aim assist handles shooting
        let best: any = null, bd = 1e9;
        for (const z of g.zombies) if (z.alive) { const d = Math.hypot(z.x - g.px, z.y - g.py); if (d < bd) { bd = d; best = z; } }
        if (best && bd < 260) { const a = Math.atan2(g.py - best.y, g.px - best.x) + Math.sin(steps / 45) * 0.8; g.input.moveX = Math.cos(a); g.input.moveY = Math.sin(a); }
        else { g.input.moveX = Math.cos(steps / 90) * 0.6; g.input.moveY = Math.sin(steps / 70) * 0.6; }
        g.input.aim.active = !!best && bd < 560; g.input.aim.x = 40; g.input.aim.y = 0; g.input.aim.ox = 0; g.input.aim.oy = 0;
        if (g.state === "playing" && g.dashCd <= 0 && best && bd < 70) g.dash();
        if (g.state === "playing" && g.skillCd <= 0 && best && bd < 200) g.useSkill();
        if (g.state === "perk") g.pickPerk(g.perkChoices[Math.floor(Math.random() * g.perkChoices.length)]);
        else if (g.state === "shop") { if (g.hp < g.maxHp * 0.6) g.buyHeal(); const order = ["dmg", "rate", "hp", "crit", "multi", "pierce", "armor", "regen", "speed", "ammo", "reload", "dash"]; for (let k = 0; k < 40; k++) for (const id of order) { const u = D.UPGRADES.find((x: any) => x.id === id)!; if ((g.upgrades[id] ?? 0) < u.max && g.wallet.coins >= D.upgradeCost(u, g.upgrades[id] ?? 0)) g.buyUpgrade(u); } g.closeShop(); }
        else if (g.state === "gameover") lastDeath = true;
        g.update(1 / 60);
      }
      results.push(g.wave);
    }
    console.log(diffId, "waves reached:", results.join(", "));
  }
}

if (mode === "dbg") {
  const g = mkGame(true); resize(844, 390); g.startRun();
  for (let steps = 0; steps < 60 * 40 && g.state === "playing"; steps++) {
    let best: any = null, bd = 1e9;
    for (const z of g.zombies) if (z.alive) { const d = Math.hypot(z.x - g.px, z.y - g.py); if (d < bd) { bd = d; best = z; } }
    if (best && bd < 260) { const a = Math.atan2(g.py - best.y, g.px - best.x); g.input.moveX = Math.cos(a); g.input.moveY = Math.sin(a); } else { g.input.moveX = 0; g.input.moveY = 0; }
    g.input.aim.active = true; g.input.aim.x = 40; g.input.aim.y = 0; g.input.aim.ox = 0; g.input.aim.oy = 0;
    g.update(1 / 60);
    if (steps % 120 === 0) console.log(steps / 60 | 0, "s hp", Math.round(g.hp), "kills", g.kills, "left", g.zombiesLeft, "alive", g.zombies.filter((z: any) => z.alive).length, "ammo", g.primary.ammo, "pos", Math.round(g.px), Math.round(g.py), "nearest", Math.round(bd));
  }
  console.log("end state", g.state, "wave", g.wave);
}

if (mode === "cause") {
  const agg: Record<string, number> = {};
  for (let run = 0; run < 6; run++) {
    const g = mkGame(true); resize(844, 390); g.startRun();
    const orig = g.hurtPlayer.bind(g);
    g.hurtPlayer = (dmg: number, nx: number, ny: number, src: any, dot?: boolean, raw?: boolean) => { const key = src ? src.kind + (src.boss ? ":boss" : "") : dot ? "dot/zone" : "projectile/aoe"; agg[key] = (agg[key] ?? 0) + dmg; orig(dmg, nx, ny, src, dot, raw); };
    let steps = 0;
    while (steps < 60 * 60 * 10 && g.state !== "gameover") {
      steps++;
      let best: any = null, bd = 1e9;
      for (const z of g.zombies) if (z.alive) { const d = Math.hypot(z.x - g.px, z.y - g.py); if (d < bd) { bd = d; best = z; } }
      if (best && bd < 300) { const a = Math.atan2(g.py - best.y, g.px - best.x) + Math.sin(steps / 45) * 0.8; g.input.moveX = Math.cos(a); g.input.moveY = Math.sin(a); } else { g.input.moveX = Math.cos(steps / 90) * 0.6; g.input.moveY = Math.sin(steps / 70) * 0.6; }
      g.input.aim.active = !!best && bd < 560; g.input.aim.x = 40; g.input.aim.ox = 0; g.input.aim.oy = 0; g.input.aim.y = 0;
      if (g.state === "perk") g.pickPerk(g.perkChoices[0]);
      else if (g.state === "shop") { for (const id of ["dmg", "rate", "hp", "crit", "armor"]) { const u = D.UPGRADES.find((x: any) => x.id === id)!; for (let k = 0; k < 6; k++) if ((g.upgrades[id] ?? 0) < u.max && g.wallet.coins >= D.upgradeCost(u, g.upgrades[id] ?? 0)) g.buyUpgrade(u); } g.closeShop(); }
      g.update(1 / 60);
    }
    console.log("run", run, "wave", g.wave, "kills", g.kills);
  }
  console.log(Object.entries(agg).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${Math.round(v)}`).join("  "));
}

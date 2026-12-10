import { beforeEach, describe, expect, it, vi } from "vitest";
import { Game } from "./game";
import { ZOMBIES, waveSize } from "./data";
import {
  LIVE_CROWD_LIMIT, buildFieldObjective, buildRushOffer, carrierBudget, fieldPoint, fieldSchedule,
  reservePerPack, stepFieldObjective, stepRushOffer,
} from "./survival";
import type { Input2D } from "./input2d";
import type { AudioSystem } from "./audio";

const inp = {
  moveX: 0, moveY: 0, aim: { active: false, x: 0, y: 0, ox: 0, oy: 0 }, mouseX: null, mouseY: null,
  mouseDown: false, captureText: false, textEvents: [], isTouchDevice: false,
  consume: () => false, endStep: () => {},
} as unknown as Input2D;
const audio = { sfx: () => {}, startMusic: () => {}, toggleMute: () => {} } as unknown as AudioSystem;
const dt = 1 / 60;

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (id: string) => values.get(id) ?? null,
    setItem: (id: string, value: string) => values.set(id, value),
    removeItem: (id: string) => values.delete(id),
  });
  vi.stubGlobal("window", { innerWidth: 740, innerHeight: 420 });
});

function scene(wave: number): Game {
  const g = new Game(inp, audio);
  g.createProfile(); g.startRun();
  g.state = "shop"; g.wave = wave - 1; g.closeShop();
  g.obstacles = [];
  g.px = 1220; g.py = 860; g.camX = 880; g.camY = 650; g.spawnT = 99;
  return g;
}

function elapse(g: Game, seconds: number): void {
  for (let i = 0; i < Math.ceil(seconds / dt); i++) g.update(dt);
}

describe("BlockZ Survival", () => {
  it("plans finite events, rejects blocked caches, and gives completion as a one-shot edge", () => {
    expect(fieldSchedule(18, 2)).toBe("cache");
    expect(fieldSchedule(18, 3)).toBe("relay");
    expect(fieldSchedule(18, 5)).toBeNull();
    expect(fieldSchedule(18, 10)).toBeNull();
    expect(fieldPoint(3, 3, 2600, 1800, { x: 48, y: 48 }, () => true)).toBeNull();
    const p = fieldPoint(3, 3, 2600, 1800, { x: 48, y: 48 }, () => false)!;
    expect(p.x).toBeGreaterThan(92);
    expect(p.y).toBeGreaterThan(92);

    const relay = buildFieldObjective("relay", 200, 200, 3);
    expect(stepFieldObjective(relay, 1, 200, 200, true)).toBeNull();
    expect(relay.progress).toBe(0);
    expect(relay.contested).toBe(true);
    expect(stepFieldObjective(relay, 2.4, 200, 200, false)).toBeNull();
    expect(stepFieldObjective(relay, 1.5, 200, 200, false)).toBe("completed");
    expect(stepFieldObjective(relay, 1, 200, 200, false)).toBeNull();

    const cache = buildFieldObjective("cache", 5, 5, 2);
    expect(stepFieldObjective(cache, cache.duration + 1, 5, 5, false)).toBe("failed");
    expect(stepFieldObjective(cache, 1, 5, 5, false)).toBeNull();
  });

  it("awards a cache once per offer and banks it only after completing its wave", () => {
    const g = scene(2);
    elapse(g, 6.7);
    const field = g.fieldObjective!;
    expect(field.kind).toBe("cache");
    expect(field.state).toBe("active");
    expect(Math.hypot(g.px - field.x, g.py - field.y)).toBeGreaterThan(225);
    g.px = field.x; g.py = field.y;
    const before = g.wallet.coins;
    g.update(dt);
    expect(field.state).toBe("completed");
    expect(g.wallet.coins).toBe(before + field.reward);
    elapse(g, 1.3);
    expect(g.wallet.coins).toBe(before + field.reward);
    const reopened = new Game(inp, audio);
    expect(reopened.wallet.coins).toBe(before);
    expect(reopened.fieldObjective).toBeNull();
    g.zombiesLeft = 0;
    for (const z of g.zombies) z.alive = false;
    g.update(1 / 60);
    expect(new Game(inp, audio).wallet.coins).toBeGreaterThanOrEqual(before + field.reward);
  });

  it("halts a contested relay but can complete it after enemies leave; failure never gates a wave", () => {
    const g = scene(3);
    elapse(g, 8.7);
    const field = g.fieldObjective!;
    expect(field.kind).toBe("relay");
    g.px = field.x; g.py = field.y;
    const [left, right] = g.zombies;
    Object.assign(left, { x: field.x - 52, y: field.y, alive: true, speed: 0, spawnT: 0 });
    Object.assign(right, { x: field.x + 52, y: field.y, alive: true, speed: 0, spawnT: 0 });
    elapse(g, 1);
    expect(field.contested).toBe(true); expect(field.progress).toBe(0);
    left.alive = false; right.alive = false;
    elapse(g, 4.1);
    expect(field.state).toBe("completed");
    expect(g.wallet.gems).toBe(1);

    const failure = scene(2);
    elapse(failure, 6.7);
    const unfinished = failure.fieldObjective!;
    failure.zombiesLeft = 0;
    failure.update(dt);
    expect(unfinished.state).toBe("failed");
    expect(failure.state).toBe("perk");
  });

  it("introduces lurkers and carriers, bounds reinforcements, and keeps wards temporary", () => {
    const g = scene(4);
    const [carrier, friend] = g.zombies;
    Object.assign(carrier, { x: g.px + 140, y: g.py, kind: "carrier", def: ZOMBIES.carrier, alive: true, spawnT: 0, mode: 1, bs: 0, minionsLeft: 2 });
    Object.assign(friend, { x: g.px + 190, y: g.py, alive: true, speed: 0, spawnT: 0, hp: 100, maxHp: 100 });
    g.update(dt);
    expect(g.zombies.filter(z => z.alive)).toHaveLength(3);
    expect(carrier.minionsLeft).toBe(1);
    expect(friend.wardT).toBeGreaterThan(1.7);
    elapse(g, 1.8);
    expect(friend.wardT).toBe(0);
    expect(carrierBudget(1000)).toBe(9);

    const h = scene(2);
    const lurker = h.zombies[0];
    Object.assign(lurker, { x: h.px + 150, y: h.py, alive: true, kind: "lurker", def: ZOMBIES.lurker, speed: 110, spawnT: 0, mode: 0, bs: 5 });
    const still = lurker.x;
    h.update(dt);
    expect(lurker.mode).toBe(0); expect(lurker.x).toBe(still);
    h.px += 40;
    h.update(dt);
    expect(lurker.mode).toBe(1); expect(lurker.x).toBe(still);
    elapse(h, 0.75);
    expect(lurker.mode).toBe(2); expect(lurker.x).toBeLessThan(still);
  });

  it("extends staged hordes without oversubscribing the live cap or spending blocked spawn reserves", () => {
    expect(waveSize(15)).toBeGreaterThan(110);
    expect(waveSize(30)).toBe(146);
    expect(reservePerPack(100, LIVE_CROWD_LIMIT, 0.9, true)).toBe(0);
    expect(reservePerPack(100, LIVE_CROWD_LIMIT - 1, 0.9, true)).toBe(1);
    const g = scene(7);
    for (let i = 0; i < LIVE_CROWD_LIMIT - 1; i++) {
      Object.assign(g.zombies[i], { alive: true, spawnT: 10, x: 40 + i % 30 * 75, y: 40 + (Math.floor(i / 30)) * 70 });
    }
    const before = g.zombiesLeft;
    g.spawnT = 0;
    g.update(dt);
    expect(g.zombies.filter(z => z.alive)).toHaveLength(LIVE_CROWD_LIMIT);
    expect(g.zombiesLeft).toBe(before - 1);
    g.spawnT = 0;
    g.update(dt);
    expect(g.zombiesLeft).toBe(before - 1);
  });

  it("uses a single finite late surge without adding reserve enemies and omits it from boss waves", () => {
    const g = scene(4);
    g.spawnT = 102; elapse(g, 25.1);
    const remain = g.zombiesLeft;
    g.spawnT = 0; g.update(dt);
    expect(g.surgeRemaining).toBeGreaterThan(7.4);
    expect(g.zombiesLeft).toBeLessThan(remain);
    expect(g.waveEventLabel).toContain("فشار نهایی");
    g.spawnT = 99; elapse(g, 7.7);
    expect(g.surgeRemaining).toBe(0);
    g.spawnT = 0; g.update(dt);
    expect(g.surgeRemaining).toBe(0);

    const boss = scene(5);
    boss.spawnT = 99; elapse(boss, 25.1);
    boss.spawnT = 0; boss.update(dt);
    expect(boss.surgeRemaining).toBe(0);
  });

  it("offers safe vs risky power routes with single-claim rewards, Wave 4 fallback when skipped, and safe carrier shock placement", () => {
    // 1) Wave 3 dual power route safe branch claims once and skips Wave 4 relay repeat
    const g = scene(3);
    elapse(g, 8.7);
    const relay = g.fieldObjective!;
    expect(relay.kind).toBe("relay");
    expect(relay.alt?.route).toBe("safe");

    const safePos = relay.alt!;
    g.px = safePos.x; g.py = safePos.y;
    const coinsBefore = g.wallet.coins;
    g.hp = g.maxHp - 25;
    elapse(g, 2.7);
    expect(relay.state).toBe("completed");
    expect(relay.chosenRoute).toBe("safe");
    expect(g.powerRoute).toBe("safe");
    expect(g.wallet.coins).toBe(coinsBefore + safePos.reward);
    expect(g.shieldT).toBeGreaterThan(3.5);
    // Subsequent ticks never grant duplicate rewards
    elapse(g, 1.0);
    expect(g.wallet.coins).toBe(coinsBefore + safePos.reward);

    // Moving to Wave 4 after choosing a route switches Wave 4 offer away from relay
    g.zombiesLeft = 0; g.zombies.forEach(z => { z.alive = false; });
    g.update(dt);
    expect(g.state).toBe("perk");
    g.pickPerk(g.perkChoices[0]);
    g.closeShop();
    expect(g.wave).toBe(4);
    elapse(g, 8.7);
    expect(g.fieldObjective?.kind).not.toBe("relay");

    // 2) Skipping Wave 3 relay gives Wave 4 a second chance without gating Wave 3 completion
    const skipped = scene(3);
    skipped.zombiesLeft = 0; skipped.zombies.forEach(z => { z.alive = false; });
    skipped.update(dt);
    expect(skipped.state).toBe("perk");
    skipped.pickPerk(skipped.perkChoices[0]);
    skipped.closeShop();
    expect(skipped.wave).toBe(4);
    skipped.obstacles = [];
    skipped.px = 1220; skipped.py = 860; skipped.spawnT = 99;
    elapse(skipped, 8.7);
    expect(skipped.fieldObjective?.kind).toBe("relay");

    // 3) Carrier safeCarrierHazardPos never places shock zone < 82px from player and preserves >= 3 escape lanes
    const h = scene(4);
    const carrier = h.zombies[0];
    Object.assign(carrier, { x: h.px + 140, y: h.py, kind: "carrier", def: ZOMBIES.carrier, alive: true, spawnT: 0, mode: 1, bs: 0, minionsLeft: 0 });
    h.pvx = 160; h.pvy = 0;
    const pos = h.safeCarrierHazardPos(carrier)!;
    expect(pos).not.toBeNull();
    expect(Math.hypot(pos.x - h.px, pos.y - h.py)).toBeGreaterThanOrEqual(82);

    // 4) Lurker telegraph sets warningT & locked angle in mode 1 before lunging in mode 2
    const lurker = h.zombies[1];
    Object.assign(lurker, { x: h.px + 135, y: h.py, alive: true, kind: "lurker", def: ZOMBIES.lurker, speed: 120, spawnT: 0, mode: 0, bs: 5 });
    h.px += 35;
    h.update(dt);
    expect(lurker.mode).toBe(1);
    expect(lurker.warningT).toBeGreaterThan(0.5);
    const lockedAngle = lurker.angle;
    elapse(h, 0.72);
    expect(lurker.mode).toBe(2);
    expect(lurker.angle).toBeCloseTo(lockedAngle, 3);
  });

  it("spawns optional rushOffer once per trigger, grants one-shot bonus coins/surge, and expires peacefully without gating waves", () => {
    const unitOffer = buildRushOffer(400, 400, 2);
    expect(stepRushOffer(unitOffer, 0.5, 900, 900)).toBeNull();
    expect(stepRushOffer(unitOffer, 0.1, 410, 400)).toBe("claimed");
    expect(stepRushOffer(unitOffer, 0.5, 410, 400)).toBeNull();

    const expOffer = buildRushOffer(400, 400, 2);
    expect(stepRushOffer(expOffer, expOffer.duration + 1, 900, 900)).toBe("expired");
    expect(stepRushOffer(expOffer, 0.5, 400, 400)).toBeNull();

    const g = scene(2);
    elapse(g, 6.7);
    // Complete cache so Wave 2 Rush offer is free to appear once waveElapsed >= 11s
    const cache = g.fieldObjective!;
    g.px = cache.x; g.py = cache.y;
    g.update(dt);
    expect(cache.state).toBe("completed");
    elapse(g, 4.6);
    expect(g.rushOffer).not.toBeNull();
    const rush = g.rushOffer!;
    expect(rush.state).toBe("active");

    g.px = rush.x; g.py = rush.y;
    const coinsBefore = g.wallet.coins;
    g.update(dt);
    expect(rush.state).toBe("claimed");
    expect(g.wallet.coins).toBe(coinsBefore + rush.bonusCoins);
    expect(g.surgeRemaining).toBeGreaterThan(5.5);
    elapse(g, 0.5);
    expect(g.wallet.coins).toBe(coinsBefore + rush.bonusCoins);

    // Unclaimed active rushOffer expires when wave clears and transitions to perk
    const g2 = scene(2);
    elapse(g2, 6.7);
    g2.fieldObjective!.state = "failed";
    elapse(g2, 4.6);
    expect(g2.rushOffer?.state).toBe("active");
    g2.zombiesLeft = 0;
    g2.zombies.forEach(z => { z.alive = false; });
    g2.update(dt);
    expect(g2.rushOffer?.state).toBe("expired");
    expect(g2.state).toBe("perk");
  });

  it("introduces Shielder on Wave 3 with capped turning, 60% frontal mitigation + pierce block, and full flank damage", () => {
    const g = scene(3);
    g.spawnT = 0;
    g.update(dt);
    const kinds = g.zombies.filter(z => z.alive).map(z => z.kind);
    expect(kinds).toContain("shielder");

    const h = scene(4);
    const shielder = h.zombies[0];
    Object.assign(shielder, {
      alive: true, kind: "shielder", def: ZOMBIES.shielder,
      x: h.px + 140, y: h.py, hp: 200, maxHp: 200, speed: 0, spawnT: 0,
      facing: Math.PI, // facing directly left toward player
    });

    // Verify turn rate cap (~2.4 rad/s) when player moves behind Shielder
    const oldX = h.px;
    h.px = shielder.x + 140; // move player directly behind shielder (target angle = 0)
    const startFacing = shielder.facing;
    h.update(dt);
    expect(Math.abs(shielder.facing - startFacing)).toBeLessThan(0.06);
    h.px = oldX;
    shielder.facing = Math.PI;

    // Frontal hit (bullet moving right: angle = 0, opposite to facing PI) -> 0.40x damage and strips pierce
    const critSpy = vi.spyOn(Math, "random").mockReturnValue(0.99);
    const frontalBullet = h.bullets[0];
    Object.assign(frontalBullet, {
      alive: true, x: shielder.x, y: shielder.y - 12, originX: h.px, originY: h.py,
      vx: 600, vy: 0, dmg: 100, pierce: 2, aoe: 0, kb: 0, life: 1, lob: false, curve: 0, chill: false, hit: new Set(),
    });
    h.update(dt);
    expect(200 - shielder.hp).toBeCloseTo(40, 1);
    expect(frontalBullet.pierce).toBe(0);
    expect(frontalBullet.alive).toBe(false);

    // Flank/rear hit (bullet moving left: angle = PI, same direction shielder faces) -> 100% full damage
    shielder.facing = Math.PI;
    shielder.hp = 200;
    const flankBullet = h.bullets[1];
    Object.assign(flankBullet, {
      alive: true, x: shielder.x, y: shielder.y - 12, originX: shielder.x + 120, originY: shielder.y,
      vx: -600, vy: 0, dmg: 100, pierce: 2, aoe: 0, kb: 0, life: 1, lob: false, curve: 0, chill: false, hit: new Set(),
    });
    h.update(dt);
    critSpy.mockRestore();
    expect(200 - shielder.hp).toBeCloseTo(100, 1);
    expect(flankBullet.alive).toBe(true);
  });

  it("tracks the 3 blackout story beats, brightens gridPower on relay lock, and tailors gameover runOutcome", () => {
    const g = new Game(inp, audio);
    g.createProfile();
    g.startRun();
    expect(g.wave).toBe(1);
    expect(g.gridPower).toBeCloseTo(0.08, 2);
    expect(g.storyBanner?.title).toContain("رادیویی");
    expect(g.runOutcome().badge).toBe("خاموشی پابرجاست");

    // Moment 2: Safe relay connection restores partial grid lighting
    g.state = "shop"; g.wave = 2; g.closeShop();
    g.obstacles = []; g.px = 1220; g.py = 860; g.spawnT = 99;
    elapse(g, 8.7);
    const safe = g.fieldObjective!.alt!;
    g.px = safe.x; g.py = safe.y;
    elapse(g, 3.6);
    expect(g.powerRoute).toBe("safe");
    expect(g.targetGridPower).toBeCloseTo(0.58, 2);
    expect(g.gridPower).toBeGreaterThan(0.5);
    expect(g.storyBanner?.title).toContain("رله متصل شد");
    expect(g.runOutcome().badge).toBe("اتصال امن شبکه");

    // Moment 3: Wave 5 boss entrance & victory outcome
    g.zombiesLeft = 0; g.zombies.forEach(z => { z.alive = false; });
    g.update(dt);
    g.pickPerk(g.perkChoices[0]);
    g.closeShop(); // wave 4
    g.zombiesLeft = 0; g.zombies.forEach(z => { z.alive = false; });
    g.update(dt);
    g.pickPerk(g.perkChoices[0]);
    g.closeShop(); // wave 5
    expect(g.wave).toBe(5);
    expect(g.bossAlive).toBe(true);
    expect(g.storyBanner?.title).toContain("شبح شبکه");

    g.bossRef!.spawnT = 0;
    g.bossRef!.hp = 1;
    Object.assign(g.bullets[0], {
      alive: true, x: g.bossRef!.x, y: g.bossRef!.y - 12, originX: g.px, originY: g.py,
      vx: 0, vy: 0, dmg: 999, pierce: 0, aoe: 0, kb: 0, life: 1, lob: false, curve: 0, chill: false, hit: new Set(),
    });
    g.update(dt);
    expect(g.bossDefeated).toBe(true);
    expect(g.runOutcome().badge).toBe("پیروزی در بخش صنعتی");
  });
});

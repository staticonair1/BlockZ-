import { beforeEach, describe, expect, it, vi } from "vitest";
import { Game } from "./game";
import { ZOMBIES, waveSize } from "./data";
import {
  LIVE_CROWD_LIMIT, buildFieldObjective, carrierBudget, fieldPoint, fieldSchedule, reservePerPack, stepFieldObjective,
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

  it("banks a cache reward once per offer and persists it in the active profile", () => {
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
    expect(reopened.wallet.coins).toBe(g.wallet.coins);
    expect(reopened.fieldObjective).toBeNull();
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
});

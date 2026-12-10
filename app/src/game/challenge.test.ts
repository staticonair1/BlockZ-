import { beforeEach, describe, expect, it, vi } from "vitest";
import { CrowdGrid } from "./crowd";
import { Game } from "./game";
import { WEAPONS, ZOMBIES, isBossWave, mapForStage } from "./data";
import type { AudioSystem } from "./audio";
import type { Input2D } from "./input2d";

const action = new Set<string>();
const input = {
  moveX: 0, moveY: 0, aim: { active: false, x: 0, y: 0, ox: 0, oy: 0 },
  mouseX: null, mouseY: null, mouseDown: false, captureText: false, textEvents: [],
  isTouchDevice: false, consume: (key: string) => action.delete(key), endStep: () => {},
} as unknown as Input2D;
const audio = { sfx: () => {}, startMusic: () => {}, toggleMute: () => {} } as unknown as AudioSystem;

function newGame(): Game {
  const g = new Game(input, audio);
  if (!g.profiles.current) g.createProfile();
  g.startRun();
  return g;
}

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => m.get(key) ?? null,
    setItem: (key: string, value: string) => m.set(key, value),
    removeItem: (key: string) => m.delete(key),
  });
  vi.stubGlobal("window", { innerWidth: 960, innerHeight: 540 });
  action.clear();
});

describe("BlockZ challenge", () => {
  it("separates even perfectly coincident bodies, with bounded pair radius", () => {
    const grid = new CrowdGrid(2600, 1800, 20);
    const enemies = Array.from({ length: 12 }, () => ({
      x: 1300, y: 900, alive: true, spawnT: 0, boss: null, def: { radius: 17 },
    }));
    for (let i = 0; i < 16; i++) grid.separate(enemies);
    const offsets = enemies.flatMap((z, i) => enemies.slice(i + 1).map(o => Math.hypot(z.x-o.x, z.y-o.y)));
    expect(Math.min(...offsets)).toBeGreaterThan(22);
    expect(enemies.every(z => Number.isFinite(z.x) && Number.isFinite(z.y))).toBe(true);
  });

  it("keeps every-five-wave bosses, a fixed campaign arena, and a guaranteed early rush", () => {
    const g = newGame();
    expect([1, 4, 5, 6, 10, 15].filter(isBossWave)).toEqual([5, 10, 15]);
    expect(mapForStage(2).id).toBe("foundry");
    expect(mapForStage(4).id).toBe("harbor");
    g.state = "shop"; g.closeShop();
    expect(g.waveEventLabel).toBe("ردِ خون");
    g.state = "shop"; g.closeShop();
    expect(g.map.id).toBe("city");
  });

  it("stores a repeatable, isolated checkpoint after entering each wave", () => {
    const g = newGame();
    const id = g.profiles.current!.id;
    g.wave = 5; g.state = "shop"; g.hp = 63; g.score = 724;
    g.upgrades.dmg = 2;
    g.closeShop();
    expect(g.checkpointWave()).toBe(6);
    expect(g.map.id).toBe("city");
    g.newName = "دوم"; g.createProfile();
    expect(g.checkpointWave()).toBe(0);
    g.switchProfile(id);
    const fresh = new Game(input, audio);
    expect(fresh.checkpointWave()).toBe(6);
    expect(fresh.resumeRun()).toBe(true);
    expect(fresh.wave).toBe(6);
    expect(fresh.hp).toBe(63);
    expect(fresh.score).toBe(724);
    expect(fresh.upgrades.dmg).toBe(2);
    expect(fresh.checkpointWave()).toBe(6);
    expect(fresh.resumeRun()).toBe(false);
    fresh.state = "title";
    expect(fresh.resumeRun()).toBe(true);
    expect(fresh.wave).toBe(6);
  });

  it("a store trade equips the rotating weapon and charges only once", () => {
    const g = newGame();
    g.wallet.coins = 400; g.state = "shop";
    const offer = g.shopWeaponOffer()!;
    expect(offer.def.id).toBe("shotgun");
    expect(g.buyShopWeapon()).toBe(true);
    expect(g.primary?.def.id).toBe(offer.def.id);
    expect(g.wallet.coins).toBe(400 - offer.cost);
    expect(g.buyShopWeapon()).toBe(false);
  });

  it("telegraphs Stalker's lunge before moving fast, and preserves distinct weapon patterns", () => {
    const g = newGame();
    g.spawnT = 99;
    const z = g.zombies[0];
    Object.assign(z, { alive: true, kind: "stalker", def: ZOMBIES.stalker, boss: null,
      speed: ZOMBIES.stalker.speed, x: g.px + 176, y: g.py, spawnT: 0, bs: 0, mode: 0 });
    g.update(1 / 60);
    expect(z.mode).toBe(1);
    expect(z.warningT).toBeGreaterThan(0.5);
    expect(z.warningRange).toBeGreaterThan(200);
    expect(WEAPONS.find(w => w.id === "crescent")?.special).toBe("curve");
    expect(WEAPONS.find(w => w.id === "frost")?.special).toBe("frost");
  });
});

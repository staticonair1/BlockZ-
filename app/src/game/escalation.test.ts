import { beforeEach, describe, expect, it, vi } from "vitest";
import { Game } from "./game";
import { WEAPONS, ZOMBIES, waveScale } from "./data";
import { bossPath, rectEntry, wavePressure, updateMastery, ORBITAL_KILLS } from "./escalation";
import type { AudioSystem } from "./audio";
import type { Input2D } from "./input2d";

const input = {
  moveX: 0, moveY: 0, aim: { active: false, x: 0, y: 0, ox: 0, oy: 0 },
  mouseX: null, mouseY: null, mouseDown: false, captureText: false, textEvents: [],
  isTouchDevice: false, consume: () => false, endStep: () => {},
} as unknown as Input2D;
const audio = { sfx: () => {}, startMusic: () => {}, toggleMute: () => {} } as unknown as AudioSystem;
const step = 1 / 60;

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  vi.stubGlobal("window", { innerWidth: 844, innerHeight: 390 });
});

function scene(wave: number, weapon = "pistol") {
  const game = new Game(input, audio);
  if (!game.profiles.current) game.createProfile();
  game.selectedWeapon = weapon;
  game.startRun();
  game.wave = wave - 1;
  game.state = "shop";
  game.closeShop();
  game.px = 1220;
  game.py = 860;
  game.camX = 880;
  game.camY = 650;
  game.obstacles = [];
  game.aim = 0;
  return game;
}

function dummy(game: Game, n: number, x: number, y: number) {
  const z = game.zombies[n];
  Object.assign(z, { alive: true, x, y, spawnT: 0, boss: null, kind: "walker", def: ZOMBIES.walker,
    hp: 1000, maxHp: 1000, speed: 0, markT: 0, elite: false });
  return z;
}

describe("Blackout escalation", () => {
  it("raises bounded pressure with player mastery and waves 20–100 without runaway HP", () => {
    const weak = updateMastery(0.5, 28, 62, 0.28);
    const strong = updateMastery(0.5, 137, 36, 0.92);
    expect(strong).toBeGreaterThan(weak);
    expect(wavePressure(20, strong, 1).reserves).toBeGreaterThan(wavePressure(20, weak, 0).reserves);
    expect(wavePressure(40, strong, 1).interval).toBeLessThan(wavePressure(20, strong, 1).interval);
    expect(wavePressure(100, 1, 1).intensity).toBeLessThan(1);
    expect(waveScale(100).hpMul).toBeLessThan(waveScale(20).hpMul * 1.73);
    expect(waveScale(1000).hpMul).toBeLessThan(9.6);
    expect(scene(41).zombiesLeft).toBeGreaterThan(scene(21).zombiesLeft);
  });

  it("routes an advancing boss around cover with no teleport, and still commits a strike", () => {
    const g = scene(20);
    const z = g.bossRef!;
    Object.assign(z, { x: 875, y: 860, bossCooldown: 0, spawnT: 0 });
    const wall = { x: 1000, y: 740, w: 60, h: 240 };
    g.obstacles = [wall];
    g.zombiesLeft = 0;
    let approached = false;
    let committed = false;
    for (let i = 0; i < 390; i++) {
      const old = { x: z.x, y: z.y };
      g.update(step);
      expect(Math.hypot(z.x - old.x, z.y - old.y)).toBeLessThan(9);
      expect(rectEntry(z, z, wall)).toBeUndefined();
      approached ||= Math.abs(z.y - 860) > 100;
      if (z.bossPose === "coil") { committed = true; break; }
    }
    expect(approached).toBe(true);
    expect(committed).toBe(true);
  });

  it("never routes across a blocker even when starting within its safety padding", () => {
    const wall = { x: 100, y: 50, w: 18, h: 150 };
    const start = { x: 91, y: 120 };
    const path = bossPath(start, { x: 170, y: 120 }, [wall], 15, 290, 300);
    expect(path.length).toBeGreaterThan(1);
    [start, ...path].slice(0, -1).forEach((a, i) => expect(rectEntry(a, path[i], wall)).toBeUndefined());
  });

  it("hits at 10/20/45 px, stops a fast round at thin cover, and doesn't hit a target twice", () => {
    for (const distance of [10, 20, 45]) {
      const g = scene(1);
      const z = dummy(g, 0, g.px + distance, g.py);
      g["fire"](g.primary!);
      for (let i = 0; i < 8; i++) g["updateBullets"](step);
      expect(z.hp).toBeLessThan(1000);
      expect(z.hp).toBeGreaterThanOrEqual(1000 - 13 * 2.2);
    }
    const g = scene(1, "railgun");
    const wall = { x: g.px + 9, y: g.py - 35, w: 3, h: 68 };
    const z = dummy(g, 0, g.px + 17, g.py);
    g.obstacles = [wall];
    g["fire"](g.primary!);
    for (let i = 0; i < 10; i++) g["updateBullets"](step);
    expect(z.hp).toBe(1000);
    g.obstacles = [];
    g["fire"](g.primary!);
    for (let i = 0; i < 10; i++) g["updateBullets"](step);
    expect(z.hp).toBeLessThan(1000);
    expect(z.hp).toBeGreaterThanOrEqual(1000 - 52 * 2.2);
  });

  it("Pulse Ram shoves enemies in its cone but neither through cover nor behind the player", () => {
    const g = scene(1, "pulse_ram");
    expect(g.primary?.def).toBe(WEAPONS.find(w => w.id === "pulse_ram"));
    const open = dummy(g, 0, g.px + 55, g.py - 22);
    const shielded = dummy(g, 1, g.px + 123, g.py + 13);
    const behind = dummy(g, 2, g.px - 48, g.py);
    g.obstacles = [{ x: g.px + 80, y: g.py - 18, w: 12, h: 70 }];
    g["fire"](g.primary!);
    expect(open.hp).toBeLessThan(1000);
    expect(open.kbx).toBeGreaterThan(100);
    expect(shielded.hp).toBe(1000);
    expect(behind.hp).toBe(1000);
    expect(g.beams.some(b => b.alive)).toBe(true);
  });

  it("orbital burst earns its charge, clears only live ordinary enemies, not the boss or reserves", () => {
    const g = scene(25);
    for (let i = 1; i <= ORBITAL_KILLS; i++) g["killZombie"](dummy(g, i, 1300, 900));
    expect(g.orbitalCharge).toBe(ORBITAL_KILLS);
    expect(g.activateOrbital()).toBe(false); // No valid target yet.
    const boss = g.bossRef!;
    const bossHp = boss.hp;
    const reserves = g.zombiesLeft;
    for (let i = 1; i <= 105; i++) dummy(g, i, 1400, 900);
    const telegraph = dummy(g, 106, 1400, 900); telegraph.spawnT = 0.7;
    const kills = g.kills;
    expect(g.activateOrbital()).toBe(true);
    expect(g.kills - kills).toBe(105);
    expect(boss.hp).toBe(bossHp);
    expect(telegraph.alive).toBe(true);
    expect(g.zombiesLeft).toBe(reserves);
    expect(g.orbitalCharge).toBe(0);
    expect(g.activateOrbital()).toBe(false);
  });
});

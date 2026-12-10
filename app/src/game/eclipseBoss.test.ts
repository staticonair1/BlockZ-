import { beforeEach, describe, expect, it, vi } from "vitest";
import { Game } from "./game";
import { angularGap, bossRhythm, brokenRing } from "./eclipseBoss";
import type { Input2D } from "./input2d";
import type { AudioSystem } from "./audio";

const inp = {
  moveX: 0, moveY: 0, aim: { active: false, x: 0, y: 0, ox: 0, oy: 0 },
  mouseX: null, mouseY: null, mouseDown: false, captureText: false, textEvents: [],
  isTouchDevice: false, consume: () => false, endStep: () => {},
} as unknown as Input2D;
const audio = { sfx: () => {}, startMusic: () => {}, toggleMute: () => {} } as unknown as AudioSystem;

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
  g.zombiesLeft = 0;
  g.obstacles = [];
  g.px = 1220; g.py = 860; g.camX = 880; g.camY = 650;
  const z = g.bossRef!;
  z.x = 1005; z.y = 860; z.spawnT = 0; z.bossCooldown = 0;
  return g;
}

function until(g: Game, done: () => boolean, steps = 180): number {
  for (let i = 0; i < steps; i++) {
    if (done()) return i;
    g.update(1 / 60);
  }
  throw Error("boss phase not observed");
}

describe("Eclipse boss behavior and fairness", () => {
  it("uses a harmless opening feint and a fixed visible attack lock on every fifth-wave boss", () => {
    for (const [wave, role] of [[5, "burst"], [10, "charge"], [15, "venom"], [20, "beam"], [25, "necro"]] as const) {
      const g = scene(wave);
      const z = g.bossRef!;
      expect(z.boss?.attack).toBe(role);
      g.update(1 / 60);
      expect(z.bossPose).toBe("twitch");
      expect(g.ebullets.some(b => b.alive)).toBe(false);
      expect(g.beams.some(b => b.alive)).toBe(false);
      expect(g.hp).toBe(g.maxHp);
      until(g, () => z.bossPose === "coil");
      const direction = z.angle;
      expect(z.poseT).toBeGreaterThanOrEqual(0.73);
      g.py += 75;
      g.update(1 / 60);
      expect(z.angle).toBe(direction);
      expect([z.warningT, z.warningRadius, z.warningRange]).toEqual([0, 0, 0]);
      until(g, () => z.bossPose === "strike");
      expect(z.angle).toBe(direction);
      until(g, () => z.bossPose === "recovery", 230);
    }
  });

  it("never fills both ring escape lanes, even when enraged", () => {
    for (const hard of [false, true]) {
      const gap = 1.42;
      const arcs = brokenRing(gap, hard);
      expect(arcs.length).toBeGreaterThan(7);
      expect(arcs.every(a => angularGap(a, gap) >= 0.43 && angularGap(a, gap + Math.PI) >= 0.42)).toBe(true);
    }
    const lunge = bossRhythm("charge", 431, 1, true);
    expect(lunge).toEqual(bossRhythm("charge", 431, 1, true));
    expect(lunge.commit).toBeGreaterThanOrEqual(0.65);
    expect(lunge.punish).toBeGreaterThanOrEqual(1.0);
  });

  it("does not commit an unseen boss and does not let a Titan beam fire through cover", () => {
    const g = scene(20);
    const z = g.bossRef!;
    g.camX = 1150; g.update(1 / 60);
    expect(z.bossPose).toBe("idle");
    g.camX = 880;
    until(g, () => z.bossPose === "coil");
    z.nextPattern = 0;
    g.obstacles = [{ x: 1100, y: 800, w: 75, h: 120 }];
    until(g, () => z.bossPose === "strike");
    g.update(1 / 60);
    expect(g.hp).toBe(g.maxHp);
    expect(g.beams.some(b => b.alive && b.x2 < 1175)).toBe(true);
  });

  it("gives a committed second Brutus charge a fresh visible pause rather than a silent redirect", () => {
    const g = scene(10);
    const z = g.bossRef!;
    z.bossEnraged = true;
    until(g, () => z.bossPose === "coil");
    z.nextPattern = 1;
    until(g, () => z.bossPose === "strike");
    z.poseT = 0;
    g.py += 130;
    g.update(1 / 60);
    expect(z.bossPose).toBe("coil");
    expect(z.bossFollowup).toBe(true);
    expect(z.poseT).toBeGreaterThanOrEqual(0.65);
    const locked = z.angle;
    g.py += 50;
    g.update(1 / 60);
    expect(z.angle).toBe(locked);
  });

  it("makes Venoma's two airborne attacks land on different beats, without instant hazard damage", () => {
    const g = scene(15);
    const z = g.bossRef!;
    until(g, () => z.bossPose === "coil");
    z.nextPattern = 0;
    until(g, () => z.bossPose === "strike");
    const arcs = g.ebullets.filter(b => b.alive && b.arc);
    expect(arcs.length).toBe(2);
    expect(arcs[0].dur).not.toBe(arcs[1].dur);
    expect(g.zones.every(zone => !zone.alive)).toBe(true);
    expect(g.hp).toBe(g.maxHp);
  });

  it("opens Necro's shield when the visible anchor is defeated", () => {
    const g = scene(25);
    const z = g.bossRef!;
    until(g, () => z.bossPose === "coil");
    z.nextPattern = 1;
    until(g, () => z.bossPose === "strike");
    expect(z.shieldUp).toBe(true);
    expect(z.bossAnchor?.anchorOwner).toBe(z);
    z.bossAnchor!.alive = false;
    g.update(1 / 60);
    expect(z.shieldUp).toBe(false);
    expect(z.bossPose).toBe("recovery");
    expect(z.poseT).toBeGreaterThan(1.1);
  });
});

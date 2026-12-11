import { beforeEach, describe, expect, it, vi } from "vitest";
import { Game } from "./game";
import { rectEntry } from "./escalation";
import type { AudioSystem } from "./audio";
import type { Input2D } from "./input2d";

const dt = 1 / 60;

export interface KitingStats {
  label: string;
  wave: number;
  cleared: boolean;
  survived: boolean;
  seconds: number;
  hpStart: number;
  hpEnd: number;
  hpLost: number;
  minEnemyDist: number;
  forwardCutoffs: number;
  trailingFraction: number;
  screechStacks: number;
  remaining: number;
}

function makeMockEnv() {
  const keys = new Set<string>();
  const input = {
    moveX: 0,
    moveY: 0,
    aim: { active: false, x: 0, y: 0, ox: 0, oy: 0 },
    mouseX: null as number | null,
    mouseY: null as number | null,
    mouseDown: false,
    captureText: false,
    textEvents: [],
    isTouchDevice: false,
    consume: (k: string) => keys.delete(k),
    endStep: () => keys.clear(),
  } as unknown as Input2D;
  const audio = { sfx: () => {}, startMusic: () => {}, toggleMute: () => {} } as unknown as AudioSystem;
  return { input, audio, keys };
}

export function simulatePerimeterKite(
  label: string,
  wave: number,
  maxSeconds = 75,
  weaponId = "smg",
  upgrades: Record<string, number> = { dmg: 2, rate: 2, speed: 1, pierce: 1 },
  perks: string[] = [],
  autoDash = false,
): KitingStats {
  const { input, audio, keys } = makeMockEnv();
  const g = new Game(input, audio);
  if (!g.profiles.current) { g.newName = "kite-bot"; g.createProfile(); }
  g.selectedWeapon = weaponId;
  g.startRun();
  if (wave > 1) {
    g.upgrades = { ...upgrades };
    g.perks = new Set(perks);
    g.wave = wave - 1;
    g.state = "shop";
    g.closeShop();
  }
  const hpStart = g.hp;
  const arena = g.arenaSize();
  const cx = arena.w / 2;
  const cy = arena.h / 2;
  const rx = arena.w * 0.27;
  const ry = arena.h * 0.27;
  let theta = 0;
  let minEnemyDist = Infinity;
  let forwardCutoffs = 0;
  let totalEnemySamples = 0;
  let behindSamples = 0;

  const totalSteps = Math.round(maxSeconds / dt);
  let step = 0;
  for (; step < totalSteps && g.state === "playing"; step++) {
    let tx = cx + Math.cos(theta) * rx;
    let ty = cy + Math.sin(theta) * ry;
    if (Math.hypot(tx - g.px, ty - g.py) < 180) {
      theta += 0.35;
      tx = cx + Math.cos(theta) * rx;
      ty = cy + Math.sin(theta) * ry;
    }
    const mdx = tx - g.px;
    const mdy = ty - g.py;
    const mlen = Math.hypot(mdx, mdy) || 1;
    let mx = mdx / mlen;
    let my = mdy / mlen;
    if (g["hitObstacle"](g.px + mx * 46, g.py + my * 46, 26)) {
      const px = -my;
      const py = mx;
      if (!g["hitObstacle"](g.px + px * 46, g.py + py * 46, 26)) {
        mx = px; my = py;
      } else {
        mx = -px; my = -py;
      }
    }
    input.moveX = mx;
    input.moveY = my;

    let nearest = null as (typeof g.zombies)[number] | null;
    let bestScore = Infinity;
    let bestD = Infinity;
    const moveAngle = Math.atan2(my, mx);
    for (const z of g.zombies) {
      if (!z.alive || z.spawnT > 0) continue;
      const d = Math.hypot(z.x - g.px, z.y - g.py);
      if (d < bestD) bestD = d;
      const zAngle = Math.atan2(z.y - g.py, z.x - g.px);
      let diff = Math.abs(zAngle - moveAngle);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      const blocked = g.obstacles.some(o => rectEntry({ x: g.px, y: g.py }, z, o) !== undefined);
      const threatScore = ((diff < 1.25 && d < 260) ? d * 0.45 : d) + (blocked ? 900 : 0);
      if (threatScore < bestScore) { bestScore = threatScore; nearest = z; }
      if (step % 10 === 0) {
        totalEnemySamples++;
        if (diff > Math.PI * 0.55) behindSamples++;
        if (diff < 0.78 && d < 190) forwardCutoffs++;
      }
      if (d < minEnemyDist) minEnemyDist = d;
    }

    if (autoDash && bestD < 130 && g.dashCd <= 0) {
      keys.add("Space");
    }
    if (g.canActivateOrbital()) keys.add("KeyE");

    if (nearest) {
      input.mouseX = nearest.x - g.camX;
      input.mouseY = nearest.y - g.camY;
      input.mouseDown = true;
    } else {
      input.mouseX = g.px + mx * 180 - g.camX;
      input.mouseY = g.py + my * 180 - g.camY;
      input.mouseDown = false;
    }

    g.update(dt);
  }

  return {
    label,
    wave,
    cleared: g.state === "perk" || g.state === "shop" || (g.state === "gameover" && g.campaignWon),
    survived: g.hp > 0,
    seconds: Number((step * dt).toFixed(2)),
    hpStart: Math.round(hpStart),
    hpEnd: Math.round(g.hp),
    hpLost: Math.round(Math.max(0, hpStart - g.hp)),
    minEnemyDist: Number.isFinite(minEnemyDist) ? Math.round(minEnemyDist) : 999,
    forwardCutoffs,
    trailingFraction: totalEnemySamples > 0 ? Number((behindSamples / totalEnemySamples).toFixed(2)) : 0,
    screechStacks: (g as unknown as { nextWaveScreechBuff?: number }).nextWaveScreechBuff ?? 0,
    remaining: g.zombiesLeft + g.zombies.filter(z => z.alive).length,
  };
}

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
  vi.stubGlobal("window", { innerWidth: 844, innerHeight: 390 });
});

describe("Circular perimeter kiting harness", () => {
  it("reproduces perimeter circular kiting across baseline and high-wave strong builds", () => {
    const strongUpgrades = { dmg: 4, rate: 4, speed: 3, pierce: 2, multi: 1, regen: 2, chain_arc: 2, chain_mark: 2, dash_nova: 2, shrapnel: 2, overclock: 2 };
    const strongPerks = ["vampire", "feet", "tough", "doubler"];
    const report = [
      simulatePerimeterKite("early-smg", 1, 75, "smg"),
      simulatePerimeterKite("kite-w21-plasma", 21, 140, "plasma", strongUpgrades, strongPerks, true),
      simulatePerimeterKite("kite-w41-plasma", 41, 150, "plasma", strongUpgrades, strongPerks, true),
      simulatePerimeterKite("kite-w61-plasma", 61, 160, "plasma", strongUpgrades, strongPerks, true),
    ];
    console.info("[KITE_METRICS]", JSON.stringify(report));
    expect(report[0].survived).toBe(true);
    expect(report[0].cleared).toBe(true);
    expect(report[1].screechStacks).toBeGreaterThanOrEqual(1);
    expect(report[1].hpLost).toBeGreaterThan(25);
    expect(!report[2].survived || report[2].hpLost > 45).toBe(true);
    expect(report.length).toBe(4);
  });
});

import type { Game } from "./game";
import type { ZombieKind } from "./data";

interface Tempo {
  wave: number; seed: number; started: number; adaptation: number;
  lastResponse: number; beat: number; trailing: number; nextThreat: number;
}
const current = new WeakMap<Game, Tempo>();
const FOLLOWERS: ZombieKind[] = ["runner", "crawler", "stalker", "leaper"];
const DISRUPTORS: ZombieKind[] = ["sniper", "shocker", "screamer", "spitter"];
const SUPPORT: ZombieKind[] = ["riot", "medic", "summoner", "burner"];

function tempo(g: Game): Tempo {
  let t = current.get(g);
  if (!t || t.wave !== g.wave || t.seed !== g.runSeed || t.started > g.runTime) {
    const adaptation = g.campaignDirector;
    t = { wave: g.wave, seed: g.runSeed, started: g.runTime, adaptation, lastResponse: -99, beat: 0, trailing: 0, nextThreat: 0 };
    current.set(g, t);
  }
  return t;
}

export const hasLatePressure = (g: Game) => !!g.campaignSector && g.wave >= 18;

export function nextBeat(g: Game) {
  const t = tempo(g);
  t.beat++;
  return t.beat;
}
export function directorBudget(g: Game) {
  if (!hasLatePressure(g)) return { pace: 1, pack: 0, specialists: 1 };
  const t = tempo(g);
  const position = (t.beat % 6);
  // Create moments to collect loot/reposition between deliberate pushes.
  const breathing = position === 0;
  const intensity = Math.min(1, (g.wave - 17) / 55);
  const adapt = Math.min(0.18, Math.max(-0.15, t.adaptation * 0.23));
  return {
    pace: (breathing ? 1.65 : position === 4 ? 0.78 : 1) / (1 + intensity * 0.08 + adapt),
    pack: breathing ? -1 : position === 4 && g.wave >= 32 ? 2 : 0,
    specialists: 1 + intensity * 0.45 + adapt,
  };
}

/** Avoid piling several long-range warnings onto the same instant.
 * The nearest attackers still resolve normally; pending attackers retry after short delays. */
export function allowRangedThreat(g: Game): boolean {
  if (!hasLatePressure(g)) return true;
  const t = tempo(g);
  if (g.runTime < t.nextThreat) return false;
  const ramp = Math.min(1, (g.wave - 18) / 82);
  t.nextThreat = g.runTime + (g.difficultyId === "nightmare" ? 0.68 : g.difficultyId === "hard" ? 0.9 : 1.24) - ramp * 0.18;
  return true;
}

export function threatWeight(g: Game, kind: ZombieKind): number {
  if (!hasLatePressure(g)) return 1;
  const phase = Math.floor((g.wave - 18) / 7) + (g.campaignSector === "lab" ? 2 : g.campaignSector === "foundry" ? 1 : 0);
  const role = phase % 3 === 0 ? FOLLOWERS : phase % 3 === 1 ? SUPPORT : DISRUPTORS;
  return role.includes(kind) ? directorBudget(g).specialists : 1;
}

/** Return a forward/inside interception origin only when a real trailing pack exists.
 * Start well away from the player, never behind collision geometry or in the player's lap. */
export function interceptorOrigin(g: Game): { x: number; y: number } | null {
  if (!hasLatePressure(g) || g.perimeterPressure < 3.25 || g.zombiesLeft < 3) return null;
  const t = tempo(g);
  if (g.runTime - t.lastResponse < 9) return null;
  const speed = Math.hypot(g.pvx, g.pvy);
  if (speed < 100) return null;
  const vx = g.pvx / speed, vy = g.pvy / speed;
  let trailing = 0, near = 0;
  for (const z of g.zombies) {
    if (!z.alive || z.boss || z.spawnT > 0) continue;
    const dx = z.x - g.px, dy = z.y - g.py, d = Math.hypot(dx, dy);
    if (d < 80 || d > 900) continue;
    near++;
    if (dx * vx + dy * vy < -d * 0.27) trailing++;
  }
  t.trailing = near < 5 ? 0 : trailing / near;
  if (trailing < 5 || t.trailing < 0.62) return null;
  const dx = g.aw / 2 - g.px, dy = g.ah / 2 - g.py, d = Math.hypot(dx, dy);
  for (const [ahead, inside] of [[560, 270], [500, 365], [390, 510], [280, 590]]) {
    const x = Math.max(80, Math.min(g.aw - 80, g.px + vx * ahead + dx / d * inside));
    const y = Math.max(80, Math.min(g.ah - 80, g.py + vy * ahead + dy / d * inside));
    if (Math.hypot(x - g.px, y - g.py) < 510 || (x - g.px) * vx + (y - g.py) * vy < 200) continue;
    if ([[-42, -42], [42, -42], [-42, 42], [42, 42], [0, 0]].some(([ox, oy]) => g.hitObstacle(x + ox, y + oy, 26))) continue;
    t.lastResponse = g.runTime;
    return { x, y };
  }
  return null;
}

/** A minority of existing light enemies are given a lead target, rather than a speed/HP cheat. */
export function interceptAngle(g: Game, kind: ZombieKind, lane: number, x: number, y: number, dist: number, sideKey: number): number | undefined {
  if (!hasLatePressure(g) || g.perimeterPressure < 3 || lane < 0 || dist < 175 || !FOLLOWERS.includes(kind)) return;
  const speed = Math.hypot(g.pvx, g.pvy);
  if (speed < 90) return;
  const ahead = Math.min(0.84, dist / (speed + 220));
  const cross = (Math.sin(sideKey) < 0 ? -1 : 1) * Math.min(76, dist * 0.13);
  const lx = Math.max(90, Math.min(g.aw - 90, g.px + g.pvx * ahead - g.pvy / speed * cross));
  const ly = Math.max(90, Math.min(g.ah - 90, g.py + g.pvy * ahead + g.pvx / speed * cross));
  return Math.atan2(ly - y, lx - x);
}

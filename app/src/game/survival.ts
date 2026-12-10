/** Finite, optional on-field work. It never gates wave completion. */
export type FieldKind = "cache" | "relay";
export type FieldState = "active" | "completed" | "failed";
export interface FieldObjective {
  kind: FieldKind;
  state: FieldState;
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  progress: number;
  required: number;
  reward: number;
  label: string;
  contested: boolean;
}

export const LIVE_CROWD_LIMIT = 108;
export const MAX_ACTIVE_CARRIERS = 2;

export function fieldHash(seed: number, wave: number): number {
  let a = Math.imul(seed ^ Math.imul(wave + 11, 0x9e3779b1), 0x85ebca6b);
  a = Math.imul(a ^ (a >>> 16), 0xc2b2ae35);
  return (a ^ (a >>> 13)) >>> 0;
}

export function fieldSchedule(seed: number, wave: number): FieldKind | null {
  if (wave < 2 || wave % 5 === 0) return null;
  if (wave === 2) return "cache";
  if (wave === 3) return "relay";
  const n = fieldHash(seed, wave);
  return n % 4 === 0 ? null : n & 1 ? "cache" : "relay";
}

export function buildFieldObjective(kind: FieldKind, x: number, y: number, wave: number): FieldObjective {
  const duration = kind === "cache" ? 16 : 21;
  return { kind, state: "active", x, y, radius: kind === "cache" ? 38 : 61, duration, remaining: duration,
    progress: 0, required: kind === "cache" ? 1 : 3.8, contested: false,
    reward: kind === "cache" ? 55 + Math.min(115, wave * 6) : 90 + Math.min(155, wave * 8),
    label: kind === "cache" ? "صندوق تدارکات" : "ایستگاه برق" };
}

/**
 * Success is an edge returned exactly once. Crossing or closing a wave cannot
 * award twice. Time still expires while a relay is contested or ignored.
 */
export function stepFieldObjective(
  f: FieldObjective, dt: number, px: number, py: number, contested: boolean,
): FieldState | null {
  if (f.state !== "active" || dt <= 0) return null;
  f.remaining = Math.max(0, f.remaining - dt);
  if (f.remaining <= 0) {
    f.state = "failed";
    f.contested = false;
    return f.state;
  }
  const inReach = (px - f.x) ** 2 + (py - f.y) ** 2 <= f.radius ** 2;
  f.contested = f.kind === "relay" && contested;
  if (inReach) {
    if (f.kind === "cache") f.progress = 1;
    else if (!f.contested) f.progress = Math.min(f.required, f.progress + dt);
  }
  if (f.progress >= f.required) {
    f.contested = false;
    f.state = "completed";
    return f.state;
  }
  return null;
}

type Point = { x: number; y: number };
export function fieldPoint(
  seed: number, wave: number, width: number, height: number, player: Point,
  blocked: (x: number, y: number) => boolean,
): Point | null {
  const h = fieldHash(seed, wave), angle = (h / 0xffffffff) * Math.PI * 2;
  // Search a bounded set beyond the usual combat radius. Reject crowded
  // obstacles and edges rather than dropping an unreachable objective.
  for (const distance of [360, 312, 268, 228]) {
    for (let i = 0; i < 10; i++) {
      const a = angle + i * Math.PI / 5;
      const x = player.x + Math.cos(a) * distance, y = player.y + Math.sin(a) * distance;
      if (x > 92 && x < width - 92 && y > 92 && y < height - 92 && !blocked(x, y)) return { x, y };
    }
  }
  return null;
}

export function reservePerPack(remaining: number, live: number, roll: number, surge: boolean): number {
  const amount = 3 + Math.floor(Math.max(0, Math.min(0.99999, roll)) * 4) + (surge ? 2 : 0);
  return Math.max(0, Math.min(remaining, LIVE_CROWD_LIMIT - live, amount));
}

export function carrierBudget(wave: number): number {
  return Math.min(9, 3 + Math.floor(wave / 3));
}

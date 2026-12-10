/** Finite, optional on-field work. It never gates wave completion. */
export type FieldKind = "cache" | "relay";
export type FieldState = "active" | "completed" | "failed";
export type PowerRouteChoice = "none" | "safe" | "risky";

export interface RelayBranch {
  route: "safe";
  x: number;
  y: number;
  radius: number;
  progress: number;
  required: number;
  reward: number;
  label: string;
  riskFa: string;
  rewardFa: string;
  contested: boolean;
}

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
  riskFa: string;
  rewardFa: string;
  wavePulseSent?: boolean;
  alt?: RelayBranch;
  chosenRoute?: PowerRouteChoice;
  lockedRoute?: "safe" | "risky";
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
  const duration = kind === "cache" ? 16 : 24;
  return {
    kind, state: "active", x, y, radius: kind === "cache" ? 38 : 64, duration, remaining: duration,
    progress: 0, required: kind === "cache" ? 1 : 3.8, contested: false,
    reward: kind === "cache" ? 65 + Math.min(115, wave * 6) : 115 + Math.min(165, wave * 8),
    label: kind === "cache" ? "صندوق تدارکات" : "ایستگاه برق",
    riskFa: kind === "cache" ? "نگهبان سریع" : "جذب محاصره",
    rewardFa: kind === "cache" ? "خشاب پر + سرعت" : "شوک + جم + شلیک×",
    wavePulseSent: false,
    chosenRoute: "none",
  };
}

export function configureRelayBranch(f: FieldObjective, safeX: number, safeY: number): void {
  if (f.kind !== "relay") return;
  f.label = "دوراهی شبکه برق";
  f.riskFa = "جذب شدید • مسیر پرریسک";
  f.rewardFa = "سکه بالا + جم + اضافه‌بار";
  f.alt = {
    route: "safe",
    x: safeX,
    y: safeY,
    radius: 60,
    progress: 0,
    required: 2.5,
    reward: Math.round(f.reward * 0.68),
    label: "مسیر امن (تثبیت‌گر)",
    riskFa: "درگیری سبک",
    rewardFa: "سپر + درمان + خشاب",
    contested: false,
  };
}

/**
 * Success is an edge returned exactly once. Crossing or closing a wave cannot
 * award twice. Time still expires while a relay is contested or ignored.
 */
export function stepFieldObjective(
  f: FieldObjective, dt: number, px: number, py: number, contested: boolean, altContested = false,
): FieldState | null {
  if (f.state !== "active" || dt <= 0) return null;
  f.remaining = Math.max(0, f.remaining - dt);
  if (f.remaining <= 0) {
    f.state = "failed";
    f.contested = false;
    if (f.alt) f.alt.contested = false;
    return f.state;
  }
  const inReach = (px - f.x) ** 2 + (py - f.y) ** 2 <= f.radius ** 2;
  f.contested = f.kind === "relay" && contested;
  if (inReach && f.lockedRoute !== "safe") {
    if (f.kind === "cache") f.progress = 1;
    else if (!f.contested) {
      f.progress = Math.min(f.required, f.progress + dt);
      if (f.alt && f.progress >= 0.6) f.lockedRoute = "risky";
    }
  }
  if (f.progress >= f.required) {
    f.contested = false;
    if (f.alt) f.alt.contested = false;
    f.chosenRoute = "risky";
    f.state = "completed";
    return f.state;
  }
  if (f.alt && f.lockedRoute !== "risky") {
    const inAlt = (px - f.alt.x) ** 2 + (py - f.alt.y) ** 2 <= f.alt.radius ** 2;
    f.alt.contested = altContested;
    if (inAlt && !f.alt.contested) {
      f.alt.progress = Math.min(f.alt.required, f.alt.progress + dt);
      if (f.alt.progress >= 0.6) f.lockedRoute = "safe";
    }
    if (f.alt.progress >= f.alt.required) {
      f.contested = false;
      f.alt.contested = false;
      f.chosenRoute = "safe";
      f.state = "completed";
      return f.state;
    }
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

export function findAltRelayPoint(
  seed: number, wave: number, width: number, height: number, risky: Point, player: Point,
  blocked: (x: number, y: number) => boolean,
): Point | null {
  const baseA = Math.atan2(player.y - risky.y, player.x - risky.x) + ((fieldHash(seed, wave + 7) & 1) ? 0.85 : -0.85);
  for (const dist of [320, 270, 380, 230]) {
    for (let i = 0; i < 12; i++) {
      const a = baseA + i * (Math.PI / 6);
      const x = player.x + Math.cos(a) * dist;
      const y = player.y + Math.sin(a) * dist;
      if (x > 92 && x < width - 92 && y > 92 && y < height - 92 &&
          Math.hypot(x - risky.x, y - risky.y) >= 240 && !blocked(x, y)) {
        return { x, y };
      }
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

export interface RushOffer {
  state: "active" | "claimed" | "expired";
  x: number;
  y: number;
  radius: number;
  remaining: number;
  duration: number;
  bonusCoins: number;
  bonusXp: number;
  spawnPack: number;
  label: string;
}

export function buildRushOffer(x: number, y: number, wave: number): RushOffer {
  const duration = 16;
  return {
    state: "active",
    x,
    y,
    radius: 54,
    remaining: duration,
    duration,
    bonusCoins: 45 + Math.min(90, wave * 6),
    bonusXp: 16,
    spawnPack: Math.min(8, 4 + Math.floor(wave / 2)),
    label: "رویداد هجوم",
  };
}

/**
 * Optional Rush beacon: triggers strictly once when entered while active,
 * or expires peacefully without ever gating wave progression.
 */
export function stepRushOffer(r: RushOffer, dt: number, px: number, py: number): "claimed" | "expired" | null {
  if (r.state !== "active" || dt <= 0) return null;
  r.remaining = Math.max(0, r.remaining - dt);
  if (r.remaining <= 0) {
    r.state = "expired";
    return "expired";
  }
  if ((px - r.x) ** 2 + (py - r.y) ** 2 <= r.radius ** 2) {
    r.state = "claimed";
    return "claimed";
  }
  return null;
}


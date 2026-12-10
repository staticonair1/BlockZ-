import type { BossAttack } from "./data";

export type BossPose = "idle" | "twitch" | "coil" | "strike" | "recovery" | "phase";

export interface BossRhythm {
  variant: 0 | 1;
  side: -1 | 1;
  feint: boolean;
  twitch: number;
  commit: number;
  punish: number;
}

export function bossRhythm(attack: BossAttack, seed: number, attackIndex: number, enraged: boolean): BossRhythm {
  // Choice for each attack is reproducible and no longer changes after a tell starts.
  let x = Math.imul(seed ^ Math.imul(attackIndex + 1, 0x9e3779b9), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 16), 0xc2b2ae35);
  x = (x ^ (x >>> 13)) >>> 0;
  const variant = ((x >>> 2) & 1) as 0 | 1;
  const side = x & 1 ? -1 : 1;
  const feint = attackIndex % 3 === 0 || (enraged && (attack === "burst" ? attackIndex % 2 === 0 : x % 4 === 1));
  const commit = { burst: 0.73, charge: 0.77, venom: 0.76, beam: 0.91, necro: 0.78 }[attack];
  const punish = attack === "burst" && enraged
    ? 1.28
    : { burst: 1.05, charge: 1.20, venom: 1.04, beam: 1.30, necro: 1.02 }[attack];
  return { variant, side, feint, twitch: 0.22 + ((x >>> 5) & 3) * 0.045, commit, punish };
}

export function angularGap(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

/** Holes remain opposite one another; the densification never closes either lane. */
export function brokenRing(gap: number, enraged: boolean): number[] {
  const count = enraged ? 17 : 13;
  return Array.from({ length: count }, (_, i) => gap + i * (2 * Math.PI / count))
    .filter(a => angularGap(a, gap) >= 0.43 && angularGap(a, gap + Math.PI) >= 0.42);
}

/** Phase-2 staggered second beat that rotates projectiles while keeping both safe corridors open. */
export function staggeredRing(gap: number, phaseOffset: number): number[] {
  const count = 17;
  return Array.from({ length: count }, (_, i) => gap + phaseOffset + i * (2 * Math.PI / count))
    .filter(a => angularGap(a, gap) >= 0.43 && angularGap(a, gap + Math.PI) >= 0.42);
}

/** Off-axis volleys surprise without ever targeting both open lanes at once. */
export function crookedFan(a: number, side: -1 | 1): number[] {
  return [-0.46, -0.31, -0.13, 0.08, 0.40].map(offset => a + side * offset);
}

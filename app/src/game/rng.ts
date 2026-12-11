/**
 * rng.ts — Deterministic 32-bit PRNG utilities so wave spawns, loot, perks,
 * shop offers, mystery crates, and pacts stay reproducible per runSeed & wave
 * and never change across browser reloads/checkpoints.
 */

export function hashInts(...nums: number[]): number {
  let h = 0x9e3779b9;
  for (let i = 0; i < nums.length; i++) {
    let x = nums[i] | 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    h ^= x ^ (h << 5) ^ (h >>> 2);
    h = Math.imul(h, 0x27d4eb2d);
  }
  return (h ^ (h >>> 15)) >>> 0 || 1;
}

export function stepRng(state: number): { value: number; next: number } {
  let s = (state >>> 0) || 0x6d2b79f5;
  s = (s + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, next: s };
}

export class SeededRng {
  state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x6d2b79f5;
  }

  seed(...parts: number[]): void {
    this.state = hashInts(...parts);
  }

  next(): number {
    const r = stepRng(this.state);
    this.state = r.next;
    return r.value;
  }

  int(maxExclusive: number): number {
    if (maxExclusive <= 1) return 0;
    return Math.floor(this.next() * maxExclusive);
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }
}

export function makePool<T extends { alive: boolean }>(n: number, factory: () => T): T[] {
  const arr: T[] = [];
  for (let i = 0; i < n; i++) arr.push(factory());
  return arr;
}
export function obtain<T extends { alive: boolean }>(pool: T[]): T | null {
  for (const it of pool) if (!it.alive) { it.alive = true; return it; }
  return null;
}
export function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function rr(a: number, b: number): number { return a + Math.random() * (b - a); }

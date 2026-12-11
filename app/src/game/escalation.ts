/** Difficulty grows via attack tempo, role mix and routing, not endless enemy health. */
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function wavePressure(wave: number, previousPace: number, buildPower: number) {
  const age = Math.max(0, wave - 12);
  const maturity = 1 - Math.exp(-age / 21);
  const mastery = clamp(previousPace, 0, 1) * 0.58 + clamp(buildPower, 0, 1) * 0.42;
  const intensity = Math.min(0.99, maturity * (0.62 + 0.37 * mastery));
  const reserveFloor = Math.max(0, wave - 20) * 1.6;
  return {
    intensity,
    reserves: Math.round(88 * intensity + reserveFloor),
    interval: 1 - 0.35 * intensity,
    specialistWeight: 1 + 1.85 * intensity,
    enemyDamage: 1 + 0.58 * intensity,
    bossTempo: 1 - 0.42 * intensity,
    bossRecovery: 1 - 0.28 * intensity,
    eliteHp: 3.2 - 1.35 * maturity,
  };
}

export function updateMastery(current: number, kills: number, seconds: number, hpRatio: number): number {
  const pace = clamp((kills / Math.max(10, seconds) - 0.9) / 2.4, 0, 1);
  const hpFactor = clamp(hpRatio, 0, 1);
  const hpRelief = hpFactor < 0.42 ? 0.22 + hpFactor * 0.45 : 0.38 + 0.62 * hpFactor;
  const evidence = pace * hpRelief;
  return clamp(current * 0.55 + evidence * 0.45, 0, 1);
}

export const ORBITAL_KILLS = 34;
export const ORBITAL_MIN_WAVE = 8;

type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };

/** First time a finite segment intersects a box; undefined if it never does. */
export function rectEntry(a: Point, b: Point, o: Rect, pad = 0): number | undefined {
  let lo = 0, hi = 1;
  for (const [p, d, min, max] of [
    [a.x, b.x - a.x, o.x - pad, o.x + o.w + pad],
    [a.y, b.y - a.y, o.y - pad, o.y + o.h + pad],
  ]) {
    if (Math.abs(d) < 1e-8) { if (p < min || p > max) return undefined; continue; }
    const l = (min - p) / d, h = (max - p) / d;
    lo = Math.max(lo, Math.min(l, h));
    hi = Math.min(hi, Math.max(l, h));
    if (lo > hi) return undefined;
  }
  return lo;
}

export function circleEntry(ax: number, ay: number, bx: number, by: number, x: number, y: number, r: number): number | undefined {
  const dx = bx - ax, dy = by - ay, rx = ax - x, ry = ay - y;
  const c = rx * rx + ry * ry - r * r;
  if (c <= 0) return 0;
  const length2 = dx * dx + dy * dy;
  if (length2 <= 1e-8) return undefined;
  const dot = rx * dx + ry * dy;
  const disc = dot * dot - length2 * c;
  if (disc < 0) return undefined;
  const t = (-dot - Math.sqrt(disc)) / length2;
  return t >= 0 && t <= 1 ? t : undefined;
}

/** Boss-only visibility graph, recomputed at a low rate. Static corner nodes
 * preserve a route around multiple blockers instead of oscillating sideways. */
export function bossPath(start: Point, goal: Point, obstacles: Rect[], pad: number, width: number, height: number): Point[] {
  const valid = (p: Point) => p.x >= pad && p.x <= width - pad && p.y >= pad && p.y <= height - pad &&
    !obstacles.some(o => rectEntry(p, p, o, pad) !== undefined);
  const clear = (a: Point, b: Point, escape: boolean) => !obstacles.some(o => {
    const t = rectEntry(a, b, o, pad);
    // If knocked into the safety margin, allow an edge out of it but not into a new obstacle.
    return t !== undefined && !(escape && t === 0 && rectEntry(b, b, o, pad) === undefined &&
      rectEntry(a, b, o) === undefined);
  });
  const offset = pad + 5;
  const corners = obstacles.flatMap(o => [
    { x: o.x - offset, y: o.y - offset }, { x: o.x + o.w + offset, y: o.y - offset },
    { x: o.x - offset, y: o.y + o.h + offset }, { x: o.x + o.w + offset, y: o.y + o.h + offset },
  ]).filter(valid);
  const target = { x: clamp(goal.x, pad, width - pad), y: clamp(goal.y, pad, height - pad) };
  // A player can stand closer to cover than a boss; target its nearest exits instead.
  const goalCandidates = [target, ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => {
    const a = i * Math.PI / 4;
    return { x: clamp(target.x + Math.cos(a) * (pad + 18), pad, width - pad),
      y: clamp(target.y + Math.sin(a) * (pad + 18), pad, height - pad) };
  })];
  const end = goalCandidates.find(valid);
  if (!end) return [];
  if (clear(start, end, false)) return [end];
  const nodes = [start, end, ...corners];
  const costs = nodes.map(() => Infinity), prev = nodes.map(() => -1), done = nodes.map(() => false);
  costs[0] = 0;
  for (let step = 0; step < nodes.length; step++) {
    let i = -1;
    for (let k = 0; k < nodes.length; k++) if (!done[k] && (i < 0 || costs[k] < costs[i])) i = k;
    if (i < 0 || !Number.isFinite(costs[i])) break;
    if (i === 1) {
      const path: Point[] = [];
      for (let k = i; k > 0; k = prev[k]) path.unshift(nodes[k]);
      return path;
    }
    done[i] = true;
    for (let j = 1; j < nodes.length; j++) {
      if (done[j] || !clear(nodes[i], nodes[j], i === 0)) continue;
      const d = costs[i] + Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      if (d < costs[j]) { costs[j] = d; prev[j] = i; }
    }
  }
  return [];
}

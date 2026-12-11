/**
 * world.ts — procedural map generation (obstacles, terrain hazards, decor), the
 * pre-rendered static layer (floor + decor + obstacles + walls) and the persistent decal layer.
 * Drawing the static layer once per stage is the biggest mobile performance win.
 */

import type { MapDef, ObsKind, TerrainKind } from "./data";
import { block } from "./sprites";
import { makeCanvas } from "./canvasUtil";

export interface Obstacle { x: number; y: number; w: number; h: number; kind: ObsKind; v: number }
export interface Terrain { x: number; y: number; w: number; h: number; kind: TerrainKind; phase: number }
export interface DecorBlock { x: number; y: number; s: number; c: string; k: number }

export function makeRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return (s >>> 0) / 4294967296;
  };
}

export interface WorldLayout {
  obstacles: Obstacle[];
  terrain: Terrain[];
  decor: DecorBlock[];
}

function overlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, m: number): boolean {
  return a.x < b.x + b.w + m && a.x + a.w + m > b.x && a.y < b.y + b.h + m && a.y + a.h + m > b.y;
}

export function generateLayout(map: MapDef, seed: number): WorldLayout {
  const rnd = makeRng(seed);
  const R = (a: number, b: number) => a + rnd() * (b - a);
  const RI = (a: number, b: number) => Math.floor(R(a, b + 1));
  const { aw, ah } = map;
  const cx = aw / 2, cy = ah / 2;
  const safe = { x: cx - 330, y: cy - 260, w: 660, h: 520 };
  const obstacles: Obstacle[] = [];
  const n = RI(map.obsCount[0], map.obsCount[1]);
  for (let tries = 0; tries < 700 && obstacles.length < n; tries++) {
    const w = R(map.obsSize[0], map.obsSize[1]);
    const h = R(map.obsSize[2], map.obsSize[3]);
    const o: Obstacle = { x: R(130, aw - 130 - w), y: R(130, ah - 130 - h), w, h, kind: map.obstacleKind, v: rnd() };
    if (overlap(o, safe, 0)) continue;
    if (obstacles.some((p) => overlap(o, p, 110))) continue;
    obstacles.push(o);
  }
  const terrain: Terrain[] = [];
  for (const spec of map.terrain) {
    const cnt = RI(spec.count[0], spec.count[1]);
    for (let tries = 0, made = 0; tries < 300 && made < cnt; tries++) {
      const w = R(spec.size[0], spec.size[1]);
      const h = spec.kind === "electric" || spec.kind === "spikes" ? w * R(0.7, 1) : R(spec.size[0], spec.size[1]) * 0.85;
      const t: Terrain = { x: R(100, aw - 100 - w), y: R(100, ah - 100 - h), w, h, kind: spec.kind, phase: rnd() * 3 };
      if (overlap(t, { x: cx - 220, y: cy - 190, w: 440, h: 380 }, 0)) continue;
      if (obstacles.some((p) => overlap(t, p, 12))) continue;
      if (terrain.some((p) => overlap(t, p, 30))) continue;
      terrain.push(t);
      made++;
    }
  }
  const decor: DecorBlock[] = [];
  for (let i = 0; i < 190; i++) {
    decor.push({
      x: rnd() * aw, y: rnd() * ah, s: 8 + rnd() * 24,
      c: map.decoColors[Math.floor(rnd() * map.decoColors.length)],
      k: rnd() < 0.16 ? 1 : 0,
    });
  }
  return { obstacles, terrain, decor };
}

// ================================================================ static layer

function shade(hex: string, amt: number): string {
  if (hex[0] !== "#") return hex;
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

export function buildStaticLayer(map: MapDef, layout: WorldLayout, scale: number, seed: number): HTMLCanvasElement {
  const cvs = makeCanvas(map.aw * scale, map.ah * scale);
  const ctx = cvs.getContext("2d")!;
  ctx.scale(scale, scale);
  const rnd = makeRng(seed ^ 0x9e3779b9);
  const { aw, ah } = map;

  // base
  ctx.fillStyle = map.floor;
  ctx.fillRect(0, 0, aw, ah);

  // patterned floor
  switch (map.pattern) {
    case "tiles":
    case "lab": {
      for (let y = 0; y < ah; y += 100) for (let x = 0; x < aw; x += 100) {
        if (((x / 100) + (y / 100)) % 2 === 0) { ctx.fillStyle = map.floor2; ctx.fillRect(x, y, 100, 100); }
      }
      if (map.pattern === "lab") {
        ctx.fillStyle = "rgba(255,210,77,0.07)";
        for (let i = 0; i < 18; i++) {
          const x = Math.floor(rnd() * (aw / 100)) * 100, y = Math.floor(rnd() * (ah / 100)) * 100;
          for (let k = 0; k < 6; k++) ctx.fillRect(x + k * 18, y + 92, 10, 5);
        }
      }
      break;
    }
    case "grass": {
      ctx.fillStyle = map.floor2;
      for (let i = 0; i < 40; i++) { ctx.beginPath(); ctx.ellipse(rnd() * aw, rnd() * ah, 80 + rnd() * 140, 40 + rnd() * 80, rnd() * 3, 0, 7); ctx.fill(); }
      ctx.strokeStyle = "rgba(110,231,160,0.10)"; ctx.lineWidth = 2;
      for (let i = 0; i < 900; i++) { const x = rnd() * aw, y = rnd() * ah; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 4, y - 6 - rnd() * 8); ctx.stroke(); }
      break;
    }
    case "sand": {
      ctx.strokeStyle = "rgba(255,200,120,0.07)"; ctx.lineWidth = 2;
      for (let i = 0; i < 70; i++) { const x = rnd() * aw, y = rnd() * ah; ctx.beginPath(); ctx.arc(x, y, 60 + rnd() * 120, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
      ctx.fillStyle = "rgba(255,230,170,0.06)";
      for (let i = 0; i < 300; i++) ctx.fillRect(rnd() * aw, rnd() * ah, 3, 2);
      break;
    }
    case "snow": {
      ctx.fillStyle = map.floor2;
      for (let i = 0; i < 50; i++) { ctx.beginPath(); ctx.ellipse(rnd() * aw, rnd() * ah, 90 + rnd() * 160, 30 + rnd() * 60, rnd() * 3, 0, 7); ctx.fill(); }
      ctx.fillStyle = "rgba(230,248,255,0.10)";
      for (let i = 0; i < 500; i++) ctx.fillRect(rnd() * aw, rnd() * ah, 3, 3);
      break;
    }
    case "rock": {
      ctx.strokeStyle = "rgba(255,110,50,0.22)"; ctx.lineWidth = 2.5;
      for (let i = 0; i < 40; i++) {
        let x = rnd() * aw, y = rnd() * ah; ctx.beginPath(); ctx.moveTo(x, y);
        for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 80; y += (rnd() - 0.3) * 60; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      ctx.fillStyle = map.floor2;
      for (let i = 0; i < 30; i++) ctx.fillRect(rnd() * aw, rnd() * ah, 60 + rnd() * 90, 30 + rnd() * 50);
      break;
    }
    case "mud": {
      ctx.fillStyle = map.floor2;
      for (let i = 0; i < 40; i++) { ctx.beginPath(); ctx.ellipse(rnd() * aw, rnd() * ah, 70 + rnd() * 140, 30 + rnd() * 70, rnd() * 3, 0, 7); ctx.fill(); }
      ctx.fillStyle = "rgba(120,200,80,0.06)";
      for (let i = 0; i < 60; i++) { ctx.beginPath(); ctx.ellipse(rnd() * aw, rnd() * ah, 20 + rnd() * 40, 8 + rnd() * 16, 0, 0, 7); ctx.fill(); }
      break;
    }
    case "grave": {
      ctx.fillStyle = map.floor2;
      for (let i = 0; i < 45; i++) { ctx.beginPath(); ctx.ellipse(rnd() * aw, rnd() * ah, 60 + rnd() * 120, 30 + rnd() * 60, rnd() * 3, 0, 7); ctx.fill(); }
      ctx.strokeStyle = "rgba(170,170,255,0.08)"; ctx.lineWidth = 2;
      for (let i = 0; i < 28; i++) { const x = rnd() * aw, y = rnd() * ah; ctx.beginPath(); ctx.moveTo(x, y - 12); ctx.lineTo(x, y + 12); ctx.moveTo(x - 8, y - 4); ctx.lineTo(x + 8, y - 4); ctx.stroke(); }
      break;
    }
  }

  // grid
  ctx.strokeStyle = map.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= aw; x += 100) { ctx.moveTo(x, 0); ctx.lineTo(x, ah); }
  for (let y = 0; y <= ah; y += 100) { ctx.moveTo(0, y); ctx.lineTo(aw, y); }
  ctx.stroke();

  // decor blocks
  for (const b of layout.decor) {
    ctx.fillStyle = b.c;
    if (b.k) {
      ctx.fillRect(b.x, b.y, b.s * 0.7, b.s * 1.8);
      ctx.fillStyle = "rgba(255,255,255,0.05)"; ctx.fillRect(b.x, b.y, b.s * 0.7, b.s * 0.3);
      ctx.fillStyle = "rgba(0,0,0,0.25)"; ctx.fillRect(b.x, b.y + b.s * 1.5, b.s * 0.7, b.s * 0.3);
    } else {
      ctx.fillRect(b.x, b.y, b.s, b.s * 0.6);
      ctx.fillStyle = "rgba(255,255,255,0.03)"; ctx.fillRect(b.x, b.y, b.s, b.s * 0.14);
    }
  }

  // obstacles
  for (const o of layout.obstacles) drawObstacle(ctx, map, o);

  // walls
  ctx.strokeStyle = map.wall; ctx.lineWidth = 8; ctx.strokeRect(4, 4, aw - 8, ah - 8);
  ctx.strokeStyle = map.wallGlow; ctx.lineWidth = 2; ctx.strokeRect(4, 4, aw - 8, ah - 8);
  return cvs;
}

function drawObstacle(ctx: CanvasRenderingContext2D, map: MapDef, o: Obstacle): void {
  const { x, y, w, h } = o;
  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.fillRect(x + 7, y + 9, w, h);
  switch (o.kind) {
    case "building": {
      block(ctx, x, y, w, h, map.obstacleColor);
      ctx.fillStyle = map.obstacleTop; ctx.fillRect(x, y, w, Math.min(14, h * 0.25));
      const lit = ["#ffd24d", "#7de3ff", "#ff7ad9"][Math.floor(o.v * 3) % 3];
      for (let wx = x + 14; wx < x + w - 14; wx += 26) for (let wy = y + 24; wy < y + h - 14; wy += 24) {
        ctx.fillStyle = ((wx * 7 + wy * 3 + o.v * 100) | 0) % 3 === 0 ? lit : "rgba(10,14,22,0.85)";
        ctx.fillRect(wx, wy, 12, 12);
      }
      break;
    }
    case "tree": {
      const cx = x + w / 2, cy = y + h / 2;
      ctx.fillStyle = "#3a2a1c"; ctx.fillRect(cx - 9, cy - 4, 18, h / 2 + 10);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = shade(map.obstacleColor, -16 + i * 14);
        ctx.beginPath(); ctx.arc(cx + (i - 1) * 12, cy - 12 - i * 8, w * 0.42 - i * 5, 0, 7); ctx.fill();
      }
      ctx.fillStyle = map.obstacleTop; ctx.beginPath(); ctx.arc(cx - 6, cy - 34, w * 0.18, 0, 7); ctx.fill();
      break;
    }
    case "rock": {
      ctx.fillStyle = map.obstacleColor;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.1, y + h); ctx.lineTo(x, y + h * 0.5); ctx.lineTo(x + w * 0.22, y + h * 0.12);
      ctx.lineTo(x + w * 0.6, y); ctx.lineTo(x + w * 0.92, y + h * 0.3); ctx.lineTo(x + w, y + h * 0.85); ctx.lineTo(x + w * 0.8, y + h);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = map.obstacleTop;
      ctx.beginPath(); ctx.moveTo(x + w * 0.22, y + h * 0.12); ctx.lineTo(x + w * 0.6, y); ctx.lineTo(x + w * 0.92, y + h * 0.3); ctx.lineTo(x + w * 0.5, y + h * 0.36); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 2; ctx.stroke();
      break;
    }
    case "tomb": {
      ctx.fillStyle = map.obstacleColor;
      ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y + w / 2); ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); ctx.lineTo(x + w, y + h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = map.obstacleTop; ctx.fillRect(x + w / 2 - 2, y + 12, 4, h * 0.4); ctx.fillRect(x + w / 2 - 10, y + 22, 20, 4);
      ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = 2; ctx.stroke();
      break;
    }
    case "ice": {
      ctx.fillStyle = map.obstacleColor; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = map.obstacleTop;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * 0.5, y - h * 0.2); ctx.lineTo(x + w, y); ctx.lineTo(x + w * 0.5, y + h * 0.3); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.fillRect(x + 8, y + h * 0.35, 6, h * 0.5); ctx.fillRect(x + w * 0.6, y + h * 0.45, 4, h * 0.4);
      ctx.strokeStyle = "rgba(220,245,255,0.55)"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
      break;
    }
    case "machine": {
      block(ctx, x, y, w, h, map.obstacleColor);
      ctx.fillStyle = map.obstacleTop; ctx.fillRect(x, y, w, 12);
      const col = ["#b46bff", "#7de3ff", "#ff7ad9"][Math.floor(o.v * 3) % 3];
      for (let lx = x + 14; lx < x + w - 14; lx += 22) { ctx.fillStyle = col; ctx.fillRect(lx, y + 22, 8, 5); ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fillRect(lx, y + 34, 8, h - 50); }
      ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
      break;
    }
    default: {
      block(ctx, x, y, w, h, map.obstacleColor);
      ctx.fillStyle = map.obstacleTop; ctx.fillRect(x, y, w, Math.min(12, h * 0.25));
      ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h);
    }
  }
}

// ================================================================ decals (blood / scorch / acid)

export interface DecalLayer { cvs: HTMLCanvasElement; ctx: CanvasRenderingContext2D; scale: number }

export function makeDecalLayer(aw: number, ah: number, scale: number): DecalLayer {
  const cvs = makeCanvas(aw * scale, ah * scale);
  const ctx = cvs.getContext("2d")!;
  ctx.scale(scale, scale);
  return { cvs, ctx, scale };
}

export function clearDecals(d: DecalLayer, aw: number, ah: number): void {
  d.ctx.clearRect(0, 0, aw, ah);
}

export function splat(d: DecalLayer, x: number, y: number, color: string, size: number, n = 5): void {
  const c = d.ctx;
  c.fillStyle = color;
  c.globalAlpha = 0.55;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * size;
    c.beginPath();
    c.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, 2 + Math.random() * size * 0.4, 1.5 + Math.random() * size * 0.3, Math.random() * 3, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
}

export function scorch(d: DecalLayer, x: number, y: number, r: number): void {
  const c = d.ctx;
  const g = c.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

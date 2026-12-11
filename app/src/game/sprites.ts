/**
 * sprites.ts — procedural voxel-style sprite painters (canvas 2D, zero asset files).
 * Every figure is built from shaded blocks: 2-tone fill + dark outline edge, the
 * "minimal Minecraft, cleaner" look. NFT-card figures reuse the same painters.
 */

import type { GunModel, BulletShape, ZExtra } from "./data";

let FAST = false;
/** Low-quality mode: skips costly canvas shadow blurs (big win on phones). */
export function setFastSprites(v: boolean): void { FAST = v; }

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

/** Shaded block: main fill, darker bottom strip, lighter top strip. */
export function block(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = shade(color, -34);
  ctx.fillRect(x, y + h - Math.max(2, h * 0.22), w, Math.max(2, h * 0.22));
  ctx.fillStyle = shade(color, 26);
  ctx.fillRect(x, y, w, Math.max(1.5, h * 0.16));
}

/** Soft elliptical ground shadow. */
export function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, alpha = 0.32): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.ellipse(x, y, rx, rx * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface HumanoidColors {
  skin: string;
  skinDark: string;
  suit: string;
  suitDark: string;
  accent: string;
  visor: string;
}

export interface HumanoidOpts {
  colors: HumanoidColors;
  hat: "cap" | "hood" | "helmet" | "band" | "none";
  /** aim direction, radians; arms + gun point this way */
  aim: number;
  walkPhase: number;   // radians, 0 when idle
  moving: boolean;
  hurt: number;        // 0..1 red flash
  scale: number;
  zombie?: boolean;    // hunched, arms forward
  bigArms?: boolean;   // brute/boss
  crawler?: boolean;   // prone, dragging
  glow?: string;       // colored aura (elites/bosses)
  alpha?: number;      // transparency (ghosts)
  gun?: GunModel;      // weapon model held (players)
  gunColor?: string;
  recoil?: number;     // 0..1 kick-back
  charge?: number;     // 0..1 charge glow
  spin?: number;       // minigun barrel spin phase
  reload?: number;     // 0..1 reload progress (>0 = reloading)
  extra?: ZExtra;      // zombie accessory
  tint?: string;       // status colour overlay (slow/burn)
  time?: number;       // animation clock
  altHand?: number;    // akimbo alternate (-1/1)
}

/**
 * Draw a blocky humanoid with feet at local (0,0). Total height ≈ 46 * scale.
 * ctx must already be translated to the feet position.
 */
export function drawHumanoid(ctx: CanvasRenderingContext2D, o: HumanoidOpts): void {
  const s = o.scale;
  const c = o.colors;
  const z = o.zombie ?? false;
  const t = o.walkPhase;

  ctx.save();
  ctx.globalAlpha = o.alpha ?? 1;
  if (o.glow) {
    ctx.shadowColor = o.glow;
    ctx.shadowBlur = FAST ? 0 : (22 * s * 0.5 + 8);
  }
  if (o.hurt > 0) {
    ctx.shadowColor = `rgba(255,60,60,${0.8 * o.hurt})`;
    ctx.shadowBlur = FAST ? 0 : (12);
  }

  if (o.crawler) {
    // prone crawler: low body dragging, head forward
    const wig = o.moving ? Math.sin(t * 1.4) * 2.4 * s : 0;
    ctx.scale(s, s);
    block(ctx, -14, -10 + wig * 0.3, 22, 8, c.suit);
    block(ctx, -12, -6, 18, 5, c.suitDark);
    block(ctx, 6, -13 + wig * 0.4, 12, 9, c.skin);
    ctx.fillStyle = c.visor;
    ctx.fillRect(13, -10 + wig * 0.4, 3, 2.6);
    ctx.fillRect(8.5, -10 + wig * 0.4, 3, 2.6);
    // dragging arms
    block(ctx, 4, -4, 12, 4, c.skinDark);
    block(ctx, -18, -5, 10, 4, c.skinDark);
    ctx.restore();
    return;
  }

  const legSwing = o.moving ? Math.sin(t) * 4 * s : 0;
  const bob = o.moving ? Math.abs(Math.sin(t)) * 1.6 * s : Math.sin(t * 0.3) * 0.6 * s;

  ctx.scale(s, s);

  const hipY = -16 + bob * 0.4;
  const torsoH = z ? 15 : 17;
  const torsoW = o.bigArms ? 24 : 20;
  const torsoY = hipY - torsoH;

  // legs (behind torso)
  const legW = 7;
  block(ctx, -torsoW / 2 + 2, hipY + (z ? 2 : 0) + legSwing * 0.4, legW, 16 - legSwing * 0.4, c.suitDark);
  block(ctx, torsoW / 2 - 2 - legW, hipY + (z ? 2 : 0) - legSwing * 0.4, legW, 16 + legSwing * 0.4, c.suitDark);

  // torso
  block(ctx, -torsoW / 2, torsoY, torsoW, torsoH, c.suit);
  // accent stripe
  ctx.fillStyle = c.accent;
  ctx.fillRect(-torsoW / 2, torsoY + torsoH * 0.42, torsoW, 2.6);

  // head
  const headW = 16;
  const headH = 13;
  const headY = torsoY - headH + 1 + (z ? 2.5 : 0);
  block(ctx, -headW / 2, headY, headW, headH, c.skin);

  // face: eyes (visor band for players, glowing dots for zombies)
  if (z) {
    ctx.fillStyle = c.visor; // eye glow color passed in visor slot for zombies
    const eyeY = headY + 5;
    ctx.fillRect(-5.5, eyeY, 3.4, 3);
    ctx.fillRect(2.1, eyeY, 3.4, 3);
  } else {
    ctx.fillStyle = c.visor;
    ctx.fillRect(-headW / 2 + 2, headY + 4.5, headW - 4, 4);
    ctx.fillStyle = shade(c.skin, 40);
    ctx.fillRect(-headW / 2 + 3, headY + 5.5, 2.4, 2);
    ctx.fillRect(headW / 2 - 5.4, headY + 5.5, 2.4, 2);
  }

  // hats
  if (o.hat === "cap") {
    block(ctx, -headW / 2 - 1, headY - 5, headW + 2, 5.5, c.accent);
    ctx.fillStyle = shade(c.accent, -50);
    ctx.fillRect(1, headY - 2.5, headW / 2 + 4, 2.5); // brim
  } else if (o.hat === "hood") {
    block(ctx, -headW / 2 - 2.5, headY - 3.5, headW + 5, 6, c.suitDark);
    ctx.fillStyle = c.suitDark;
    ctx.fillRect(-headW / 2 - 2.5, headY, 3, 9);
    ctx.fillRect(headW / 2 - 0.5, headY, 3, 9);
  } else if (o.hat === "helmet") {
    block(ctx, -headW / 2 - 1.5, headY - 5.5, headW + 3, 7.5, c.suitDark);
    ctx.fillStyle = c.accent;
    ctx.fillRect(-headW / 2 - 1.5, headY + 0.5, headW + 3, 2);
  } else if (o.hat === "band") {
    ctx.fillStyle = c.accent;
    ctx.fillRect(-headW / 2 - 1, headY - 2, headW + 2, 3.2);
    ctx.fillStyle = shade(c.accent, -40);
    ctx.fillRect(headW / 2 - 1, headY + 1, 3, 5);
  }

  // arms + gun: rotate around shoulder toward aim
  const shoulderY = torsoY + 4;
  const gunLen = z ? 0 : 15;
  ctx.save();
  ctx.translate(0, shoulderY);
  ctx.rotate(o.aim);
  if (z) {
    // both arms forward, reaching
    const armW = o.bigArms ? 8 : 5.5;
    const armL = o.bigArms ? 19 : 14;
    block(ctx, -armW - 1, -3, armW, armL, c.skin);
    block(ctx, 1, -3, armW, armL, c.skinDark);
    if (o.bigArms) {
      block(ctx, -armW - 1, armL - 5, armW, 6, c.skinDark);
      block(ctx, 1, armL - 5, armW, 6, c.skin);
    }
  } else {
    // gun arm (kicks back with recoil, dips while reloading)
    const kick = (o.recoil ?? 0) * 4.5;
    const dip = o.reload && o.reload > 0 ? Math.sin(o.reload * Math.PI) * 0.45 : 0;
    ctx.rotate(dip);
    ctx.translate(-kick, 0);
    block(ctx, 0, -2.5, gunLen, 5, c.skin);
    drawGun(ctx, o.gun ?? "pistol", o.gunColor ?? c.accent, c.accent, gunLen, o);
    // back arm (counter pose)
    block(ctx, -9, -2, 7, 4.5, c.skin);
  }
  ctx.restore();

  if (z && o.extra && o.extra !== "none") drawExtra(ctx, o.extra, c, o, torsoY, headY, headW, torsoW);
  if (o.tint) { ctx.globalAlpha = 0.28; ctx.fillStyle = o.tint; ctx.fillRect(-torsoW / 2, headY, torsoW, hipY + 16 - headY); }

  ctx.restore();
}

/** Muzzle flash star at (x,y). */
export function drawMuzzle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-r, -r * 0.22, r * 2, r * 0.44);
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-r * 0.3, -r * 0.3, r * 0.6, r * 0.6);
  ctx.restore();
}

/** Rotating voxel coin / gem pickup. */
export function drawCoin(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  const w = Math.abs(Math.cos(phase)) * 6 + 2;
  ctx.save();
  ctx.translate(x, y + Math.sin(phase * 1.7) * 2);
  ctx.fillStyle = "#ffd24d";
  ctx.fillRect(-w, -7, w * 2, 14);
  ctx.fillStyle = "#ffaa1f";
  ctx.fillRect(-w, 2, w * 2, 5);
  ctx.fillStyle = "#fff3c4";
  ctx.fillRect(-w * 0.4, -5, w * 0.8, 4);
  ctx.restore();
}

export function drawGem(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(phase * 2) * 2.5);
  ctx.rotate(Math.sin(phase) * 0.2);
  const g = 9;
  ctx.fillStyle = "#c084ff";
  ctx.beginPath();
  ctx.moveTo(0, -g);
  ctx.lineTo(g * 0.8, 0);
  ctx.lineTo(0, g);
  ctx.lineTo(-g * 0.8, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e9d5ff";
  ctx.beginPath();
  ctx.moveTo(0, -g);
  ctx.lineTo(g * 0.35, -g * 0.25);
  ctx.lineTo(-g * 0.35, -g * 0.25);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawMedkit(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(phase * 2) * 2);
  block(ctx, -8, -6, 16, 12, "#e8eef4");
  ctx.fillStyle = "#e5484d";
  ctx.fillRect(-2, -4, 4, 8);
  ctx.fillRect(-5, -1.5, 10, 3);
  ctx.restore();
}

export function drawCrate(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(phase * 1.6) * 2);
  block(ctx, -9, -8, 18, 16, "#8a5a2e");
  ctx.fillStyle = "#5e3c1c";
  ctx.fillRect(-9, -1.5, 18, 3);
  ctx.fillRect(-1.5, -8, 3, 16);
  ctx.strokeStyle = "#ffb02e";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-9, -8, 18, 16);
  ctx.restore();
}

/** XP orb — small pulsing cube. */
export function drawXpOrb(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  const s = 4.5 + Math.sin(phase * 2.4) * 1.1;
  ctx.save();
  ctx.translate(x, y + Math.sin(phase * 1.9) * 2.4);
  ctx.shadowColor = "#7de3ff";
  ctx.shadowBlur = FAST ? 0 : (8);
  ctx.fillStyle = "#7de3ff";
  ctx.fillRect(-s, -s, s * 2, s * 2);
  ctx.fillStyle = "#e0f9ff";
  ctx.fillRect(-s * 0.4, -s * 0.4, s * 0.8, s * 0.8);
  ctx.restore();
}

/** Nuke pickup — glowing warhead. */
export function drawNuke(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(phase * 1.7) * 2.6);
  ctx.rotate(Math.sin(phase * 0.9) * 0.15);
  ctx.shadowColor = "#ff2e2e";
  ctx.shadowBlur = FAST ? 0 : (14);
  block(ctx, -4.5, -11, 9, 16, "#d8dee6");
  ctx.fillStyle = "#ff2e2e";
  ctx.fillRect(-4.5, -3, 9, 5);
  ctx.beginPath();
  ctx.moveTo(-4.5, -11); ctx.lineTo(0, -17); ctx.lineTo(4.5, -11);
  ctx.closePath();
  ctx.fillStyle = "#ff2e2e";
  ctx.fill();
  ctx.fillStyle = "#3a4656";
  ctx.fillRect(-6, 5, 3, 6);
  ctx.fillRect(3, 5, 3, 6);
  ctx.restore();
}

/** Vacuum pickup — magnet horseshoe. */
export function drawVacuum(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(phase * 1.8) * 2.4);
  ctx.shadowColor = "#ffd24d";
  ctx.shadowBlur = FAST ? 0 : (12);
  ctx.strokeStyle = "#ff6b6b";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, -1, 8, Math.PI * 0.15, Math.PI * 0.85, true);
  ctx.stroke();
  ctx.strokeStyle = "#e8eef4";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, -1, 8, Math.PI * 1.05, Math.PI * 1.95, true);
  ctx.stroke();
  ctx.restore();
}

/** Coin doubler pickup — two stacked coins. */
export function drawDoubler(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(phase * 2) * 2.2);
  ctx.shadowColor = "#ffd24d";
  ctx.shadowBlur = FAST ? 0 : (10);
  ctx.fillStyle = "#ffaa1f";
  ctx.beginPath(); ctx.ellipse(2, 2, 8, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffd24d";
  ctx.beginPath(); ctx.ellipse(-2, -3, 8, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff3c4";
  ctx.beginPath(); ctx.ellipse(-2, -3, 3.4, 3.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Tracer bullet: short glowing capsule. */
export function drawBullet(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, color: string, len: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = color;
  ctx.fillRect(-len, -2.2, len, 4.4);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-len * 0.45, -1.4, len * 0.5, 2.8);
  ctx.restore();
}

/** Grenade projectile (lobbed): small dark sphere with blinking light. */
export function drawGrenade(ctx: CanvasRenderingContext2D, x: number, y: number, t: number): void {
  const lift = Math.sin(Math.min(1, t) * Math.PI) * 26;
  ctx.save();
  ctx.translate(x, y - lift);
  shadow(ctx, 0, lift, 7, 0.22);
  ctx.fillStyle = "#2e3a34";
  ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = Math.sin(t * 30) > 0 ? "#ff4040" : "#7a1e1e";
  ctx.fillRect(-1.6, -8.5, 3.2, 3.2);
  ctx.restore();
}

/** Beam / lightning visual segment (screen-space, fading). */
export function drawBeamFx(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, life: number, maxLife: number, color: string, width: number): void {
  const a = Math.max(0, life / maxLife);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.shadowColor = color;
  ctx.shadowBlur = FAST ? 0 : (14);
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  const segs = 7;
  for (let i = 1; i < segs; i++) {
    const f = i / segs;
    const nx = x1 + (x2 - x1) * f;
    const ny = y1 + (y2 - y1) * f;
    const off = (i === segs - 1) ? 0 : (Math.sin(i * 12.9898 + life * 60) * 9);
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    ctx.lineTo(nx + (-dy / len) * off, ny + (dx / len) * off);
  }
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.globalAlpha = a * 0.9;
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(1, width * 0.35);
  ctx.stroke();
  ctx.restore();
}


// ================================================================ guns (held models)

function drawGun(ctx: CanvasRenderingContext2D, m: GunModel, col: string, accent: string, len: number, o: HumanoidOpts): void {
  const g = len - 2;
  const dark = "#2c3540", darker = "#171d24";
  const R = (x: number, y: number, w: number, h: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  switch (m) {
    case "pistol":
      block(ctx, g - 6, -4, 10, 5.5, dark); R(g + 1, -3, 4, 2.2, accent); R(g + 4, -2.6, 4.5, 2, darker); break;
    case "revolver":
      block(ctx, g - 6, -4, 11, 5, dark); ctx.fillStyle = "#6b7684"; ctx.beginPath(); ctx.arc(g - 1, -1.5, 3.4, 0, 7); ctx.fill();
      R(g + 4, -3, 9, 2.4, darker); R(g - 6, 0.5, 4, 4, shade(dark, 20)); break;
    case "akimbo": {
      block(ctx, g - 6, -7, 9, 4, dark); R(g + 3, -6.4, 5, 2, darker);
      block(ctx, g - 6, 1.5, 9, 4, dark); R(g + 3, 2.1, 5, 2, darker);
      R(g, -6.2, 3, 1.6, accent); R(g, 2.3, 3, 1.6, accent); break;
    }
    case "shotgun":
      block(ctx, g - 8, -4.2, 22, 5, dark); R(g + 2, -3.4, 8, 3.2, shade(dark, 30)); R(g + 12, -3.6, 4, 2.6, darker); R(g - 12, -3.4, 5, 4.4, "#6a4a2c"); break;
    case "smg":
      block(ctx, g - 6, -4, 14, 5, dark); R(g - 2, 0.5, 4, 7, darker); R(g + 8, -3, 5, 2, darker); R(g - 9, -3.2, 4, 3, shade(dark, 18)); R(g + 1, -3.2, 3, 1.6, accent); break;
    case "rifle":
      block(ctx, g - 8, -4, 22, 5, dark); R(g - 2, 0.5, 4, 6, darker); R(g + 12, -3.2, 6, 2, darker); R(g - 12, -3.4, 5, 4.4, shade(dark, 14)); R(g + 4, -5.4, 6, 1.6, accent); break;
    case "sniper":
      block(ctx, g - 10, -3.6, 32, 4.4, dark); R(g + 20, -3, 8, 2.2, darker); R(g + 2, -6.6, 9, 3, "#222a33"); R(g + 10, -6.2, 2, 2.2, "#7de3ff"); R(g - 14, -3.4, 6, 4, "#3a2f24");
      ctx.globalAlpha = 0.25 + (o.charge ?? 0) * 0.5; R(g + 28, -2.4, 220, 1.2, "#ff3d3d"); ctx.globalAlpha = 1; break;
    case "rail": {
      block(ctx, g - 6, -4, 24, 5, dark);
      const ch = o.charge ?? 0;
      for (let i = 0; i < 3; i++) R(g + i * 6, -5.6, 3, 8, ch > i / 3 ? "#e3c8ff" : "#7a4dcc");
      R(g + 18, -3, 6, 2.2, darker); break;
    }
    case "plasma":
      block(ctx, g - 6, -4.4, 12, 6, dark); ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = FAST ? 0 : (6); ctx.beginPath(); ctx.arc(g + 9, -1.4, 4 + (o.charge ?? 0) * 2, 0, 7); ctx.fill(); ctx.shadowBlur = 0; break;
    case "flame":
      block(ctx, g - 6, -4, 14, 5, dark); R(g + 8, -3.2, 8, 3, "#8a3a14"); ctx.fillStyle = "#c84a1c"; ctx.beginPath(); ctx.arc(g - 8, -1, 5, 0, 7); ctx.fill();
      R(g + 15, -2.6, 2.5, 2, ((o.time ?? 0) * 10 | 0) % 2 ? "#ffd24d" : "#ff7a3d"); break;
    case "mini": {
      block(ctx, g - 6, -4.6, 8, 7, dark);
      const sp = o.spin ?? 0;
      for (let i = 0; i < 3; i++) { const yy = -3.6 + 2.6 * Math.sin(sp + i * 2.094); R(g + 2, yy, 16, 1.8, shade("#6b7684", i * 12)); }
      R(g + 17, -4.6, 2, 7, "#444f5a"); R(g - 8, -3, 3, 5, "#8a6a2c"); break;
    }
    case "xbow":
      R(g - 4, -2.5, 16, 4, "#5a3f24"); R(g + 8, -9, 2.4, 16, dark); R(g + 6, -8, 2, 1.4, "#cfd8e0"); R(g + 6, 5, 2, 1.4, "#cfd8e0"); R(g + 10, -3, 8, 1.2, col); break;
    case "launcher":
      block(ctx, g - 8, -5.4, 24, 8, "#4a3030"); R(g + 14, -5.8, 4, 9, "#2a1818"); R(g - 2, -7, 6, 2, accent); break;
    case "tesla": {
      block(ctx, g - 6, -4, 12, 5, dark);
      R(g + 6, -2.4, 6, 1.4, "#9fe9ff");
      ctx.strokeStyle = "#7de3ff"; ctx.lineWidth = 1.2; ctx.beginPath();
      const tt = (o.time ?? 0) * 30;
      ctx.moveTo(g + 12, -1.7); ctx.lineTo(g + 15, -4 + Math.sin(tt) * 2); ctx.lineTo(g + 17, 0 + Math.cos(tt) * 2); ctx.lineTo(g + 20, -2); ctx.stroke(); break;
    }
    case "laser":
      block(ctx, g - 6, -4, 16, 5, "#3a1f36"); ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = FAST ? 0 : (6);
      ctx.beginPath(); ctx.moveTo(g + 10, -5); ctx.lineTo(g + 18, -1.8); ctx.lineTo(g + 10, 1.4); ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0; break;
    case "sawl":
      block(ctx, g - 6, -4, 12, 5, dark);
      ctx.save(); ctx.translate(g + 10, -1.5); ctx.rotate((o.time ?? 0) * 12); ctx.fillStyle = "#d8e0ea";
      for (let i = 0; i < 6; i++) { ctx.rotate(Math.PI / 3); ctx.fillRect(-1, -6, 2, 12); } ctx.beginPath(); ctx.arc(0, 0, 3.4, 0, 7); ctx.fill(); ctx.restore(); break;
    case "cryo":
      block(ctx, g - 6, -4, 14, 5, "#2f5f78"); R(g + 8, -3, 7, 2.6, "#9fe9ff"); ctx.fillStyle = "#6fd8ff"; ctx.beginPath(); ctx.arc(g - 3, 3.6, 3.2, 0, 7); ctx.fill(); break;
    case "toxin":
      block(ctx, g - 6, -4, 12, 5, "#2f4a1e"); ctx.fillStyle = "#b6ff4d"; ctx.beginPath(); ctx.arc(g - 2, 3.8, 3.8, 0, 7); ctx.fill(); R(g + 6, -3, 8, 2.6, darker); break;
    case "void":
      block(ctx, g - 6, -4, 10, 5, "#1a1030"); ctx.strokeStyle = col; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(g + 9, -1.5, 5.4, 0, 7); ctx.stroke();
      ctx.fillStyle = "#0a0414"; ctx.beginPath(); ctx.arc(g + 9, -1.5, 3 + (o.charge ?? 0) * 2, 0, 7); ctx.fill(); break;
    case "mine":
      block(ctx, g - 6, -5, 18, 7, "#5a3a14"); R(g + 10, -4.4, 5, 6, "#2a1a08"); R(g - 2, -6.6, 4, 2, accent); break;
  }
}

// ================================================================ zombie accessories

function drawExtra(ctx: CanvasRenderingContext2D, ex: ZExtra, c: HumanoidColors, o: HumanoidOpts, torsoY: number, headY: number, headW: number, torsoW: number): void {
  const t = o.time ?? 0;
  const R = (x: number, y: number, w: number, h: number, col: string) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  switch (ex) {
    case "shield": {
      ctx.save(); ctx.translate(0, torsoY + 6); ctx.rotate(o.aim);
      block(ctx, 12, -13, 5, 26, "#7a8aa0"); R(13, -9, 2, 18, "#aebdd0"); ctx.restore(); break;
    }
    case "horns":
      ctx.fillStyle = "#e8e0c8";
      ctx.beginPath(); ctx.moveTo(-7, headY + 1); ctx.lineTo(-11, headY - 9); ctx.lineTo(-3, headY); ctx.fill();
      ctx.beginPath(); ctx.moveTo(7, headY + 1); ctx.lineTo(11, headY - 9); ctx.lineTo(3, headY); ctx.fill(); break;
    case "tank":
      block(ctx, -torsoW / 2 - 4, torsoY - 1, 7, 9, "#56626e"); block(ctx, torsoW / 2 - 3, torsoY - 1, 7, 9, "#56626e");
      block(ctx, -headW / 2 - 1, headY - 4, headW + 2, 6, "#3a4652"); R(-torsoW / 2 - 6, torsoY + 4, 4, 12, "#cc4a2a"); break;
    case "antenna":
      R(-0.8, headY - 10, 1.6, 10, "#aaa"); ctx.fillStyle = Math.sin(t * 8) > 0 ? "#ff3df0" : "#6a2060"; ctx.beginPath(); ctx.arc(0, headY - 11, 2.6, 0, 7); ctx.fill();
      R(-3, headY + 9, 6, 3, "#1a0a14"); break;
    case "fire":
      for (let i = 0; i < 3; i++) {
        const f = Math.sin(t * 9 + i * 2) * 2;
        ctx.fillStyle = i % 2 ? "#ffd24d" : "#ff7a3d";
        ctx.beginPath(); ctx.moveTo(-5 + i * 5, headY); ctx.lineTo(-3 + i * 5 + f, headY - 9 - i * 1.5); ctx.lineTo(-1 + i * 5, headY); ctx.fill();
      }
      R(-torsoW / 2, torsoY + torsoW * 0.1, torsoW, 2, "#ff7a3d"); break;
    case "bolts": {
      ctx.strokeStyle = "#7de3ff"; ctx.lineWidth = 1.3; ctx.beginPath();
      const a = t * 14;
      ctx.moveTo(-12, torsoY + 2); ctx.lineTo(-8, torsoY - 3 + Math.sin(a) * 3); ctx.lineTo(-11, torsoY + 8);
      ctx.moveTo(12, torsoY + 2); ctx.lineTo(8, torsoY - 3 + Math.cos(a) * 3); ctx.lineTo(11, torsoY + 8); ctx.stroke(); break;
    }
    case "bloat":
      ctx.fillStyle = shade(c.skin, 12); ctx.beginPath(); ctx.ellipse(0, torsoY + 8, torsoW * 0.78 + Math.sin(t * 3) * 0.8, 10, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(214,255,77,0.35)"; ctx.beginPath(); ctx.ellipse(-3, torsoY + 4, 4, 3, 0, 0, 7); ctx.fill(); break;
    case "scope":
      R(headW / 2 - 4, headY + 4, 7, 3, "#222"); ctx.fillStyle = "#ff4d4d"; ctx.beginPath(); ctx.arc(headW / 2 + 3, headY + 5.5, 1.6, 0, 7); ctx.fill();
      block(ctx, -headW / 2 - 2, headY - 4, headW + 4, 5, "#3a4a2a"); break;
    case "cross":
      R(-1.6, torsoY + 3, 3.2, 10, "#ff4d5d"); R(-5, torsoY + 6.4, 10, 3.2, "#ff4d5d"); break;
    case "split":
      ctx.strokeStyle = "#ff7ad9"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(0, headY); ctx.lineTo(2, torsoY + 6); ctx.lineTo(-1, torsoY + 14); ctx.stroke(); break;
    case "cloak":
      ctx.fillStyle = "rgba(10,14,20,0.8)"; ctx.beginPath(); ctx.moveTo(-torsoW / 2 - 2, torsoY); ctx.lineTo(torsoW / 2 + 2, torsoY); ctx.lineTo(torsoW / 2 + 7, torsoY + 30); ctx.lineTo(-torsoW / 2 - 7, torsoY + 30); ctx.fill(); break;
    case "spikes":
      ctx.fillStyle = "#cfc8b0";
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 7 - 2, torsoY); ctx.lineTo(i * 7, torsoY - 8); ctx.lineTo(i * 7 + 2, torsoY); ctx.fill(); } break;
    case "wings": {
      const fl = Math.sin(t * 7) * 0.5;
      ctx.fillStyle = shade(c.skinDark, -10);
      for (const sd of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(sd * 4, torsoY + 3); ctx.lineTo(sd * 20, torsoY - 8 + fl * 10); ctx.lineTo(sd * 15, torsoY + 8); ctx.lineTo(sd * 8, torsoY + 12); ctx.closePath(); ctx.fill();
      }
      break;
    }
  }
}

// ================================================================ projectiles

export function drawBulletShape(ctx: CanvasRenderingContext2D, shape: BulletShape, x: number, y: number, angle: number, color: string, tracer: string, t: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  switch (shape) {
    case "tracer":
      ctx.globalAlpha = 0.35; ctx.fillStyle = color; ctx.fillRect(-14, -2.2, 14, 4.4);
      ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.fillRect(-6, -1.4, 7, 2.8); break;
    case "slug":
      ctx.globalAlpha = 0.4; ctx.fillStyle = color; ctx.fillRect(-18, -3, 18, 6);
      ctx.globalAlpha = 1; ctx.fillStyle = "#ffe9a8"; ctx.fillRect(-6, -2.4, 9, 4.8); ctx.fillStyle = "#fff"; ctx.fillRect(0, -1.2, 4, 2.4); break;
    case "bolt":
      ctx.globalAlpha = 0.5; ctx.fillStyle = color; ctx.fillRect(-30, -1.6, 30, 3.2);
      ctx.globalAlpha = 1; ctx.fillStyle = "#fff"; ctx.fillRect(-12, -1.1, 18, 2.2); ctx.fillStyle = tracer; ctx.beginPath(); ctx.moveTo(6, -3); ctx.lineTo(12, 0); ctx.lineTo(6, 3); ctx.fill(); break;
    case "orb": {
      const r = 5 + Math.sin(t * 20) * 0.8;
      ctx.shadowColor = color; ctx.shadowBlur = FAST ? 0 : (12); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(-1, -1, r * 0.4, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.3; ctx.fillStyle = color; ctx.fillRect(-18, -2, 14, 4); break;
    }
    case "blob": {
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, 7); ctx.fill();
      ctx.fillStyle = tracer; ctx.beginPath(); ctx.arc(-1.5, -1.5, 2.2, 0, 7); ctx.fill(); break;
    }
    case "saw": {
      ctx.rotate(t * 22); ctx.fillStyle = "#e8eef4";
      for (let i = 0; i < 8; i++) { ctx.rotate(Math.PI / 4); ctx.fillRect(-1.6, -10, 3.2, 8); }
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fill(); ctx.fillStyle = "#5a6672"; ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, 7); ctx.fill(); break;
    }
  }
  ctx.restore();
}

export type MuzzleStyle = "star" | "ring" | "long" | "flame" | "none";
export function drawMuzzleFlash(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, style: MuzzleStyle, size: number, color: string): void {
  if (style === "none") return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalCompositeOperation = "lighter";
  if (style === "long") {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, -size * 0.35); ctx.lineTo(size * 2.2, 0); ctx.lineTo(0, size * 0.35); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillRect(0, -1.5, size * 0.9, 3);
  } else if (style === "ring") {
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(size * 0.4, 0, size * 0.8, 0, 7); ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(size * 0.4, 0, size * 0.3, 0, 7); ctx.fill();
  } else if (style === "flame") {
    ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(size * 0.8, 0, size * 1.2, size * 0.5, 0, 0, 7); ctx.fill();
  } else {
    drawMuzzle(ctx, size * 0.3, 0, size, color);
  }
  ctx.restore();
}

export function drawOrbitBlade(ctx: CanvasRenderingContext2D, x: number, y: number, a: number): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a * 3);
  ctx.fillStyle = "#e8eef4"; ctx.shadowColor = "#7de3ff"; ctx.shadowBlur = FAST ? 0 : (8);
  for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.fillRect(-1.6, -10, 3.2, 8); }
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill(); ctx.restore();
}

export function drawTurret(ctx: CanvasRenderingContext2D, x: number, y: number, aim: number, t: number): void {
  shadow(ctx, x, y + 4, 14, 0.3);
  ctx.save(); ctx.translate(x, y);
  block(ctx, -11, -8, 22, 14, "#56626e"); ctx.fillStyle = "#ffd24d"; ctx.fillRect(-11, 2, 22, 2.4);
  ctx.rotate(aim); block(ctx, 2, -4, 18, 8, "#2c3540"); ctx.fillStyle = "#ffd24d"; ctx.fillRect(16, -2, 6, 4);
  ctx.restore();
  ctx.fillStyle = Math.sin(t * 6) > 0 ? "#6ee7a0" : "#2a5a40"; ctx.fillRect(x - 2, y - 12, 4, 3);
}

export function drawMine(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, color: string): void {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = "#2a3038"; ctx.beginPath(); ctx.ellipse(0, 0, 9, 5.5, 0, 0, 7); ctx.fill();
  ctx.fillStyle = Math.sin(t * 8) > 0 ? "#ff3d3d" : color; ctx.fillRect(-2, -3, 4, 3);
  ctx.restore();
}

/** Standalone gun icon for menus (centered on the origin, pointing right). */
export function drawGunIcon(ctx: CanvasRenderingContext2D, model: GunModel, color: string, accent: string, time: number, scale = 1): void {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-16, 0);
  drawGun(ctx, model, color, accent, 22, { time, spin: time * 8, charge: 0.4 } as HumanoidOpts);
  ctx.restore();
}

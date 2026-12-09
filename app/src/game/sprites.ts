/**
 * sprites.ts — procedural voxel-style sprite painters (canvas 2D, zero asset files).
 * Every figure is built from shaded blocks: 2-tone fill + dark outline edge, the
 * "minimal Minecraft, cleaner" look. NFT-card figures reuse the same painters.
 */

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
    ctx.shadowBlur = 22 * s * 0.5 + 8;
  }
  if (o.hurt > 0) {
    ctx.shadowColor = `rgba(255,60,60,${0.8 * o.hurt})`;
    ctx.shadowBlur = 12;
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
    // gun arm
    block(ctx, 0, -2.5, gunLen, 5, c.skin);
    // gun body (blocky)
    const g = gunLen - 2;
    block(ctx, g - 6, -4, 10, 5.5, "#2c3540");
    ctx.fillStyle = c.accent;
    ctx.fillRect(g + 1, -3, 4, 2.2); // energy cell
    ctx.fillStyle = "#171d24";
    ctx.fillRect(g + 4, -2.6, 4.5, 2); // barrel
    // back arm (counter pose)
    block(ctx, -9, -2, 7, 4.5, c.skin);
  }
  ctx.restore();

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
  ctx.shadowBlur = 8;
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
  ctx.shadowBlur = 14;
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
  ctx.shadowBlur = 12;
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
  ctx.shadowBlur = 10;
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
  ctx.shadowBlur = 14;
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

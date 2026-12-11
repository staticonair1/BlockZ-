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
  weaponId?: string;   // pistol, shotgun, etc.
  weaponColor?: string;
  recoil?: number;     // 0..1 kickback impulse
  reloading?: boolean;
  reloadFrac?: number; // 0..1 progress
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
  const recoil = o.recoil ?? 0;
  const reloadFrac = o.reloadFrac ?? 0;
  const wid = o.weaponId ?? "pistol";
  const isShotgun = wid === "shotgun";
  const isPulse = wid === "pulse_ram";
  const isRapid = wid === "smg" || wid === "minigun";
  const isHeavy = wid === "minigun" || wid === "railgun" || wid === "laser" || wid === "plasma" || wid === "flame" || wid === "grenade";
  const wColor = o.weaponColor ?? c.accent;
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
    let kickX = -recoil * (isShotgun ? 5.2 : isPulse ? 6.4 : wid === "railgun" || wid === "crossbow" ? 4.8 : isRapid ? 1.65 : isHeavy ? 4 : 2.6);
    let pitch = -recoil * (isShotgun ? 0.24 : isPulse ? 0.16 : isRapid ? 0.06 : 0.12);
    if (o.reloading) {
      if (isShotgun) {
        pitch = -0.36;
        kickX = -2 + Math.sin(reloadFrac * Math.PI * 6) * 2.4;
      } else if (wid === "crossbow") {
        pitch = -0.18;
        kickX = -1 - Math.sin(reloadFrac * Math.PI) * 3;
      } else {
        pitch = 0.54;
        kickX = -1.5;
      }
    }
    ctx.rotate(pitch);
    ctx.translate(kickX, 0);
    // back support arm
    block(ctx, -8, -2, 7, 4.2, c.skinDark);
    // weapon arm
    const armLen = isShotgun ? 13 : isHeavy || isPulse ? 14 : 12;
    block(ctx, 0, -2.5, armLen, 4.8, c.skin);
    const gx = armLen - 3;
    if (isShotgun) {
      // Long double-rail pump shotgun with distinct sliding forend
      block(ctx, gx - 5, -4.5, 16, 6.2, "#293340");
      const pumpOffset = o.reloading ? Math.sin(reloadFrac * Math.PI * 6) * 4.5 : -recoil * 2.2;
      block(ctx, gx + 4 + pumpOffset, -0.5, 7, 3.6, "#8e623d");
      ctx.fillStyle = "#141a22";
      ctx.fillRect(gx + 10, -4.2, 8.5, 2.2);
      ctx.fillRect(gx + 10, -1.7, 7.5, 1.8);
      ctx.fillStyle = wColor;
      ctx.fillRect(gx - 2, -3.5, 4, 2);
      if (o.reloading) {
        ctx.fillStyle = "#ff4d5a";
        ctx.fillRect(gx + 1, -8 - Math.sin(reloadFrac * Math.PI * 3) * 4, 3.5, 2);
      }
    } else if (isPulse) {
      const fork = 4.1 + recoil * 1.9;
      block(ctx, gx - 5, -5, 16, 8.5, "#30324a");
      block(ctx, gx + 7, -fork - 3, 10, 4, "#59516e");
      block(ctx, gx + 7, fork - 1, 10, 4, "#59516e");
      block(ctx, gx + 13, -fork - 3, 4, 4, wColor);
      block(ctx, gx + 13, fork - 1, 4, 4, wColor);
      const cellOffset = o.reloading ? Math.sin(reloadFrac * Math.PI) * 9 : 0;
      block(ctx, gx + 1, -3 + cellOffset, 6, 4, "#d788ff");
    } else if (wid === "ricochet_saw") {
      // Twin disc-rack launcher with visible glowing sawtooth disc in chute
      block(ctx, gx - 5, -5.2, 14, 8, "#2e313d");
      block(ctx, gx + 7, -4.8, 9, 2.6, "#464d5c");
      block(ctx, gx + 7, 0.2, 9, 2.6, "#464d5c");
      const discShift = o.reloading ? -Math.sin(reloadFrac * Math.PI) * 8 : 0;
      ctx.fillStyle = wColor;
      ctx.beginPath();
      ctx.arc(gx + 14, -1.2 + discShift * 0.4, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff1c7";
      ctx.fillRect(gx + 12.5, -2.5 + discShift * 0.4, 3, 2.5);
    } else if (wid === "grav_orb") {
      // Gyroscope gravity cannon with floating purple singularity core
      block(ctx, gx - 5, -4.6, 12, 7.2, "#241b3a");
      ctx.strokeStyle = "#c084ff";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(gx + 12, -1, 6.2, -1.3, 1.3);
      ctx.stroke();
      const coreR = o.reloading ? 2.2 + reloadFrac * 2.2 : 3.4 + recoil * 1.4;
      ctx.fillStyle = wColor;
      ctx.beginPath();
      ctx.arc(gx + 12, -1, coreR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2e4ff";
      ctx.fillRect(gx + 11, -2, 2, 2);
    } else if (wid === "crossbow") {
      // Transverse bow limbs + bolt track + pullback string animation
      block(ctx, gx - 5, -3, 19, 4.2, "#324438");
      ctx.fillStyle = "#5e8c6a";
      ctx.fillRect(gx + 9, -11, 3.2, 20);
      const drawBack = o.reloading ? Math.sin(reloadFrac * Math.PI) * 6 : 0;
      ctx.strokeStyle = "#cdebd6";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(gx + 10, -10.5);
      ctx.lineTo(gx + 4 - drawBack, -1);
      ctx.lineTo(gx + 10, 8.5);
      ctx.stroke();
      ctx.fillStyle = wColor;
      ctx.fillRect(gx + 6 - drawBack, -2, 11, 2);
    } else if (wid === "railgun") {
      // Extended slotted magnetic rail barrel + glowing top core slide
      block(ctx, gx - 5, -4.6, 15, 6.4, "#242238");
      ctx.fillStyle = "#161826";
      ctx.fillRect(gx + 9, -4.6, 15, 2.2);
      ctx.fillRect(gx + 9, -0.4, 15, 2.2);
      const cellSlide = o.reloading ? Math.sin(reloadFrac * Math.PI) * 7 : 0;
      ctx.fillStyle = wColor;
      ctx.fillRect(gx + 2, -2.5 - cellSlide * 0.5, 19, 2.2);
    } else if (wid === "minigun") {
      // Three-barrel rotary cluster + hanging lower ammo drum box
      block(ctx, gx - 5, -5.5, 13, 8.2, "#242b34");
      const spin = ((o.walkPhase * 4 + recoil * 5) % 2) > 1 ? 0.8 : 0;
      ctx.fillStyle = "#141920";
      ctx.fillRect(gx + 8, -5.2 + spin, 12, 2);
      ctx.fillRect(gx + 8, -2.2, 13, 2);
      ctx.fillRect(gx + 8, 0.8 - spin, 12, 2);
      const drumDrop = o.reloading ? Math.sin(reloadFrac * Math.PI) * 9 : 0;
      block(ctx, gx - 1, 2 + drumDrop, 8, 6.5, "#6b5426");
      ctx.fillStyle = wColor;
      ctx.fillRect(gx, 3 + drumDrop, 6, 1.8);
    } else if (wid === "flame") {
      // Pressurized fuel canister + twin brass pilot nozzles
      block(ctx, gx - 5, -4.5, 14, 6.4, "#3b2822");
      const tankDrop = o.reloading ? Math.sin(reloadFrac * Math.PI) * 8 : 0;
      block(ctx, gx + 1, 1.8 + tankDrop, 8, 5, wColor);
      ctx.fillStyle = "#1e1614";
      ctx.fillRect(gx + 9, -3.8, 9, 4.4);
      ctx.fillStyle = "#ffb36b";
      ctx.fillRect(gx + 16, -2.8, 3, 2.4);
    } else if (wid === "grenade") {
      // Heavy rotary drum grenade launcher
      block(ctx, gx - 5, -4.5, 12, 6, "#2c3430");
      const drumSpin = o.reloading ? Math.sin(reloadFrac * Math.PI * 3) * 1.6 : 0;
      block(ctx, gx + 2, -6 + drumSpin, 8, 9.5, "#424f49");
      ctx.fillStyle = wColor;
      ctx.fillRect(gx + 4, -3 + drumSpin, 4, 3);
      ctx.fillStyle = "#161d1a";
      ctx.fillRect(gx + 10, -4, 7, 5);
    } else if (wid === "tesla") {
      // Exposed copper induction coils + forward spark rod
      block(ctx, gx - 5, -4.5, 12, 6.4, "#1e2e3d");
      ctx.fillStyle = wColor;
      ctx.fillRect(gx + 7, -2.2, 13, 2.4);
      ctx.fillStyle = "#ffb02e";
      ctx.fillRect(gx + 9, -4.5, 2.2, 6.8);
      ctx.fillRect(gx + 14, -4.5, 2.2, 6.8);
      if (o.reloading) {
        ctx.fillStyle = "#d0f4ff";
        ctx.fillRect(gx + 18, -3 - Math.sin(reloadFrac * Math.PI) * 3, 3, 4);
      }
    } else if (wid === "laser") {
      // Prism emitter cannon with glowing magenta core
      block(ctx, gx - 5, -4.8, 16, 7.2, "#241d2e");
      ctx.fillStyle = wColor;
      ctx.fillRect(gx + 1, -3.5, 12, 3.6);
      ctx.fillStyle = "#ffb3d4";
      ctx.fillRect(gx + 11, -3.2, 7, 3);
      if (o.reloading) {
        const dropY = Math.sin(reloadFrac * Math.PI) * 8;
        ctx.fillStyle = wColor;
        ctx.fillRect(gx, 2 + dropY, 5, 5);
      }
    } else if (wid === "plasma") {
      // Heavy nova reactor chamber + vented glow core
      block(ctx, gx - 5, -5.2, 15, 8, "#292330");
      ctx.fillStyle = wColor;
      ctx.beginPath();
      ctx.arc(gx + 7, -1.2, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#17141c";
      ctx.fillRect(gx + 10, -4.2, 8, 6);
      if (o.reloading) {
        const vent = Math.sin(reloadFrac * Math.PI) * 4;
        ctx.fillStyle = "#ffe2a8";
        ctx.fillRect(gx + 3, -7 - vent, 7, 2);
      }
    } else if (wid === "crescent") {
      // Curved twin-horn blade projector
      block(ctx, gx - 5, -4.4, 13, 6.2, "#2b243d");
      ctx.strokeStyle = wColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(gx + 9, -1.2, 6.5, -1.15, 1.15);
      ctx.stroke();
    } else if (wid === "frost") {
      // Cryo diffuser nozzle + frosted blue canister
      block(ctx, gx - 5, -4.6, 13, 6.6, "#1f3240");
      const cryoShift = o.reloading ? Math.sin(reloadFrac * Math.PI) * 8 : 0;
      block(ctx, gx + 1, 1.5 + cryoShift, 6, 4.5, wColor);
      ctx.fillStyle = "#b7fbff";
      ctx.fillRect(gx + 8, -4.8, 7, 6.6);
    } else if (wid === "smg") {
      block(ctx, gx - 6, -4.8, 14, 6, "#253546");
      block(ctx, gx - 1, 0.3 + (o.reloading ? Math.sin(reloadFrac * Math.PI) * 8 : 0), 4, 6, "#46647a");
      block(ctx, gx + 6, -3.4, 8, 3.2, "#162632");
      ctx.fillStyle = wColor;
      ctx.fillRect(gx - 3, -3.8, 7, 1.8);
    } else if (isHeavy) {
      block(ctx, gx - 6, -5, 16, 7.2, "#232c38");
      ctx.fillStyle = wColor;
      ctx.fillRect(gx + 1, -3.8, 7, 2.8);
      ctx.fillStyle = "#12171f";
      ctx.fillRect(gx + 9, -3.2, 7, 3);
      if (o.reloading) {
        const dropY = reloadFrac < 0.5 ? reloadFrac * 18 : (1 - reloadFrac) * 18;
        ctx.fillStyle = wColor;
        ctx.fillRect(gx - 1, 2 + dropY, 4.5, 5.5);
      }
    } else {
      // Compact pistol with snappy slide and dropping mag on reload
      block(ctx, gx - 4, -4, 10, 5, "#2b3542");
      ctx.fillStyle = wColor;
      ctx.fillRect(gx + 0.5, -3.2, 3.5, 1.8);
      ctx.fillStyle = "#161d26";
      ctx.fillRect(gx + 5.5, -3.3, 4.5, 2.1);
      if (o.reloading) {
        const magDrop = reloadFrac < 0.55 ? reloadFrac * 18 : (1 - reloadFrac) * 14;
        ctx.fillStyle = "#4c5a6b";
        ctx.fillRect(gx - 2, 1.5 + magDrop, 3.4, 5.2);
      }
    }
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

export type EclipsePose = "idle" | "twitch" | "coil" | "strike" | "recovery" | "phase";

export interface EclipseBossOpts {
  id?: string;
  kind: "burst" | "charge" | "venom" | "beam" | "necro";
  palette: { skin: string; skinDark: string; cloth: string; eye: string; glow: string };
  pose: EclipsePose;
  poseTime: number;
  phase: number;
  aim: number;
  scale: number;
  hurt: number;
  shielded: boolean;
  enraged: boolean;
}

function poly(ctx: CanvasRenderingContext2D, color: string, ...pts: number[]): void {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath(); ctx.fill();
}
function coreLight(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = 8;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fff1d2";
  ctx.beginPath(); ctx.arc(x - r * 0.21, y - r * 0.25, Math.max(r * 0.3, 0.8), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Five original silhouettes. Cues live only on the animated body, not at a target. */
export function drawEclipseBoss(ctx: CanvasRenderingContext2D, o: EclipseBossOpts): void {
  const cue = o.pose === "coil" || o.pose === "twitch";
  const strike = o.pose === "strike";
  const rest = o.pose === "recovery";
  const phaseShift = o.pose === "phase";
  const side = Math.cos(o.aim);
  const sine = Math.sin(o.phase * 4);
  const coil = cue ? (o.pose === "coil" ? 1 : 0.45) : 0;
  const pulse = cue || phaseShift ? 0.68 + Math.sin(o.poseTime * 32) * 0.28 : strike ? 1 : 0.56;
  const accent = phaseShift ? "#ffe0a6" : o.palette.glow;
  const edge = o.hurt > 0 ? "#ffc4bc" : o.enraged ? "#ffae6f" : accent;
  const shell = o.palette.skin;
  const shadowTone = o.palette.skinDark;
  const dark = "#100d19";
  const suit = o.palette.cloth;
  ctx.save();
  ctx.rotate(strike ? side * 0.18 : cue ? -side * 0.095 : 0);
  ctx.scale(o.scale, o.scale * (1 - 0.14 * coil - (rest ? 0.06 : 0)));
  ctx.translate(strike ? side * 8 : cue ? -side * 3 : 0, rest ? 2 : sine * 1.1 + (strike ? -1 : 0));
  // Silhouettes communicate behavior independently of palette: a wide ram,
  // crawling venom queen, walking cannon, transforming reactor, floating warden.
  const rage = o.enraged ? 1 : 0;
  if (o.id === "city_final") {
    // Siege guardian: crawler treads, a folding blast shield and a crown of sirens.
    for (const dir of [-1, 1]) {
      const ext = strike ? 8 : cue ? -4 : 0;
      poly(ctx, "#121418", dir * 16, -24, dir * (44 + ext), -20,
        dir * (46 + ext), 2, dir * 30, 8, dir * 15, 2);
      poly(ctx, shell, dir * 27, -42, dir * (45 + ext), -33, dir * (42 + ext), -15, dir * 23, -18);
      for (let i = 0; i < 4; i++) block(ctx, dir * (18 + i * 6) - 2, -6, 4, 8, "#343244");
      block(ctx, dir * 17 - 2, -61, 4, 14 + 5 * rage, shell);
      coreLight(ctx, dir * 17, -63 - 5 * rage, 2.5, edge);
    }
  } else if (o.id === "foundry_final") {
    // A tall crucible with mobile exhaust vanes; they visibly spread on attack.
    const stretch = strike ? 10 : cue ? 6 : 1;
    for (const dir of [-1, 1]) {
      poly(ctx, "#401829", dir * 15, -33, dir * (42 + stretch), -72, dir * (50 + stretch), -68,
        dir * (42 + stretch), -41, dir * 28, -15, dir * 22, -9);
      poly(ctx, "#ef8044", dir * 24, -45, dir * (44 + stretch), -68,
        dir * (39 + stretch), -48, dir * 28, -33);
      for (let i = 0; i < 3; i++) block(ctx, dir * (9 + i * 4) - 1, -70 - i * 4, 3, 10, "#cc603e");
    }
    coreLight(ctx, 0, -65, 5 + coil * 4 + rage, "#ffe098");
  } else if (o.id === "lab_final") {
    // Asymmetric floating hive, orb satellites and a three-prong crown.
    for (let i = 0; i < 4; i++) {
      const theta = o.phase * (o.enraged ? 2 : 1.15) + i * Math.PI / 2;
      const x = Math.cos(theta) * 40, y = -31 + Math.sin(theta) * 21;
      poly(ctx, "#3b1557", x, y - 10, x + 7, y, x + 3, y + 10, x - 6, y + 5, x - 7, y - 4);
      if (o.shielded || cue) coreLight(ctx, x, y, 3.2, "#c8fe97");
    }
    poly(ctx, "#a987cb", -8, -54, -13, -68, -7, -65, 0, -78, 4, -67, 13, -73, 8, -55);
  }
  if (o.kind === "charge") {
    const ram = strike ? 7 : cue ? -3 : 0;
    for (const dir of [-1, 1]) {
      poly(ctx, dark, dir * 16, -43, dir * (36 + ram), -39, dir * (41 + ram), -24,
        dir * (37 + ram), -10, dir * 21, -12);
      poly(ctx, shell, dir * 20, -40, dir * (35 + ram), -37, dir * (38 + ram), -26, dir * 23, -29);
      poly(ctx, "#d4a36f", dir * 29, -26, dir * (36 + ram), -24, dir * (42 + ram), -18, dir * 31, -19);
    }
  } else if (o.kind === "venom") {
    const gait = strike || cue ? 3 : sine * 2.7;
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const ext = (i === 1 ? 36 : 30) + (strike ? 5 : 0);
        const footY = (-4 + i * 7) + gait * (i % 2 ? -1 : 1);
        poly(ctx, dark, dir * 11, -32 + i * 7, dir * ext, -25 + i * 9,
          dir * (ext + 5), footY, dir * (ext - 1), footY - 5, dir * 19, -19 + i * 3);
        poly(ctx, shadowTone, dir * 13, -30 + i * 7, dir * (ext - 2), -24 + i * 9,
          dir * ext, -20 + i * 9, dir * 15, -25 + i * 7);
      }
    }
  } else if (o.kind === "beam") {
    const lift = cue ? 7 : strike ? 9 : 0;
    for (const dir of [-1, 1]) {
      poly(ctx, dark, dir * 15, -49, dir * 19, -52 - lift, dir * 21, -72 - lift,
        dir * 30, -72 - lift, dir * 29, -37, dir * 16, -37);
      poly(ctx, shell, dir * 22, -69 - lift, dir * 28, -69 - lift, dir * 26, -48, dir * 22, -48);
      block(ctx, dir * 25 - 1, -70 - lift, 2, 13 + lift * 0.6, accent);
    }
  } else if (o.kind === "necro") {
    const float = Math.sin(o.phase * 3.6) * 2;
    ctx.translate(0, -6 + float);
    ctx.strokeStyle = rest ? "#bfdbf6" : accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.ellipse(0, -67, 16 + rage * 4, 5, 0, Math.PI * 0.12, Math.PI * 1.88); ctx.stroke();
    for (const dir of [-1, 1]) {
      const sway = Math.sin(o.phase * 2.8 + dir) * 4;
      poly(ctx, dark, dir * 8, -23, dir * 19, -20, dir * (27 + sway), -8,
        dir * (20 + sway), 8, dir * 17, -4, dir * 11, -9);
    }
  } else {
    for (const dir of [-1, 1]) {
      const flare = strike ? 9 : rage * 5;
      poly(ctx, dark, dir * 16, -41, dir * (37 + flare), -47,
        dir * (33 + flare), -34, dir * 24, -23, dir * 19, -31);
      poly(ctx, shadowTone, dir * 22, -42, dir * (34 + flare), -44, dir * (30 + flare), -36, dir * 20, -32);
      if (cue || rage) poly(ctx, edge, dir * (30 + flare), -43, dir * (37 + flare), -47, dir * (33 + flare), -39);
    }
  }
  switch (o.kind) {
    case "burst": { // شبح شبکه (Grid Specter): transformer pylons, severed cables, feint vs locked core states
      const feintJitter = o.pose === "twitch" ? Math.sin(o.poseTime * 48) * 3.5 : 0;
      const split = o.enraged ? 5 : 0;
      const ventOpen = rest ? 5 : 0;
      ctx.translate(feintJitter, 0);
      // Heavy industrial substation shroud + severed dangling cables
      poly(ctx, "#0d121a", -23, -12, -27, -36, -18, -50, 18, -50, 27, -36, 23, -12, 31, -4, 14, -1, -14, -1, -31, -4);
      poly(ctx, suit, -22, -35, -13, -47, 13, -47, 22, -35, 18, -14, 11, -8, -11, -8, -18, -14);
      ctx.strokeStyle = o.pose === "coil" || strike ? "#ff3b4e" : rest ? "#2ee6d6" : "#4f6278";
      ctx.lineWidth = 2;
      for (const dir of [-1, 1]) {
        const sway = Math.sin(o.phase * 2.2 + dir) * 4;
        ctx.beginPath();
        ctx.moveTo(dir * 19, -20);
        ctx.quadraticCurveTo(dir * 26 + sway, -9, dir * 21 + sway * 0.6, 2);
        ctx.stroke();
        // Shoulder transformer pylons
        const flare = (strike ? 9 : 0) - coil * 4 + ventOpen + split;
        poly(ctx, shell, dir * (12 + split * 0.6), -44, dir * (27 + flare), -39, dir * (25 + flare), -26, dir * 13, -31);
        poly(ctx, shadowTone, dir * 20, -31, dir * 26, -26, dir * 24, -12, dir * 18, -11, dir * 15, -20);
        const pylonColor = o.pose === "twitch" ? "#ff9f43" : rest ? "#2ee6d6" : "#ff3b4e";
        poly(ctx, pylonColor, dir * (15 + split * 0.5), -46, dir * (20 + split), -56 - split, dir * (23 + flare * 0.2), -42, dir * 17, -39);
      }
      // Head / grid visor crown
      if (o.enraged) {
        poly(ctx, "#ff3b4e", -13, -50, -10, -65, -3, -56, 0, -70, 3, -56, 10, -65, 13, -50, 7, -41, -7, -41);
      } else {
        poly(ctx, shadowTone, -11, -49, -9, -60, -4, -55, 0, -65, 4, -55, 9, -60, 11, -49, 8, -39, -8, -39);
      }
      poly(ctx, "#c8d6e5", -8, -48, 8, -48, 6, -41, 0, -38, -6, -41);
      // Core reactor state clearly contrasts Feint (hollow amber), Real Charge (solid crimson), Recovery (open cyan vent)
      if (o.pose === "twitch") {
        ctx.strokeStyle = "#ff9f43";
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.arc(0, -29, 7, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.globalAlpha *= pulse;
        const coreColor = rest ? "#2ee6d6" : "#ff3b4e";
        coreLight(ctx, 0, -29, 2.8 + (o.pose === "coil" ? 2.4 : strike ? 2.8 : 0) + (o.enraged ? 1.1 : 0), coreColor);
      }
      break;
    }
    case "charge": { // low, wide collision shield with ox horns
      const horn = strike ? 5 : coil ? -2 : 0;
      poly(ctx, dark, -29, -8, -25, -37, -20, -49, 0, -53, 20, -49, 25, -37, 29, -8, 10, -5, 0, -12, -10, -5);
      for (const dir of [-1, 1]) {
        poly(ctx, shell, dir * 9, -40, dir * 23, -42, dir * 30, -33, dir * 28, -18, dir * 22, -15, dir * 15, -21);
        poly(ctx, shadowTone, dir * 14, -22, dir * 25, -22, dir * 22, -7, dir * 13, -4);
        poly(ctx, "#dfb594", dir * 6, -47, dir * 19, -47 - horn, dir * (23 + horn), -54 - horn, dir * 21, -42, dir * 12, -38);
        ctx.strokeStyle = "#e9ab6a"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(dir * 15, -24); ctx.lineTo(dir * 26, -27); ctx.stroke();
      }
      poly(ctx, "#393140", -12, -40, -8, -49, 8, -49, 12, -40, 6, -29, -6, -29);
      ctx.globalAlpha *= pulse;
      coreLight(ctx, -5 + side * 2, -40, 2.4, edge); coreLight(ctx, 5 + side * 2, -40, 2.4, edge);
      break;
    }
    case "venom": { // folded tendrils visibly open on the ready and strike poses
      const wide = cue ? 6 : strike ? 11 : 0;
      poly(ctx, dark, -20, -8, -16, -24, -19, -37, -9, -52, 9, -52, 19, -37, 16, -24, 20, -8, 0, -1);
      for (const dir of [-1, 1]) {
        poly(ctx, shadowTone, dir * 8, -40, dir * (22 + wide), -47, dir * (26 + wide), -35,
          dir * (24 + wide), -23, dir * (15 + wide * 0.45), -10, dir * 12, -19);
        poly(ctx, shell, dir * 11, -43, dir * (24 + wide), -48, dir * (28 + wide), -33, dir * (22 + wide), -38);
        poly(ctx, edge, dir * 9, -27, dir * 15, -23, dir * 14, -17, dir * 8, -20);
      }
      poly(ctx, shell, -8, -46, 0, -55, 8, -46, 5, -33, 0, -28, -5, -33);
      ctx.globalAlpha *= pulse; coreLight(ctx, 0, -31, cue ? 4.8 : 3.2, accent);
      break;
    }
    case "beam": { // angular machine sarcophagus; capacitor rails, central eyelid
      const brace = cue ? 5 : strike ? 2 : 0;
      poly(ctx, "#161723", -27, -9, -24, -42, -15, -47, -10, -56, 10, -56, 15, -47, 24, -42, 27, -9, 15, -3, 8, -14, -8, -14, -15, -3);
      for (const dir of [-1, 1]) {
        poly(ctx, shell, dir * 12, -43, dir * (25 + brace), -46, dir * 26, -24, dir * 15, -22);
        poly(ctx, shadowTone, dir * 13, -24, dir * 26, -24, dir * 24, -13, dir * 13, -10);
        block(ctx, dir * 20 - 1.5, -40, 3, 14 + brace, accent);
      }
      poly(ctx, "#424451", -12, -41, -11, -52, 11, -52, 12, -41, 5, -35, -5, -35);
      ctx.globalAlpha *= pulse; coreLight(ctx, side * 3, -45, cue || strike ? 4.5 : 2.2, accent);
      break;
    }
    case "necro": { // floating habit, branching antennae and shield shards
      const fan = strike || phaseShift ? 7 : cue ? 4 : 0;
      poly(ctx, shadowTone, -26 - fan, -7, -16, -21, -19 - fan, -37, -10, -42, 0, -36, 10, -42, 19 + fan, -37, 16, -21, 26 + fan, -7, 0, -2);
      poly(ctx, dark, -18, -10, -12, -28, -12, -49, 0, -60, 12, -49, 12, -28, 18, -10, 0, -15);
      poly(ctx, shell, -10, -43, -6, -52, 6, -52, 10, -43, 4, -37, -4, -37);
      for (const dir of [-1, 1]) {
        poly(ctx, "#b8a294", dir * 6, -49, dir * (15 + fan), -54, dir * (19 + fan), -64, dir * (19 + fan), -54, dir * 13, -45);
        if (o.shielded) {
          ctx.globalAlpha = 0.78;
          poly(ctx, accent, dir * 21, -33, dir * 27, -27, dir * 24, -19, dir * 20, -25);
          ctx.globalAlpha = 1;
        }
      }
      ctx.globalAlpha *= pulse; coreLight(ctx, 0, -43, cue ? 4 : 2.4, accent);
      break;
    }
  }
  if (o.enraged) {
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = "#ffd1a0";
    ctx.fillRect(-13, -31, 2, 5); ctx.fillRect(11, -31, 2, 5);
  }
  ctx.restore();
}

type PanoramaStyle = 'hero' | 'yard' | 'bunker' | 'neon'
const panoramaCache = new Map<PanoramaStyle, HTMLCanvasElement>()
/** Original low-poly illustrations; cached once, no external art or runtime fetch. */
export function survivalPanorama(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, style: PanoramaStyle = 'hero') {
  let art = panoramaCache.get(style)
  if (!art) {
    art = document.createElement('canvas')
    art.width = 960; art.height = 540
    const c = art.getContext('2d')
    if (!c) return
    const [high, low, glow, building, rim] = style === 'neon' ? ['#181132','#633e59','#eb9fea','#2c223f','#90cee4'] :
      style === 'bunker' ? ['#121d24','#38554f','#d3c486','#253837','#a2d7a8'] :
      style === 'yard' ? ['#2b2428','#925742','#f7a164','#453838','#edc28a'] :
      ['#191c2e','#5c344f','#f4ac73','#302942','#eaccaa']
    const grad = c.createLinearGradient(0,0,500,550)
    grad.addColorStop(0,high); grad.addColorStop(.71,low); grad.addColorStop(1,'#11101d')
    c.fillStyle = grad; c.fillRect(0,0,960,540)
    const circle = (cx: number, cy: number, r: number, col: string) => {
      c.fillStyle=col; c.beginPath(); c.arc(cx,cy,r,0,Math.PI*2); c.fill()
    }
    const poly = (col: string, ...p: number[]) => {
      c.fillStyle=col; c.beginPath(); c.moveTo(p[0],p[1]); for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();c.fill()
    }
    const band = (col: string, width: number, ...p: number[]) => {
      c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.stroke()
    }
    let seed = 23
    const rand = () => { seed=(Math.imul(seed,1664525)+1013904223)|0; return (seed>>>0)/4294967296 }
    const lx = style === 'bunker' ? 510 : 675
    const halo=c.createRadialGradient(lx,175,55,lx,175,260)
    halo.addColorStop(0,glow+'ce');halo.addColorStop(1,glow+'00');c.fillStyle=halo;c.fillRect(0,0,960,478)
    for(let i=0;i<145;i++)circle(rand()*960,rand()*320,rand()*1.4+.12,i%5===0?glow+'9a':'#d6b8bf3b')
    circle(lx,175,106,glow); circle(lx-20,157,101,high)
    for (let i=0;i<9;i++) {
      const px=rand()*1050-70, py=145+i*24+rand()*18
      poly(low+'70',px,py,px+95,py-5,px+110,py-9,px+265,py-3,px+345,py+1,px+135,py+5)
    }
    for (let layer=0;layer<3;layer++) {
      const base = 327+layer*39
      for (let i=0,px=-33;px<970;i++) {
        const bw=17+rand()*62,bh=24+rand()*(97-layer*13), py=base-bh
        const color=[building+'a6',building,'#232234'][layer]
        c.fillStyle=color;c.fillRect(px,py,bw,bh+12)
        if(i%3===0) {
          poly(color,px-3,py+4,px+bw*.24,py-14,px+bw*.59,py-14,px+bw+4,py+4)
          if(i%2===0)band(rim+'42',1,px+bw*.45,py-13,px+bw*.45,py-38,px+bw*.59,py-42)
        }
        for (let wx=px+5;wx<px+bw-4;wx+=9) for(let wy=py+5;wy<base-4;wy+=12) {
          if(rand()>.74) { c.fillStyle=rand()>.75?rim+'8c':glow+'39'; c.fillRect(wx,wy,2+rand()*3,1+rand()*5) }
        }
        px+=bw+3+rand()*9
      }
    }
    poly('#10121e',0,445,192,410,421,421,588,400,813,427,960,403,960,540,0,540)
    poly('#23243a',0,520,380,453,521,452,190,540,0,540)
    poly('#282737',528,460,565,457,941,540,805,540)
    band(rim+'34',3,468,457,184,540); band(rim+'30',2,547,458,861,540)
    for(let i=0;i<17;i++) {
      const px=i*61-10,py=424+Math.sin(i*1.6)*11
      band('#161824',6,px,py+14,px,py-17,px+51,py-16)
      band(rim+'47',1,px,py-17,px+51,py-16)
      if(i%4===0) { circle(px,py-17,5,glow+'4f'); circle(px,py-17,2,glow) }
    }
    band('#181827',16,903,422,901,84,940,84);band(rim+'47',2,893,400,893,91,939,91)
    band('#211d33',8,960,110,903,125,849,135,800,129,750,109)
    band('#211d33',3,960,126,906,150,839,153,773,133)
    c.fillStyle=glow+'d9'; c.fillRect(924,81,18,4)
    if (style==='neon') {
      band('#61dee0',5,813,277,813,227,843,227,843,251,826,251)
      band('#ad76d2',6,209,309,209,256,239,256)
    } else if(style==='bunker') {
      poly('#17242b',126,357,197,269,326,269,319,351,398,381,99,381)
      poly('#41554f',173,332,209,285,290,285,298,334)
      band(rim,2,184,326,218,292,280,292,288,329)
      poly('#1a2b2f',210,329,218,299,275,299,279,329)
    } else {
      band('#1f1d2b',8,171,426,171,229,285,229,254,279,171,276)
      band('#1f1d2b',5,177,261,218,227,259,260,282,229); band(glow+'66',2,174,225,279,225)
    }
    if(style==='hero') {
      c.save();c.translate(35,-8)
      poly('#0c0e18',483,540,499,409,528,355,598,320,616,273,612,232,628,191,672,156,710,160,737,182,762,218,754,252,754,280,735,316,749,342,814,359,857,400,879,540)
      poly('#27243b',501,534,520,423,544,362,611,338,636,354,680,402,656,540)
      poly('#1e2035',661,540,684,398,733,348,781,355,819,382,849,433,865,540)
      poly('#4d3e51',535,382,608,344,653,371,663,407,624,384,549,414)
      poly('#57404f',731,349,749,338,818,361,842,405,795,383,761,391)
      poly('#b4786d',534,366,593,339,623,344,565,364,526,414)
      poly('#e7a77e',740,339,759,338,814,356,836,383,814,367)
      poly('#47364c',604,335,624,293,619,240,635,205,667,175,701,166,728,181,755,218,745,252,748,275,726,319,737,339,674,385)
      poly('#8c6269',621,245,634,204,674,172,701,166,729,182,751,214,726,198,691,190,642,208)
      poly('#171727',640,222,679,203,719,209,741,233,742,265,723,292,690,309,647,278)
      poly('#41405a',644,231,681,214,720,220,730,236,714,251,663,251,648,245)
      poly('#c28e7d',650,233,680,220,715,225,726,233,710,240,663,242)
      poly('#fff1b4',652,234,681,225,714,229,719,233,708,236,664,239)
      poly('#9f565c',639,277,686,294,726,275,723,303,692,322,647,310)
      poly('#733b54',629,296,674,318,725,302,740,324,696,359,642,348,611,326)
      poly('#ae585d',617,325,660,342,695,347,738,326,739,334,704,354,654,350,613,333)
      poly('#7a4056',737,324,796,290,830,258,857,254,837,274,814,310,759,352)
      poly('#a35c67',729,334,801,301,833,277,814,310,758,349)
      band('#13172a',11,558,398,587,431,611,508);band('#716073',2,558,398,587,431,611,508)
      band('#dfbe7c',3,769,431,788,425,805,433);band('#9b7767',2,771,438,790,432,804,437)
      poly('#247a72',697,460,713,449,729,460,713,469);circle(713,459,3,'#b5efb9')
      c.restore()
    }
    const vignette=c.createLinearGradient(0,345,0,540);vignette.addColorStop(0,'#0e111c00');vignette.addColorStop(1,'#0e111ce8')
    c.fillStyle=vignette;c.fillRect(0,345,960,195)
    for(let i=0;i<266;i++)circle(rand()*960,rand()*540,rand()*1.3, i%3===0?'#ead9b82e':'#ac9aad21')
    panoramaCache.set(style,art)
  }
  ctx.drawImage(art,x,y,w,h)
}

/** Campaign-only monsters. Strong silhouettes keep each threat identifiable without relying on color. */
export function drawCampaignInfected(ctx: CanvasRenderingContext2D, kind: string, scale: number, aim: number,
  phase: number, mode: number, ritual: number, hurt: number): boolean {
  const limp = Math.sin(phase * 1.8);
  const flash = hurt > 0;
  if (kind !== "screecher" && kind !== "brood" && kind !== "mirage" &&
      kind !== "glacier" && kind !== "bloom" && kind !== "hunter") return false;
  ctx.save();
  ctx.scale(scale * (Math.cos(aim) < 0 ? -1 : 1), scale);
  ctx.translate(0, limp * 1.25);
  const dark = "#171522";
  switch (kind) {
    case "screecher": { // Bent stance and an expanding jaw warn of ranged denial.
      const jaw = ritual > 0 ? 8 : 2;
      poly(ctx, dark, -14, -3, -11, -21, -2, -32, 9, -34, 20, -29, 11, -16, 5, -12, 9, 0, 3, 1, -3, -9, -7, 0);
      poly(ctx, flash ? "#ffeece" : "#b56e49", -9, -20, 0, -30, 11, -27, 16, -26 + jaw, 2, -16, -6, -8);
      poly(ctx, "#2a2029", 4, -25, 16, -27 + jaw, 15, -21 + jaw, 4, -20);
      coreLight(ctx, 10, -28, 1.8, "#ffe78d");
      break;
    }
    case "brood": { // Humanoid shell carrying three articulated incubation sacs.
      poly(ctx, dark, -24, -10, -18, -28, -7, -34, 6, -33, 17, -26, 18, -7, 10, 0, 3, -5, -10, 1);
      const hue = flash ? "#fff0db" : "#995c62";
      for (let i = 0; i < 3; i++) {
        const x = -17 + i * 10, y = -25 - (i === 1 ? 4 : 0);
        poly(ctx, hue, x - 4, y - 3, x + 4, y - 6, x + 8, y + 1, x + 4, y + 8, x - 2, y + 6);
        if (ritual > 0.1) coreLight(ctx, x + 2, y, 2.2, "#fcb1d5");
      }
      poly(ctx, "#c29172", 3, -20, 12, -24, 21, -16, 14, -12, 5, -14);
      block(ctx, 15, -19, 3, 2, "#fff2e1");
      break;
    }
    case "mirage": { // Ghost-like broken silhouette, purposely no solid legs.
      ctx.globalAlpha *= 0.29;
      poly(ctx, "#76b7e5", -28, -3, -20, -14, -23, -26, -11, -34, -9, -19, -6, -14, -9, -2);
      ctx.globalAlpha /= 0.29;
      poly(ctx, flash ? "#f5fcff" : "#627ac3", -13, -3, -9, -18, -11, -32, -2, -42, 9, -39,
        12, -32, 9, -25, 18, -19, 15, -10, 7, -5, 0, -9, -8, 3);
      poly(ctx, "#232d55", -8, -31, -1, -39, 8, -35, 7, -26, -1, -22);
      coreLight(ctx, 4, -32, 2, "#acfdff");
      break;
    }
    case "glacier": { // A forward wedge, unlike the flat standard shield.
      poly(ctx, dark, -17, -2, -14, -24, -10, -35, 0, -43, 7, -35, 11, -20, 7, -5, 0, 0);
      poly(ctx, flash ? "#f3fcff" : "#536c88", -10, -19, -7, -34, 1, -36, 8, -22, 6, -10, -9, -9);
      poly(ctx, "#7fdae3", 5, -27, 13, -39, 24, -29, 28, -14, 17, -6, 10, -13);
      poly(ctx, "#275971", 14, -13, 19, -31, 24, -29, 26, -15, 19, -9);
      block(ctx, 2, -29, 5, 2, "#f2fcff");
      break;
    }
    case "bloom": { // Flowering pressure-pod outline; quick flare during fuse.
      const flare = flash ? 7 : limp * 2;
      poly(ctx, dark, -19, -6, -16, -19, -7, -32, 7, -32, 18, -23, 21, -10, 14, -3, 8, -6, 0, 2, -7, -5);
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 2 / 5 + 0.45;
        const x = Math.cos(a) * (12 + flare), y = -20 + Math.sin(a) * (11 + flare * 0.7);
        poly(ctx, flash ? "#ffae91" : "#b36acc", x, y - 5, x + 4, y, x + 1, y + 5, x - 4, y + 3);
      }
      coreLight(ctx, 3, -21, flash ? 6 : 3.4, flash ? "#ff987b" : "#dae987");
      break;
    }
    case "hunter": { // Kneels to wind up, then extends a double sickle.
      ctx.scale(mode === 2 ? 1.23 : 1, mode === 1 ? 0.84 : 1);
      poly(ctx, dark, -18, -3, -11, -26, 0, -37, 10, -36, 16, -30, 12, -17, 7, -6, 9, 2, 1, -2, -4, -15, -10, 0);
      poly(ctx, flash ? "#ffada8" : "#904967", -12, -12, -7, -28, 1, -34, 11, -31, 8, -20, 4, -12);
      const extension = mode === 2 ? 8 : 0;
      poly(ctx, "#f16a7b", 7, -20, 19 + extension, -23, 28 + extension, -17, 23 + extension, -16, 15, -17, 8, -11);
      poly(ctx, "#bd4f69", 9, -13, 20 + extension, -12, 23 + extension, -6, 19, -7, 9, -9);
      coreLight(ctx, 8, -29, 2.1, mode === 1 ? "#ffdb62" : "#ffa46b");
      break;
    }
  }
  ctx.restore();
  return true;
}

export function drawSurvivalInfected(ctx: CanvasRenderingContext2D, kind: 'carrier' | 'lurker' | 'spitter' | 'stalker' | 'shielder', scale: number, aim: number,
  phase: number, mode: number, ritual: number, hurt: number) {
  ctx.save()
  const lurking = kind === 'lurker'
  ctx.scale(scale,scale)
  ctx.scale(Math.cos(aim) < 0 ? -1 : 1,1)
  ctx.translate(0, Math.sin(phase*1.5)*(lurking && mode===0 ? .4 : 2))
  const shape=(color:string,...p:number[])=>{ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);ctx.closePath();ctx.fill()}
  if (lurking) {
    // خزندهٔ سایه: low dark ambush silhouette -> arched crimson spine wind-up -> stretched forward slash lunge -> recovery crouch
    const lift = mode === 0 ? 0 : mode === 1 ? 10 : mode === 2 ? 13 : 2;
    const stretch = mode === 2 ? 1.18 : 1;
    ctx.scale(stretch, mode === 2 ? 0.88 : 1);
    ctx.translate(mode === 2 ? 5 : 0, -lift);
    shape('#11161f', -25, 10 + lift, -22, 1, -14, -9, 3, -12, 16, -5, 24, 4 + lift, 22, 10 + lift, 14, 10 + lift, 11, 2, -10, 2, -16, 10 + lift);
    const bodyCol = hurt > 0 ? '#ffc4ca' : mode === 1 || mode === 2 ? '#5d2635' : '#35404f';
    shape(bodyCol, -23, 1, -17, -11, -5, -18, 10, -14, 20, -9, 22, -4, 12, 3, 7, -4, -8, -3);
    shape('#1d2430', -21, 2, -17, -9, -7, -16, -6, -7, 4, -3, 11, 2, 5, 4, -14, 2);
    // Razor crimson eyes & dorsal ambush spines on wind-up/lunge
    shape(mode === 0 ? '#a14b57' : '#ff3b4e', 8, -11, 18, -8, 15, -5, 9, -7);
    if (mode === 1 || mode === 2) {
      shape('#ff3b4e', -12, -17, -7, -25, -3, -16, 2, -23, 6, -15);
      if (mode === 2) shape('#ff3b4e', 16, -8, 28, -4, 18, -1); // slash claws
    }
  } else if (kind === 'spitter') {
    const swell = mode === 1 ? 3.5 + Math.sin(phase * 3) * 1.5 : Math.sin(phase * 0.9) * 1;
    // swollen dorsal acid sac + hunched shooter frame
    shape('#121c18', -16, 4, -14, -22, -4, -36, 12, -34, 15, -18, 12, 4, 4, 4, 1, -7, -6, 4);
    shape(hurt > 0 ? '#e6ffc7' : '#96ea44', -19 - swell, -20 - swell, -15, -39 - swell, -3, -37, -2, -19, -12, -13);
    shape('#cfff7b', -14 - swell * 0.5, -24 - swell * 0.5, -11, -34 - swell * 0.4, -5, -32, -6, -22);
    shape(hurt > 0 ? '#d8ffdf' : '#53947e', -4, -36, 11, -35, 16, -24, 9, -15, -5, -17);
    shape('#376455', -6, -18, 9, -17, 11, -4, 4, -4, 1, -10, -3, -4);
    shape('#e4ff98', 6, -30, 15, -28, 13, -24, 6, -25);
    if (mode === 1) {
      ctx.fillStyle = '#d7ff68';
      ctx.beginPath(); ctx.arc(13, -23, 3.8 + swell * 0.3, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'stalker') {
    const crouch = mode === 1 ? 5 : 0;
    const lunge = mode === 2 ? 7 : 0;
    ctx.translate(lunge, crouch);
    // angular predator blades + low crouched hunter torso
    shape('#1a0e20', -20, 4 - crouch, -14, -16, -22, -33, -6, -29, 4, -38, 18, -30, 21, -18, 11, -5, 16, 4 - crouch, 5, 4 - crouch, -2, -6, -10, 4 - crouch);
    shape(mode === 1 || mode === 2 ? '#ff83c5' : '#8f4477', -10, -29, -23, -38, -17, -24, -6, -21);
    shape(hurt > 0 ? '#ffd9ef' : '#b2598d', -8, -32, 8, -36, 18, -28, 13, -16, -4, -15, -11, -22);
    shape('#5c284e', -9, -16, 10, -16, 7, -4, -6, -5);
    shape('#ffe1f3', 7, -28, 17, -26, 14, -22, 8, -23);
    if (mode === 1) {
      ctx.fillStyle = '#ff83c5';
      ctx.fillRect(10, -20, 9, 2.5);
    }
  } else if (kind === 'shielder') {
    // سپردار: heavy armored flanker carrying wide reinforced riot shield in front
    const brace = Math.sin(phase * 0.8) * 1.1;
    // Bulky torso & helmet silhouette behind shield
    shape('#121821', -18, 8, -17, -22, -12, -38, 5, -40, 12, -26, 10, 8, 2, 8, -1, -4, -8, 8);
    shape(hurt > 0 ? '#ffd2d2' : '#3d4c5e', -14, -32, 4, -35, 8, -14, -11, -14);
    shape('#232c38', -13, -39, 3, -41, 6, -31, -12, -31); // helmet brow
    shape('#ff9f43', -2, -31, 6, -30, 5, -26, -2, -27); // orange visor slit
    // Wide armored front riot shield with bevel rim & caution stripe (flank from behind/side!)
    ctx.translate(0, brace);
    shape('#0d121a', 6, -41, 20, -37, 22, 3, 7, 7);
    shape(hurt > 0 ? '#ffdede' : '#5e738a', 8, -38, 18, -35, 19, 1, 9, 4);
    shape('#283442', 11, -33, 17, -31, 17, -3, 11, -1); // inner armor plate
    shape('#ff9f43', 10, -22, 18, -21, 18, -16, 10, -17); // amber industrial rivet stripe
    shape('#9fb4ca', 16, -34, 18, -33, 19, -2, 17, -1); // steel glint edge
  } else {
    // ناقل بار: heavy armored industrial hauler with dorsal capacitor pylons
    shape('#111720', -19, 9, -15, -15, -20, -26, -14, -39, 0, -42, 16, -34, 20, -21, 15, -10, 18, 10, 8, 11, 2, 3, -5, 10);
    shape(hurt > 0 ? '#ffd0d4' : '#3d4c59', -15, -32, -4, -40, 12, -37, 17, -27, 12, -15, 5, -11, -10, -15, -17, -22);
    shape('#222c38', -13, -28, 3, -29, 14, -23, 10, -16, 2, -11, -9, -16);
    // Visor
    shape(ritual > 0 ? '#ff3b4e' : '#ff9f43', 4, -24, 13, -23, 12, -19, 4, -20);
    // Capacitor pylons flare crimson during hazard deployment windup
    const pylonGlow = ritual > 0 ? '#ff3b4e' : '#ff9f43';
    shape(pylonGlow, -16, -41, -13, -57, -7, -48, -6, -38, -10, -35);
    shape(pylonGlow, -7, -40, -3, -57, 2, -55, 5, -39);
    shape('#2a3642', 2, -39, 8, -50, 12, -50, 14, -36);
    // Industrial power pack on chest/hip
    shape('#1c242e', -15, -13, 2, -8, 12, -12, 13, 1, 6, 5, -8, 4);
    shape(ritual > 0 ? '#ff3b4e' : '#2ee6d6', -9, -12, -4, -14, -1, -10, -4, -6, -9, -7);
  }
  ctx.restore()
}

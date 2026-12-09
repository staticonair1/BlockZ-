/**
 * render.ts — all canvas drawing for BlockZ II: world, entities, HUD and every screen.
 * NFT-card aesthetic: dark glass panels, rarity-gradient borders, neon glow.
 */

import {
  CHARACTERS, WEAPONS, UPGRADES, TALENTS, TALENT_BRANCH_META, RARITY_META,
  type CharacterDef, type WeaponDef, type UpgradeDef, type TalentDef,
  upgradeCost, isBossWave, bossForWave, xpNeed,
} from "./data";
import {
  drawHumanoid, drawMuzzle, drawCoin, drawGem, drawMedkit, drawCrate, drawBullet,
  drawXpOrb, drawNuke, drawVacuum, drawDoubler, drawGrenade, drawBeamFx, shadow, block,
} from "./sprites";
import type { Game } from "./game";

const BG = "#0b0e12";
const PANEL = "#12161d";
const PANEL_EDGE = "#232c38";
const INK = "#e8eef4";
const INK_DIM = "#8b98a8";

interface Btn { x: number; y: number; w: number; h: number; onTap: () => void }

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha = 0.92): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = PANEL;
  rr(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  rr(ctx, x, y, w, h, 14);
  ctx.stroke();
}

function txt(ctx: CanvasRenderingContext2D, s: string, x: number, y: number,
             size: number, color: string, align: CanvasTextAlign = "center",
             weight = 600, font = "system-ui, -apple-system, 'Segoe UI', sans-serif"): void {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(s, x, y);
}

function bar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
             frac: number, color: string, back = "#1a212b"): void {
  ctx.fillStyle = back;
  rr(ctx, x, y, w, h, h / 2);
  ctx.fill();
  if (frac > 0) {
    ctx.fillStyle = color;
    rr(ctx, x, y, Math.max(h, w * Math.max(0, Math.min(1, frac))), h, h / 2);
    ctx.fill();
  }
}

/** Standard button; registers into `btns`. */
function button(ctx: CanvasRenderingContext2D, btns: Btn[], g: Game,
                x: number, y: number, w: number, h: number,
                label: string, onTap: () => void, opts: { primary?: boolean; disabled?: boolean; small?: boolean; accent?: string } = {}): void {
  const { primary = false, disabled = false } = opts;
  ctx.save();
  ctx.globalAlpha = disabled ? 0.45 : 1;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (primary) {
    grad.addColorStop(0, opts.accent ?? "#35e0b0");
    grad.addColorStop(1, shadeHex(opts.accent ?? "#35e0b0", -60));
  } else {
    grad.addColorStop(0, "#1c2530");
    grad.addColorStop(1, "#141b24");
  }
  ctx.fillStyle = grad;
  rr(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = primary ? "rgba(255,255,255,0.35)" : PANEL_EDGE;
  ctx.lineWidth = 1.5;
  rr(ctx, x, y, w, h, 12);
  ctx.stroke();
  txt(ctx, label, x + w / 2, y + h / 2 + 1, opts.small ? 13 : 16, primary ? "#06251c" : INK, "center", 700);
  ctx.restore();
  if (!disabled) btns.push({ x, y, w, h, onTap });
  else btns.push({ x, y, w, h, onTap: () => g.audio.sfx("empty") });
}

function shadeHex(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const gg = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${gg},${b})`;
}

/** Rarity-gradient NFT frame. */
function rarityFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rarity: keyof typeof RARITY_META, r = 14): void {
  const meta = RARITY_META[rarity];
  ctx.save();
  ctx.shadowColor = meta.glow;
  ctx.shadowBlur = 16;
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, meta.color);
  grad.addColorStop(1, "#1a212b");
  ctx.strokeStyle = grad;
  ctx.lineWidth = 2.5;
  rr(ctx, x, y, w, h, r);
  ctx.stroke();
  ctx.restore();
}

// ================================================================ main render

export function render(ctx: CanvasRenderingContext2D, g: Game, dt: number): void {
  const W = window.innerWidth;
  const H = window.innerHeight;
  g.buttons = [];
  const btns = g.buttons;

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  let sx = 0, sy = 0;
  if (g.shakeT > 0) {
    sx = (Math.random() - 0.5) * g.shakeMag;
    sy = (Math.random() - 0.5) * g.shakeMag;
  }
  ctx.save();
  ctx.translate(-g.camX + sx, -g.camY + sy);
  renderWorld(ctx, g);
  renderEntities(ctx, g);
  ctx.restore();

  // permanent soft vignette for depth
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  switch (g.state) {
    case "profile": renderProfile(ctx, g, btns, W, H); break;
    case "profileNew": renderProfileNew(ctx, g, btns, W, H); break;
    case "title": renderTitle(ctx, g, btns, W, H); break;
    case "select": renderSelect(ctx, g, btns, W, H); break;
    case "arsenal": renderArsenal(ctx, g, btns, W, H); break;
    case "talents": renderTalents(ctx, g, btns, W, H); break;
    case "playing": renderHUD(ctx, g, btns, W, H); break;
    case "perk": renderHUD(ctx, g, btns, W, H); renderPerk(ctx, g, btns, W, H); break;
    case "shop": renderHUD(ctx, g, btns, W, H); renderShop(ctx, g, btns, W, H); break;
    case "paused": renderHUD(ctx, g, btns, W, H); renderPaused(ctx, g, btns, W, H); break;
    case "gameover": renderGameover(ctx, g, btns, W, H); break;
  }

  // nuke flash overlay
  if (g.nukeFlash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${g.nukeFlash * 0.85})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ================================================================ world

function renderWorld(ctx: CanvasRenderingContext2D, g: Game): void {
  const { w, h } = g.arenaSize();
  const m = g.map;
  ctx.fillStyle = m.floor;
  ctx.fillRect(0, 0, w, h);

  // grid
  ctx.strokeStyle = m.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 100) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = 0; y <= h; y += 100) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();

  // decorative voxel blocks
  for (const b of g.bgBlocks) {
    ctx.fillStyle = b.c;
    if (b.k) {
      // tall decoration: pillar / tree / rock column
      ctx.fillRect(b.x, b.y, b.s * 0.7, b.s * 1.8);
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.fillRect(b.x, b.y, b.s * 0.7, b.s * 0.3);
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fillRect(b.x, b.y + b.s * 1.5, b.s * 0.7, b.s * 0.3);
    } else {
      ctx.fillRect(b.x, b.y, b.s, b.s * 0.6);
      ctx.fillStyle = "rgba(255,255,255,0.03)";
      ctx.fillRect(b.x, b.y, b.s, b.s * 0.14);
    }
  }

  // obstacles (buildings / rocks / ruins)
  for (const o of g.obstacles) {
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(o.x + 6, o.y + 8, o.w, o.h);
    block(ctx, o.x, o.y, o.w, o.h, m.obstacleColor);
    ctx.fillStyle = m.obstacleTop;
    ctx.fillRect(o.x, o.y, o.w, Math.min(12, o.h * 0.25));
    ctx.strokeStyle = "rgba(0,0,0,0.35)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(o.x, o.y, o.w, o.h);
  }

  // walls
  ctx.strokeStyle = m.wall;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = m.wallGlow;
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, w - 8, h - 8);
}

// ================================================================ entities

function renderEntities(ctx: CanvasRenderingContext2D, g: Game): void {
  // damage zones under everything
  for (const z of g.zones) {
    if (!z.alive) continue;
    const a = Math.min(1, z.life / (z.maxLife * 0.4));
    ctx.save();
    ctx.globalAlpha = 0.28 * a;
    ctx.fillStyle = z.color;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.5 * a;
    ctx.strokeStyle = z.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(z.x, z.y, z.r * (0.9 + Math.sin(g.time * 5) * 0.06), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // pickups
  for (const p of g.pickups) {
    if (!p.alive) continue;
    shadow(ctx, p.x, p.y + 8, 9, 0.2);
    switch (p.kind) {
      case "coin": drawCoin(ctx, p.x, p.y, p.phase); break;
      case "gem": drawGem(ctx, p.x, p.y, p.phase); break;
      case "medkit": drawMedkit(ctx, p.x, p.y, p.phase); break;
      case "crate": drawCrate(ctx, p.x, p.y, p.phase); break;
      case "xp": drawXpOrb(ctx, p.x, p.y, p.phase); break;
      case "nuke": drawNuke(ctx, p.x, p.y, p.phase); break;
      case "vacuum": drawVacuum(ctx, p.x, p.y, p.phase); break;
      case "doubler": drawDoubler(ctx, p.x, p.y, p.phase); break;
      default: drawCrate(ctx, p.x, p.y, p.phase); break;
    }
  }

  // enemies
  for (const z of g.zombies) {
    if (!z.alive) continue;
    const scale = (z.def.radius / 17) * (z.elite ? 1.28 : 1) * (z.boss ? 1.15 : 1);
    shadow(ctx, z.x, z.y + 2, z.def.radius * (z.elite ? 1.3 : 1) * (z.boss ? 1.2 : 1), 0.3);
    ctx.save();
    ctx.translate(z.x, z.y);
    if (z.spawnT > 0) {
      ctx.globalAlpha = 1 - z.spawnT / 0.6;
      ctx.translate(0, -z.spawnT * 30);
    }
    const aimA = Math.atan2(g.py - z.y, g.px - z.x);
    drawHumanoid(ctx, {
      colors: {
        skin: z.def.colors.skin, skinDark: z.def.colors.skinDark,
        suit: z.def.colors.cloth, suitDark: z.def.colors.skinDark,
        accent: z.def.colors.cloth, visor: z.def.colors.eye,
      },
      hat: "none",
      aim: aimA,
      walkPhase: z.phase,
      moving: true,
      hurt: z.flash,
      scale,
      zombie: true,
      bigArms: z.kind === "brute" || z.kind === "boss" || z.kind === "tank",
      crawler: z.kind === "crawler",
      glow: z.boss ? z.boss.colors.glow : z.elite ? "#ffd24d" : undefined,
      alpha: z.kind === "ghost" ? 0.55 : undefined,
    });
    ctx.restore();

    // exploder fuse warning ring
    if (z.kind === "exploder" && z.fuseT > 0) {
      ctx.strokeStyle = `rgba(255,46,46,${0.5 + Math.sin(g.time * 30) * 0.3})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(z.x, z.y, z.fuseT / 0.5 * 105, 0, Math.PI * 2);
      ctx.stroke();
    }
    // necro shield ring
    if (z.boss?.attack === "necro" && z.shieldUp) {
      ctx.strokeStyle = `rgba(125,227,255,${0.55 + Math.sin(g.time * 6) * 0.2})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(z.x, z.y - 14, z.def.radius + 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    // boss telegraphs
    if (z.boss?.attack === "charge" && z.mode === 1) {
      ctx.save();
      ctx.strokeStyle = "rgba(255,176,46,0.5)";
      ctx.lineWidth = 5;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.moveTo(z.x, z.y);
      ctx.lineTo(z.x + Math.cos(z.angle) * 700, z.y + Math.sin(z.angle) * 700);
      ctx.stroke();
      ctx.restore();
    }
    if (z.boss?.attack === "beam" && z.mode === 1) {
      ctx.save();
      ctx.strokeStyle = "rgba(77,210,255,0.4)";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(z.x, z.y - 14);
      ctx.lineTo(z.x + Math.cos(z.angle) * 1100, z.y - 14 + Math.sin(z.angle) * 1100);
      ctx.stroke();
      ctx.restore();
    }
    // hp bar
    if (!z.boss && z.hp < z.maxHp) {
      const bw = z.def.radius * 2 * (z.elite ? 1.3 : 1);
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(z.x - bw / 2, z.y - z.def.radius * 2.6 - 14, bw, 4);
      ctx.fillStyle = z.elite ? "#ffd24d" : "#ff6b6b";
      ctx.fillRect(z.x - bw / 2, z.y - z.def.radius * 2.6 - 14, bw * Math.max(0, z.hp / z.maxHp), 4);
    }
  }

  // player
  if (g.state !== "gameover") {
    const lg = ctx.createRadialGradient(g.px, g.py, 10, g.px, g.py, 190);
    lg.addColorStop(0, g.map.lightColor);
    lg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = lg;
    ctx.fillRect(g.px - 190, g.py - 190, 380, 380);
    shadow(ctx, g.px, g.py + 2, 20, 0.34);
    ctx.save();
    ctx.translate(g.px, g.py);
    if (g.iframes > 0 && ((g.time * 20) | 0) % 2 === 0) ctx.globalAlpha = 0.4;
    drawHumanoid(ctx, {
      colors: g.char.colors,
      hat: g.char.hat,
      aim: g.aim,
      walkPhase: g.walkPhase,
      moving: g.moving,
      hurt: g.hurt,
      scale: 1,
    });
    ctx.restore();
    if (g.shieldT > 0) {
      ctx.strokeStyle = `rgba(110,231,160,${0.5 + Math.sin(g.time * 6) * 0.2})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(g.px, g.py - 16, 30, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // bullets
  for (const b of g.bullets) {
    if (!b.alive) continue;
    if (b.lob) {
      drawGrenade(ctx, b.x, b.y, 1 - b.life / 1.15);
    } else {
      drawBullet(ctx, b.x, b.y, Math.atan2(b.vy, b.vx), b.tracer, 14);
    }
  }
  // enemy bullets
  for (const b of g.ebullets) {
    if (!b.alive) continue;
    const c = b.poison ? "#b6ff4d" : "#b6ff4d";
    ctx.save();
    if (b.poison) { ctx.shadowColor = c; ctx.shadowBlur = 10; }
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.poison ? 6.5 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#eaffd0";
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // beam / lightning fx
  for (const b of g.beams) {
    if (!b.alive) continue;
    drawBeamFx(ctx, b.x1, b.y1, b.x2, b.y2, b.life, b.maxLife, b.color, b.width);
  }

  // particles
  for (const p of g.particles) {
    if (!p.alive) continue;
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // floating texts
  for (const t of g.texts) {
    if (!t.alive) continue;
    ctx.globalAlpha = Math.min(1, t.life);
    txt(ctx, t.txt, t.x, t.y, 15, t.color, "center", 700);
  }
  ctx.globalAlpha = 1;

  // crosshair (desktop, playing)
  if (g.state === "playing" && !g.input.isTouchDevice && g.input.mouseX !== null && g.input.mouseY !== null) {
    const mx = g.input.mouseX, my = g.input.mouseY;
    ctx.strokeStyle = "rgba(232,238,244,0.85)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(mx, my, 9, 0, Math.PI * 2);
    ctx.moveTo(mx - 14, my); ctx.lineTo(mx - 5, my);
    ctx.moveTo(mx + 5, my); ctx.lineTo(mx + 14, my);
    ctx.moveTo(mx, my - 14); ctx.lineTo(mx, my - 5);
    ctx.moveTo(mx, my + 5); ctx.lineTo(mx, my + 14);
    ctx.stroke();
  }
}

// ================================================================ HUD

function coinChip(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, color: string): number {
  ctx.fillStyle = "rgba(18,22,29,0.85)";
  rr(ctx, x, y, 96, 30, 15);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  rr(ctx, x, y, 96, 30, 15);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x + 16, y + 15, 7, 0, Math.PI * 2);
  ctx.fill();
  txt(ctx, label, x + 58, y + 16, 14, INK, "center", 700);
  return 96;
}

function renderHUD(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  const narrow = W < 700;

  // top-left: HP + XP + powers
  const hpW = narrow ? 176 : 240;
  panel(ctx, 12, 12, hpW, narrow ? 76 : 80, 0.85);
  txt(ctx, `${g.char.faName} • سطح ${g.level}`, 24, 28, 12, INK_DIM, "left", 600);
  bar(ctx, 24, 40, hpW - 50, 14, g.hp / g.maxHp, g.hp / g.maxHp > 0.35 ? "#6ee7a0" : "#ff6b6b");
  txt(ctx, `${Math.ceil(g.hp)} / ${g.maxHp}`, 24 + (hpW - 50) / 2, 48, 11, "#06251c", "center", 800);
  bar(ctx, 24, 60, hpW - 50, 7, g.xp / xpNeed(g.level), "#7de3ff");
  txt(ctx, "XP", 24 + hpW - 42, 64, 9, "#7de3ff", "left", 700);
  if (g.talentPoints > 0) txt(ctx, `+${g.talentPoints} تلنت`, 24, 78, 11, "#ffd24d", "left", 800);
  const powers: string[] = [];
  if (g.shieldT > 0) powers.push(`سپر ${g.shieldT.toFixed(0)}`);
  if (g.powerDmgT > 0) powers.push(`آسیب×۱.۵`);
  if (g.powerRateT > 0) powers.push(`شلیک×۱.۵`);
  if (g.powerSpeedT > 0) powers.push(`سرعت×۱.۴`);
  if (g.doublerT > 0) powers.push(`سکه×۲`);
  if (powers.length) txt(ctx, powers.join(" • "), 24, 90, 11, "#6ee7a0", "left", 600);

  if (narrow) {
    button(ctx, btns, g, W - 56, 12, 44, 40, "⏸", () => g.togglePause(), { small: true });
    panel(ctx, W / 2 - 90, 96, 180, 40, 0.85);
    txt(ctx, `موج ${g.wave} • مرحله ${g.stage}${isBossWave(g.wave) ? " — باس" : ""}`, W / 2, 110, 13, isBossWave(g.wave) ? "#ff2e88" : INK, "center", 800);
    const remainingM = g.zombiesLeft + g.zombies.filter((z) => z.alive).length;
    txt(ctx, `${remainingM} زامبی`, W / 2, 126, 11, INK_DIM, "center", 500);
    coinChip(ctx, W / 2 - 100, 144, String(g.wallet.coins), "#ffd24d");
    coinChip(ctx, W / 2 + 4, 144, String(g.wallet.gems), "#c084ff");
  } else {
    panel(ctx, W / 2 - 130, 12, 260, 46, 0.85);
    txt(ctx, `مرحله ${g.stage} — ${g.map.faName}`, W / 2, 25, 12, INK_DIM, "center", 600);
    txt(ctx, `موج ${g.wave}${isBossWave(g.wave) ? " — باس" : ""}`, W / 2, 43, 16, isBossWave(g.wave) ? "#ff2e88" : INK, "center", 800);
    const remaining = g.zombiesLeft + g.zombies.filter((z) => z.alive).length;
    txt(ctx, `${remaining} زامبی مانده`, W / 2, 70, 11, INK_DIM, "center", 500);

    coinChip(ctx, W - 208, 12, String(g.wallet.coins), "#ffd24d");
    coinChip(ctx, W - 104, 12, String(g.wallet.gems), "#c084ff");
    txt(ctx, `امتیاز ${g.score}`, W - 24, 58, 13, INK_DIM, "right", 600);
    txt(ctx, `رکورد ${g.highScore}`, W - 24, 76, 12, "#5d6b7c", "right", 500);
    button(ctx, btns, g, W - 56, 92, 44, 40, "⏸", () => g.togglePause(), { small: true });
  }

  // boss health bar
  if (g.bossAlive && g.bossRef) {
    const b = g.bossRef.boss!;
    const bw2 = Math.min(520, W * 0.6);
    const bx = W / 2 - bw2 / 2;
    panel(ctx, bx - 12, narrow ? 148 : 92, bw2 + 24, 44, 0.85);
    txt(ctx, `${b.faName} — ${b.title}`, W / 2, narrow ? 162 : 106, 13, b.colors.glow, "center", 800);
    bar(ctx, bx, narrow ? 172 : 116, bw2, 10, g.bossRef.hp / g.bossRef.maxHp, "#ff2e88");
  }

  // wave / stage banners
  if (g.waveBannerT > 0 && g.state === "playing") {
    const a = Math.min(1, g.waveBannerT / 0.5);
    ctx.globalAlpha = a;
    let label: string;
    let color: string;
    if (isBossWave(g.wave)) {
      const b = bossForWave(g.wave);
      label = `${b.faName} — ${b.title}`;
      color = b.colors.glow;
    } else if (g.wave % 5 === 1 && g.wave > 1) {
      label = `مرحله ${g.stage} — ${g.map.faName}`;
      color = "#35e0b0";
    } else {
      label = `موج ${g.wave}`;
      color = "#35e0b0";
    }
    txt(ctx, label, W / 2, H * 0.3, 40, color, "center", 900);
    ctx.globalAlpha = 1;
  }

  // weapon panel
  const slot = g.activeSlot();
  if (slot) {
    panel(ctx, 12, H - 74, 230, 62, 0.85);
    const d = slot.def;
    ctx.fillStyle = d.color;
    rr(ctx, 24, H - 60, 34, 34, 8);
    ctx.fill();
    txt(ctx, d.faName, 68, H - 48, 14, INK, "left", 700);
    if (slot.reloadT > 0) {
      bar(ctx, 68, H - 36, 130, 10, 1 - slot.reloadT / d.reloadTime, "#ffb02e");
      txt(ctx, "در حال تعویض خشاب…", 68, H - 18, 11, INK_DIM, "left", 500);
    } else {
      txt(ctx, `${slot.ammo} / ${d.magSize}`, 68, H - 30, 15, slot.ammo <= d.magSize * 0.25 ? "#ff6b6b" : INK, "left", 800);
      bar(ctx, 68, H - 20, 130, 6, slot.ammo / d.magSize, d.color);
    }
    if (g.secondary) {
      txt(ctx, g.usingSecondary ? "[Q] سلاح اصلی" : `[Q] ${g.secondary.def.faName} (موقت)`, 244, H - 30, 11, INK_DIM, "left", 600);
    }
  }

  // dash cooldown
  const dashFrac = g.dashCd <= 0 ? 1 : 1 - g.dashCd / g.dashCdMax();
  ctx.fillStyle = "rgba(18,22,29,0.85)";
  ctx.beginPath();
  ctx.arc(W / 2, H - 40, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = dashFrac >= 1 ? "#c084ff" : "#3a4656";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(W / 2, H - 40, 20, -Math.PI / 2, -Math.PI / 2 + dashFrac * Math.PI * 2);
  ctx.stroke();
  txt(ctx, "دش", W / 2, H - 40, 11, dashFrac >= 1 ? "#e9d5ff" : INK_DIM, "center", 700);

  if (g.input.isTouchDevice) {
    const st = g.input.stick;
    if (st.active) {
      ctx.strokeStyle = "rgba(232,238,244,0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(st.ox, st.oy, 52, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "rgba(53,224,176,0.5)";
      ctx.beginPath(); ctx.arc(st.x, st.y, 24, 0, Math.PI * 2); ctx.fill();
    }
    const aim = g.input.aim;
    if (aim.active) {
      ctx.strokeStyle = "rgba(255,107,107,0.4)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(aim.ox, aim.oy, 40, 0, Math.PI * 2); ctx.stroke();
      txt(ctx, "آتش!", aim.ox, aim.oy, 12, "#ff6b6b", "center", 800);
    }
  }
  if (g.secondary) {
    button(ctx, btns, g, 12, H - 116, 92, 34, "تعویض [Q]", () => g.swapWeapon(), { small: true });
  }

  // damage vignette
  if (g.hurt > 0) {
    const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75);
    grad.addColorStop(0, "rgba(255,40,40,0)");
    grad.addColorStop(1, `rgba(255,40,40,${0.4 * g.hurt})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
  if (g.hp / g.maxHp < 0.3 && g.state === "playing") {
    const a = 0.12 + Math.sin(g.time * 5) * 0.08;
    const grad = ctx.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.8);
    grad.addColorStop(0, "rgba(255,40,40,0)");
    grad.addColorStop(1, `rgba(255,40,40,${a})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
}

// ================================================================ profiles

function renderProfile(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.9)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "بلاک‌زد ۲ — انتخاب کاربر", W / 2, 64, 28, INK, "center", 900);
  txt(ctx, "هر کاربر پیشرفت، سکه و تلنت مخصوص خودش را دارد", W / 2, 96, 13, INK_DIM, "center", 500);

  const listW = Math.min(520, W - 40);
  let y = 140;
  if (g.profiles.list.length === 0) {
    txt(ctx, "هنوز کاربری نساخته‌ای — اولین قهرمان را بساز!", W / 2, y + 40, 15, INK_DIM, "center", 600);
    y += 90;
  }
  for (const p of g.profiles.list) {
    const save = g.profiles.readSave(p.id);
    const active = g.profiles.currentId === p.id;
    ctx.save();
    if (active) { ctx.shadowColor = p.color; ctx.shadowBlur = 18; }
    panel(ctx, W / 2 - listW / 2, y, listW, 84, 0.95);
    ctx.restore();
    if (active) {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      rr(ctx, W / 2 - listW / 2, y, listW, 84, 14);
      ctx.stroke();
    }
    // avatar block
    block(ctx, W / 2 - listW / 2 + 18, y + 18, 48, 48, p.color);
    txt(ctx, p.name.slice(0, 1), W / 2 - listW / 2 + 42, y + 43, 22, "#0b0e12", "center", 900);
    txt(ctx, p.name, W / 2 - listW / 2 + 84, y + 26, 17, INK, "left", 800);
    txt(ctx, `سطح ${save.level} • سکه ${save.coins} • رکورد ${save.highScore} • بهترین موج ${save.bestWave}`, W / 2 - listW / 2 + 84, y + 50, 12, INK_DIM, "left", 500);
    txt(ctx, active ? "کاربر فعلی" : "انتخاب", W / 2 + listW / 2 - 90, y + 30, 13, active ? p.color : "#7de3ff", "center", 800);
    // actions
    btns.push({ x: W / 2 + listW / 2 - 150, y: y + 10, w: 120, h: 64, onTap: () => { if (!active) g.switchProfile(p.id); } });
    btns.push({
      x: W / 2 + listW / 2 - 34, y: y + 10, w: 26, h: 26,
      onTap: () => { g.profiles.remove(p.id); if (!g.profiles.current) g.state = "profile"; else g.loadProfile(); },
    });
    txt(ctx, "✕", W / 2 + listW / 2 - 21, y + 24, 14, "#ff6b6b", "center", 800);
    y += 98;
  }

  button(ctx, btns, g, W / 2 - 130, y + 12, 260, 52, "＋ کاربر جدید", () => { g.audio.sfx("ui"); g.newName = "قهرمان " + (g.profiles.list.length + 1); g.state = "profileNew"; }, { primary: true });
}

function renderProfileNew(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.92)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "قهرمان جدید", W / 2, H * 0.3, 26, INK, "center", 900);
  txt(ctx, "اسمش را بنویس (با صفحه‌کلید) و تأیید کن", W / 2, H * 0.3 + 36, 13, INK_DIM, "center", 500);

  const bw = Math.min(400, W - 60);
  panel(ctx, W / 2 - bw / 2, H * 0.42, bw, 64, 0.96);
  const cursor = ((g.time * 2) | 0) % 2 === 0 ? "|" : "";
  txt(ctx, g.newName + cursor, W / 2 - bw / 2 + 20, H * 0.42 + 33, 20, INK, "left", 700);
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.42 + 84, bw, 52, "ساخت کاربر و شروع", () => g.createProfile(), { primary: true });
  button(ctx, btns, g, W / 2 - 100, H * 0.42 + 150, 200, 44, "بازگشت", () => { g.audio.sfx("ui"); g.state = "profile"; });
  txt(ctx, "Esc برای لغو", W / 2, H * 0.42 + 212, 11, "#5d6b7c", "center", 500);
}

// ================================================================ title

function renderTitle(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.55)";
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2;
  txt(ctx, "BLOCKZ II", cx, H * 0.16, Math.min(68, W * 0.13), INK, "center", 900,
    "ui-monospace, SFMono-Regular, Menlo, monospace");
  const lg = ctx.createLinearGradient(cx - 200, 0, cx + 200, 0);
  lg.addColorStop(0, "#35e0b0");
  lg.addColorStop(0.5, "#b46bff");
  lg.addColorStop(1, "#ff2e88");
  ctx.fillStyle = lg;
  ctx.fillRect(cx - Math.min(200, W * 0.32), H * 0.16 + 42, Math.min(400, W * 0.64), 3);
  txt(ctx, "شهر سقوط‌کرده — بقا، تلنت و غنائم", cx, H * 0.16 + 68, 15, INK_DIM, "center", 500);
  txt(ctx, "هر ۵ موج یک مرحله و یک باس تازه", cx, H * 0.16 + 92, 13, "#5d6b7c", "center", 500);

  // profile chip
  const chipW = 280;
  panel(ctx, cx - chipW / 2, H * 0.16 + 116, chipW, 44, 0.9);
  block(ctx, cx - chipW / 2 + 10, H * 0.16 + 126, 24, 24, g.profileColor);
  txt(ctx, g.profileName, cx - chipW / 2 + 46, H * 0.16 + 132, 14, INK, "left", 800);
  txt(ctx, `سطح ${g.level} • ${g.wallet.coins}🪙 • ${g.wallet.gems}💎 • رکورد ${g.highScore}`, cx - chipW / 2 + 46, H * 0.16 + 150, 11, INK_DIM, "left", 500);

  // hero diorama
  const dy = H * 0.52;
  ctx.save();
  ctx.translate(cx - 150, dy);
  drawHumanoid(ctx, {
    colors: CHARACTERS[0].colors, hat: "cap", aim: -0.5, walkPhase: g.time * 6, moving: true, hurt: 0, scale: 2.0,
  });
  ctx.restore();
  ctx.save();
  ctx.translate(cx + 150, dy);
  drawHumanoid(ctx, {
    colors: { skin: "#7a5fa8", skinDark: "#4e3a70", suit: "#2a2136", suitDark: "#4e3a70", accent: "#2a2136", visor: "#ff2e88" },
    hat: "none", aim: Math.PI + 0.5, walkPhase: g.time * 6 + 2, moving: true, hurt: 0, scale: 2.3, zombie: true, bigArms: true, glow: "#ff2e88",
  });
  ctx.restore();
  if (((g.time * 8) | 0) % 3 === 0) drawMuzzle(ctx, cx - 150 + Math.cos(-0.5) * 70, dy - 28 + Math.sin(-0.5) * 70, 12, "#ffd9a0");

  const bw = Math.min(280, W * 0.7);
  button(ctx, btns, g, cx - bw / 2, H * 0.68, bw, 54, "شروع بازی", () => { g.audio.sfx("ui"); g.state = "select"; }, { primary: true });
  button(ctx, btns, g, cx - bw / 2, H * 0.68 + 64, bw, 46, "آرسنال و سلاح‌ها", () => { g.audio.sfx("ui"); g.state = "arsenal"; });
  const talentLabel = g.talentPoints > 0 ? `تلنت‌ها (+${g.talentPoints} امتیاز)` : "تلنت‌ها";
  button(ctx, btns, g, cx - bw / 2, H * 0.68 + 120, bw, 46, talentLabel, () => { g.audio.sfx("ui"); g.prevState = "title"; g.state = "talents"; }, { accent: g.talentPoints > 0 ? "#ffd24d" : undefined });
  button(ctx, btns, g, cx - bw / 2, H * 0.68 + 176, bw, 42, "تغییر کاربر", () => { g.audio.sfx("ui"); g.state = "profile"; }, { small: true });

  txt(ctx, `kill های کل: ${g.totalKills}   •   بهترین موج: ${g.bestWave}`, cx, H * 0.68 + 238, 13, INK_DIM, "center", 600);

  if (!g.input.isTouchDevice) {
    txt(ctx, "WASD حرکت • موس نشانه‌گیری • کلیک شلیک • Shift/Space دش • R خشاب • Q تعویض • M صدا", cx, H - 24, 12, "#5d6b7c", "center", 500);
  } else {
    txt(ctx, "نیم‌صفحه چپ: حرکت • نیم‌صفحه راست: نشانه‌گیری + آتش", cx, H - 24, 12, "#5d6b7c", "center", 500);
  }
  button(ctx, btns, g, 16, H - 60, 44, 40, g.audio.muted ? "🔇" : "🔊", () => { g.audio.toggleMute(); }, { small: true });
}

// ================================================================ character select

function statBar(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, frac: number, color: string): void {
  txt(ctx, label, x, y, 11, INK_DIM, "right", 600);
  bar(ctx, x + 8, y - 5, 80, 8, frac, color);
}

function renderSelect(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.72)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "انتخاب کاراکتر", W / 2, 46, 25, INK, "center", 800);
  txt(ctx, "هر قهرمان یک قابلیت منحصربه‌فرد دارد", W / 2, 74, 13, INK_DIM, "center", 500);

  const cols = W > 640 ? 3 : 2;
  const cardW = Math.min(210, (W - 60 - (cols - 1) * 14) / cols);
  const cardH = 216;
  const total = cardW * cols + 14 * (cols - 1);
  const x0 = (W - total) / 2;
  const y0 = 96;

  CHARACTERS.forEach((c, i) => {
    const col = i % cols;
    const row = (i / cols) | 0;
    const x = x0 + col * (cardW + 14);
    const y = y0 + row * (cardH + 14);
    const selected = g.selectedChar === c.id;
    ctx.save();
    if (selected) { ctx.shadowColor = RARITY_META[c.rarity].glow; ctx.shadowBlur = 22; }
    panel(ctx, x, y, cardW, cardH, 0.96);
    rarityFrame(ctx, x, y, cardW, cardH, c.rarity);
    ctx.restore();

    ctx.save();
    ctx.translate(x + cardW / 2, y + cardH * 0.62);
    ctx.translate(0, Math.sin(g.time * 2 + i) * 3);
    drawHumanoid(ctx, {
      colors: c.colors, hat: c.hat, aim: -Math.PI / 2 + Math.sin(g.time + i) * 0.2,
      walkPhase: g.time * 2, moving: false, hurt: 0, scale: Math.min(1.5, cardW / 120),
    });
    ctx.restore();

    txt(ctx, c.name, x + cardW / 2, y + 20, 15, INK, "center", 900, "ui-monospace, Menlo, monospace");
    txt(ctx, c.serial, x + cardW / 2, y + 38, 10, INK_DIM, "center", 600, "ui-monospace, Menlo, monospace");
    const meta = RARITY_META[c.rarity];
    txt(ctx, meta.faLabel, x + cardW / 2, y + 55, 11, meta.color, "center", 800);

    statBar(ctx, x + cardW / 2 - 44, y + cardH - 64, "جان", c.hp / 175, "#6ee7a0");
    statBar(ctx, x + cardW / 2 - 44, y + cardH - 48, "سرعت", c.speed / 258, "#3ec6ff");
    txt(ctx, c.passiveFa, x + cardW / 2, y + cardH - 26, 10, "#ffd24d", "center", 600);
    txt(ctx, c.faName, x + cardW / 2, y + cardH - 10, 12, INK, "center", 700);

    btns.push({
      x, y, w: cardW, h: cardH,
      onTap: () => { g.selectedChar = c.id; g.save(); g.audio.sfx("ui"); },
    });
    if (selected) {
      ctx.fillStyle = meta.color;
      rr(ctx, x + cardW / 2 - 40, y - 11, 80, 22, 11);
      ctx.fill();
      txt(ctx, "انتخاب شد", x + cardW / 2, y, 11, "#0b0e12", "center", 800);
    }
  });

  const rows = Math.ceil(CHARACTERS.length / cols);
  const by = y0 + rows * (cardH + 14) + 8;
  const bw = Math.min(240, W * 0.4);
  if (by + 60 < H) {
    button(ctx, btns, g, W / 2 - bw - 10, by, bw, 50, "مبارزه!", () => g.startRun(), { primary: true });
    button(ctx, btns, g, W / 2 + 10, by, bw, 50, "بازگشت", () => { g.audio.sfx("ui"); g.state = "title"; });
  } else {
    button(ctx, btns, g, W - 130, H - 62, 118, 46, "مبارزه!", () => g.startRun(), { primary: true });
    button(ctx, btns, g, 12, H - 62, 118, 46, "بازگشت", () => { g.audio.sfx("ui"); g.state = "title"; });
  }
}

// ================================================================ arsenal

function renderArsenal(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.72)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "آرسنال", W / 2, 40, 25, INK, "center", 800);
  txt(ctx, "۱۱ سلاح — با سکه بازشان کن، با باس‌ها امتحانشان کن", W / 2, 66, 12, INK_DIM, "center", 500);
  coinChip(ctx, W / 2 - 110, 84, String(g.wallet.coins), "#ffd24d");
  coinChip(ctx, W / 2 + 14, 84, String(g.wallet.gems), "#c084ff");

  const cols = W > 1050 ? 4 : W > 680 ? 3 : 2;
  const cardW = Math.min(230, (W - 40 - (cols - 1) * 12) / cols);
  const cardH = 196;
  const rows = Math.ceil(WEAPONS.length / cols);
  const totalW = cardW * cols + 12 * (cols - 1);
  const x0 = (W - totalW) / 2;
  const y0 = 126;

  WEAPONS.forEach((w, i) => {
    const col = i % cols;
    const row = (i / cols) | 0;
    const x = x0 + col * (cardW + 12);
    const y = y0 + row * (cardH + 12);
    const unlocked = g.unlocked.has(w.id);
    const selected = g.selectedWeapon === w.id;
    ctx.save();
    if (selected) { ctx.shadowColor = RARITY_META[w.rarity].glow; ctx.shadowBlur = 20; }
    panel(ctx, x, y, cardW, cardH, 0.96);
    rarityFrame(ctx, x, y, cardW, cardH, w.rarity);
    ctx.restore();

    const meta = RARITY_META[w.rarity];
    txt(ctx, w.faName, x + cardW / 2, y + 16, 13, INK, "center", 800);
    txt(ctx, meta.faLabel, x + cardW / 2, y + 45, 10, meta.color, "center", 800);

    // gun glyph
    ctx.save();
    ctx.translate(x + cardW / 2, y + 76);
    ctx.fillStyle = "#2c3540";
    ctx.fillRect(-34, -6, 52, 10);
    ctx.fillRect(8, -4, 22, 5);
    ctx.fillRect(-20, 4, 10, 12);
    ctx.fillStyle = w.color;
    ctx.fillRect(2, -9, 14, 4);
    ctx.fillRect(30, -3, 8, 3);
    ctx.restore();

    statBar(ctx, x + cardW / 2 - 46, y + 116, "آسیب", w.damage / 90, "#ff6b6b");
    statBar(ctx, x + cardW / 2 - 46, y + 132, "شلیک", w.fireRate / 18, "#3ec6ff");
    statBar(ctx, x + cardW / 2 - 46, y + 148, "خشاب", w.magSize / 90, "#6ee7a0");

    const label = selected ? "✓ انتخاب شده" : unlocked ? "انتخاب" : `باز کردن — ${w.price} سکه`;
    const afford = unlocked || g.wallet.coins >= w.price;
    button(ctx, btns, g, x + 12, y + cardH - 38, cardW - 24, 30, label, () => { g.buyWeapon(w); }, { small: true, primary: selected, disabled: !afford && !unlocked });
  });

  const gridBottom = y0 + rows * (cardH + 12);
  const by = gridBottom + 8 < H - 60 ? gridBottom + 8 : H - 60;
  button(ctx, btns, g, W / 2 - 100, by, 200, 46, "بازگشت", () => { g.audio.sfx("ui"); g.state = "title"; });
}

// ================================================================ talents

function renderTalents(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.8)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "درخت تلنت", W / 2, 42, 25, INK, "center", 900);
  txt(ctx, `با بالا رفتن سطح، امتیاز تلنت می‌گیری — هر خرید ۱ امتیاز`, W / 2, 68, 12, INK_DIM, "center", 500);
  // points badge
  ctx.save();
  ctx.shadowColor = "#ffd24d"; ctx.shadowBlur = 14;
  panel(ctx, W / 2 - 70, 84, 140, 40, 0.95);
  ctx.restore();
  txt(ctx, `⭐ ${g.talentPoints} امتیاز`, W / 2, 105, 16, "#ffd24d", "center", 900);

  const branches = ["offense", "defense", "utility"] as const;
  const cols = W > 640 ? 3 : 1;
  const colW = Math.min(300, (W - 40 - (cols - 1) * 14) / cols);
  const x0 = (W - (colW * cols + 14 * (cols - 1))) / 2;
  const y0 = 142;
  const cardH = 108;

  branches.forEach((br, bi) => {
    const bx = x0 + bi * (colW + 14);
    const meta = TALENT_BRANCH_META[br];
    txt(ctx, meta.faName, bx + colW / 2, y0 + 4, 15, meta.color, "center", 900);
    const list = TALENTS.filter((t) => t.branch === br);
    list.forEach((t, i) => {
      const y = y0 + 20 + i * (cardH + 10);
      const lvl = g.talentLevel(t.id);
      const maxed = lvl >= t.max;
      panel(ctx, bx, y, colW, cardH, 0.94);
      ctx.strokeStyle = meta.color + "55";
      ctx.lineWidth = 1.5;
      rr(ctx, bx, y, colW, cardH, 12);
      ctx.stroke();
      txt(ctx, t.icon, bx + 26, y + 26, 20, INK, "center", 600);
      txt(ctx, t.faName, bx + 50, y + 20, 14, INK, "left", 800);
      txt(ctx, t.desc, bx + colW / 2, y + 46, 11, INK_DIM, "center", 500);
      for (let p = 0; p < t.max; p++) {
        ctx.fillStyle = p < lvl ? meta.color : "#232c38";
        ctx.fillRect(bx + colW / 2 - (t.max * 10) / 2 + p * 10, y + 62, 7, 7);
      }
      const afford = g.talentPoints >= 1 && !maxed;
      button(ctx, btns, g, bx + 12, y + cardH - 32, colW - 24, 24,
        maxed ? "حداکثر" : "آپگرید (۱ امتیاز)",
        () => { g.buyTalent(t); }, { small: true, primary: afford, disabled: !afford });
    });
  });

  button(ctx, btns, g, W / 2 - 100, H - 62, 200, 46, "بازگشت", () => { g.audio.sfx("ui"); g.state = "title"; });
}

// ================================================================ perk choice

function renderPerk(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.82)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "یک پاداش انتخاب کن", W / 2, H * 0.16, 26, "#ffd24d", "center", 900);
  txt(ctx, "پاداش‌های این موج — تا پایان بازی با تو می‌مانند", W / 2, H * 0.16 + 32, 13, INK_DIM, "center", 500);

  const n = g.perkChoices.length;
  const cardW = Math.min(230, (W - 60 - (n - 1) * 16) / Math.max(n, 1));
  const cardH = 210;
  const total = cardW * n + 16 * (n - 1);
  const x0 = (W - total) / 2;
  const y0 = H * 0.32;

  g.perkChoices.forEach((p, i) => {
    const x = x0 + i * (cardW + 16);
    ctx.save();
    ctx.shadowColor = "rgba(255,210,77,0.4)";
    ctx.shadowBlur = 18;
    panel(ctx, x, y0, cardW, cardH, 0.96);
    ctx.restore();
    ctx.strokeStyle = "#ffd24d";
    ctx.lineWidth = 2;
    rr(ctx, x, y0, cardW, cardH, 14);
    ctx.stroke();
    txt(ctx, p.icon, x + cardW / 2, y0 + 52, 42, INK, "center", 600);
    txt(ctx, p.faName, x + cardW / 2, y0 + 100, 17, "#ffd24d", "center", 900);
    wrapText(ctx, p.desc, x + cardW / 2, y0 + 132, cardW - 28, 13, INK_DIM);
    btns.push({ x, y: y0, w: cardW, h: cardH, onTap: () => g.pickPerk(p) });
  });

  txt(ctx, `پاداش‌های فعلی: ${[...g.perks].length ? [...g.perks].map((id) => PERK_NAME(id)).join("، ") : "هیچ"}`, W / 2, y0 + cardH + 36, 12, INK_DIM, "center", 500);
}

function PERK_NAME(id: string): string {
  switch (id) {
    case "vampire": return "خون‌آشام";
    case "merchant": return "تاجر";
    case "feet": return "پاهای سبک";
    case "thorns": return "خارها";
    case "doubler": return "دست چپ";
    case "greed": return "چشم عقاب";
    case "hunter": return "شکارچی";
    case "tough": return "پوست سنگی";
    case "lucky": return "اقبال";
    default: return id;
  }
}

function wrapText(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, size: number, color: string): void {
  ctx.font = `500 ${size}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const words = s.split(" ");
  let line = "";
  let ly = y;
  for (const wd of words) {
    const test = line ? line + " " + wd : wd;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, ly);
      line = wd;
      ly += size + 6;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, ly);
}

// ================================================================ shop

function renderShop(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.82)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, `موج ${g.wave} پاک شد!`, W / 2, 44, 24, "#35e0b0", "center", 900);
  txt(ctx, "قبل از موج بعدی خودت را تقویت کن", W / 2, 70, 12, INK_DIM, "center", 500);
  coinChip(ctx, W / 2 - 48, 86, String(g.wallet.coins), "#ffd24d");

  const cols = W > 700 ? 3 : 2;
  const rows = Math.ceil(UPGRADES.length / cols);
  const availH = H - 200 - 66;
  const cardH = Math.max(74, Math.min(106, (availH - rows * 10) / rows));
  const cardW = Math.min(250, (W - 40 - (cols - 1) * 12) / cols);
  const totalW = cardW * cols + 12 * (cols - 1);
  const x0 = (W - totalW) / 2;
  const y0 = 126;

  UPGRADES.forEach((u, i) => {
    const col = i % cols;
    const row = (i / cols) | 0;
    const x = x0 + col * (cardW + 12);
    const y = y0 + row * (cardH + 10);
    const lvl = g.upgrades[u.id] ?? 0;
    const maxed = lvl >= u.max;
    const cost = maxed ? 0 : upgradeCost(u, lvl);
    const afford = maxed || g.wallet.coins >= cost;

    panel(ctx, x, y, cardW, cardH, 0.94);
    txt(ctx, u.icon, x + cardW - 22, y + 20, 14, "#35e0b0", "center", 900, "ui-monospace, Menlo, monospace");
    txt(ctx, u.faName, x + cardW / 2, y + 19, 14, INK, "center", 800);
    txt(ctx, u.desc, x + cardW / 2, y + 41, 10.5, INK_DIM, "center", 500);
    const pipY = y + cardH - 48;
    for (let p = 0; p < u.max; p++) {
      ctx.fillStyle = p < lvl ? "#35e0b0" : "#232c38";
      ctx.fillRect(x + cardW / 2 - (u.max * 9) / 2 + p * 9, pipY, 6, 6);
    }
    const label = maxed ? "حداکثر" : `${cost} سکه`;
    button(ctx, btns, g, x + 10, y + cardH - 32, cardW - 20, 24, label, () => { g.buyUpgrade(u); }, { small: true, primary: lvl === 0 && afford, disabled: maxed || !afford });
  });

  const by = y0 + rows * (cardH + 10) + 8;
  const bw = Math.min(190, (W - 60) / 3);
  const healDisabled = g.hp >= g.maxHp || g.wallet.coins < 40;
  button(ctx, btns, g, W / 2 - bw - 12, by, bw, 48, `التیام +۵۰ (۴۰🪙)`, () => { g.buyHeal(); }, { small: true, disabled: healDisabled });
  button(ctx, btns, g, W / 2 - bw / 2, by, bw, 48, `صندوق شانسی (${g.crateCost()}🪙)`, () => { g.buyMysteryCrate(); }, { small: true, accent: "#ffd24d", disabled: g.wallet.coins < g.crateCost() });
  button(ctx, btns, g, W / 2 + 12, by, bw, 48, `موج بعدی ←`, () => g.closeShop(), { primary: true });
}

// ================================================================ pause / gameover

function renderPaused(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.7)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "توقف", W / 2, H * 0.24, 32, INK, "center", 900);
  txt(ctx, `موج ${g.wave} • مرحله ${g.stage} • ${g.kills} کشتار`, W / 2, H * 0.24 + 34, 13, INK_DIM, "center", 600);
  const bw = Math.min(240, W * 0.6);
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.34, bw, 50, "ادامه (Esc)", () => g.togglePause(), { primary: true });
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.34 + 62, bw, 46, `${g.audio.muted ? "صدا: خاموش" : "صدا: روشن"} (M)`, () => { g.audio.toggleMute(); });
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.34 + 118, bw, 46, "تلنت‌ها", () => { g.audio.sfx("ui"); g.prevState = "paused"; g.state = "talents"; });
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.34 + 174, bw, 46, "شروع دوباره", () => { g.audio.sfx("ui"); g.startRun(); });
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.34 + 230, bw, 46, "خروج به منو", () => { g.audio.sfx("ui"); g.state = "title"; g.audio.startMusic(0); });
}

function renderGameover(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.75)";
  ctx.fillRect(0, 0, W, H);
  const isRecord = g.score >= g.highScore && g.score > 0;
  txt(ctx, "بازی تمام شد", W / 2, H * 0.14, 36, "#ff6b6b", "center", 900);
  if (isRecord) txt(ctx, "رکورد جدید!", W / 2, H * 0.14 + 38, 18, "#ffb02e", "center", 800);

  panel(ctx, W / 2 - 170, H * 0.24, 340, 220, 0.94);
  const coinsEarned = g.wallet.coins - g.coinsAtRunStart;
  const rows: Array<[string, string]> = [
    ["امتیاز", String(g.score)],
    ["مرحله / موج", `${g.stage} / ${g.wave}`],
    ["کشتار", String(g.kills)],
    ["سکهٔ این بازی", (coinsEarned >= 0 ? "+" : "") + String(coinsEarned)],
    ["سکه / جم کل", `${g.wallet.coins} / ${g.wallet.gems}`],
    ["سطح / XP", `${g.level} (${g.xp}/${xpNeed(g.level)})`],
    ["تلنت‌های بازمانده", String(g.talentPoints)],
  ];
  rows.forEach(([k, v], i) => {
    txt(ctx, k, W / 2 + 130, H * 0.24 + 24 + i * 28, 14, INK_DIM, "right", 600);
    txt(ctx, v, W / 2 - 130, H * 0.24 + 24 + i * 28, 15, INK, "left", 800);
  });

  const bw = Math.min(240, W * 0.6);
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.62, bw, 50, "دوباره بازی کن", () => { g.audio.sfx("ui"); g.state = "select"; }, { primary: true });
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.62 + 62, bw, 46, "تلنت‌ها", () => { g.audio.sfx("ui"); g.prevState = "title"; g.state = "talents"; });
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.62 + 118, bw, 46, "منوی اصلی", () => { g.audio.sfx("ui"); g.state = "title"; });
}

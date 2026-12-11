import { CAMPAIGN_MAPS, CAMPAIGN_WAVES } from "./campaign";
import { ORBITAL_KILLS, ORBITAL_MIN_WAVE } from "./escalation";
/**
 * render.ts — all canvas drawing for BlockZ II: world, entities, HUD and every screen.
 * Industrial Eclipse: warm emergency signal, rough violet steel, local combat tells.
 */

import {
  CHARACTERS, WEAPONS, UPGRADES, TALENTS, TALENT_BRANCH_META, RARITY_META,
  type CharacterDef, type WeaponDef, type UpgradeDef, type TalentDef,
  upgradeCost, isBossWave, bossForWave, xpNeed,
} from "./data";
import {
  survivalPanorama, drawSurvivalInfected, drawCampaignInfected, drawHumanoid, drawEclipseBoss, type EclipsePose, drawMuzzle, drawCoin, drawGem, drawMedkit, drawCrate, drawBullet,
  drawXpOrb, drawNuke, drawVacuum, drawDoubler, drawGrenade, drawBeamFx, shadow, block,
} from "./sprites";
import { DS, drawUiIcon, type UiIconKind } from "./uiTokens";
import controlRoomArtUrl from "../assets/images/control_room_blackout_1796891513725.jpg";
import sectorGridArtUrl from "../assets/images/sector_grid_card_1796891515227.jpg";
import type { Game } from "./game";

const BG = "#0b0f16";
const PANEL = "#121822";
const PANEL_EDGE = "#35465c";
const INK = "#edf2f7";
const INK_DIM = "#9fb0c4";
const CYAN = "#2ee6d6";   // interactable equipment / safe power node
const AMBER = "#ff9f43";  // rewards / supply / risky overdrive
const TEAL = "#2ee6d6";
const ALERT = "#ff3b4e";  // real threats & danger telegraphs
const HUD_VIOLET = "#8c9eff";
const PANEL_LINE = "#566e8a";
const faDigits = (n: number | string): string => String(n).replace(/[0-9]/g, c => "۰۱۲۳۴۵۶۷۸۹"[Number(c)]);

const loadedImages = new Map<string, HTMLImageElement>();
function getArtImage(url: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  let img = loadedImages.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    loadedImages.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}
function drawImageCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number): void {
  const ir = img.naturalWidth / img.naturalHeight;
  const tr = w / h;
  let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
  if (tr > ir) {
    sh = img.naturalWidth / tr;
    sy = (img.naturalHeight - sh) * 0.5;
  } else {
    sw = img.naturalHeight * tr;
    sx = (img.naturalWidth - sw) * 0.5;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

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

function platePath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cut: number): void {
  const d = Math.max(0, Math.min(cut, w / 4, h / 4));
  ctx.beginPath(); ctx.moveTo(x + d, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - d);
  ctx.lineTo(x + w - d, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + d); ctx.closePath();
}
function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, alpha = 0.94): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = PANEL;
  platePath(ctx, x, y, w, h, 9); ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1;
  ctx.stroke();
  ctx.strokeStyle = PANEL_LINE;
  ctx.globalAlpha *= 0.63;
  ctx.beginPath(); ctx.moveTo(x + 9, y + 1); ctx.lineTo(x + Math.min(w * 0.28, 38), y + 1); ctx.stroke();
  ctx.restore();
}

function txt(ctx: CanvasRenderingContext2D, s: string, x: number, y: number,
             size: number, color: string, align: CanvasTextAlign = "center",
             weight = 600, font: string = DS.font.sans): void {
  const rtl = /[؀-ۿ]/.test(s);
  ctx.save();
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(rtl ? faDigits(s) : s, x, y);
  ctx.restore();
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

/** Standard button; supports normal / pressed / selected / focused / disabled + vector icons. */
function button(ctx: CanvasRenderingContext2D, btns: Btn[], g: Game,
                x: number, y: number, w: number, h: number,
                label: string, onTap: () => void,
                opts: { primary?: boolean; disabled?: boolean; small?: boolean; accent?: string; selected?: boolean; icon?: UiIconKind } = {}): void {
  const { primary = false, disabled = false, selected = false, icon } = opts;
  const idx = btns.length;
  const pressed = g.pressedBtnIdx === idx && g.pressedBtnT > 0;
  const focused = g.focusedBtnIdx === idx;
  const yy = pressed ? y + 1.5 : y;

  ctx.save();
  ctx.globalAlpha = disabled ? 0.56 : 1;
  const grad = ctx.createLinearGradient(x, yy, x, yy + h);
  if (primary) {
    grad.addColorStop(0, opts.accent ?? AMBER);
    grad.addColorStop(1, shadeHex(opts.accent ?? AMBER, -56));
  } else if (selected) {
    grad.addColorStop(0, "#1d3540");
    grad.addColorStop(1, "#12212b");
  } else {
    grad.addColorStop(0, pressed ? "#222c3c" : "#1c2432");
    grad.addColorStop(1, "#121822");
  }
  ctx.fillStyle = grad;
  platePath(ctx, x, yy, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = focused ? CYAN : selected ? CYAN : primary ? "#ffe4b2" : PANEL_EDGE;
  ctx.lineWidth = focused ? 2.4 : selected ? 1.8 : 1.25;
  ctx.stroke();
  if (primary) {
    ctx.fillStyle = "rgba(33,21,41,0.42)";
    for (let i = 0; i < 3; i++) ctx.fillRect(x + 8 + 4 * i, yy + h - 7, 2, 3);
  }
  const textCol = primary ? "#18111e" : disabled ? DS.color.disabledInk : INK;
  const showIcon = !!icon && w >= 42;
  const iconOnly = showIcon && (!label || w < 62);
  if (showIcon && icon) {
    const ix = iconOnly ? x + w / 2 : x + w - 18;
    drawUiIcon(ctx, icon, ix, yy + h / 2, opts.small ? 13 : 15, textCol);
  }
  if (label && !iconOnly) {
    const padR = showIcon ? 28 : 8;
    const tx = showIcon ? x + (w - padR) / 2 + 4 : x + w / 2;
    const maxTextW = Math.max(12, w - (showIcon ? 36 : 12));
    ctx.font = `700 ${opts.small ? 13 : 15}px ${DS.font.sans}`;
    ctx.direction = /[؀-ۿ]/.test(label) ? "rtl" : "ltr";
    ctx.fillStyle = textCol;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(faDigits(label), tx, yy + h / 2 + 1, maxTextW);
  }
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

  if (g.state === "title") {
    const field = g.input.profileField;
    if (field && !field.hidden) { field.blur(); field.hidden = true; }
    viewState(g); renderSurvivalTitle(ctx, g, btns, W, H); return;
  }

  if (g.state === "select" || g.state === "confirmRestart") {
    const field = g.input.profileField;
    if (field && !field.hidden) { field.blur(); field.hidden = true; }
    viewState(g);
    renderCampaignSelect(ctx, g, btns, W, H);
    return;
  }

  if (g.state === "gameover" && g.campaignWon) {
    renderCampaignVictory(ctx, g, btns, W, H);
    return;
  }

  let sx = 0, sy = 0;
  if (g.shakeT > 0 && !g.reduceMotion) {
    sx = (Math.random() - 0.5) * g.shakeMag;
    sy = (Math.random() - 0.5) * g.shakeMag;
  }
  ctx.save();
  ctx.translate(-g.camX + sx, -g.camY + sy);
  renderWorld(ctx, g);
  renderEntities(ctx, g);
  ctx.restore();

  // subtle post-rain drizzle overlay (disabled in Reduce Motion mode; never obscures hazards)
  if (g.state === "playing" && !g.reduceMotion) {
    ctx.save();
    ctx.strokeStyle = "rgba(182, 218, 248, 0.16)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < 28; i++) {
      const rx = ((i * 173 + g.time * 240) % (W + 120)) - 60;
      const ry = ((i * 97 + g.time * 680) % (H + 90)) - 45;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 9, ry + 22);
    }
    ctx.stroke();
    ctx.restore();
  }

  // permanent soft vignette for depth
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.44, W / 2, H / 2, Math.max(W, H) * 0.8);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(5,8,14,0.38)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  const mobile = useCompactLayout(g, W, H);
  if (!mobile || g.state !== "profileNew") {
    if (g.input.profileField && !g.input.profileField.hidden) { g.input.profileField.blur(); g.input.profileField.hidden = true; }
  }
  if (mobile) renderCompact(ctx, g, btns, W, H);
  else switch (g.state) {
    case "profile": renderProfile(ctx, g, btns, W, H); break;
    case "profileNew": renderProfileNew(ctx, g, btns, W, H); break;
    case "arsenal": renderArsenal(ctx, g, btns, W, H); break;
    case "talents": renderTalents(ctx, g, btns, W, H); break;
    case "settings": renderSettings(ctx, g, btns, W, H); break;
    case "playing": renderHUD(ctx, g, btns, W, H); break;
    case "perk": renderPerk(ctx, g, btns, W, H); break;
    case "shop": renderCompact(ctx, g, btns, W, H); break;
    case "paused": renderPaused(ctx, g, btns, W, H); break;
    case "gameover": renderGameover(ctx, g, btns, W, H); break;
  }

  // nuke flash overlay (softened when Reduce Motion is enabled)
  if (g.nukeFlash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${g.nukeFlash * (g.reduceMotion ? 0.16 : 0.85)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ================================================================ world

const floorTiles = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();
function floorTile(ctx: CanvasRenderingContext2D): CanvasPattern | undefined {
  const cached = floorTiles.get(ctx);
  if (cached) return cached;
  const tile = document.createElement("canvas");
  tile.width = tile.height = 192;
  const t = tile.getContext("2d");
  if (!t) return;
  let seed = 0x23f011b9;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  // Low-contrast wet dark asphalt aggregate so characters and red telegraphs stand out cleanly
  for (let i = 0; i < 420; i++) {
    t.fillStyle = i % 3 ? "rgba(130,165,200,0.04)" : "rgba(4,7,12,0.28)";
    t.fillRect(rand() * 192, rand() * 192, 1 + rand() * 3, 1 + rand() * 2);
  }
  t.strokeStyle = "rgba(95,130,165,0.08)";
  t.beginPath(); t.moveTo(1, 0); t.lineTo(1, 192); t.moveTo(0, 1); t.lineTo(192, 1); t.stroke();
  t.strokeStyle = "rgba(3,5,9,0.34)";
  t.beginPath(); t.rect(3, 3, 187, 187); t.stroke();
  for (const [x, y] of [[8, 8], [183, 8], [8, 183], [183, 183]]) {
    t.fillStyle = "#080c12"; t.fillRect(x, y, 4, 4);
    t.fillStyle = "#324256"; t.fillRect(x, y, 2, 1);
  }
const p = ctx.createPattern(tile, "repeat");
  if (p) floorTiles.set(ctx, p);
  return p || undefined;
}

const lightDiscCache = new Map<string, HTMLCanvasElement>();
function getLightDisc(key: "amber" | "cyan"): HTMLCanvasElement | undefined {
  const cached = lightDiscCache.get(key);
  if (cached) return cached;
  if (typeof document === "undefined") return undefined;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (!g) return undefined;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, key === "amber" ? "rgba(255,159,67,0.34)" : "rgba(46,230,214,0.34)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  lightDiscCache.set(key, c);
  return c;
}

function renderWorld(ctx: CanvasRenderingContext2D, g: Game): void {
  const { w, h } = g.arenaSize(), m = g.map;
  const id = m.id;
  const worlds: Record<string, [string, string, string]> = {
    city: ["#10151d", "#182230", "#1f2937"],
    forest: ["#0f1817", "#1a2b2b", "#223333"],
    desert: ["#18161a", "#2b2429", "#342b31"],
    lab: ["#111521", "#1d2538", "#242e45"],
    foundry: ["#1a1216", "#311f24", "#3b262c"],
    harbor: ["#0f181e", "#192b36", "#213542"],
  };
  const world = worlds[id] || worlds.city;
  const x = Math.max(0, g.camX - 18), y = Math.max(0, g.camY - 18);
  const vw = Math.min(w - x, window.innerWidth + 36), vh = Math.min(h - y, window.innerHeight + 36);
  ctx.fillStyle = world[0]; ctx.fillRect(x, y, vw, vh);
  const atmosphere = ctx.createLinearGradient(0, 0, w, h);
  atmosphere.addColorStop(0, world[1]); atmosphere.addColorStop(0.57, "rgba(18,24,34,0.32)");
  atmosphere.addColorStop(1, "rgba(8,11,17,0.72)");
  ctx.fillStyle = atmosphere; ctx.fillRect(x, y, vw, vh);
  const tile = floorTile(ctx);
  if (tile) { ctx.fillStyle = tile; ctx.fillRect(x, y, vw, vh); }

  const pwr = Math.max(0.08, Math.min(1, g.gridPower));
  const riskyTheme = g.powerRoute === "risky";

  // Wet storm drains, muted transit lines, and shallow post-rain puddles (brighten on grid restore)
  ctx.strokeStyle = riskyTheme ? `rgba(255,159,67,${0.06 + pwr * 0.14})` : `rgba(46,230,214,${0.04 + pwr * 0.12})`;
  ctx.lineWidth = 2;
  for (let zx = Math.floor(x / 384) * 384; zx < x + vw; zx += 384) {
    ctx.beginPath(); ctx.moveTo(zx + 176, y); ctx.lineTo(zx + 176, y + vh); ctx.stroke();
    ctx.fillStyle = "rgba(4,6,11,0.34)"; ctx.fillRect(zx + 183, y, 5, vh);
  }
  for (let zy = Math.floor(y / 384) * 384; zy < y + vh; zy += 384) {
    const pos = zy + 180;
    ctx.fillStyle = "rgba(7,10,16,0.52)"; ctx.fillRect(x, pos, vw, 12);
    ctx.fillStyle = `rgba(105,135,165,${0.09 + pwr * 0.1})`;
    for (let zx = Math.floor(x / 14) * 14; zx < x + vw; zx += 14) ctx.fillRect(zx, pos + 2, 3, 7);
  }
  // Shallow rain puddles with grid-dependent reflections + overhead cable shadows
  for (let px = Math.floor(x / 512) * 512; px < x + vw + 256; px += 512) {
    for (let py = Math.floor(y / 512) * 512; py < y + vh + 256; py += 512) {
      const cx = px + 260, cy = py + 240;
      ctx.save();
      ctx.fillStyle = `rgba(46, 82, 108, ${0.12 + pwr * 0.1})`;
      ctx.beginPath(); ctx.ellipse(cx, cy, 62, 26, -0.18, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = riskyTheme
        ? `rgba(255, 180, 105, ${0.07 + pwr * 0.16})`
        : `rgba(120, 232, 238, ${0.07 + pwr * 0.18})`;
      ctx.lineWidth = 1.2 + pwr * 0.6;
      ctx.beginPath(); ctx.ellipse(cx - 8, cy - 3, 38, 12, -0.18, 0.2, 2.5); ctx.stroke();
      // Overhead power-cable catenary shadow across the wet street
      ctx.strokeStyle = "rgba(4, 6, 10, 0.42)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px + 20, py + 70);
      ctx.quadraticCurveTo(px + 260, py + 155, px + 512, py + 82);
      ctx.stroke();
      ctx.restore();
    }
  }
  for (const b of g.bgBlocks) {
    if (b.x + b.s < x - 30 || b.x > x + vw + 30 || b.y + b.s < y - 30 || b.y > y + vh + 30) continue;
    ctx.fillStyle = "rgba(8,11,17,0.42)";
    ctx.fillRect(b.x, b.y, b.s, Math.max(3, b.s * 0.13));
    ctx.fillStyle = b.k ? `rgba(46,230,214,${0.08 + pwr * 0.16})` : `rgba(120,145,175,${0.1 + pwr * 0.08})`;
    ctx.fillRect(b.x, b.y - 1, b.s * 0.44, 1.2);
  }

  // Wave 5 substation busbar floor conduits showing the active power route influence
  if (isBossWave(g.wave) && g.bossAlive) {
    const cx = w * 0.5, cy = h * 0.5;
    const ca = g.gridConduitAngle;
    const conduitCol = g.powerRoute === "safe" ? "rgba(46,230,214,0.22)"
      : g.powerRoute === "risky" ? "rgba(255,159,67,0.25)"
      : "rgba(255,59,78,0.18)";
    ctx.save();
    ctx.strokeStyle = conduitCol;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(ca) * 900, cy - Math.sin(ca) * 900);
    ctx.lineTo(cx + Math.cos(ca) * 900, cy + Math.sin(ca) * 900);
    ctx.stroke();
    ctx.restore();
  }

  // Industrial blocks: grounded contact shadows, shuttered windows, and grid-reactive sconces
  for (const [i, o] of g.obstacles.entries()) {
    if (o.x + o.w < x - 170 || o.x > x + vw + 170 || o.y + o.h < y - 170 || o.y > y + vh + 170) continue;
    const amberLamp = riskyTheme ? i % 3 !== 2 : i % 2 === 0;
    // Layered contact shadow for 2D grounded depth
    ctx.fillStyle = "rgba(4,6,11,0.72)"; ctx.fillRect(o.x + 5, o.y + 8, o.w + 2, o.h + 4);
    ctx.fillStyle = "rgba(5,8,14,0.36)"; ctx.fillRect(o.x + 14, o.y + 18, o.w + 4, o.h + 4);
    block(ctx, o.x, o.y, o.w, o.h, world[2]);
    ctx.fillStyle = "#151b24"; ctx.fillRect(o.x + 5, o.y + 6, o.w - 10, o.h - 12);
    ctx.strokeStyle = pwr > 0.45 ? (riskyTheme ? "#5f4c3a" : "#3a5c68") : "#3a4b60";
    ctx.lineWidth = 1; ctx.strokeRect(o.x + 1, o.y + 1, o.w - 2, o.h - 2);
    // Shuttered dark windows (partially lit once substation relay comes online)
    const winCount = Math.max(1, Math.floor((o.w - 24) / 36));
    const winStep = (o.w - 20) / winCount;
    for (let wi = 0; wi < winCount; wi++) {
      const wx = o.x + 12 + wi * winStep, wy = o.y + 14;
      if (o.h >= 46) {
        const litWin = pwr > 0.35 && ((i + wi) % 3 !== 0);
        ctx.fillStyle = litWin ? (amberLamp ? `rgba(255,159,67,${pwr * 0.28})` : `rgba(46,230,214,${pwr * 0.24})`) : "#0b0f15";
        ctx.fillRect(wx, wy, Math.min(20, winStep - 8), Math.min(18, o.h - 28));
        ctx.fillStyle = litWin ? "#283546" : "#1a222d";
        ctx.fillRect(wx + 2, wy + 4, Math.min(16, winStep - 12), 2);
        ctx.fillRect(wx + 2, wy + 9, Math.min(16, winStep - 12), 2);
      }
    }
    // Emergency wall beacons brighten softly with gridPower without masking combat tells
    for (const offset of [11, o.w - 19]) {
      ctx.fillStyle = "#0c1017"; ctx.fillRect(o.x + offset - 2, o.y + o.h - 9, 12, 6);
      ctx.fillStyle = amberLamp ? "#ff9f43" : "#2ee6d6";
      ctx.globalAlpha = 0.55 + pwr * 0.45;
      ctx.fillRect(o.x + offset, o.y + o.h - 8, 8, 3);
      ctx.globalAlpha = 1;
    }
    const fx = o.x + o.w * 0.5, fy = o.y + o.h;
    const rad = 82 + pwr * 44;
    const disc = getLightDisc(amberLamp ? "amber" : "cyan");
    if (disc) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (0.09 + pwr * 0.16) / 0.34);
      ctx.drawImage(disc, fx - rad, fy - rad * 0.25, rad * 2, rad * 1.4);
      ctx.restore();
    }
  }

  // Foundry Blast Gates & Steam/Slag Vents + Lab Quarantine Fields
  for (const gt of g.foundryGates) {
    if (gt.x + gt.w < x - 40 || gt.x > x + vw + 40 || gt.y + gt.h < y - 40 || gt.y > y + vh + 40) continue;
    ctx.save();
    if (gt.state === "open") {
      ctx.fillStyle = "rgba(42,22,20,0.45)";
      ctx.fillRect(gt.x, gt.y, gt.w, gt.h);
      ctx.strokeStyle = "rgba(255,159,67,0.28)";
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 2;
      ctx.strokeRect(gt.x + 2, gt.y + 2, gt.w - 4, gt.h - 4);
      ctx.setLineDash([]);
    } else if (gt.state === "warning") {
      const pulse = 0.28 + Math.abs(Math.sin(g.time * 12)) * 0.36;
      ctx.fillStyle = `rgba(255,95,55,${pulse})`;
      ctx.fillRect(gt.x, gt.y, gt.w, gt.h);
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(gt.x + 1, gt.y + 1, gt.w - 2, gt.h - 2);
      const frac = Math.max(0, Math.min(1, (gt.timer - gt.warnAt) / Math.max(0.1, gt.closeAt - gt.warnAt)));
      bar(ctx, gt.x + 16, gt.y + gt.h / 2 - 4, gt.w - 32, 8, frac, ALERT, "#1d1212");
      txt(ctx, "بسته‌شدن دروازه", gt.x + gt.w / 2, gt.y - 11, 10, AMBER, "center", 800);
    } else {
      ctx.fillStyle = "rgba(4,6,11,0.72)";
      ctx.fillRect(gt.x + 5, gt.y + 7, gt.w + 2, gt.h + 4);
      block(ctx, gt.x, gt.y, gt.w, gt.h, "#5b2a22");
      ctx.strokeStyle = ALERT;
      ctx.lineWidth = 2;
      ctx.strokeRect(gt.x + 2, gt.y + 2, gt.w - 4, gt.h - 4);
      ctx.fillStyle = "#ff9f43";
      for (let sx = gt.x + 14; sx < gt.x + gt.w - 18; sx += 28) {
        ctx.fillRect(sx, gt.y + 8, 12, gt.h - 16);
      }
    }
    ctx.restore();
  }

  for (const vt of g.foundryVents) {
    if (vt.x + vt.r < x - 20 || vt.x - vt.r > x + vw + 20 || vt.y + vt.r < y - 20 || vt.y - vt.r > y + vh + 20) continue;
    ctx.save();
    ctx.fillStyle = "rgba(35,18,16,0.7)";
    ctx.beginPath(); ctx.arc(vt.x, vt.y, vt.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = vt.state === "active" ? ALERT : vt.state === "warning" ? AMBER : "rgba(255,159,67,0.28)";
    ctx.lineWidth = vt.state === "idle" ? 1.5 : 3;
    ctx.stroke();
    if (vt.state === "warning") {
      const frac = Math.max(0, Math.min(1, (vt.timer - vt.warnAt) / Math.max(0.1, vt.activeAt - vt.warnAt)));
      ctx.fillStyle = "rgba(255,140,99,0.22)";
      ctx.beginPath(); ctx.arc(vt.x, vt.y, vt.r * frac, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  for (const q of g.labQuarantines) {
    if (q.x + q.r < x - 20 || q.x - q.r > x + vw + 20 || q.y + q.r < y - 20 || q.y - q.r > y + vh + 20) continue;
    ctx.save();
    const col = q.state === "active" ? ALERT : q.state === "warning" ? "#c084ff" : "rgba(46,230,214,0.32)";
    ctx.strokeStyle = col;
    ctx.lineWidth = q.state === "safe" ? 1.5 : 2.5;
    if (q.state === "safe") ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    if (q.state === "warning") {
      const frac = Math.max(0, Math.min(1, (q.timer - q.warnAt) / Math.max(0.1, q.activeAt - q.warnAt)));
      ctx.fillStyle = "rgba(180,107,255,0.14)";
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r * frac, 0, Math.PI * 2); ctx.fill();
      txt(ctx, "قرنطینه فعال می‌شود", q.x, q.y - q.r - 12, 10, "#d8b4fe", "center", 800);
    } else if (q.state === "active") {
      ctx.fillStyle = "rgba(255,59,78,0.18)";
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill();
      txt(ctx, "میدان قرنطینه", q.x, q.y - q.r - 12, 10, ALERT, "center", 800);
    }
    ctx.restore();
  }

  ctx.strokeStyle = "#2b3748"; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = pwr > 0.45 ? (riskyTheme ? "rgba(255,159,67,0.55)" : "rgba(46,230,214,0.55)") : "#48607c";
  ctx.lineWidth = 1.5; ctx.strokeRect(10, 10, w - 20, h - 20);
}

// ================================================================ entities

/** Functional world objects: Cyan = interactable equipment/safe route, Orange = rewards/risky overdrive. */
function drawFieldObject(ctx: CanvasRenderingContext2D, g: Game): void {
  const f = g.fieldObjective;
  if (!f || f.state !== "active") return;

  if (f.kind === "cache") {
    const color = AMBER;
    ctx.save(); ctx.translate(f.x, f.y);
    const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, f.radius * 0.85);
    halo.addColorStop(0, "rgba(255,159,67,0.32)"); halo.addColorStop(1, "rgba(255,159,67,0)");
    ctx.fillStyle = halo; ctx.fillRect(-f.radius, -f.radius, f.radius * 2, f.radius * 2);
    shadow(ctx, 0, 7, 18, 0.52);
    ctx.fillStyle = "#3f2e22"; ctx.fillRect(-17, -14, 34, 21);
    ctx.fillStyle = "#7a502c"; ctx.fillRect(-18, -16, 36, 7);
    ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.strokeRect(-17, -14, 34, 21);
    ctx.fillStyle = color; ctx.fillRect(-3, -8, 6, 8); ctx.fillRect(-12, 1, 6, 2); ctx.fillRect(6, 1, 6, 2);
    ctx.restore();
    return;
  }

  // Primary Relay (Risky Overdrive = Orange/Amber, Contested = Red)
  const riskyDim = f.lockedRoute === "safe";
  const riskyCol = riskyDim ? "#4b5563" : f.contested ? ALERT : AMBER;
  ctx.save(); ctx.translate(f.x, f.y);
  ctx.globalAlpha = riskyDim ? 0.35 : 1;
  ctx.strokeStyle = riskyCol;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.arc(0, 0, f.radius, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, f.radius * 0.82);
  halo.addColorStop(0, riskyCol + "42"); halo.addColorStop(1, riskyCol + "00");
  ctx.fillStyle = halo; ctx.fillRect(-f.radius, -f.radius, f.radius * 2, f.radius * 2);
  shadow(ctx, 0, 9, 21, 0.54);
  ctx.fillStyle = "#29231d"; ctx.fillRect(-17, -12, 34, 21);
  ctx.fillStyle = "#202733"; ctx.fillRect(-10, -34, 20, 34);
  ctx.strokeStyle = riskyCol; ctx.lineWidth = 2; ctx.strokeRect(-10, -34, 20, 34);
  ctx.fillStyle = riskyCol; ctx.fillRect(-5, -28, 10, 11);
  ctx.fillRect(-22, -7, 7, 3); ctx.fillRect(15, -7, 7, 3);
  if (f.alt && !riskyDim) txt(ctx, "پرریسک", 0, -45, 10, AMBER, "center", 800);
  ctx.restore();

  // Alt Relay Branch (Safer Stabilizer = Cyan)
  if (f.alt) {
    const a = f.alt;
    const safeDim = f.lockedRoute === "risky";
    const safeCol = safeDim ? "#4b5563" : a.contested ? ALERT : CYAN;
    ctx.save(); ctx.translate(a.x, a.y);
    ctx.globalAlpha = safeDim ? 0.35 : 1;
    ctx.strokeStyle = safeCol;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, a.radius, 0, Math.PI * 2); ctx.stroke();
    const sHalo = ctx.createRadialGradient(0, 0, 4, 0, 0, a.radius * 0.8);
    sHalo.addColorStop(0, safeCol + "40"); sHalo.addColorStop(1, safeCol + "00");
    ctx.fillStyle = sHalo; ctx.fillRect(-a.radius, -a.radius, a.radius * 2, a.radius * 2);
    shadow(ctx, 0, 9, 20, 0.52);
    ctx.fillStyle = "#192d33"; ctx.fillRect(-16, -12, 32, 20);
    ctx.fillStyle = "#1c2834"; ctx.fillRect(-9, -32, 18, 32);
    ctx.strokeStyle = safeCol; ctx.lineWidth = 2; ctx.strokeRect(-9, -32, 18, 32);
    ctx.fillStyle = safeCol; ctx.fillRect(-4, -26, 8, 10);
    if (!safeDim) txt(ctx, "مسیر امن", 0, -43, 10, CYAN, "center", 800);
    ctx.restore();
  }
}

function drawRushOfferWorld(ctx: CanvasRenderingContext2D, g: Game): void {
  const ro = g.rushOffer;
  if (!ro || ro.state !== "active") return;
  ctx.save();
  ctx.translate(ro.x, ro.y);
  const pulse = 1 + Math.sin(g.time * 5.2) * 0.06;
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = i * (Math.PI / 4) + g.time * 0.5;
    const px = Math.cos(a) * ro.radius * pulse, py = Math.sin(a) * ro.radius * pulse;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, ro.radius * 0.85);
  halo.addColorStop(0, "rgba(255,159,67,0.28)");
  halo.addColorStop(1, "rgba(255,159,67,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(-ro.radius, -ro.radius, ro.radius * 2, ro.radius * 2);
  shadow(ctx, 0, 7, 16, 0.45);
  ctx.fillStyle = "#2b2016"; ctx.fillRect(-13, -18, 26, 26);
  ctx.strokeStyle = AMBER; ctx.lineWidth = 2; ctx.strokeRect(-13, -18, 26, 26);
  drawUiIcon(ctx, "bolt", 0, -5, 16, AMBER);
  txt(ctx, `هجوم +${ro.bonusCoins}`, 0, -30, 10.5, AMBER, "center", 800);
  ctx.restore();
}

function renderFieldHud(ctx: CanvasRenderingContext2D, g: Game, r: Rect, y: number): void {
  const f = g.fieldObjective;
  const ro = !f && g.rushOffer && g.rushOffer.state === "active" ? g.rushOffer : null;
  if (ro) {
    const w = Math.min(r.w - 12, r.w < 380 ? 248 : 292), x = r.x + (r.w - w) / 2;
    const offX = ro.x - g.camX, offY = ro.y - g.camY;
    const out = offX < r.x + 16 || offX > r.x + r.w - 16 || offY < y + 40 || offY > r.y + r.h - 60;
    panel(ctx, x, y, w, 36, 0.92);
    txt(ctx, ellipsize(ctx, "رویداد اختیاری هجوم", w - 48, 11), x + w - 11, y + 10, 11, AMBER, "right", 800);
    txt(ctx, ellipsize(ctx, `لمس دایره = +${ro.bonusCoins} سکه (گلهٔ بیشتر)`, w - 82, 10), x + w - 11, y + 23, 10, INK_DIM, "right", 700);
    txt(ctx, `${Math.ceil(ro.remaining)} ث`, x + 28, y + 13, 9.5, INK_DIM, "left", 700);
    bar(ctx, x + 9, y + 30, w - 18, 3, ro.remaining / ro.duration, AMBER, "#1d2633");
    if (out) {
      const angle = Math.atan2(ro.y - g.py, ro.x - g.px);
      ctx.save(); ctx.translate(x + 19, y + 14); ctx.rotate(angle);
      ctx.strokeStyle = AMBER; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(-5, -4); ctx.lineTo(1, 0); ctx.lineTo(-5, 4); ctx.moveTo(0, -4); ctx.lineTo(6, 0); ctx.lineTo(0, 4); ctx.stroke(); ctx.restore();
    }
    return;
  }
  if (!f) return;
  const active = f.state === "active", reward = f.state === "completed";
  const hasBranch = active && f.kind === "relay" && !!f.alt;
  const usingAlt = hasBranch && f.alt && ((f.alt.progress > 0 && f.lockedRoute !== "risky") ||
    Math.hypot(g.px - f.alt.x, g.py - f.alt.y) < Math.hypot(g.px - f.x, g.py - f.y));
  const color = reward ? "#6ee7a0" : !active ? "#c88d95"
    : (usingAlt ? (f.alt!.contested ? ALERT : CYAN) : (f.contested ? ALERT : f.kind === "cache" ? AMBER : f.alt ? AMBER : CYAN));
  const w = Math.min(r.w - 12, r.w < 380 ? 258 : 310), x = r.x + (r.w - w) / 2;
  const targetX = usingAlt && f.alt ? f.alt.x : f.x;
  const targetY = usingAlt && f.alt ? f.alt.y : f.y;
  const offX = targetX - g.camX, offY = targetY - g.camY;
  const out = active && (offX < r.x + 16 || offX > r.x + r.w - 16 || offY < y + 43 || offY > r.y + r.h - 60);
  panel(ctx, x, y, w, active ? 38 : 30, 0.93);
  const title = hasBranch ? (usingAlt ? "مسیر امن (سپر + درمان)" : "مسیر پرریسک (جم + اضافه‌بار)") : f.label;
  const sub = active ? (f.kind === "relay"
    ? ((usingAlt ? f.alt?.contested : f.contested) ? "اطراف را پاک کن!"
      : hasBranch ? (usingAlt ? "فیروزه‌ای: سریع‌تر • نارنجی: پاداش بیشتر" : "نارنجی: پاداش بیشتر • فیروزه‌ای: مسیر امن")
      : `${f.rewardFa} • ریسک: ${f.riskFa}`)
    : `${f.rewardFa} • ${f.riskFa}`)
    : reward ? `+${(f.chosenRoute === "safe" && f.alt ? f.alt.reward : f.reward)} سکه (${f.chosenRoute === "safe" ? "مسیر امن" : f.rewardFa})`
    : "فرصت تمام شد";
  txt(ctx, ellipsize(ctx, title, w - 46, 11), x + w - 11, y + 10, 11, color, "right", 800);
  txt(ctx, ellipsize(ctx, sub, w - (active ? 90 : 43), 10), x + w - 11, y + 23, 10, INK_DIM, "right", 700);
  if (active) txt(ctx, `${Math.ceil(f.remaining)} ث`, x + 30, y + 11, 9, INK_DIM, "left", 700);
  const activeReward = usingAlt && f.alt ? f.alt.reward : f.reward;
  if (active) txt(ctx, `+${faDigits(activeReward)}`, x + 30, y + 23, 9, color, "left", 700);
  const progFrac = f.kind === "relay"
    ? (usingAlt && f.alt ? f.alt.progress / f.alt.required : f.progress / f.required)
    : f.remaining / f.duration;
  if (active) bar(ctx, x + 9, y + 31, w - 18, 3, progFrac, color, "#1d2633");
  if (out) {
    const angle = Math.atan2(targetY - g.py, targetX - g.px);
    ctx.save(); ctx.translate(x + 19, y + 14); ctx.rotate(angle);
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(-5, -4); ctx.lineTo(1, 0); ctx.lineTo(-5, 4); ctx.moveTo(0, -4); ctx.lineTo(6, 0); ctx.lineTo(0, 4); ctx.stroke(); ctx.restore();
  } else {
    ctx.fillStyle = color; ctx.fillRect(x + 15, y + 9, 8, 8);
  }
}

function renderEntities(ctx: CanvasRenderingContext2D, g: Game): void {
  // damage zones under everything — octagonal red shock pads vs circular acid/fire
  for (const z of g.zones) {
    if (!z.alive) continue;
    const a = Math.min(1, z.life / (z.maxLife * 0.4));
    ctx.save();
    if (z.kind === "shock") {
      const pulseR = z.r * (0.94 + Math.sin(g.time * 9) * 0.05);
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = i * (Math.PI / 4) + Math.PI / 8;
        const px = z.x + Math.cos(ang) * pulseR, py = z.y + Math.sin(ang) * pulseR;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.globalAlpha = 0.24 * a; ctx.fillStyle = ALERT; ctx.fill();
      ctx.globalAlpha = 0.78 * a; ctx.strokeStyle = ALERT; ctx.lineWidth = 2.4; ctx.stroke();
      if (!g.reduceMotion) {
        ctx.strokeStyle = "#ff9fa8"; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(z.x - z.r * 0.45, z.y - 6);
        ctx.lineTo(z.x - 4, z.y + 5);
        ctx.lineTo(z.x + 8, z.y - 7);
        ctx.lineTo(z.x + z.r * 0.45, z.y + 4);
        ctx.stroke();
      }
    } else {
      ctx.globalAlpha = 0.26 * a;
      ctx.fillStyle = z.color;
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.55 * a;
      ctx.strokeStyle = z.color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r * (0.9 + Math.sin(g.time * 5) * 0.06), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  drawFieldObject(ctx, g);
  drawRushOfferWorld(ctx, g);

  // pickups
  for (const p of g.pickups) {
    if (!p.alive) continue;
    shadow(ctx, p.x, p.y + 8, 9, 0.24);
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
    // Ground emergence cue so enemies never appear unwarned.
    if (z.spawnT > 0) {
      const frac = Math.min(1, z.spawnT / (z.boss ? 1 : 0.82));
      ctx.save();
      ctx.strokeStyle = z.boss ? "#ff2e88" : "rgba(255,190,120,0.65)";
      ctx.lineWidth = z.boss ? 3 : 2;
      ctx.globalAlpha = 0.72 * (1 - frac * 0.45);
      ctx.beginPath();
      ctx.ellipse(z.x, z.y + 2, z.def.radius * (0.9 + frac * 0.7), z.def.radius * 0.42 * (0.9 + frac * 0.7), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    // Readable lunge lane telegraph for Stalker & Lurker before pouncing.
    if (!z.boss && (z.kind === "stalker" || z.kind === "lurker") && z.mode === 1 && z.warningT > 0) {
      ctx.save();
      const len = z.kind === "lurker" ? 165 : 175;
      ctx.strokeStyle = z.kind === "lurker" ? ALERT : "#ff83c5";
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = z.kind === "lurker" ? 5 : 4;
      ctx.setLineDash([9, 5]);
      ctx.beginPath();
      ctx.moveTo(z.x, z.y - 8);
      ctx.lineTo(z.x + Math.cos(z.angle) * len, z.y - 8 + Math.sin(z.angle) * len);
      ctx.stroke();
      ctx.setLineDash([]);
      if (z.kind === "lurker") {
        // Crimson tip chevron to highlight ambush direction cleanly
        const tx = z.x + Math.cos(z.angle) * len, ty = z.y - 8 + Math.sin(z.angle) * len;
        ctx.translate(tx, ty); ctx.rotate(z.angle);
        ctx.fillStyle = ALERT;
        ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-6, -5); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    // Wave 5 Boss («شبح شبکه») distinct telegraphs: hollow dashed amber feint vs solid crimson lock wedge vs cyan recovery ring
    if (z.boss && z.boss.attack === "burst") {
      if (z.bossPose === "twitch") {
        ctx.save();
        ctx.translate(z.x, z.y - 8);
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.72;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, 68, z.angle - 0.55, z.angle + 0.55);
        ctx.stroke();
        ctx.restore();
      } else if (z.bossPose === "coil") {
        ctx.save();
        ctx.translate(z.x, z.y - 8);
        ctx.fillStyle = "rgba(255, 59, 78, 0.22)";
        ctx.strokeStyle = ALERT;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 145, z.angle - 0.38, z.angle + 0.38);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (z.bossPose === "recovery") {
        ctx.save();
        ctx.strokeStyle = CYAN;
        ctx.lineWidth = 2.2;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.ellipse(z.x, z.y + 2, 46, 20, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    const scale = (z.def.radius / 17) * (z.elite ? 1.28 : 1) * (z.boss ? 1.15 : 1);
    shadow(ctx, z.x, z.y + 2, z.def.radius * (z.elite ? 1.3 : 1) * (z.boss ? 1.2 : 1), 0.36);

    // Synergy markers & Shielder frontal barrier arc around feet
    if (!z.boss && z.markT > 0) {
      ctx.save();
      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y + 3, z.def.radius + 5, (z.def.radius + 5) * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (!z.boss && z.chillT > 0) {
      ctx.save();
      ctx.strokeStyle = "#67efff";
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.65;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(z.x, z.y + 3, z.def.radius + 7, (z.def.radius + 7) * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (z.kind === "shielder") {
      ctx.save();
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(z.x, z.y - 12, z.def.radius + 7, z.facing - 0.92, z.facing + 0.92);
      ctx.stroke();
      ctx.restore();
    }
    if (z.kind === "screecher" && z.mode === 2 && !z.boss) {
      const pulse = 1 + Math.sin(g.time * 18) * 0.12;
      const frac = Math.max(0, Math.min(1, 1 - z.bs / 1.85));
      ctx.save();
      ctx.strokeStyle = "#e14dff";
      ctx.lineWidth = 2.4;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.arc(z.x, z.y - 14, (z.def.radius + 14) * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#ffda79";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(z.x, z.y - 14, z.def.radius + 20, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (z.boss?.id === "city_final" && (z.bossPose === "coil" || z.bossPose === "strike" || z.bossEnraged)) {
      ctx.save();
      ctx.strokeStyle = CYAN;
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(z.x, z.y - 14, z.def.radius + 13, z.angle - 1.05, z.angle + 1.05);
      ctx.stroke();
      ctx.restore();
    }
    if (z.anchorOwner && z.anchorOwner.alive) {
      ctx.save();
      ctx.strokeStyle = "rgba(184,236,252,0.55)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(z.x, z.y - 16);
      ctx.lineTo(z.anchorOwner.x, z.anchorOwner.y - 24);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(z.x, z.y);
    if (z.spawnT > 0) {
      ctx.globalAlpha = Math.max(0.20, Math.min(1, 1 - z.spawnT / (z.boss ? 1 : 0.82)));
      ctx.translate(0, -z.spawnT * 20);
    }
    const aimA = Math.atan2(g.py - z.y, g.px - z.x);
    if (z.boss) {
      drawEclipseBoss(ctx, { id: z.boss.id, kind: z.boss.attack, palette: z.boss.colors, pose: z.bossPose as EclipsePose,
        poseTime: z.poseT, phase: g.time + z.phase * 0.18, aim: z.bossPose && z.bossPose !== "idle" ? z.angle : aimA,
        scale: Math.max(0.9, scale * 0.70), hurt: z.flash, shielded: z.shieldUp, enraged: z.bossEnraged });
    } else if (drawCampaignInfected(ctx, z.kind, scale, aimA, z.phase, z.mode, z.ritualPulse, z.flash)) {
      // Campaign painter handled this archetype.
    } else if (z.kind === "lurker" || z.kind === "carrier" || z.kind === "spitter" || z.kind === "stalker" || z.kind === "shielder") {
      drawSurvivalInfected(ctx, z.kind, scale, z.kind === "shielder" ? z.facing : aimA, z.phase, z.mode, z.ritualPulse, z.flash);
    } else drawHumanoid(ctx, {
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
      bigArms: z.kind === "brute" || z.kind === "tank" || z.kind === "warden",
      crawler: z.kind === "crawler",
      glow: z.elite ? AMBER : undefined,
      alpha: z.kind === "ghost" ? 0.55 : undefined,
    });
    if (z.wardT > 0 && !z.boss) {
      ctx.fillStyle="#a5debc";
      ctx.fillRect(-10,-19,4,2);ctx.fillRect(6,-19,4,2);
    }
    if (z.anchorOwner) {
      // The marked anchor is a tangible summoned enemy, not an aiming guide.
      ctx.strokeStyle = "#b8ecfc"; ctx.lineWidth = 2;
      ctx.strokeRect(-6, -29, 12, 8);
      ctx.fillStyle = "#c8f6ff"; ctx.fillRect(-2, -28, 4, 6);
    }
    ctx.restore();

    if (!z.boss && (z.fuseT > 0 || z.warningT > 0)) {
      ctx.save();
      const fusing = z.kind === "exploder" && z.fuseT > 0;
      const glow = fusing ? "#ff8d8a" : z.warningColor || AMBER;
      const yy = z.y - z.def.radius * 1.3;
      ctx.globalAlpha = 0.65 + Math.sin(g.time * 26) * 0.24;
      ctx.fillStyle = glow;
      for (let i = -1; i <= 1; i++) {
        const yy2 = yy - Math.abs(i) * 3;
        ctx.fillRect(z.x + i * 6 - 1.5, yy2, 3, 4);
      }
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

  if (g.orbitalRing > 0) {
    ctx.save();
    const progress = 1 - g.orbitalRing;
    const reach = 20 + progress * (g.reduceMotion ? 240 : 1120);
    if (!g.reduceMotion) {
      for (let i = 0; i < 6; i++) {
        const ang = i * (Math.PI / 3) + progress * 0.8;
        const bx = g.px + Math.cos(ang) * (90 + progress * 240);
        const by = g.py + Math.sin(ang) * (60 + progress * 160);
        ctx.globalAlpha = g.orbitalRing * 0.42;
        ctx.fillStyle = i % 2 === 0 ? "#ffd24d" : "#7de3ff";
        ctx.fillRect(bx - 5, by - 520, 10, 520);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(bx - 1.5, by - 520, 3, 520);
      }
    }
    ctx.strokeStyle = "#ffce81";
    ctx.globalAlpha = g.orbitalRing * (g.reduceMotion ? 0.25 : 0.72);
    ctx.lineWidth = 3 + g.orbitalRing * 10;
    ctx.beginPath(); ctx.arc(g.px, g.py, reach, 0, Math.PI * 2); ctx.stroke();
    if (!g.reduceMotion) {
      ctx.strokeStyle = "#7de3ff"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(g.px, g.py, reach * 0.84, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  // player
  if (g.state !== "gameover") {
    const lg = ctx.createRadialGradient(g.px, g.py, 10, g.px, g.py, 190);
    lg.addColorStop(0, g.map.lightColor);
    lg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = lg;
    ctx.fillRect(g.px - 190, g.py - 190, 380, 380);
    shadow(ctx, g.px, g.py + 2, 20, 0.38);
    ctx.save();
    ctx.translate(g.px, g.py);
    if (g.iframes > 0 && ((g.time * 20) | 0) % 2 === 0) ctx.globalAlpha = 0.4;
    const activeSlot = g.activeSlot();
    const reloadDur = activeSlot ? Math.max(0.1, activeSlot.def.reloadTime / (1 + 0.25 * (g.upgrades["overclock"] ?? 0))) : 1;
    drawHumanoid(ctx, {
      colors: g.char.colors,
      hat: g.char.hat,
      aim: g.aim,
      walkPhase: g.walkPhase,
      moving: g.moving,
      hurt: g.hurt,
      scale: 1,
      weaponId: activeSlot?.def.id,
      weaponColor: activeSlot?.def.color,
      recoil: g.shotRecoilT,
      reloading: (activeSlot?.reloadT ?? 0) > 0,
      reloadFrac: activeSlot && activeSlot.reloadT > 0 ? 1 - activeSlot.reloadT / reloadDur : 0,
    });
    ctx.restore();
    renderPlayerVfx(ctx, g);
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
    } else if (b.vortex) {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.fillStyle = "rgba(157,107,255,0.28)";
      ctx.beginPath(); ctx.arc(0, 0, 16, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = b.tracer; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 10, g.time * 8, g.time * 8 + Math.PI * 1.4); ctx.stroke();
      ctx.fillStyle = "#180c2e";
      ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (b.ricochet > 0 || b.color === "#ff9f43") {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(g.time * 22);
      ctx.fillStyle = b.color;
      ctx.fillRect(-7, -2, 14, 4);
      ctx.fillRect(-2, -7, 4, 14);
      ctx.fillStyle = "#fff3d6";
      ctx.beginPath(); ctx.arc(0, 0, 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else {
      const heading = Math.atan2(b.vy, b.vx);
      if (b.curve || b.chill) {
        ctx.save();
        ctx.translate(b.x, b.y); ctx.rotate(heading);
        ctx.strokeStyle = b.tracer; ctx.lineWidth = 2.5;
        ctx.beginPath();
        if (b.curve) ctx.arc(-4, 0, 9.5, -1.05, 1.05);
        else { ctx.moveTo(-13, 0); ctx.lineTo(1, -6); ctx.lineTo(7, 0); ctx.lineTo(1, 6); ctx.closePath(); }
        ctx.stroke(); ctx.restore();
      } else drawBullet(ctx, b.x, b.y, heading, b.tracer, Math.min(20, Math.max(8, Math.hypot(b.vx, b.vy) / 55)));
    }
  }
  // enemy bullets
  for (const b of g.ebullets) {
    if (!b.alive) continue;
    if (b.arc) {
      // Clear ground impact telegraph for lobbed acid projectiles.
      ctx.save();
      ctx.strokeStyle = "rgba(182,255,77,0.55)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(b.tx, b.ty, 58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(182,255,77,0.14)";
      ctx.beginPath();
      ctx.arc(b.tx, b.ty, 58 * Math.min(1, b.t), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const c = b.poison ? "#d0ff8c" : "#ffd99a";
    ctx.save();
    if (b.poison && !g.reduceMotion) { ctx.shadowColor = c; ctx.shadowBlur = 10; }
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.poison ? 6.5 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = b.poison ? "#efffd7" : "#fff3de";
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
  bar(ctx, 24, 40, hpW - 50, 14, g.hp / g.maxHp, g.hp / g.maxHp > 0.35 ? TEAL : ALERT);
  txt(ctx, `${Math.ceil(g.hp)} / ${g.maxHp}`, 24 + (hpW - 50) / 2, 48, 11, "#06251c", "center", 800);
  bar(ctx, 24, 60, hpW - 50, 7, g.xp / xpNeed(g.level), HUD_VIOLET);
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
    button(ctx, btns, g, W - 56, 12, 48, 48, "", () => g.togglePause(), { small: true, icon: "pause" });
    panel(ctx, W / 2 - 90, 96, 180, 40, 0.85);
    txt(ctx, `موج ${g.wave}/${CAMPAIGN_WAVES}${isBossWave(g.wave) ? " • باس" : ""}`, W / 2, 110, 13, isBossWave(g.wave) ? "#ff2e88" : INK, "center", 800);
    const remainingM = g.zombiesLeft + g.zombies.filter((z) => z.alive).length;
    txt(ctx, `${remainingM} زامبی`, W / 2, 126, 11, INK_DIM, "center", 500);
    coinChip(ctx, W / 2 - 100, 144, String(g.wallet.coins), "#ffd24d");
    coinChip(ctx, W / 2 + 4, 144, String(g.wallet.gems), "#c084ff");
  } else {
    panel(ctx, W / 2 - 130, 12, 260, 46, 0.85);
    txt(ctx, `نقشه ${g.campaignMap} — ${g.map.faName}`, W / 2, 25, 12, INK_DIM, "center", 600);
    txt(ctx, `موج ${g.wave}/${CAMPAIGN_WAVES}${isBossWave(g.wave) ? " • باس" : ""}`, W / 2, 43, 16, isBossWave(g.wave) ? "#ff2e88" : INK, "center", 800);
    const remaining = g.zombiesLeft + g.zombies.filter((z) => z.alive).length;
    txt(ctx, `${remaining} زامبی مانده`, W / 2, 70, 11, INK_DIM, "center", 500);

    coinChip(ctx, W - 208, 12, String(g.wallet.coins), "#ffd24d");
    coinChip(ctx, W - 104, 12, String(g.wallet.gems), "#c084ff");
    txt(ctx, `امتیاز ${g.score}`, W - 24, 58, 13, INK_DIM, "right", 600);
    txt(ctx, `رکورد ${g.highScore}`, W - 24, 76, 12, "#5d6b7c", "right", 500);
    button(ctx, btns, g, W - 56, 92, 48, 48, "", () => g.togglePause(), { small: true, icon: "pause" });
  }

  const statusNotes: string[] = [];
  if (g.waveEventLabel) statusNotes.push(g.waveEventLabel);
  if (g.activePacts.size > 0) statusNotes.push(`پیمان ×${g.activePacts.size}`);
  if (g.nextWaveScreechBuff > 0) statusNotes.push(`هشدار جیغ ×${g.nextWaveScreechBuff}`);
  if (statusNotes.length) txt(ctx, statusNotes.join(" • "), 24, 110, 11, "#ffda79", "left", 700);
  renderComboBadge(ctx, g, 16, 122);
  renderFieldHud(ctx, g, safeFrame(W, H), 94);
  renderStoryAndIntroOverlay(ctx, g, btns, safeFrame(W, H), 138);
  if (g.dashArmed > 0) txt(ctx, "دش دقیق • شلیک تقویت شد", W / 2, H - 71, 11, "#e5b3ff", "center", 800);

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
  if (g.waveBannerT > 0 && g.state === "playing" && !g.fieldObjective) {
    const a = Math.min(1, g.waveBannerT / 0.5);
    ctx.globalAlpha = a;
    let label: string;
    let color: string;
    if (isBossWave(g.wave)) {
      const b = bossForWave(g.wave);
      label = `${b.faName} — ${b.title}`;
      color = b.colors.glow;
    } else if (g.wave % 5 === 1 && g.wave > 1) {
      label = `نقشه ${g.campaignMap} — ${g.map.faName}`;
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

  if (g.wave >= ORBITAL_MIN_WAVE) {
    const ready = g.canActivateOrbital();
    const label = g.orbitalUsed ? "مداری: مصرف شد" : ready ? "ضربهٔ مداری [E]" : "مداری " + g.orbitalCharge + "/" + ORBITAL_KILLS;
    if (ready) button(ctx, btns, g, W - 170, H - 71, 154, 48, label, () => { g.activateOrbital(); }, { primary: true, accent: AMBER, small: true });
    else txt(ctx, label, W - 20, H - 38, 12, INK_DIM, "right", 700);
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
    const a = g.reduceMotion ? 0.10 : 0.12 + Math.sin(g.time * 5) * 0.08;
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

function renderSurvivalTitle(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  const r = safeFrame(W, H), portrait = H > W, tall = r.h >= 390;
  const mono = "ui-monospace, Menlo, monospace";

  // Dedicated Control Room observation artwork with crisp vector fallback
  const bgImg = getArtImage(controlRoomArtUrl);
  if (bgImg) {
    drawImageCover(ctx, bgImg, 0, 0, W, H);
  } else {
    const artW = portrait ? W * 1.42 : Math.max(W, H * 16 / 9);
    const artH = artW * 9 / 16;
    survivalPanorama(ctx, portrait ? -W * 0.42 : (W - artW) / 2, portrait ? 10 : (H - artH) / 2, artW, artH);
  }

  // Control Room contrast scrim keeping the observation window visible while keeping RTL text razor-sharp
  if (portrait) {
    const fog = ctx.createLinearGradient(0, 0, 0, H);
    fog.addColorStop(0, "rgba(10,14,20,0.52)");
    fog.addColorStop(0.35, "rgba(10,14,20,0.45)");
    fog.addColorStop(0.68, "rgba(10,14,20,0.92)");
    fog.addColorStop(1, "rgba(10,14,20,0.97)");
    ctx.fillStyle = fog; ctx.fillRect(0, 0, W, H);
  } else {
    const fog = ctx.createLinearGradient(0, 0, W, 0);
    fog.addColorStop(0, "rgba(10,14,20,0.92)");
    fog.addColorStop(0.42, "rgba(10,14,20,0.72)");
    fog.addColorStop(0.68, "rgba(10,14,20,0.22)");
    fog.addColorStop(1, "rgba(10,14,20,0.65)");
    ctx.fillStyle = fog; ctx.fillRect(0, 0, W, H);
  }

  // Subtle Control Room monitor frame border
  ctx.strokeStyle = "rgba(46,230,214,0.22)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8);

  const gutter = Math.max(10, Math.min(34, r.w * 0.03));
  const x = r.x + gutter;
  const cw = portrait ? r.w - gutter * 2 : Math.max(245, Math.min(430, r.w * 0.44));
  const top = r.y + Math.max(12, Math.min(28, r.h * 0.06));
  const align: CanvasTextAlign = portrait ? "center" : "left";
  const textX = portrait ? r.x + r.w / 2 : x;

  ctx.fillStyle = CYAN;
  ctx.fillRect(portrait ? textX - 36 : x, top + 8, 72, 2);
  txt(ctx, "اتاق کنترل شهر • وضعیت: خاموشی", textX, top - 1, 11, CYAN, align, 700);

  const titleY = top + (portrait ? 44 : 40);
  txt(ctx, "BLOCKZ", textX, titleY, Math.min(portrait ? 54 : 68, cw * 0.175, tall ? 68 : 48), INK, align, 950, mono);
  txt(ctx, "کمپین شهر خاموش", textX, titleY + (tall ? 38 : 31), Math.min(20, cw * 0.062), AMBER, align, 800);

  const stats = `${g.profileName || "قهرمان"} • رکورد موج ${g.bestWave} • ${g.wallet.coins} سکه • ${g.wallet.gems} جم`;
  const toolsY = titleY + (portrait ? Math.max(96, Math.min(180, r.h * 0.22)) : tall ? 84 : 68);
  const profileY = toolsY - 15;
  txt(ctx, ellipsize(ctx, stats, cw, 11), portrait ? textX : x + cw, profileY, 11, INK_DIM, portrait ? "center" : "right", 700);

  const checkpoint = g.checkpointWave();
  const intermission = g.checkpointIntermission();
  const resumeLabel = intermission === "perk" ? "ادامه • پاداش موج"
    : intermission === "shop" ? "ادامه • فروشگاه" : `ادامه • موج ${checkpoint}`;
  const gap = 7, h = 48;
  compactButton(ctx, g, btns, { x, y: toolsY, w: checkpoint > 0 ? (cw - gap) * 0.44 : cw, h },
    checkpoint > 0 ? "نقشه‌ها" : "انتخاب نقشه", () => { g.audio.sfx("ui"); g.state = "select"; }, !checkpoint, false, undefined, "play");
  if (checkpoint > 0) {
    const ww = (cw - gap) * 0.44;
    compactButton(ctx, g, btns, { x: x + ww + gap, y: toolsY, w: cw - ww - gap, h },
      resumeLabel, () => { if (g.resumeRun()) g.audio.sfx("ui"); }, true, false, CYAN, "resume");
  }
  const actions: Array<{ label: string; action: () => void; icon?: UiIconKind }> = [
    { label: "آرسنال", icon: "arsenal", action: () => { g.audio.sfx("ui"); g.state = "arsenal"; } },
    { label: `تلنت‌ها (${g.talentPoints})`, icon: "talents", action: () => { g.audio.sfx("ui"); g.prevState = "title"; g.state = "talents"; } },
    { label: "بازیکن‌ها", icon: "profile", action: () => { g.audio.sfx("ui"); g.state = "profile"; } },
    { label: g.audio.muted ? "صدا: خاموش" : "صدا: روشن", icon: g.audio.muted ? "soundOff" : "soundOn", action: () => g.audio.toggleMute() },
    { label: g.reduceMotion ? "افکت: کم" : "افکت: عادی", icon: "fx", action: () => g.toggleReduceMotion() },
    { label: "تنظیمات", icon: "settings", action: () => g.openSettings("title") },
  ];
  menuRows(ctx, g, btns, x, toolsY + h + gap, cw, 44, actions, 3);

  // Sector Map Card (کارت نقشه): single crisp visual briefing card in lower-right
  const bottom = r.y + r.h;
  if (!portrait || bottom - (toolsY + 148) > 84) {
    const cardW = portrait ? cw : Math.min(315, Math.max(210, r.w * 0.34));
    const cardH = tall ? Math.min(138, Math.max(94, r.h * 0.32)) : 84;
    const sx = portrait ? x : r.x + r.w - cardW - gutter;
    const sy = bottom - cardH - 4;
    panel(ctx, sx, sy, cardW, cardH, 0.94);
    ctx.save();
    platePath(ctx, sx + 2, sy + 2, cardW - 4, cardH - 4, 7);
    ctx.clip();
    const mapImg = getArtImage(sectorGridArtUrl);
    if (mapImg) {
      drawImageCover(ctx, mapImg, sx + 2, sy + 2, cardW - 4, cardH - 34);
    } else {
      survivalPanorama(ctx, sx + 2, sy + 2, cardW - 4, cardH - 34, "neon");
    }
    const barY = sy + cardH - 36;
    ctx.fillStyle = "rgba(12,17,25,0.94)";
    ctx.fillRect(sx + 2, barY, cardW - 4, 34);
    ctx.fillStyle = CYAN;
    ctx.fillRect(sx + cardW - 10, barY + 6, 3, 22);
    txt(ctx, ellipsize(ctx, `کمپین • ${g.maxCampaignMap()} نقشه باز از ۳`, cardW - 22, 11), sx + cardW - 16, barY + 11, 11, INK, "right", 800);
    txt(ctx, ellipsize(ctx, "۳۰۰ موج • باس نهایی پایان هر نقشه", cardW - 22, 9.5), sx + cardW - 16, barY + 24, 9.5, CYAN, "right", 600);
    ctx.restore();
  }
}

function statBar(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, frac: number, color: string): void {
  txt(ctx, label, x, y, 11, INK_DIM, "right", 600);
  bar(ctx, x + 8, y - 5, 80, 8, frac, color);
}

function campaignName(id: number): string {
  return CAMPAIGN_MAPS[id - 1]?.arena.faName ?? CAMPAIGN_MAPS[0].arena.faName;
}

function renderCampaignSelect(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  const r = safeFrame(W, H), center = r.x + r.w / 2;
  const w = Math.min(880, r.w);
  const x = center - w / 2, bottom = r.y + r.h;
  renderEclipseSurface(ctx, W, H, g.time, false, g.reduceMotion);
  if (g.state === "confirmRestart") {
    const pw = Math.min(500, w);
    const py = Math.max(r.y + 8, (H - 160) / 2);
    panel(ctx, center - pw / 2, py, pw, 160, 0.96);
    txt(ctx, "سیو فعلی جایگزین شود؟", center, py + 30, 21, AMBER, "center", 900);
    txt(ctx, ellipsize(ctx, `${campaignName(g.checkpointMap())} • موج ${g.checkpointWave()}`, pw - 22, 14),
      center, py + 59, 14, INK, "center", 700);
    txt(ctx, "شروع مأموریت جدید، سیو این دور را جایگزین می‌کند.", center, py + 83, 11, INK_DIM, "center", 600);
    menuRows(ctx, g, btns, center - pw / 2 + 12, py + 104, pw - 24, 44, [
      { label: "انصراف", action: () => { g.focusedBtnIdx = -1; g.state = "select"; }, primary: true, icon: "resume" },
      { label: "جایگزینی و شروع", action: () => g.startRun(), accent: ALERT, icon: "play" },
    ], 2);
    return;
  }

  txt(ctx, "نقشهٔ مأموریت", center, r.y + 18, r.h < 450 ? 23 : 29, INK, "center", 900);
  txt(ctx, "سه نقشه • هر نقشه ۱۰۰ موج • شکست باس نهایی، مسیر بعدی را باز می‌کند",
    center, r.y + 45, 11.5, INK_DIM, "center", 700);

  const strip = 64, cardsY = r.y + 64, heroY = bottom - 104;
  const vertical = w < 520 && r.h > 420;
  const gap = 9, cardW = vertical ? w : (w - 2 * gap) / 3;
  const cardH = vertical ? Math.min(100, (heroY - cardsY - 28) / 3) : Math.min(230, heroY - cardsY - 12);
  for (let i = 0; i < CAMPAIGN_MAPS.length; i++) {
    const m = CAMPAIGN_MAPS[i], no = i + 1;
    const rx = vertical ? x : x + (2 - i) * (cardW + gap);
    const ry = vertical ? cardsY + i * (cardH + gap) : cardsY;
    const selected = g.selectedCampaignMap === no, locked = no > g.maxCampaignMap();
    panel(ctx, rx, ry, cardW, cardH, 0.95);
    ctx.save();
    platePath(ctx, rx + 2, ry + 2, cardW - 4, cardH - 4, 9);
    ctx.clip();
    const sceneH = vertical ? cardH : Math.max(46, cardH * 0.46);
    const sceneW = vertical ? cardW * 0.38 : cardW;
    ctx.fillStyle = m.arena.floor;
    ctx.fillRect(rx, ry, sceneW, sceneH);
    ctx.globalAlpha = locked ? 0.35 : 0.9;
    ctx.fillStyle = m.arena.obstacleTop;
    for (const o of m.arena.obstacles) {
      ctx.fillRect(rx + 8 + o.x / 2600 * (sceneW - 16), ry + 5 + o.y / 1800 * (sceneH - 10),
        Math.max(2, o.w / 2600 * (sceneW - 16)), Math.max(2, o.h / 1800 * (sceneH - 10)));
    }
    ctx.strokeStyle = m.accent;
    ctx.setLineDash([4, 6]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(rx + 9, ry + sceneH * 0.8);
    ctx.lineTo(rx + sceneW * 0.42, ry + sceneH * 0.57);
    ctx.lineTo(rx + sceneW * 0.57, ry + sceneH * 0.66);
    ctx.lineTo(rx + sceneW * 0.91, ry + sceneH * 0.19); ctx.stroke();
    ctx.restore();
    const titleX = rx + cardW - 12;
    const titleY = vertical ? ry + cardH * 0.27 : ry + sceneH + 14;
    const textW = (vertical ? cardW * 0.61 : cardW) - 22;
    const shade = locked ? INK_DIM : m.accent;
    txt(ctx, ellipsize(ctx, `${no} · ${m.arena.faName}`, textW, 15), titleX, titleY, 15, locked ? INK_DIM : INK, "right", 850);
    if (cardH > 72) {
      txt(ctx, ellipsize(ctx, m.caption, textW, 10.5), titleX, titleY + 19, 10.5, INK_DIM, "right", 600);
    }
    const completed = no <= g.completedCampaignMaps();
    const status = locked ? `قفل • باس نقشهٔ ${no - 1}` :
      selected ? "✓ انتخاب‌شده   |   ۱۰۰ موج" : completed ? "✓ فتح‌شده   |   ۱۰۰ موج" : "باز   |   ۱۰۰ موج";
    txt(ctx, ellipsize(ctx, status, textW, 10.5), titleX, ry + cardH - 13, 10.5, shade, "right", 800);
    ctx.strokeStyle = selected ? m.accent : locked ? "#252730" : "#3c4656";
    ctx.lineWidth = selected || (!locked && g.focusedBtnIdx === btns.length) ? 2 : 1;
    platePath(ctx, rx + 1, ry + 1, cardW - 2, cardH - 2, 9); ctx.stroke();
    if (!locked) btns.push({ x: rx, y: ry, w: cardW, h: cardH, onTap: () => {
      if (g.selectCampaignMap(no)) g.audio.sfx("ui");
    } });
  }

  const cIdx = Math.max(0, CHARACTERS.findIndex(c => c.id === g.selectedChar));
  const ch = CHARACTERS[cIdx];
  const cycle = (n: number) => {
    g.selectedChar = CHARACTERS[(cIdx + n + CHARACTERS.length) % CHARACTERS.length].id;
    g.save(); g.audio.sfx("ui");
  };
  const top = heroY + 1;
  panel(ctx, x, top, w, strip - 8, 0.94);
  ctx.save(); ctx.translate(x + 78, top + 50);
  drawHumanoid(ctx, { colors: ch.colors, hat: ch.hat, aim: -0.3, walkPhase: 0, moving: false, hurt: 0, scale: 0.82 });
  ctx.restore();
  const textSpace = w - 164;
  txt(ctx, ellipsize(ctx, `شخصیت: ${ch.faName}`, textSpace, 14), center + 12, top + 17, 14, INK, "center", 800);
  txt(ctx, ellipsize(ctx, `${ch.passiveFa} • جان ${ch.hp}`, textSpace, 10.5), center + 12, top + 38, 10.5, AMBER, "center", 650);
  compactButton(ctx, g, btns, { x: x + 5, y: top + 5, w: 48, h: 46 }, "‹", () => cycle(-1));
  compactButton(ctx, g, btns, { x: x + w - 53, y: top + 5, w: 48, h: 46 }, "›", () => cycle(1));
  const hasSave = g.checkpointWave() > 0;
  menuRows(ctx, g, btns, x, bottom - 44, w, 44, [
    { label: "بازگشت", action: () => { g.state = "title"; g.audio.sfx("ui"); }, icon: "exit" },
    ...(hasSave ? [{ label: `ادامهٔ موج ${g.checkpointWave()}`, action: () => { g.resumeRun(); }, icon: "resume" as const }] : []),
    { label: "شروع مأموریت", action: () => g.requestStartRun(), primary: true, icon: "play" },
  ], hasSave ? 3 : 2);
}

function renderCampaignVictory(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  const r = safeFrame(W, H), center = r.x + r.w / 2;
  const w = Math.min(540, r.w);
  const hh = Math.min(224, r.h - 16), x = center - w / 2, y = r.y + (r.h - hh) / 2;
  const next = g.campaignMap + 1, allClear = next > CAMPAIGN_MAPS.length;
  const accent = CAMPAIGN_MAPS[g.campaignMap - 1]?.accent ?? CYAN;
  renderEclipseSurface(ctx, W, H, g.time, false, g.reduceMotion);
  panel(ctx, x, y, w, hh, 0.96);
  ctx.strokeStyle = accent; ctx.lineWidth = 2;
  platePath(ctx, x + 1, y + 1, w - 2, hh - 2, 12); ctx.stroke();
  txt(ctx, "◆  ۱۰۰ / ۱۰۰  ◆", center, y + 26, 13, accent, "center", 900);
  txt(ctx, allClear ? "کمپین فتح شد" : "باس نهایی شکست خورد", center, y + 64, 27, INK, "center", 950);
  const description = allClear ? "هر سه نقشه و ۳۰۰ موج را تمام کردی." : `مسیر بعدی باز شد: ${campaignName(next)}`;
  txt(ctx, ellipsize(ctx, description, w - 24, 14), center, y + 100, 14, accent, "center", 800);
  txt(ctx, ellipsize(ctx, `${campaignName(g.campaignMap)} • امتیاز ${g.score} • ${g.kills} کشتار`, w - 24, 11),
    center, y + 131, 11, INK_DIM, "center", 600);
  menuRows(ctx, g, btns, x + 12, y + hh - 58, w - 24, 46, [
    { label: "منوی اصلی", action: () => { g.focusedBtnIdx = -1; g.state = "title"; g.audio.startMusic(0); }, icon: "exit" },
    { label: allClear ? "نقشه‌ها" : "نقشهٔ بعدی", action: () => {
      if (!allClear) g.selectCampaignMap(next);
      g.focusedBtnIdx = -1; g.state = "select"; g.audio.sfx("ui");
    }, primary: true, accent, icon: "play" },
  ], 2);
}

// ================================================================ arsenal

function renderArsenal(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.72)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "آرسنال", W / 2, 40, 25, INK, "center", 800);
  txt(ctx, `${WEAPONS.length} سلاح — با سکه بازشان کن، با باس‌ها امتحانشان کن`, W / 2, 66, 12, INK_DIM, "center", 500);
  coinChip(ctx, W / 2 - 110, 84, String(g.wallet.coins), "#ffd24d");
  coinChip(ctx, W / 2 + 14, 84, String(g.wallet.gems), "#c084ff");

  const cols = W > 1050 ? 4 : W > 680 ? 3 : 2;
  const gap = 10;
  const cardW = Math.min(230, (W - 40 - (cols - 1) * gap) / cols);
  const cardH = 166;
  const rows = Math.ceil(WEAPONS.length / cols);
  const totalW = cardW * cols + gap * (cols - 1);
  const x0 = (W - totalW) / 2;
  const y0 = 114;

  WEAPONS.forEach((w, i) => {
    const col = i % cols;
    const row = (i / cols) | 0;
    const x = x0 + col * (cardW + gap);
    const y = y0 + row * (cardH + gap);
    const unlocked = g.unlocked.has(w.id);
    const selected = g.selectedWeapon === w.id;
    ctx.save();
    if (selected) { ctx.shadowColor = RARITY_META[w.rarity].glow; ctx.shadowBlur = 20; }
    panel(ctx, x, y, cardW, cardH, 0.96);
    rarityFrame(ctx, x, y, cardW, cardH, w.rarity);
    ctx.restore();

    const meta = RARITY_META[w.rarity];
    txt(ctx, w.faName, x + cardW / 2, y + 15, 13, INK, "center", 800);
    txt(ctx, meta.faLabel, x + cardW / 2, y + 34, 10, meta.color, "center", 800);

    ctx.save();
    ctx.translate(x + cardW / 2, y + 60);
    drawArsenalGlyph(ctx, w);
    ctx.restore();

    statBar(ctx, x + cardW / 2 - 46, y + 92, "آسیب", w.damage / 90, "#ff6b6b");
    statBar(ctx, x + cardW / 2 - 46, y + 106, "شلیک", w.fireRate / 18, "#3ec6ff");
    statBar(ctx, x + cardW / 2 - 46, y + 120, "خشاب", w.magSize / 90, "#6ee7a0");

    const label = selected ? "✓ انتخاب شده" : unlocked ? "انتخاب" : `باز کردن — ${w.price} سکه`;
    const afford = unlocked || g.wallet.coins >= w.price;
    button(ctx, btns, g, x + 12, y + cardH - 36, cardW - 24, 28, label, () => { g.buyWeapon(w); }, { small: true, primary: selected, disabled: !afford && !unlocked });
  });

  const gridBottom = y0 + rows * (cardH + gap);
  const by = gridBottom + 8 < H - 56 ? gridBottom + 8 : H - 56;
  button(ctx, btns, g, W / 2 - 100, by, 200, 44, "بازگشت", () => { g.audio.sfx("ui"); g.state = "title"; });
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
  ctx.font = `500 ${size}px ${DS.font.sans}`;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const words = faDigits(s).split(" ");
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

// ================================================================ pause / settings / gameover

function renderComboBadge(ctx: CanvasRenderingContext2D, g: Game, x: number, y: number): void {
  if (g.comboCount < 2 || g.comboTimer <= 0) return;
  const w = 104, h = 24;
  panel(ctx, x, y, w, h, 0.9);
  txt(ctx, `ترکیب ×${g.comboCount}`, x + w / 2, y + 10, 11, g.comboCount >= 8 ? AMBER : CYAN, "center", 800);
  bar(ctx, x + 6, y + 19, w - 12, 3, g.comboTimer / 3.2, g.comboCount >= 8 ? AMBER : CYAN, "#1a2230");
}

function renderStoryAndIntroOverlay(
  ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], r: Rect, y: number,
): void {
  if (g.state !== "playing") return;

  // Non-blocking first-run skippable radio briefing (<= 7.5s)
  if (g.introT > 0) {
    const w = Math.min(r.w - 14, 460);
    const x = r.x + (r.w - w) / 2;
    panel(ctx, x, y, w, 46, 0.94);
    ctx.fillStyle = CYAN;
    ctx.fillRect(x + w - 4, y + 6, 3, 34);
    drawUiIcon(ctx, "radio", x + w - 20, y + 23, 15, CYAN);
    txt(ctx, ellipsize(ctx, "پیام رادیویی: برق بخش قطع است — رله را روشن کن!", w - 116, 11.5),
      x + w - 34, y + 14, 11.5, CYAN, "right", 800);
    txt(ctx, ellipsize(ctx, "حرکت با چپ • شلیک با نگه‌داشتن راست", w - 116, 10),
      x + w - 34, y + 31, 10, INK_DIM, "right", 600);
    compactButton(ctx, g, btns, { x: x + 6, y: y + 4, w: 68, h: 38 }, "رد کردن", () => g.skipIntro(), false, false, CYAN);
    return;
  }

  // Readable 1-line RTL story subtitle strip away from combat center
  const banner = g.storyBanner ?? (g.waveBannerT > 0 && g.waveEventDescription && g.waveEventLabel
    ? { title: g.waveEventLabel, sub: g.waveEventDescription, color: AMBER, ttl: g.waveBannerT }
    : null);
  if (banner) {
    const w = Math.min(r.w - 14, 470);
    const x = r.x + (r.w - w) / 2;
    const alpha = Math.min(1, banner.ttl / 0.6);
    ctx.save();
    ctx.globalAlpha = alpha;
    panel(ctx, x, y, w, 36, 0.92);
    ctx.fillStyle = banner.color;
    ctx.fillRect(x + w - 4, y + 5, 3, 26);
    txt(ctx, ellipsize(ctx, banner.title, w - 24, 11), x + w - 12, y + 11, 11, banner.color, "right", 800);
    txt(ctx, ellipsize(ctx, banner.sub, w - 24, 10), x + w - 12, y + 25, 10, INK, "right", 600);
    ctx.restore();
  }
}

function renderSettings(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  const r = safeFrame(W, H);
  const cx = r.x + r.w / 2;
  renderEclipseSurface(ctx, W, H, g.time, false, g.reduceMotion);
  txt(ctx, "تنظیمات و کنترل", cx, r.y + 18, r.h < 390 ? 21 : 25, INK, "center", 900);
  txt(ctx, "تغییرات بلافاصله روی دستگاه ذخیره می‌شوند", cx, r.y + 42, 11.5, INK_DIM, "center", 600);

  const cols = r.w >= 540 ? 2 : 1;
  const colW = cols === 2 ? Math.min(340, (r.w - 14) / 2) : Math.min(440, r.w);
  const gap = 12;
  const x0 = cx - (cols === 2 ? colW + gap / 2 : colW / 2);
  const y0 = r.y + 62;
  const rowH = r.h < 390 ? 44 : 48;
  const rowStep = rowH + 8;

  const adjustRow = (rx: number, ry: number, rw: number, label: string, valText: string, onDec: () => void, onInc: () => void) => {
    panel(ctx, rx, ry, rw, rowH, 0.94);
    compactButton(ctx, g, btns, { x: rx + 5, y: ry + 4, w: 46, h: rowH - 8 }, "−", onDec);
    compactButton(ctx, g, btns, { x: rx + 56, y: ry + 4, w: 46, h: rowH - 8 }, "+", onInc);
    txt(ctx, valText, rx + 112, ry + rowH / 2, 12, CYAN, "left", 800, DS.font.mono);
    txt(ctx, ellipsize(ctx, label, rw - 165, 12), rx + rw - 10, ry + rowH / 2, 12, INK, "right", 700);
  };

  // Column 1: Audio + Reduce Motion
  adjustRow(x0, y0, colW, "صدای موسیقی", `${Math.round(g.audio.musicVol * 100)}%`,
    () => g.audio.setMusicVolume(g.audio.musicVol - 0.1), () => g.audio.setMusicVolume(g.audio.musicVol + 0.1));
  adjustRow(x0, y0 + rowStep, colW, "صدای افکت‌ها", `${Math.round(g.audio.sfxVol * 100)}%`,
    () => g.audio.setSfxVolume(g.audio.sfxVol - 0.1), () => g.audio.setSfxVolume(g.audio.sfxVol + 0.1));
  const half = (colW - 8) / 2;
  compactButton(ctx, g, btns, { x: x0, y: y0 + rowStep * 2, w: half, h: rowH },
    g.audio.muted ? "صدا: خاموش" : "صدا: روشن", () => g.audio.toggleMute(), false, false, CYAN, g.audio.muted ? "soundOff" : "soundOn");
  compactButton(ctx, g, btns, { x: x0 + half + 8, y: y0 + rowStep * 2, w: half, h: rowH },
    g.reduceMotion ? "کاهش افکت: روشن" : "کاهش افکت: خاموش", () => g.toggleReduceMotion(), g.reduceMotion, false, CYAN, "fx");

  // Column 2: Mobile HUD Scale & Opacity + Live Preview
  const cx2 = cols === 2 ? x0 + colW + gap : x0;
  const cy2 = cols === 2 ? y0 : y0 + rowStep * 3;
  adjustRow(cx2, cy2, colW, "اندازه دکمه‌ها", `${Math.round(g.hudPrefs.btnScale * 100)}%`,
    () => g.setBtnScale(g.hudPrefs.btnScale - 0.05), () => g.setBtnScale(g.hudPrefs.btnScale + 0.05));
  adjustRow(cx2, cy2 + rowStep, colW, "شفافیت دکمه‌ها", `${Math.round(g.hudPrefs.btnOpacity * 100)}%`,
    () => g.setBtnOpacity(g.hudPrefs.btnOpacity - 0.05), () => g.setBtnOpacity(g.hudPrefs.btnOpacity + 0.05));

  // Live HUD Preview strip showing actual scaled/translucent buttons
  const prevY = cy2 + rowStep * 2;
  panel(ctx, cx2, prevY, colW, rowH + 6, 0.9);
  txt(ctx, "پیش‌نمایش زنده", cx2 + colW - 10, prevY + (rowH + 6) / 2, 11, INK_DIM, "right", 700);
  const pScale = g.hudPrefs.btnScale;
  const pAlpha = g.hudPrefs.btnOpacity;
  const pw = Math.round(46 * pScale), ph = Math.max(24, Math.min(rowH - 4, Math.round(32 * pScale)));
  const pyMid = prevY + (rowH + 6 - ph) / 2;
  ctx.save();
  ctx.globalAlpha = pAlpha;
  for (const [idx, info] of ([
    { x: cx2 + 10, label: "دَش", col: "#d197ff", bg: true },
    { x: cx2 + 16 + pw, label: "خشاب", col: INK, bg: false },
  ] as const).entries()) {
    ctx.fillStyle = info.bg ? "#d197ff" : "rgba(26,34,46,0.92)";
    platePath(ctx, info.x, pyMid, pw, ph, 6);
    ctx.fill();
    ctx.strokeStyle = info.bg ? "#ffe4b2" : PANEL_EDGE;
    ctx.lineWidth = 1.1; ctx.stroke();
    txt(ctx, info.label, info.x + pw / 2, pyMid + ph / 2, 11 * Math.min(1.1, pScale), info.bg ? "#18111e" : INK, "center", 800);
    if (idx === 1) {
      const pxPause = info.x + pw + 6;
      ctx.fillStyle = "rgba(26,34,46,0.92)";
      platePath(ctx, pxPause, pyMid, Math.min(34, ph), ph, 6);
      ctx.fill(); ctx.stroke();
      drawUiIcon(ctx, "pause", pxPause + Math.min(34, ph) / 2, pyMid + ph / 2, 11, INK);
    }
  }
  ctx.restore();

  const footY = r.y + r.h - 48;
  const footW = Math.min(520, r.w);
  menuRows(ctx, g, btns, cx - footW / 2, footY, footW, 48, [
    { label: "بازگشت به پیش‌فرض", action: () => g.resetAllSettings() },
    { label: "بازگشت", action: () => { g.audio.sfx("ui"); g.state = g.prevState; }, primary: true },
  ], 2);
}

function renderPaused(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.75)";
  ctx.fillRect(0, 0, W, H);
  txt(ctx, "توقف", W / 2, H * 0.18, 32, INK, "center", 900);
  txt(ctx, `موج ${g.wave}/${CAMPAIGN_WAVES} • پس از خروج از ابتدای همین موج ادامه می‌دهی`, W / 2, H * 0.18 + 34, 13, INK_DIM, "center", 600);
  const bw = Math.min(260, W * 0.6);
  const y0 = H * 0.28;
  button(ctx, btns, g, W / 2 - bw / 2, y0, bw, 48, "ادامه (Esc)", () => g.togglePause(), { primary: true, icon: "resume" });
  button(ctx, btns, g, W / 2 - bw / 2, y0 + 56, bw, 48, "تنظیمات و کنترل", () => g.openSettings("paused"), { icon: "settings" });
  button(ctx, btns, g, W / 2 - bw / 2, y0 + 112, bw, 48, `${g.audio.muted ? "صدا: خاموش" : "صدا: روشن"} (M)`, () => { g.audio.toggleMute(); }, { icon: g.audio.muted ? "soundOff" : "soundOn" });
  button(ctx, btns, g, W / 2 - bw / 2, y0 + 168, bw, 48, "تلنت‌ها", () => { g.audio.sfx("ui"); g.prevState = "paused"; g.state = "talents"; }, { icon: "talents" });
  button(ctx, btns, g, W / 2 - bw / 2, y0 + 224, bw, 48, "خروج به منو", () => { g.audio.sfx("ui"); g.state = "title"; g.audio.startMusic(0); }, { icon: "exit" });
}

function renderGameover(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  ctx.fillStyle = "rgba(11,14,18,0.82)";
  ctx.fillRect(0, 0, W, H);
  const outcome = g.runOutcome();
  const isRecord = g.score >= g.highScore && g.score > 0;
  txt(ctx, outcome.badge, W / 2, H * 0.11, 30, outcome.color, "center", 900);
  txt(ctx, outcome.text, W / 2, H * 0.11 + 32, 13, INK_DIM, "center", 600);
  if (isRecord) txt(ctx, "★ رکورد جدید!", W / 2, H * 0.11 + 54, 15, "#ffb02e", "center", 800);

  panel(ctx, W / 2 - 190, H * 0.24, 380, 214, 0.95);
  const coinsEarned = g.wallet.coins - g.coinsAtRunStart;
  const rows: Array<[string, string]> = [
    ["موجِ طی‌شده", `موج ${g.wave}/${CAMPAIGN_WAVES} • نقشه ${g.campaignMap}`],
    ["بهترین ترکیب", `${g.bestCombo}×`],
    ["سکهٔ این مأموریت", (coinsEarned >= 0 ? "+" : "") + String(coinsEarned)],
    ["امتیاز نهایی", String(g.score)],
    ["کشتار کل", String(g.kills)],
    ["تلنت / سکه کل", `${g.talentPoints} تلنت • ${g.wallet.coins} سکه`],
  ];
  rows.forEach(([k, v], i) => {
    txt(ctx, k, W / 2 + 160, H * 0.24 + 28 + i * 31, 13.5, INK_DIM, "right", 600);
    txt(ctx, v, W / 2 - 160, H * 0.24 + 28 + i * 31, 14.5, INK, "left", 800);
  });

  const bw = Math.min(240, W * 0.6);
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.62, bw, 50, "دوباره", () => { g.audio.sfx("ui"); g.state = "select"; }, { primary: true, icon: "play" });
  if (g.checkpointWave() > 0) {
    button(ctx, btns, g, W / 2 - bw / 2, H * 0.62 + 58, bw, 48, `ادامه از موج ${g.checkpointWave()}`, () => { g.resumeRun(); }, { primary: true, accent: CYAN, icon: "resume" });
  }
  const yOff = g.checkpointWave() > 0 ? 114 : 58;
  button(ctx, btns, g, W / 2 - bw / 2, H * 0.62 + yOff, bw, 48, "منوی اصلی", () => { g.audio.sfx("ui"); g.state = "title"; }, { icon: "exit" });
}

// Safe-area layout for hand-held screens. All rects are expressed in canvas
// CSS pixels and registered by the same draw call used for pointer hit-testing.
interface Rect { x: number; y: number; w: number; h: number }
const viewByGame = new WeakMap<Game, { state: string; page: number; pendingRemove?: string }>();
let insets: { w: number; h: number; t: number; r: number; b: number; l: number } | undefined;

function useCompactLayout(g: Game, w: number, h: number): boolean {
  if (g.input.isTouchDevice || w < 940 || h < 645) return true;
  if (g.state === "profile") return 208 + g.profiles.list.length * 98 > h;
  if (g.state === "arsenal") return 172 + Math.ceil(WEAPONS.length / (w > 1050 ? 4 : 3)) * 176 > h;
  if (g.state === "select") return 165 + Math.ceil(CHARACTERS.length / 3) * 230 > h;
  if (g.state === "talents") return 224 + Math.max(...["offense", "defense", "utility"].map(key =>
    TALENTS.filter(t => t.branch === key).length)) * 118 > h;
  return false;
}
export function resetSafeInsets(): void { insets = undefined; }

function safeFrame(W: number, H: number): Rect {
  if (!insets || insets.w !== W || insets.h !== H) {
    // Resolve env() through used padding, not the unresolved custom property.
    const host = document.getElementById("game-root") || document.body;
    const probe = document.createElement("i");
    probe.style.cssText = "visibility:hidden;position:absolute;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
    host.appendChild(probe);
    const s = getComputedStyle(probe);
    insets = { w: W, h: H, t: parseFloat(s.paddingTop) || 0, r: parseFloat(s.paddingRight) || 0, b: parseFloat(s.paddingBottom) || 0, l: parseFloat(s.paddingLeft) || 0 };
    probe.remove();
  }
  const i = insets;
  return { x: i.l + 10, y: i.t + 8, w: W - i.l - i.r - 20, h: H - i.t - i.b - 16 };
}
function viewState(g: Game): { state: string; page: number; pendingRemove?: string } {
  let v = viewByGame.get(g);
  if (!v || v.state !== g.state) { v = { state: g.state, page: 0 }; viewByGame.set(g, v); }
  return v;
}
function compactButton(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], r: Rect, label: string,
                       onTap: () => void, primary = false, disabled = false, accent?: string, icon?: UiIconKind): void {
  button(ctx, btns, g, r.x, r.y, r.w, r.h, label, onTap, { primary, disabled, small: true, accent, icon });
}
function compactHudHitButton(
  ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], hit: Rect, padX: number, padY: number,
  label: string, onTap: () => void, primary = false, accent?: string, icon?: UiIconKind, alpha = 0.88,
): void {
  const idx = btns.length;
  const pressed = g.pressedBtnIdx === idx && g.pressedBtnT > 0;
  const vx = hit.x + padX, vy = hit.y + padY + (pressed ? 1.5 : 0);
  const vw = Math.max(28, hit.w - padX * 2), vh = Math.max(26, hit.h - padY * 2);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = primary ? (accent ?? AMBER) : "rgba(20,26,36,0.90)";
  platePath(ctx, vx, vy, vw, vh, 6);
  ctx.fill();
  ctx.strokeStyle = primary ? "#ffe4b2" : PANEL_EDGE;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  if (icon && (!label || vw < 54)) {
    drawUiIcon(ctx, icon, vx + vw / 2, vy + vh / 2, 14, primary ? "#18111e" : INK);
  } else {
    ctx.font = `700 12px ${DS.font.sans}`;
    ctx.direction = /[؀-ۿ]/.test(label) ? "rtl" : "ltr";
    ctx.fillStyle = primary ? "#18111e" : INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(faDigits(label), vx + vw / 2, vy + vh / 2 + 1, Math.max(12, vw - 8));
  }
  ctx.restore();
  btns.push({ x: hit.x, y: hit.y, w: hit.w, h: hit.h, onTap });
}
function menuRows(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], x: number, y: number, w: number,
                  h: number, entries: Array<{ label: string; action: () => void; primary?: boolean; disabled?: boolean; accent?: string; icon?: UiIconKind }>, cols = 1): void {
  const gap = 8, width = (w - (cols - 1) * gap) / cols;
  entries.forEach((v, i) => {
    compactButton(ctx, g, btns, { x: x + (i % cols) * (width + gap), y: y + Math.floor(i / cols) * (h + gap), w: width, h },
      v.label, v.action, v.primary, v.disabled, v.accent, v.icon);
  });
}
function ellipsize(ctx: CanvasRenderingContext2D, value: string, w: number, size: number): string {
  ctx.font = `600 ${size}px ${DS.font.sans}`;
  if (/[؀-ۿ]/.test(value)) value = faDigits(value);
  if (ctx.measureText(value).width <= w) return value;
  let label = value;
  while (label.length > 1 && ctx.measureText(label + "…").width > w) label = label.slice(0, -1);
  return label + "…";
}

function renderCompactHUD(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], r: Rect): void {
  const right = r.x + r.w, lower = r.y + r.h;
  const land = r.w > r.h;
  const cardH = land ? 44 : 58;
  const hpW = Math.min(200, Math.max(122, r.w * (land ? 0.28 : 0.42))), midY = r.y + (land ? 9 : 15);
  const p = g.hp / Math.max(1, g.maxHp);
  panel(ctx, r.x, r.y, hpW, cardH, 0.90);
  txt(ctx, ellipsize(ctx, `${g.char.faName} • س${g.level}`, hpW - 14, 10), r.x + 7, midY, 10, INK_DIM, "left", 600);
  bar(ctx, r.x + 7, r.y + (land ? 16 : 24), hpW - 14, 13, p, p > 0.35 ? TEAL : ALERT, "#0d121a");
  txt(ctx, `${Math.ceil(g.hp)} / ${g.maxHp}`, r.x + hpW / 2, r.y + (land ? 23 : 31), 10.5, p > 0.48 ? "#071418" : INK, "center", 800);
  bar(ctx, r.x + 7, r.y + (land ? 34 : 44), hpW - 14, 5, g.xp / xpNeed(g.level), HUD_VIOLET, "#1a2230");

  // Pause is always hud[0] with >= 48x48 hit box cleanly separated in top-right corner.
  compactHudHitButton(ctx, g, btns, { x: right - 48, y: r.y, w: 48, h: 48 }, 5, 5, "", () => g.togglePause(),
    false, undefined, "pause", Math.max(0.65, g.hudPrefs.btnOpacity));

  const statsX = r.x + hpW + 7, statsW = right - 56 - statsX;
  panel(ctx, statsX, r.y, statsW, cardH, 0.88);
  const remaining = g.zombiesLeft + g.zombies.filter((z) => z.alive).length;
  txt(ctx, ellipsize(ctx, `موج ${g.wave}/${CAMPAIGN_WAVES}`, statsW * 0.46, 11), statsX + statsW - 8, r.y + 13, 11, isBossWave(g.wave) ? ALERT : INK, "right", 800);
  txt(ctx, ellipsize(ctx, `دشمن ${remaining}`, statsW * 0.48, 11), statsX + 8, r.y + 13, 11, INK, "left", 800);
  const routeNote = g.powerRoute === "safe" ? " • مسیر امن" : g.powerRoute === "risky" ? " • پرریسک" : "";
  txt(ctx, ellipsize(ctx, `${g.map.faName}${routeNote}`, land ? statsW * 0.56 : statsW - 12, 10), land ? statsX + 9 : statsX + statsW / 2, r.y + (land ? 30 : 31), 10, g.powerRoute === "risky" ? AMBER : g.powerRoute === "safe" ? CYAN : INK_DIM, land ? "left" : "center", 700);
  txt(ctx, `${g.wallet.coins} سکه`, land ? statsX + statsW - 9 : statsX + statsW / 2, r.y + (land ? 30 : 47), 11, AMBER, land ? "right" : "center", 700);

  const boss = g.bossAlive ? g.bossRef : null;
  if (boss?.boss) {
    const bw = Math.min(340, r.w * 0.78), x = r.x + (r.w - bw) / 2, y = r.y + cardH + 6;
    panel(ctx, x, y, bw, 34, 0.92);
    const phaseTag = boss.bossEnraged ? " • فاز ۲" : "";
    const cueByAttack = { charge: "یورش", beam: "هدف‌گیری پرتو", necro: "احضار", venom: "بارش زهر", burst: "رگبار" };
    const stateCue = boss.bossPose === "coil" ? ` • هشدار: ${cueByAttack[boss.boss.attack]}` :
      boss.bossPose === "twitch" ? " • فریب" : boss.bossPose === "recovery" ? " • فرصت ضدحمله" : "";
    txt(ctx, ellipsize(ctx, `${boss.boss.faName} — ${boss.boss.title}${phaseTag}${stateCue}`, bw - 14, 11), x + bw / 2, y + 11, 11, boss.bossPose === "recovery" ? CYAN : boss.bossEnraged ? AMBER : INK, "center", 800);
    bar(ctx, x + 7, y + 22, bw - 14, 6, boss.hp / boss.maxHp, boss.bossEnraged ? AMBER : ALERT, "#1a2230");
  }

  renderComboBadge(ctx, g, r.x, r.y + cardH + 6);

  const weapon = g.activeSlot(), fw = Math.min(168, Math.max(112, r.w * 0.30));
  panel(ctx, r.x, lower - 42, fw, 42, 0.90);
  if (weapon) {
    const v = weapon.def;
    const ovc = g.isOverclockActive(weapon);
    txt(ctx, ellipsize(ctx, ovc ? `${v.faName} ⚡` : v.faName, fw - 10, 11), r.x + fw / 2, lower - 28, 11, ovc ? AMBER : INK, "center", 800);
    if (weapon.reloadT > 0) bar(ctx, r.x + 8, lower - 12, fw - 16, 6, 1 - weapon.reloadT / (v.reloadTime / (1 + 0.25 * (g.upgrades["overclock"] ?? 0))), AMBER, "#1a2230");
    else txt(ctx, `${weapon.ammo} / ${v.magSize}`, r.x + fw / 2, lower - 11, 11, weapon.ammo > v.magSize * 0.25 ? INK_DIM : ALERT, "center", 700);
  }

  // Bottom-right thumb controls: scaled/translucent via hudPrefs with >= 48px touch target and zero weapon overlap.
  const n = g.secondary ? 3 : 2;
  const scale = g.hudPrefs.btnScale;
  const opacity = g.hudPrefs.btnOpacity;
  const maxAvail = Math.max(110, r.w - fw - 14);
  const rawW = Math.round(58 * scale);
  const aw = Math.min(rawW, Math.floor((maxAvail - (n - 1) * 6) / n));
  const ah = Math.max(DS.minTouchPx, Math.round(48 * scale));
  const ax = right - aw, by = lower - ah;
  const padX = Math.max(2, Math.round((1 - Math.min(1, scale)) * 5) + 3);
  const dashReady = g.dashCd <= 0;
  const dashLabel = dashReady ? "دَش" : g.dashCd.toFixed(1) + " ث";
  compactHudHitButton(ctx, g, btns, { x: ax, y: by, w: aw, h: ah }, padX, 4, dashLabel, () => g.input.actions.add("ShiftLeft"),
    dashReady, "#d197ff", undefined, opacity);
  compactHudHitButton(ctx, g, btns, { x: ax - aw - 6, y: by, w: aw, h: ah }, padX, 4, "خشاب", () => g.input.actions.add("KeyR"),
    false, undefined, undefined, opacity);
  if (g.secondary) compactHudHitButton(ctx, g, btns, { x: ax - 2 * (aw + 6), y: by, w: aw, h: ah }, padX, 4, "تعویض", () => g.input.actions.add("KeyQ"),
    false, undefined, undefined, opacity);

  if (g.wave >= ORBITAL_MIN_WAVE) {
    const ready = g.canActivateOrbital();
    if (ready) compactHudHitButton(ctx, g, btns, { x: right - 76, y: by - 58, w: 76, h: 48 }, 4, 3, "مداری", () => { g.activateOrbital(); }, true, AMBER, undefined, opacity);
    else txt(ctx, g.orbitalUsed ? "مداری: مصرف شد" : `مداری ${g.orbitalCharge}/${ORBITAL_KILLS}`, r.x + 5, lower - 52, 10, AMBER, "left", 700);
  }

  // Subtle first-run touch onboarding hints (disappear forever once Aim & Dash are used)
  if (!g.tutorialSeen && g.wave === 1 && g.introT <= 0) {
    if (!g.seenDashHint) {
      txt(ctx, "لمس برای جاخالی", ax + aw / 2, by - 11, 10, "#d197ff", "center", 700);
    }
    if (!g.seenAimHint) {
      txt(ctx, "لمس و کشیدن سمت راست = شلیک ۳۶۰°", right - 12, by - 26, 10, CYAN, "right", 700);
    }
  }

  const statusY = by - 12;
  if (g.dashArmed > 0) txt(ctx, "دش دقیق • شلیک تقویت شد", right, statusY, 10, "#e5b3ff", "right", 800);
  const objectiveY = r.y + cardH + (boss ? 42 : 5);
  renderFieldHud(ctx, g, r, objectiveY);
  const storyY = boss ? r.y + r.h - 86 : objectiveY + (g.fieldObjective || g.rushOffer?.state === "active" ? 42 : 25);
  renderStoryAndIntroOverlay(ctx, g, btns, r, storyY);
  if (!g.fieldObjective && !g.rushOffer) {
    const compactNotes: string[] = [];
    const baseEvent = g.waveEventLabel || (g.waveBannerT > 0 && !boss ? `موج ${g.wave} • ${g.map.faName}` : "");
    if (baseEvent) compactNotes.push(baseEvent);
    if (g.activePacts.size > 0) compactNotes.push(`پیمان ×${g.activePacts.size}`);
    if (g.nextWaveScreechBuff > 0) compactNotes.push(`جیغ ×${g.nextWaveScreechBuff}`);
    if (compactNotes.length) txt(ctx, ellipsize(ctx, compactNotes.join(" • "), r.w - 24, 11), r.x + r.w / 2, objectiveY + 5, 11, AMBER, "center", 800);
  } else if (g.surgeRemaining > 0) {
    txt(ctx, `فشار نهایی • ${Math.ceil(g.surgeRemaining)} ث`, r.x + r.w / 2, objectiveY + 46, 10, ALERT, "center", 800);
  }
  const st = g.input.stick;
  if (st.active) {
    ctx.save();
    const radius = g.input.stickRadius;
    const dx = st.x - st.ox, dy = st.y - st.oy, f = Math.min(1, radius / Math.max(1, Math.hypot(dx, dy)));
    ctx.strokeStyle = "#74f4d0"; ctx.lineWidth = 2; ctx.globalAlpha = 0.42;
    ctx.beginPath(); ctx.arc(st.ox, st.oy, radius, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#74f4d0"; ctx.globalAlpha = 0.62;
    ctx.beginPath(); ctx.arc(st.ox + dx * f, st.oy + dy * f, 12, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (g.hurt > 0) {
    ctx.strokeStyle = `rgba(255,60,66,${0.48 * g.hurt})`;
    ctx.lineWidth = 6; ctx.strokeRect(3, 3, window.innerWidth - 6, window.innerHeight - 6);
  }
}

interface ListItem {
  title: string; sub: string; sub2?: string; sub2Color?: string; onTap: () => void;
  selected?: boolean; disabled?: boolean; color?: string;
  art?: (ctx: CanvasRenderingContext2D) => void;
  action?: { label: string; onTap: () => void };
}
function compactList(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], r: Rect,
                     items: ListItem[], controls: Array<{ label: string; action: () => void; primary?: boolean; disabled?: boolean; accent?: string; icon?: UiIconKind }>,
                     rowsBottom = 1): void {
  const v = viewState(g);
  const cols = r.w >= 600 ? 3 : r.w >= 410 ? 2 : 1;
  const hasTwoSub = items.some(it => !!it.sub2);
  const footerH = rowsBottom * 50 + 4, itemH = hasTwoSub && r.h >= 230 ? 74 : 62, gap = 7;
  const hasPages = items.length > Math.max(1, Math.floor((r.h - footerH) / (itemH + gap))) * cols;
  const bottomSpace = hasPages ? 49 : 0;
  const rows = Math.max(1, Math.floor((r.h - footerH - bottomSpace) / (itemH + gap)));
  const size = cols * rows, count = Math.max(1, Math.ceil(items.length / size));
  v.page = Math.max(0, Math.min(v.page, count - 1));
  const cardW = (r.w - (cols - 1) * gap) / cols;
  items.slice(v.page * size, (v.page + 1) * size).forEach((item, i) => {
    const x = r.x + (i % cols) * (cardW + gap), y = r.y + Math.floor(i / cols) * (itemH + gap);
    const btnIdx = btns.length;
    const focused = g.focusedBtnIdx === btnIdx;
    const pressed = g.pressedBtnIdx === btnIdx && g.pressedBtnT > 0;
    const yy = pressed ? y + 1.5 : y;
    panel(ctx, x, yy, cardW, itemH, 0.95);
    const color = item.color || (item.selected ? "#62e9c2" : INK);
    if (item.selected || focused) {
      ctx.save();
      ctx.strokeStyle = focused ? CYAN : color;
      ctx.lineWidth = focused ? 2.2 : 1.6;
      platePath(ctx, x, yy, cardW, itemH, 9);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = color; rr(ctx, x + 7, yy + 8, 3, itemH - 16, 1.5); ctx.fill();
    const actionW = item.action ? 52 : 0;
    const textW = cardW - (item.art ? 77 : 24) - actionW;
    if (item.art) {
      ctx.save(); ctx.translate(x + 37, yy + itemH * 0.56);
      item.art(ctx); ctx.restore();
    }
    txt(ctx, ellipsize(ctx, item.title, textW, 13.5), x + cardW - 10 - actionW, yy + (item.sub2 ? 17 : 19), 13.5, item.disabled ? INK_DIM : INK, "right", 800);
    txt(ctx, ellipsize(ctx, item.sub, textW, 11), x + cardW - 10 - actionW, yy + (item.sub2 ? 38 : 42), 11, color, "right", 600);
    if (item.sub2) {
      txt(ctx, ellipsize(ctx, item.sub2, textW, 11), x + cardW - 10 - actionW, yy + 57, 11, item.sub2Color || "#ff7885", "right", 700);
    }
    btns.push({ x, y, w: cardW - actionW, h: itemH, onTap: item.disabled ? () => g.audio.sfx("empty") : item.onTap });
    if (item.action) compactButton(ctx, g, btns, { x: x + cardW - 47, y: yy + 9, w: 42, h: 44 },
      item.action.label, item.action.onTap);
  });
  const controlY = r.y + r.h - rowsBottom * 50;
  if (hasPages) {
    const y = controlY - 49, w = Math.min(86, r.w * 0.23);
    compactButton(ctx, g, btns, { x: r.x, y, w, h: 44 }, "قبلی", () => { v.page--; }, false, v.page === 0);
    compactButton(ctx, g, btns, { x: r.x + r.w - w, y, w, h: 44 }, "بعدی", () => { v.page++; }, false, v.page >= count - 1);
    txt(ctx, `${v.page + 1} از ${count}`, r.x + r.w / 2, y + 22, 12, INK_DIM, "center", 700);
  }
  menuRows(ctx, g, btns, r.x, controlY + 1, r.w, 42, controls, Math.ceil(controls.length / rowsBottom));
}

function renderCompact(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  const r = safeFrame(W, H), cx = r.x + r.w / 2;
  if (g.state === "playing") { renderCompactHUD(ctx, g, btns, r); return; }
  viewState(g);
  renderEclipseSurface(ctx, W, H, g.time, false, g.reduceMotion);
  const titleY = r.y + 20;
  const header = (label: string, subtitle: string) => {
    txt(ctx, label, cx, titleY, r.h < 360 ? 23 : 28, INK, "center", 900);
    txt(ctx, ellipsize(ctx, subtitle, r.w - 12, 12), cx, titleY + 26, 12, INK_DIM, "center", 600);
  };
  const listRect = { x: r.x, y: r.y + 61, w: r.w, h: r.h - 61 };
  const back = { label: "بازگشت", action: () => { g.audio.sfx("ui"); g.state = "title"; } };
  switch (g.state) {
    case "profile": {
      header("انتخاب بازیکن", "پیشرفت، سکه و تلنت برای هر بازیکن جداست");
      const v = viewState(g);
      const pending = g.profiles.list.find((p) => p.id === v.pendingRemove);
      if (pending) {
        const w = Math.min(420, r.w);
        txt(ctx, ellipsize(ctx, `ذخیرهٔ «${pending.name}» پاک شود؟`, w, 16), cx, r.y + 104, 16, "#ff9d9d", "center", 800);
        menuRows(ctx, g, btns, cx - w / 2, r.y + 134, w, 44, [
          { label: "انصراف", action: () => { v.pendingRemove = undefined; }, primary: true },
          { label: "حذف این کاربر", action: () => {
            g.profiles.remove(pending.id);
            v.pendingRemove = undefined;
            if (g.profiles.current) g.loadProfile();
          } },
        ], 2);
        break;
      }
      compactList(ctx, g, btns, listRect, g.profiles.list.map((p) => ({
        title: p.name, sub: `سطح ${g.profiles.readSave(p.id).level} • بهترین موج ${g.profiles.readSave(p.id).bestWave}`,
        selected: p.id === g.profiles.currentId, color: p.color,
        art: (c: CanvasRenderingContext2D) => {
          block(c, -14, -19, 28, 28, p.color);
          txt(c, p.name.slice(0, 1), 0, -4, 17, "#0b1118", "center", 900);
        },
        action: { label: "حذف", onTap: () => { v.pendingRemove = p.id; } },
        onTap: () => { g.switchProfile(p.id); g.state = "title"; },
      })), [{ label: "+ کاربر جدید", action: () => { g.newName = `قهرمان ${g.profiles.list.length + 1}`; g.state = "profileNew"; }, primary: true },
          ...(g.profiles.current ? [back] : [])]);
      break;
    }
    case "profileNew": {
      header("قهرمان جدید", "اسم بازیکن را وارد کن");
      const field = g.input.profileField;
      const w = Math.min(380, r.w), x = cx - w / 2;
      if (field) {
        if (field.hidden || (document.activeElement !== field && field.value !== g.newName)) field.value = g.newName;
        field.hidden = false;
        field.style.left = `${x}px`; field.style.top = `${r.y + 62}px`;
        field.style.width = `${w}px`; field.style.height = "44px";
      } else txt(ctx, g.newName, cx, r.y + 81, 16, INK, "center", 800);
      menuRows(ctx, g, btns, x, r.y + 118, w, 44, [
        { label: "ساخت و شروع", action: () => g.createProfile(), primary: true },
        { label: "برگشت", action: () => { g.state = "profile"; } },
      ], 2);
      break;
    }
    case "arsenal": {
      header("آرسنال", `${WEAPONS.length} سلاح • موجودی ${g.wallet.coins} سکه`);
      compactList(ctx, g, btns, listRect, WEAPONS.map((w) => ({
        title: w.faName, sub: g.selectedWeapon === w.id ? "✓ انتخاب‌شده" : g.unlocked.has(w.id) ? `انتخاب • آسیب ${w.damage}` : `${w.price} سکه • آسیب ${w.damage}`,
        color: RARITY_META[w.rarity].color, disabled: !g.unlocked.has(w.id) && g.wallet.coins < w.price,
        art: (cctx: CanvasRenderingContext2D) => drawArsenalGlyph(cctx, w),
        onTap: () => { g.buyWeapon(w); },
      })), [back]);
      break;
    }
    case "talents": {
      header("درخت تلنت", `${g.talentPoints} امتیاز • برای ارتقا، تلنت را لمس کن`);
      compactList(ctx, g, btns, listRect, TALENTS.map((t) => ({
        title: `${t.faName} • ${g.talentLevel(t.id)}/${t.max}`, sub: t.desc, color: TALENT_BRANCH_META[t.branch].color,
        disabled: g.talentPoints < 1 || g.talentLevel(t.id) >= t.max,
        onTap: () => { g.buyTalent(t); },
      })), [{ label: "بازگشت", action: () => { g.state = g.prevState; } }]);
      break;
    }
    case "perk": {
      header("پاداش موج", "یکی را انتخاب کن؛ تا پایان بازی با تو می‌ماند");
      compactList(ctx, g, btns, listRect, g.perkChoices.map((p) => ({
        title: `${p.icon} ${p.faName}`, sub: p.desc, color: "#ffd24d", onTap: () => g.pickPerk(p),
      })), []);
      break;
    }
    case "shop": {
      const pactBadge = g.activePacts.size > 0 ? ` • پیمان‌های فعال: ${g.activePacts.size}` : g.pactTaken ? " • پیمان این موج بسته شد" : "";
      header(`موج ${g.wave} تمام شد`, `موجودی: ${g.wallet.coins} سکه${pactBadge} • برای خرید لمس کن`);
      const offer = g.shopWeaponOffer();
      const offers = g.shopOfferChoices();
      const upgrades: ListItem[] = offers.map((u) => {
        const lvl = g.upgrades[u.id] ?? 0, max = lvl >= u.max, cost = upgradeCost(u, lvl);
        const syn = g.upgradeSynergyInfo(u);
        const lock = g.upgradeLockReason(u);
        const synBadge = syn ? syn.statusText : (u.tagFa ? `[${u.tagFa}]` : "");
        const subText = lock
          ? `${syn?.completed ? `${syn.statusText} • ` : ""}${lock} • ${u.desc}`
          : synBadge ? `${synBadge} • ${u.desc}` : u.desc;
        return {
          title: `${syn?.completed ? "★ " : ""}${u.faName} • سطح ${lvl}/${u.max} — ${max ? "تکمیل" : `${cost} سکه`}`,
          sub: subText,
          color: lock ? DS.color.disabledInk : syn ? syn.color : (u.category === "mod" ? "#d197ff" : "#8ae3d8"),
          disabled: !!lock,
          selected: !!syn?.completed,
          onTap: () => { g.buyUpgrade(u); },
        };
      });
      if (!g.pactTaken && g.pactOffers.length > 0) {
        for (const pact of g.pactOffers) {
          upgrades.push({
            title: `⚡ پیمان: ${pact.faName}`,
            sub: `پاداش: ${pact.rewardFa}`,
            sub2: `ریسک: ${pact.riskFa}`,
            sub2Color: "#ff7885",
            color: pact.color,
            onTap: () => { g.acceptPact(pact); },
          });
        }
      }
      if (offer) upgrades.unshift({
        title: `★ سلاح: ${offer.def.faName} • ${offer.cost} سکه`,
        sub: g.wallet.coins < offer.cost ? `کمبود ${offer.cost - g.wallet.coins} سکه • ${offer.def.desc}` : "پیشنهاد این موج؛ فوراً تجهیز می‌شود",
        color: g.wallet.coins < offer.cost ? DS.color.disabledInk : "#ffd584",
        disabled: g.wallet.coins < offer.cost,
        art: cctx => drawArsenalGlyph(cctx, offer.def),
        onTap: () => { g.buyShopWeapon(); },
      });
      const rowsBottom = r.w < 430 ? 2 : 1;
      compactList(ctx, g, btns, listRect, upgrades, [
        { label: `تغییر (${g.rerollCost()})`, action: () => { g.rerollShop(); }, disabled: g.wallet.coins < g.rerollCost() },
        { label: `درمان +${g.healAmount()} (${g.healCost()})`, action: () => { g.buyHeal(); }, disabled: g.hp >= g.maxHp || g.wallet.coins < g.healCost() },
        { label: `صندوق (${g.crateCost()})`, action: () => { g.buyMysteryCrate(); }, disabled: g.wallet.coins < g.crateCost() },
        { label: "موج بعدی", action: () => g.closeShop(), primary: true, icon: "play" },
      ], rowsBottom);
      break;
    }
    case "settings": {
      renderSettings(ctx, g, btns, W, H);
      break;
    }
    case "paused": {
      header("بازی متوقف شد", `موج ${g.wave}/${CAMPAIGN_WAVES} • خروج: ادامه از ابتدای همین موج`);
      const w = Math.min(540, r.w);
      menuRows(ctx, g, btns, cx - w / 2, r.y + 68, w, 48, [
        { label: "ادامه", action: () => g.togglePause(), primary: true, icon: "resume" },
        { label: "تنظیمات", action: () => g.openSettings("paused"), icon: "settings" },
        { label: g.audio.muted ? "صدا خاموش" : "صدا روشن", action: () => g.audio.toggleMute(), icon: g.audio.muted ? "soundOff" : "soundOn" },
        { label: "تلنت‌ها", action: () => { g.prevState = "paused"; g.state = "talents"; }, icon: "talents" },
        { label: "منوی اصلی", action: () => { g.state = "title"; g.audio.startMusic(0); }, icon: "exit" },
      ], 2);
      break;
    }
    case "gameover": {
      const outcome = g.runOutcome();
      const coinsEarned = g.wallet.coins - g.coinsAtRunStart;
      txt(ctx, outcome.badge, cx, r.y + 22, r.h < 360 ? 22 : 26, outcome.color, "center", 900);
      txt(ctx, ellipsize(ctx, outcome.text, r.w - 16, 12), cx, r.y + 48, 12, INK_DIM, "center", 600);
      const cw = Math.min(520, r.w);
      panel(ctx, cx - cw / 2, r.y + 68, cw, 74, 0.94);
      txt(ctx, `موج ${g.wave} • امتیاز ${g.score}`, cx + cw / 2 - 14, r.y + 90, 13, INK, "right", 800);
      txt(ctx, `بهترین ترکیب: ${g.bestCombo}×`, cx - cw / 2 + 14, r.y + 90, 13, CYAN, "left", 800);
      txt(ctx, `سکهٔ این مأموریت: ${(coinsEarned >= 0 ? "+" : "") + coinsEarned}`, cx + cw / 2 - 14, r.y + 118, 12, AMBER, "right", 700);
      txt(ctx, `کشتار کل: ${g.kills}`, cx - cw / 2 + 14, r.y + 118, 12, INK_DIM, "left", 700);
      const actions: Array<{ label: string; action: () => void; primary?: boolean; accent?: string; icon?: UiIconKind }> = [
        { label: "دوباره", action: () => { g.state = "select"; }, primary: true, icon: "play" },
        { label: "منوی اصلی", action: () => { g.state = "title"; }, icon: "exit" },
      ];
      if (g.checkpointWave() > 0) actions.splice(1, 0, { label: `ادامه از موج ${g.checkpointWave()}`, action: () => { g.resumeRun(); }, primary: true, accent: CYAN, icon: "resume" });
      menuRows(ctx, g, btns, cx - cw / 2, r.y + 156, cw, 48, actions, Math.min(3, actions.length));
      break;
    }
  }
}

const lastShotView = new WeakMap<Game, { id: string; ammo: number; time: number }>();
function renderPlayerVfx(ctx: CanvasRenderingContext2D, g: Game): void {
  if (g.state !== "playing") return;
  if (g.dashT > 0) {
    ctx.save();
    const angle = Math.atan2(g.pvy, g.pvx), color = g.dashArmed > 0 ? "#ffd78c" : "#c084ff";
    const vx = Math.cos(angle), vy = Math.sin(angle), fade = Math.min(1, g.dashT * 8);
    ctx.strokeStyle = color; ctx.lineCap = "round";
    for (let i = -1; i <= 1; i++) {
      const px = g.px - vy * i * 8, py = g.py - 13 + vx * i * 8;
      const len = 42 + (1 - Math.abs(i)) * 14;
      ctx.globalAlpha = fade * (i === 0 ? 0.8 : 0.44); ctx.lineWidth = i === 0 ? 4 : 2;
      ctx.beginPath(); ctx.moveTo(px - vx * 7, py - vy * 7);
      ctx.lineTo(px - vx * len, py - vy * len); ctx.stroke();
    }
    ctx.restore();
  }
  const slot = g.activeSlot();
  if (!slot) return;
  const prev = lastShotView.get(g);
  const recent = prev?.id === slot.def.id && slot.ammo < prev.ammo
    ? g.time : (prev?.id === slot.def.id ? prev.time : -1);
  lastShotView.set(g, { id: slot.def.id, ammo: slot.ammo, time: recent });
  const special = slot.def.special, t = g.time - recent;
  const duration = special === "flame" ? 0.12 : special === "beam" || special === "chain" || special === "frost" ? 0.16 : 0.09;
  if (recent < 0 || t >= duration) return;
  const a = 1 - t / duration, d = slot.def;
  const x = g.px + Math.cos(g.aim) * 32, y = g.py - 23 + Math.sin(g.aim) * 32;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(g.aim);
  ctx.strokeStyle = d.color; ctx.fillStyle = d.tracer; ctx.globalAlpha = a * 0.83;
  switch (special) {
    case "flame":
      for (let i = -1; i <= 1; i++) {
        const n = 22 - Math.abs(i) * 6 + (1 - a) * 8;
        ctx.beginPath(); ctx.ellipse(n * 0.65, i * (6 + t * 38), n * 0.7, 4 + a * 3, i * 0.23, 0, Math.PI * 2); ctx.fill();
      }
      break;
    case "beam":
    case "chain":
      ctx.lineWidth = special === "beam" ? 4 : 2;
      ctx.beginPath(); ctx.ellipse(4, 0, 4 + t * 12, 9 + t * 42, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(18, special === "beam" ? 0 : -5); ctx.lineTo(28, 0); ctx.stroke();
      break;
    case "frost":
    case "curve":
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(4, 0, 7 + t * 38, special === "curve" ? -1.1 : 0, special === "curve" ? 1.1 : Math.PI * 2); ctx.stroke();
      for (let i = -1; i <= 1; i++) ctx.fillRect(12 + t * 42, i * (6 + t * 38), 3, 3);
      break;
    case "lob":
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(9, -4, 6 + t * 54, 0, Math.PI * 2); ctx.stroke();
      break;
    default: {
      const fan = d.projectiles > 1 ? 3 : 1;
      for (let i = 0; i < fan; i++) {
        ctx.save(); ctx.rotate((i - (fan - 1) / 2) * 0.33);
        const len = (fan > 1 ? 16 : 23) * a;
        ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(5, -5 * a); ctx.lineTo(len, 0); ctx.lineTo(5, 5 * a); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

function drawArsenalGlyph(ctx: CanvasRenderingContext2D, w: WeaponDef): void {
  ctx.translate(0, -4);
  ctx.strokeStyle = w.color; ctx.fillStyle = w.tracer; ctx.lineWidth = 2.5;
  switch (w.special) {
    case "curve":
      ctx.beginPath(); ctx.arc(-9, 0, 14, -1.26, 1.26); ctx.stroke();
      ctx.beginPath(); ctx.arc(-5, 0, 18, -1.05, 1.05); ctx.stroke(); break;
    case "frost":
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 15, Math.sin(a) * 15); ctx.stroke();
      }
      break;
    case "chain":
      ctx.beginPath(); ctx.moveTo(-14, 8); ctx.lineTo(-2, -7); ctx.lineTo(1, 2); ctx.lineTo(13, -10); ctx.stroke(); break;
    case "flame":
      ctx.beginPath(); ctx.moveTo(-15, 5); ctx.quadraticCurveTo(10, -20, 12, -9);
      ctx.quadraticCurveTo(19, 5, 7, 11); ctx.quadraticCurveTo(-3, 10, -15, 5); ctx.fill(); break;
    case "beam":
      ctx.fillRect(-18, -2, 34, 4);
      ctx.beginPath(); ctx.ellipse(-3, 0, 4, 10, 0, 0, Math.PI * 2); ctx.stroke(); break;
    case "lob":
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(-4, -15, 8, 5); break;
    case "shock":
      ctx.fillRect(-15, -5, 13, 10);
      ctx.fillRect(-2, -8, 6, 16);
      ctx.beginPath(); ctx.arc(4, 0, 12, -0.85, 0.85); ctx.stroke(); break;
    case "ricochet":
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.fillRect(-13, -2, 26, 4); ctx.fillRect(-2, -13, 4, 26); break;
    case "vortex":
      ctx.beginPath(); ctx.arc(0, 0, 12, 0.3, Math.PI * 1.75); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill(); break;
    default:
      block(ctx, -17, -5, 30, 8, w.color);
      ctx.fillRect(7, -3, 11, 3); ctx.fillRect(-12, 4, 6, 8);
  }
}

/** Painted eclipse and evacuation accents. Decorative only; never overlays live combat. */
function renderEclipseSurface(ctx: CanvasRenderingContext2D, W: number, H: number, time: number, title: boolean, reduceMotion = false): void {
  ctx.save();
  const base = ctx.createLinearGradient(0, 0, W * 0.93, H);
  base.addColorStop(0, "rgba(26,16,36,.94)");
  base.addColorStop(0.56, "rgba(20,14,30,.94)");
  base.addColorStop(1, "rgba(13,9,22,.95)");
  ctx.fillStyle = base; ctx.fillRect(0, 0, W, H);
  const tx = W * 0.5, ty = H * (title ? 0.29 : 0.18), r = Math.min(W * 0.33, H * 0.26);
  const aura = ctx.createRadialGradient(tx, ty, r * 0.7, tx, ty, r * 1.95);
  aura.addColorStop(0, "rgba(222,144,99,.13)"); aura.addColorStop(0.36, title ? "rgba(245,161,96,.23)" : "rgba(166,114,195,.08)");
  aura.addColorStop(1, "rgba(163,110,197,0)");
  ctx.fillStyle = aura; ctx.fillRect(tx - r * 2, ty - r * 2, r * 4, r * 4);
  if (title) {
    ctx.save();
    const compactArt = W < 920 || H < 520;
    const ringY = ty + (compactArt ? 27 : 14);
    if (compactArt) ctx.globalAlpha = 0.57;
    ctx.strokeStyle = "#855a5f"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(tx + (compactArt ? 34 : 62), ringY, r * 0.92, 0.48, Math.PI * 2 - 0.65); ctx.stroke();
    ctx.strokeStyle = "#f0ac75"; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.arc(tx + (compactArt ? 34 : 62), ringY, r * 0.93, 2.92, 5.37); ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = "rgba(190,155,201,.09)"; ctx.lineWidth = 1;
  for (let i = -H; i < W; i += 74) {
    ctx.beginPath(); ctx.moveTo(i, H); ctx.lineTo(i + H * 0.76, 0); ctx.stroke();
  }
  ctx.strokeStyle = "#80617c"; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(16, 29); ctx.lineTo(16, 16); ctx.lineTo(48, 16); ctx.moveTo(W - 48, 16);
  ctx.lineTo(W - 16, 16); ctx.lineTo(W - 16, 29); ctx.stroke();
  if (title && !reduceMotion) {
    // Stripe punctuations and softly moving embers kept away from panel contents.
    ctx.fillStyle = "rgba(220,162,100,.42)";
    for (let i = 0; i < 5; i++) { ctx.fillRect(18 + i * 7, H - 19, 3, 4); ctx.fillRect(W - 22 - i * 7, H - 19, 3, 4); }
    for (let i = 0; i < 17; i++) {
      const x = (19 + i * 113) % W, y = (H - ((41 * i + time * (5 + i % 3)) % H));
      ctx.globalAlpha = 0.18 + (i % 5) * 0.075;
      ctx.fillStyle = i % 2 ? "#efb081" : "#c49fe4";
      ctx.fillRect(x, y, 1 + (i % 3 === 0 ? 1 : 0), 2);
    }
  }
  ctx.restore();
}

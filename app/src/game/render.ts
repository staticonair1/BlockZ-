/**
 * render.ts — all canvas drawing for BlockZ II: world, entities, HUD and every screen.
 * Industrial Eclipse: warm emergency signal, rough violet steel, local combat tells.
 */

import {
  MAPS, CHARACTERS, WEAPONS, UPGRADES, TALENTS, TALENT_BRANCH_META, RARITY_META,
  type CharacterDef, type WeaponDef, type UpgradeDef, type TalentDef,
  upgradeCost, isBossWave, bossForWave, xpNeed,
} from "./data";
import {
  survivalPanorama, drawSurvivalInfected, drawHumanoid, drawEclipseBoss, type EclipsePose, drawMuzzle, drawCoin, drawGem, drawMedkit, drawCrate, drawBullet,
  drawXpOrb, drawNuke, drawVacuum, drawDoubler, drawGrenade, drawBeamFx, shadow, block,
} from "./sprites";
import type { Game } from "./game";

const BG = "#0e0a15";
const PANEL = "#191321";
const PANEL_EDGE = "#665171";
const INK = "#f3ebf2";
const INK_DIM = "#c2afc8";
const AMBER = "#ffd181";
const TEAL = "#8ae3d8";
const ALERT = "#ff8c91";
const HUD_VIOLET = "#ddc1ff";
const PANEL_LINE = "#a185a6";
const faDigits = (n: number | string): string => String(n).replace(/[0-9]/g, c => "۰۱۲۳۴۵۶۷۸۹"[Number(c)]);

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
             weight = 600, font = "system-ui, -apple-system, 'Segoe UI', sans-serif"): void {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(/[؀-ۿ]/.test(s) ? faDigits(s) : s, x, y);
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
  ctx.globalAlpha = disabled ? 0.60 : 1;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (primary) {
    grad.addColorStop(0, opts.accent ?? AMBER);
    grad.addColorStop(1, shadeHex(opts.accent ?? AMBER, -60));
  } else {
    grad.addColorStop(0, "#2c2138");
    grad.addColorStop(1, "#1d1728");
  }
  ctx.fillStyle = grad;
  platePath(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = primary ? "#ffe4b2" : PANEL_EDGE; ctx.lineWidth = 1.25; ctx.stroke();
  if (primary) {
    ctx.fillStyle = "rgba(45,28,21,0.46)";
    for (let i = 0; i < 3; i++) ctx.fillRect(x + 8 + 4 * i, y + h - 7, 2, 3);
  }
  ctx.font = `700 ${opts.small ? 13 : 16}px system-ui, sans-serif`;
  ctx.fillStyle = primary ? "#211529" : INK;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(faDigits(label), x + w / 2, y + h / 2 + 1, Math.max(12, w - 12));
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
  vg.addColorStop(1, "rgba(12,5,19,0.32)");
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
    case "select": renderSelect(ctx, g, btns, W, H); break;
    case "arsenal": renderArsenal(ctx, g, btns, W, H); break;
    case "talents": renderTalents(ctx, g, btns, W, H); break;
    case "playing": renderHUD(ctx, g, btns, W, H); break;
    case "perk": renderPerk(ctx, g, btns, W, H); break;
    case "shop": renderCompact(ctx, g, btns, W, H); break;
    case "paused": renderPaused(ctx, g, btns, W, H); break;
    case "gameover": renderGameover(ctx, g, btns, W, H); break;
  }

  // nuke flash overlay
  if (g.nukeFlash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${g.nukeFlash * 0.85})`;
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
  for (let i = 0; i < 450; i++) {
    t.fillStyle = i % 4 ? "rgba(187,151,202,.065)" : "rgba(8,5,14,.32)";
    t.fillRect(rand() * 192, rand() * 192, 1 + rand() * 4, 1 + rand() * 2);
  }
  t.strokeStyle = "rgba(173,138,182,0.105)";
  t.beginPath(); t.moveTo(1, 0); t.lineTo(1, 192); t.moveTo(0, 1); t.lineTo(192, 1); t.stroke();
  t.strokeStyle = "rgba(5,3,7,0.32)";
  t.beginPath(); t.rect(3, 3, 187, 187); t.stroke();
  for (const [x, y] of [[8, 8], [183, 8], [8, 183], [183, 183]]) {
    t.fillStyle = "#0e0a17"; t.fillRect(x, y, 4, 4);
    t.fillStyle = "#6b536d"; t.fillRect(x, y, 2, 1);
  }
  const p = ctx.createPattern(tile, "repeat");
  if (p) floorTiles.set(ctx, p);
  return p || undefined;
}

function renderWorld(ctx: CanvasRenderingContext2D, g: Game): void {
  const { w, h } = g.arenaSize(), m = g.map;
  const id = m.id;
  const worlds: Record<string, [string, string, string]> = {
    city: ["#201724", "#3c2946", "#42354c"], forest: ["#1a2222", "#2c4151", "#39464a"],
    desert: ["#2b2228", "#503b43", "#524047"], lab: ["#1d1b30", "#49395e", "#463d63"],
    foundry: ["#2b1923", "#5a343a", "#533840"], harbor: ["#16262d", "#2e445d", "#344956"],
  };
  const world = worlds[id] || worlds.city;
  const x = Math.max(0, g.camX - 18), y = Math.max(0, g.camY - 18);
  const vw = Math.min(w - x, window.innerWidth + 36), vh = Math.min(h - y, window.innerHeight + 36);
  ctx.fillStyle = world[0]; ctx.fillRect(x, y, vw, vh);
  const atmosphere = ctx.createLinearGradient(0, 0, w, h);
  atmosphere.addColorStop(0, world[1]); atmosphere.addColorStop(0.57, "rgba(38,25,48,.26)");
  atmosphere.addColorStop(1, "rgba(16,12,23,.64)");
  ctx.fillStyle = atmosphere; ctx.fillRect(x, y, vw, vh);
  const tile = floorTile(ctx);
  if (tile) { ctx.fillStyle = tile; ctx.fillRect(x, y, vw, vh); }

  // Transit marks, drain strips, scuffs from the broken city infrastructure.
  ctx.strokeStyle = "rgba(230,176,120,.14)"; ctx.lineWidth = 2;
  for (let zx = Math.floor(x / 384) * 384; zx < x + vw; zx += 384) {
    ctx.beginPath(); ctx.moveTo(zx + 176, y); ctx.lineTo(zx + 176, y + vh); ctx.stroke();
    ctx.fillStyle = "rgba(6,5,12,.32)"; ctx.fillRect(zx + 183, y, 5, vh);
  }
  for (let zy = Math.floor(y / 384) * 384; zy < y + vh; zy += 384) {
    const pos = zy + 180;
    ctx.fillStyle = "rgba(10,8,17,.50)"; ctx.fillRect(x, pos, vw, 12);
    ctx.fillStyle = "rgba(158,131,160,.13)";
    for (let zx = Math.floor(x / 14) * 14; zx < x + vw; zx += 14) ctx.fillRect(zx, pos + 2, 3, 7);
  }
  for (const b of g.bgBlocks) {
    if (b.x + b.s < x - 30 || b.x > x + vw + 30 || b.y + b.s < y - 30 || b.y > y + vh + 30) continue;
    // Small low-contrast surface inlays are decoration, not collision geometry.
    ctx.fillStyle = "rgba(12,9,18,.38)";
    ctx.fillRect(b.x, b.y, b.s, Math.max(3, b.s * 0.13));
    ctx.fillStyle = b.k ? "rgba(249,194,129,.21)" : "rgba(173,141,196,.23)";
    ctx.fillRect(b.x, b.y - 1, b.s * 0.48, 1.3);
  }

  for (const [i, o] of g.obstacles.entries()) {
    if (o.x + o.w < x - 170 || o.x > x + vw + 170 || o.y + o.h < y - 170 || o.y > y + vh + 170) continue;
    const warm = i % 2 === 0;
    ctx.fillStyle = "rgba(11,7,18,.60)"; ctx.fillRect(o.x + 8, o.y + 11, o.w, o.h);
    ctx.fillStyle = "rgba(18,11,26,.36)"; ctx.fillRect(o.x + 16, o.y + 20, o.w, o.h);
    block(ctx, o.x, o.y, o.w, o.h, world[2]);
    ctx.fillStyle = "#24192f"; ctx.fillRect(o.x + 5, o.y + 6, o.w - 10, o.h - 12);
    ctx.strokeStyle = "#795976"; ctx.lineWidth = 1; ctx.strokeRect(o.x + 1, o.y + 1, o.w - 2, o.h - 2);
    ctx.save(); ctx.beginPath(); ctx.rect(o.x + 7, o.y + 4, o.w - 14, 8); ctx.clip();
    ctx.fillStyle = warm ? "#af774e" : "#726987";
    for (let p = -8; p < o.w; p += 17) {
      ctx.beginPath(); ctx.moveTo(o.x + p, o.y + 4); ctx.lineTo(o.x + p + 8, o.y + 4);
      ctx.lineTo(o.x + p + 2, o.y + 12); ctx.lineTo(o.x + p - 6, o.y + 12); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // Two recessed status lamps reinforce silhouette without false gameplay cues.
    for (const offset of [11, o.w - 19]) {
      ctx.fillStyle = "#130e18"; ctx.fillRect(o.x + offset - 2, o.y + o.h - 9, 12, 6);
      ctx.fillStyle = warm ? "#ffae6c" : "#b7a8e8"; ctx.fillRect(o.x + offset, o.y + o.h - 8, 8, 3);
    }
    if (warm) {
      const fx = o.x + o.w * 0.5, fy = o.y + o.h;
      const light = ctx.createRadialGradient(fx, fy, 4, fx, fy, 102);
      light.addColorStop(0, "rgba(248,156,78,.17)"); light.addColorStop(1, "rgba(248,156,78,0)");
      ctx.fillStyle = light; ctx.fillRect(fx - 102, fy, 204, 102);
    }
  }
  ctx.strokeStyle = "#5e4257"; ctx.lineWidth = 8; ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.strokeStyle = "#bd885f"; ctx.lineWidth = 1.5; ctx.strokeRect(10, 10, w - 20, h - 20);
}

// ================================================================ entities

/** These decals belong to real optional world objects, never targets or warnings. */
function drawFieldObject(ctx: CanvasRenderingContext2D,g: Game): void {
  const f=g.fieldObjective;
  if(!f || f.state!=="active") return;
  const color=f.kind==="cache"?AMBER:f.contested?"#f7a491":"#91eac8";
  ctx.save();ctx.translate(f.x,f.y);
  const halo=ctx.createRadialGradient(0,0,4,0,0,f.radius*.76);
  halo.addColorStop(0,color+"4e");halo.addColorStop(1,color+"00");
  ctx.fillStyle=halo;ctx.fillRect(-f.radius,-f.radius,f.radius*2,f.radius*2);
  if(f.kind==="cache"){
    shadow(ctx,0,7,18,.5);
    ctx.fillStyle="#594137";ctx.fillRect(-17,-14,34,21);
    ctx.fillStyle="#9f6744";ctx.fillRect(-18,-16,36,7);
    ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.strokeRect(-17,-14,34,21);
    ctx.fillStyle=color;ctx.fillRect(-3,-8,6,8);ctx.fillRect(-12,1,6,2);ctx.fillRect(6,1,6,2);
  }else{
    shadow(ctx,0,9,21,.5);
    ctx.fillStyle="#304946";ctx.fillRect(-17,-12,34,21);
    ctx.fillStyle="#27343f";ctx.fillRect(-10,-34,20,34);
    ctx.strokeStyle=color;ctx.lineWidth=1.8;ctx.strokeRect(-10,-34,20,34);
    ctx.fillStyle=color;ctx.fillRect(-5,-28,10,11);
    ctx.fillRect(-22,-7,7,3);ctx.fillRect(15,-7,7,3);
  }
  ctx.restore();
}

function renderFieldHud(ctx: CanvasRenderingContext2D,g: Game,r: Rect,y: number): void {
  const f=g.fieldObjective;if(!f)return;
  const active=f.state==="active", reward=f.state==="completed";
  const color=reward?"#a4f5c2":!active?"#d5a5a9":f.contested?"#ffafa3":f.kind==="cache"?AMBER:TEAL;
  const w=Math.min(r.w-12, r.w<380?244:277), x=r.x+(r.w-w)/2;
  const offX=f.x-g.camX,offY=f.y-g.camY;
  const out=active&&(offX<r.x+16||offX>r.x+r.w-16||offY<y+43||offY>r.y+r.h-60);
  panel(ctx,x,y,w,active?37:30,0.93);
  const label=active?(f.kind==="relay"?(f.contested?"اول اطرافش را پاک کن":"کنار ایستگاه بمان"):"به صندوق نزدیک شو"):reward?`+ ${f.reward} سکه`:"فرصت تمام شد";
  txt(ctx,ellipsize(ctx,f.label,w-43,11),x+w-11,y+10,11,color,"right",800);
  txt(ctx,ellipsize(ctx,label,w-(active?90:43),10),x+w-11,y+23,10,INK_DIM,"right",700);
  if(active)txt(ctx,`تا ${Math.ceil(f.remaining)} ثانیه`,x+29,y+11,9,INK_DIM,"left",700);
  if(active)txt(ctx,`+${faDigits(f.reward)} سکه`,x+29,y+23,9,color,"left",700);
  if(active)bar(ctx,x+9,y+30,w-18,3,f.kind==="relay"?f.progress/f.required:f.remaining/f.duration,color,"#393042");
  if(out){
    const angle=Math.atan2(f.y-g.py,f.x-g.px);
    ctx.save();ctx.translate(x+19,y+13);ctx.rotate(angle);
    ctx.strokeStyle=color;ctx.lineWidth=2;ctx.beginPath();
    ctx.moveTo(-5,-4);ctx.lineTo(1,0);ctx.lineTo(-5,4);ctx.moveTo(0,-4);ctx.lineTo(6,0);ctx.lineTo(0,4);ctx.stroke();ctx.restore();
  }else{
    ctx.fillStyle=color;ctx.fillRect(x+15,y+9,8,8);
  }
}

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

  drawFieldObject(ctx, g);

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
      ctx.globalAlpha = Math.max(0.20, Math.min(1, 1 - z.spawnT / (z.boss ? 1 : 0.75)));
      ctx.translate(0, -z.spawnT * 20);
    }
    const aimA = Math.atan2(g.py - z.y, g.px - z.x);
    if (z.boss) {
      drawEclipseBoss(ctx, { kind: z.boss.attack, palette: z.boss.colors, pose: z.bossPose as EclipsePose,
        poseTime: z.poseT, phase: g.time + z.phase * 0.18, aim: z.bossPose && z.bossPose !== "idle" ? z.angle : aimA,
        scale: Math.max(0.9, scale * 0.70), hurt: z.flash, shielded: z.shieldUp, enraged: z.bossEnraged });
    } else if (z.kind === "lurker" || z.kind === "carrier") {
      drawSurvivalInfected(ctx,z.kind,scale,aimA,z.phase,z.mode,z.ritualPulse,z.flash);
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
    const c = b.poison ? "#d0ff8c" : "#ffd99a";
    ctx.save();
    if (b.poison) { ctx.shadowColor = c; ctx.shadowBlur = 10; }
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

  if (g.waveEventLabel) txt(ctx, g.waveEventLabel, 24, 110, 11, "#ffda79", "left", 700);
  renderFieldHud(ctx, g, safeFrame(W,H), 94);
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

function renderSurvivalTitle(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], W: number, H: number): void {
  const r = safeFrame(W,H), portrait = H > W, tall = r.h >= 390;
  const mono = "ui-monospace, Menlo, monospace";
  const artW = portrait ? W * 1.42 : Math.max(W, H * 16/9);
  const artH = artW * 9/16;
  const artX = portrait ? -W * .42 : (W-artW)/2;
  const artY = portrait ? 10 : (H-artH)/2;
  survivalPanorama(ctx, artX, artY, artW, artH);
  if(portrait){
    const fog=ctx.createLinearGradient(0,0,0,H);
    fog.addColorStop(0,"#10111a20"); fog.addColorStop(.21,"#100e1a20"); fog.addColorStop(.57,"#10111af5"); fog.addColorStop(1,"#10111a");
    ctx.fillStyle=fog;ctx.fillRect(0,0,W,H);
  }else{
    const fog=ctx.createLinearGradient(0,0,W,0);
    fog.addColorStop(0,"#10111af1"); fog.addColorStop(.38,"#10111acb"); fog.addColorStop(.59,"#10111a1c"); fog.addColorStop(1,"#10111a02");
    ctx.fillStyle=fog;ctx.fillRect(0,0,W,H);
  }
  const gutter = Math.max(10, Math.min(42, r.w*.035));
  const x = r.x + gutter, cw = portrait ? r.w - gutter*2 : Math.max(221,Math.min(468,r.w*.455));
  const top = r.y + Math.max(10, Math.min(36, r.h*.07));
  const align: CanvasTextAlign = portrait ? "center" : "left";
  const textX = portrait ? r.x + r.w/2 : x;
  const mark = portrait ? textX-33 : x;
  ctx.fillStyle = AMBER; ctx.fillRect(mark,top+7,66,2);
  txt(ctx,"FIELD LOG  /  01",textX,top,10,AMBER,align,800,mono);
  const titleY=top+(portrait?51:45);
  txt(ctx,"BLOCKZ",textX,titleY,Math.min(portrait?63:85,cw*.205,tall?85:55),INK,align,950,mono);
  txt(ctx,"S U R V I V A L",textX,titleY+(tall?41:35),Math.min(22,cw*.079),AMBER,align,800,mono);
  const stats = `${g.profileName}  •  رکورد موج ${g.bestWave}  •  ${g.wallet.coins} سکه`;
  const toolsY = titleY + (portrait ? Math.max(112, Math.min(254,r.h*.30)) : tall ? 89 : 68);
  const profileY = portrait ? toolsY - 25 : toolsY - 17;
  txt(ctx,ellipsize(ctx,stats,cw,12),portrait?textX:x+cw,profileY,12,"#e1d6e4",portrait?"center":"right",700);
  const checkpoint = g.checkpointWave();
  const gap = 7, h = portrait ? 47 : 44;
  compactButton(ctx,g,btns,{x,y:toolsY,w:checkpoint > 0 ? (cw-gap)*.43 : cw,h},
    checkpoint > 0 ? "بازی جدید" : "شروع بازی",()=>{ g.audio.sfx("ui"); g.state="select"; },!checkpoint);
  if(checkpoint>0){
    const ww=(cw-gap)*.43;
    compactButton(ctx,g,btns,{x:x+ww+gap,y:toolsY,w:cw-ww-gap,h},
      `ادامه از موج ${checkpoint}`,()=>{ g.audio.sfx("ui"); g.resumeRun(); },true);
  }
  const actions=[
    {label:"آرسنال",action:()=>{g.audio.sfx("ui");g.state="arsenal";}},
    {label:`تلنت‌ها (${g.talentPoints})`,action:()=>{g.audio.sfx("ui");g.prevState="title";g.state="talents";}},
    {label:"بازیکن‌ها",action:()=>{g.audio.sfx("ui");g.state="profile";}},
    {label:g.audio.muted?"صدا خاموش":"صدا روشن",action:()=>g.audio.toggleMute()},
  ];
  menuRows(ctx,g,btns,x,toolsY+h+gap,cw,42,actions,2);
  const bottom=r.y+r.h;
  if(!portrait || bottom-(toolsY+156)>86){
    const sx=portrait?x:r.x+r.w- Math.min(500,r.w*.46)-gutter;
    const sw=portrait?cw:Math.min(500,r.w*.46);
    const cardW=(sw-12)/3, cardH=tall?Math.min(88, cardW*.66):50;
    const sy=bottom-cardH-(tall?4:0);
    txt(ctx,"میدان‌های پیش رو",sx+sw,sy-13,11,INK_DIM,"right",700);
    const selected=[["city","neon"],["forest","bunker"],["foundry","yard"]] as const;
    selected.forEach(([id,style],i)=>{
      const map=MAPS.find(m=>m.id===id);
      if(!map)return;
      const xx=sx+i*(cardW+6);
      panel(ctx,xx,sy,cardW,cardH,.95);
      ctx.save();
      platePath(ctx,xx+2,sy+2,cardW-4,cardH-4,5);ctx.clip();
      survivalPanorama(ctx,xx+2,sy+2,cardW-4,cardH-4,style);
      ctx.fillStyle="#151321d4";ctx.fillRect(xx+2,sy+cardH-18,cardW-4,16);
      txt(ctx,ellipsize(ctx,map.faName,cardW-9,10),xx+cardW/2,sy+cardH-10,10,INK,"center",700);
      ctx.restore();
    });
  }
}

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
  txt(ctx, `${WEAPONS.length} سلاح — با سکه بازشان کن، با باس‌ها امتحانشان کن`, W / 2, 66, 12, INK_DIM, "center", 500);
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

// Safe-area layout for hand-held screens. All rects are expressed in canvas
// CSS pixels and registered by the same draw call used for pointer hit-testing.
interface Rect { x: number; y: number; w: number; h: number }
const viewByGame = new WeakMap<Game, { state: string; page: number; pendingRemove?: string }>();
let insets: { w: number; h: number; t: number; r: number; b: number; l: number } | undefined;

function useCompactLayout(g: Game, w: number, h: number): boolean {
  if (g.input.isTouchDevice || w < 940 || h < 645) return true;
  if (g.state === "profile") return 208 + g.profiles.list.length * 98 > h;
  if (g.state === "arsenal") return 188 + Math.ceil(WEAPONS.length / (w > 1050 ? 4 : 3)) * 208 > h;
  if (g.state === "select") return 165 + Math.ceil(CHARACTERS.length / 3) * 230 > h;
  if (g.state === "talents") return 224 + Math.max(...["offense", "defense", "utility"].map(key =>
    TALENTS.filter(t => t.branch === key).length)) * 118 > h;
  return false;
}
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
                       onTap: () => void, primary = false, disabled = false, accent?: string): void {
  button(ctx, btns, g, r.x, r.y, r.w, r.h, label, onTap, { primary, disabled, small: true, accent });
}
function menuRows(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], x: number, y: number, w: number,
                  h: number, entries: Array<{ label: string; action: () => void; primary?: boolean; disabled?: boolean; accent?: string }>, cols = 1): void {
  const gap = 8, width = (w - (cols - 1) * gap) / cols;
  entries.forEach((v, i) => {
    compactButton(ctx, g, btns, { x: x + (i % cols) * (width + gap), y: y + Math.floor(i / cols) * (h + gap), w: width, h },
      v.label, v.action, v.primary, v.disabled, v.accent);
  });
}
function ellipsize(ctx: CanvasRenderingContext2D, value: string, w: number, size: number): string {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  if (/[؀-ۿ]/.test(value)) value = faDigits(value);
  if (ctx.measureText(value).width <= w) return value;
  let label = value;
  while (label.length > 1 && ctx.measureText(label + "…").width > w) label = label.slice(0, -1);
  return label + "…";
}

function renderCompactHUD(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], r: Rect): void {
  const right = r.x + r.w, lower = r.y + r.h;
  const land = r.w > r.h;
  const cardH = land ? 50 : 62;
  const hpW = Math.min(196, Math.max(105, r.w * (land ? .28 : .41))), midY = r.y + (land ? 11 : 16);
  const p = g.hp / Math.max(1, g.maxHp);
  panel(ctx, r.x, r.y, hpW, cardH, 0.92);
  txt(ctx, ellipsize(ctx, `${g.char.faName} • سطح ${g.level}`, hpW - 16, 11), r.x + 8, midY, 11, INK_DIM, "left", 600);
  bar(ctx, r.x + 8, r.y + (land ? 20 : 27), hpW - 16, 13, p, p > 0.35 ? TEAL : ALERT);
  txt(ctx, `${Math.ceil(g.hp)} / ${g.maxHp}`, r.x + hpW / 2, r.y + (land ? 27 : 34), 10, p > 0.45 ? "#221631" : INK, "center", 800);
  bar(ctx, r.x + 8, r.y + (land ? 39 : 47), hpW - 16, 6, g.xp / xpNeed(g.level), HUD_VIOLET);
  compactButton(ctx, g, btns, { x: right - 46, y: r.y, w: 46, h: 46 }, "توقف", () => g.togglePause());

  const statsX = r.x + hpW + 7, statsW = right - 54 - statsX;
  panel(ctx, statsX, r.y, statsW, cardH, 0.9);
  const remaining = g.zombiesLeft + g.zombies.filter((z) => z.alive).length;
  txt(ctx, ellipsize(ctx,`موج: ${g.wave}`,statsW*.46,11),statsX+statsW-8,r.y+13,11,INK,"right",800);
  txt(ctx, ellipsize(ctx,`دشمن: ${remaining}`,statsW*.48,11),statsX+8,r.y+13,11,INK,"left",800);
  ctx.fillStyle="#615165";ctx.fillRect(statsX+statsW/2,r.y+8,1,10);
  txt(ctx, ellipsize(ctx, g.map.faName + " • " + g.stage, land ? statsW*.48 : statsW-12, 10), land ? statsX+11 : statsX+statsW/2, r.y+31, 10, INK_DIM, land?"left":"center",700);
  txt(ctx, `${g.wallet.coins} سکه`, land ? statsX+statsW-11 : statsX+statsW/2, r.y+(land?31:48), 11, "#ffda79", land?"right":"center",700);

  const boss = g.bossAlive ? g.bossRef : null;
  if (boss?.boss) {
    const bw = Math.min(340, r.w * 0.82), x = r.x + (r.w - bw) / 2, y = r.y + cardH + 6;
    panel(ctx, x, y, bw, 33, 0.94);
    txt(ctx, ellipsize(ctx, `${boss.boss.faName} — ${boss.boss.title}`, bw - 12, 11), x + bw / 2, y + 11, 11, "#ffd5d5", "center", 800);
    bar(ctx, x + 7, y + 21, bw - 14, 6, boss.hp / boss.maxHp, "#f7599f");
  }

  const weapon = g.activeSlot(), fw = Math.min(171, Math.max(105, r.w * 0.38));
  panel(ctx, r.x, lower - 46, fw, 46, 0.92);
  if (weapon) {
    const v = weapon.def;
    txt(ctx, ellipsize(ctx, v.faName, fw - 10, 12), r.x + fw / 2, lower - 32, 12, INK, "center", 800);
    if (weapon.reloadT > 0) bar(ctx, r.x + 8, lower - 15, fw - 16, 7, 1 - weapon.reloadT / v.reloadTime, "#ffbf58");
    else txt(ctx, `${weapon.ammo} / ${v.magSize}`, r.x + fw / 2, lower - 13, 12, weapon.ammo > v.magSize * 0.25 ? INK_DIM : "#ff8c8c", "center", 700);
  }
  const n = g.secondary ? 3 : 2;
  const aw = Math.min(70, (r.w - fw - 8 - (n - 1) * 7) / n), ax = right - aw, by = lower - 46;
  const dashReady = g.dashCd <= 0;
  const dashLabel = dashReady ? "دَش" : g.dashCd.toFixed(1) + " ث";
  compactButton(ctx, g, btns, { x: ax, y: by, w: aw, h: 46 }, dashLabel, () => g.input.actions.add("ShiftLeft"),
    dashReady, false, "#d197ff");
  compactButton(ctx, g, btns, { x: ax - aw - 7, y: by, w: aw, h: 46 }, "خشاب", () => g.input.actions.add("KeyR"));
  if (g.secondary) compactButton(ctx, g, btns, { x: ax - 2 * (aw + 7), y: by, w: aw, h: 46 }, "تعویض", () => g.input.actions.add("KeyQ"));

  const statusY = lower - 59;
  if (g.dashArmed > 0) txt(ctx, "دش دقیق • شلیک تقویت شد", right, statusY, 11, "#e5b3ff", "right", 800);
  const objectiveY = r.y + cardH + (boss ? 46 : 6);
  renderFieldHud(ctx,g,r,objectiveY);
  if (!g.fieldObjective) {
    const event = g.waveEventLabel || (g.waveBannerT > 0 && !boss ? `موج ${g.wave} • ${g.map.faName}` : "");
    if (event) txt(ctx, ellipsize(ctx,event,r.w-24,11),r.x+r.w/2,objectiveY+8,11,AMBER,"center",800);
  } else if (g.surgeRemaining > 0) {
    txt(ctx, `فشار نهایی • ${Math.ceil(g.surgeRemaining)} ث`,r.x+r.w/2,objectiveY+47,10,ALERT,"center",800);
  }
  if (land && g.input.isTouchDevice && r.h >= 278 && g.wave <= 1) {
    txt(ctx,"حرکت",r.x+2,lower-61,10,"#a4c4ca","left",700);
    if(g.dashArmed<=0)txt(ctx,"نشانه‌گیری و شلیک",right,lower-61,10,"#d4badb","right",700);
  }
  const st = g.input.stick;
  if (st.active) {
    ctx.save();
    const drawStick = (a: typeof st, radius: number, color: string) => {
      const dx = a.x - a.ox, dy = a.y - a.oy, f = Math.min(1, radius / Math.max(1, Math.hypot(dx, dy)));
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.globalAlpha = 0.45;
      ctx.beginPath(); ctx.arc(a.ox, a.oy, radius, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = color; ctx.globalAlpha = 0.65;
      ctx.beginPath(); ctx.arc(a.ox + dx * f, a.oy + dy * f, 13, 0, Math.PI * 2); ctx.fill();
    };
    if (st.active) drawStick(st, g.input.stickRadius, "#74f4d0");
    ctx.restore();
  }
  if (g.hurt > 0) {
    ctx.strokeStyle = `rgba(255,60,66,${0.48 * g.hurt})`;
    ctx.lineWidth = 6; ctx.strokeRect(3, 3, window.innerWidth - 6, window.innerHeight - 6);
  }
}

interface ListItem {
  title: string; sub: string; onTap: () => void;
  selected?: boolean; disabled?: boolean; color?: string;
  art?: (ctx: CanvasRenderingContext2D) => void;
  action?: { label: string; onTap: () => void };
}
function compactList(ctx: CanvasRenderingContext2D, g: Game, btns: Btn[], r: Rect,
                     items: ListItem[], controls: Array<{ label: string; action: () => void; primary?: boolean; disabled?: boolean; accent?: string }>,
                     rowsBottom = 1): void {
  const v = viewState(g);
  const cols = r.w >= 600 ? 3 : r.w >= 410 ? 2 : 1;
  const footerH = rowsBottom * 50 + 4, itemH = 62, gap = 7;
  const hasPages = items.length > Math.max(1, Math.floor((r.h - footerH) / (itemH + gap))) * cols;
  const bottomSpace = hasPages ? 49 : 0;
  const rows = Math.max(1, Math.floor((r.h - footerH - bottomSpace) / (itemH + gap)));
  const size = cols * rows, count = Math.max(1, Math.ceil(items.length / size));
  v.page = Math.max(0, Math.min(v.page, count - 1));
  const cardW = (r.w - (cols - 1) * gap) / cols;
  items.slice(v.page * size, (v.page + 1) * size).forEach((item, i) => {
    const x = r.x + (i % cols) * (cardW + gap), y = r.y + Math.floor(i / cols) * (itemH + gap);
    panel(ctx, x, y, cardW, itemH, 0.95);
    const color = item.color || (item.selected ? "#62e9c2" : INK);
    ctx.fillStyle = color; rr(ctx, x + 7, y + 8, 3, itemH - 16, 1.5); ctx.fill();
    const actionW = item.action ? 52 : 0;
    const textW = cardW - (item.art ? 77 : 24) - actionW;
    if (item.art) {
      ctx.save(); ctx.translate(x + 37, y + 36);
      item.art(ctx); ctx.restore();
    }
    txt(ctx, ellipsize(ctx, item.title, textW, 14), x + cardW - 10 - actionW, y + 19, 14, item.disabled ? INK_DIM : INK, "right", 800);
    txt(ctx, ellipsize(ctx, item.sub, textW, 11), x + cardW - 10 - actionW, y + 42, 11, color, "right", 600);
    btns.push({ x, y, w: cardW - actionW, h: itemH, onTap: item.disabled ? () => g.audio.sfx("empty") : item.onTap });
    if (item.action) compactButton(ctx, g, btns, { x: x + cardW - 47, y: y + 9, w: 42, h: 44 },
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
  renderEclipseSurface(ctx, W, H, g.time, false);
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
    case "select": {
      header("انتخاب شخصیت", "هر شخصیت قابلیت متفاوتی دارد");
      compactList(ctx, g, btns, listRect, CHARACTERS.map((c) => ({
        title: `${g.selectedChar === c.id ? "✓ " : ""}${c.faName} • ${c.name}`,
        sub: `${c.passiveFa} • جان ${c.hp}`, color: RARITY_META[c.rarity].color, selected: g.selectedChar === c.id,
        art: (cctx: CanvasRenderingContext2D) => drawHumanoid(cctx, { colors: c.colors, hat: c.hat,
          aim: -0.3, walkPhase: g.time * 2.8, moving: false, hurt: 0, scale: 0.63 }),
        onTap: () => { g.selectedChar = c.id; g.save(); g.audio.sfx("ui"); },
      })), [{ label: "شروع مبارزه", action: () => g.startRun(), primary: true }, back]);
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
      header(`موج ${g.wave} تمام شد`, `${g.wallet.coins} سکه • بین موج‌ها خودت را تقویت کن`);
      const offer = g.shopWeaponOffer();
      const upgrades: ListItem[] = UPGRADES.map((u) => {
        const lvl = g.upgrades[u.id] ?? 0, max = lvl >= u.max, cost = upgradeCost(u, lvl);
        return { title: `${u.faName} • ${lvl}/${u.max} • ${max ? "حداکثر" : cost + " سکه"}`, sub: u.desc,
          disabled: max || g.wallet.coins < cost, onTap: () => { g.buyUpgrade(u); } };
      });
      if (offer) upgrades.unshift({
        title: `★ ${offer.def.faName} • ${offer.cost} سکه`,
        sub: "پیشنهاد این موج؛ بعد از خرید فوراً تجهیز می‌شود",
        color: "#ffd584", disabled: g.wallet.coins < offer.cost,
        art: cctx => drawArsenalGlyph(cctx, offer.def),
        onTap: () => { g.buyShopWeapon(); },
      });
      compactList(ctx, g, btns, listRect, upgrades, [
        { label: `درمان ${g.healAmount()}+ (${g.healCost()} سکه)`, action: () => { g.buyHeal(); }, disabled: g.hp >= g.maxHp || g.wallet.coins < g.healCost() },
        { label: `صندوق (${g.crateCost()} سکه)`, action: () => { g.buyMysteryCrate(); }, disabled: g.wallet.coins < g.crateCost() },
        { label: "موج بعدی", action: () => g.closeShop(), primary: true },
      ]);
      break;
    }
    case "paused": {
      header("بازی متوقف شد", `موج ${g.wave} • ${g.map.faName}`);
      const w = Math.min(520, r.w);
      menuRows(ctx, g, btns, cx - w / 2, r.y + 72, w, 47, [
        { label: "ادامه", action: () => g.togglePause(), primary: true },
        { label: g.audio.muted ? "صدا خاموش" : "صدا روشن", action: () => g.audio.toggleMute() },
        { label: "تلنت‌ها", action: () => { g.prevState = "paused"; g.state = "talents"; } },
        { label: "شروع دوباره", action: () => g.startRun() },
        { label: "منوی اصلی", action: () => { g.state = "title"; g.audio.startMusic(0); } },
      ], 2);
      break;
    }
    case "gameover": {
      header("بازی تمام شد", `موج ${g.wave} • امتیاز ${g.score} • ${g.kills} کشتار`);
      const actions = [
        { label: "دوباره بازی کن", action: () => { g.state = "select"; }, primary: true },
        { label: "منوی اصلی", action: () => { g.state = "title"; } },
      ];
      if (g.checkpointWave() > 0) actions.splice(1, 0, { label: `ادامه از موج ${g.checkpointWave()}`, action: () => { g.resumeRun(); }, primary: true });
      const w = Math.min(520, r.w);
      menuRows(ctx, g, btns, cx - w / 2, r.y + 84, w, 47, actions, 2);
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
    default:
      block(ctx, -17, -5, 30, 8, w.color);
      ctx.fillRect(7, -3, 11, 3); ctx.fillRect(-12, 4, 6, 8);
  }
}

/** Painted eclipse and evacuation accents. Decorative only; never overlays live combat. */
function renderEclipseSurface(ctx: CanvasRenderingContext2D, W: number, H: number, time: number, title: boolean): void {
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
  if (title) {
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

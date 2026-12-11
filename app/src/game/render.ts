import { drawSectorObjective } from "./sectorObjectiveDraw";
import { drawBossCircuit } from "./bossCircuit";
/**
 * render.ts — world + entity rendering (canvas 2D) with view culling and a pre-rendered static layer.
 * HUD lives in hud.ts, menus in screens.ts.
 */
import type { Game } from "./game";
import { ZOMBIES, ELITE_AFFIXES, MUTATORS } from "./data";
import {
  drawHumanoid, drawCoin, drawGem, drawMedkit, drawCrate, drawXpOrb, drawNuke, drawVacuum, drawDoubler,
  drawGrenade, drawBeamFx, shadow, drawBulletShape, drawMuzzleFlash, drawOrbitBlade, drawTurret, drawMine, setFastSprites,
} from "./sprites";
import { Ui, FONT } from "./ui";
import { renderHud } from "./hud";
import { renderScreens } from "./screens";
import type { Zombie } from "./types";
import { isLowHealth, reducedMotion, shotFeedback } from "./feedback";

const ui = new Ui();
export function getUi(): Ui { return ui; }

interface DrawItem { y: number; t: number; o: unknown }
const items: DrawItem[] = [];
for (let i = 0; i < 260; i++) items.push({ y: 0, t: 0, o: null });
const drawOrder:DrawItem[]=[];
const byDepth=(a:DrawItem,b:DrawItem)=>a.y-b.y;
let crowdedScene=false;

export function render(ctx: CanvasRenderingContext2D, g: Game, _dt: number): void {
  void _dt;
  const W = window.innerWidth, H = window.innerHeight;
  let visible=0;
  for(const z of g.zombies){if(z.alive&&vis(g,z.x,z.y,80)&&++visible>=38)break;}
  crowdedScene=visible>=38;
  setFastSprites(g.lowFx()||crowdedScene);
  ctx.fillStyle = "#07090d";
  ctx.fillRect(0, 0, W, H);
  const inRun = g.state === "playing" || g.state === "paused" || g.state === "perk" || g.state === "shop" || g.state === "circuitBrief" || g.state === "gameover";
  renderWorld(ctx, g, W, H, inRun);
  renderScreenFx(ctx, g, W, H, inRun);
  if (inRun) renderDangerOverlay(ctx, g);
  ui.begin(ctx, g, W, H, g.state === "playing" ? g.settings.hudScale : 1);
  if (g.state === "playing") renderHud(ui, g);
  renderScreens(ui, g);
  ui.end();
}

// ================================================================ world

function vis(g: Game, x: number, y: number, m: number): boolean {
  return x > g.camX - m && x < g.camX + g.viewW + m && y > g.camY - m && y < g.camY + g.viewH + m;
}

function worldTransform(ctx: CanvasRenderingContext2D, g: Game): void {
  let sx = 0, sy = 0;
  if (g.shakeT > 0 && g.shakeMag > 0 && !reducedMotion(g.lowFx(), g.settings.shake)) {
    const k = g.shakeMag * Math.min(1, g.shakeT / 0.22);
    sx = Math.sin(g.time * 119) * k; sy = Math.cos(g.time * 157) * k;
  }
  ctx.translate(sx * g.zoom, sy * g.zoom);
  ctx.scale(g.zoom, g.zoom);
  ctx.translate(-g.camX, -g.camY);

}

function renderWorld(ctx: CanvasRenderingContext2D, g: Game, W: number, H: number, inRun: boolean): void {
  ctx.save();
  worldTransform(ctx, g);

  const map = g.map;
  const x0 = Math.max(0, g.camX), y0 = Math.max(0, g.camY);
  const x1 = Math.min(g.aw, g.camX + g.viewW), y1 = Math.min(g.ah, g.camY + g.viewH);
  if (g.staticLayer && x1 > x0 && y1 > y0) {
    const ls = g.layerScale;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(g.staticLayer, x0 * ls, y0 * ls, (x1 - x0) * ls, (y1 - y0) * ls, x0, y0, x1 - x0, y1 - y0);
    if (g.decal && g.state !== "title") {
      const ds = g.decal.scale;
      ctx.drawImage(g.decal.cvs, x0 * ds, y0 * ds, (x1 - x0) * ds, (y1 - y0) * ds, x0, y0, x1 - x0, y1 - y0);
    }
  }
  void W; void H;

  // dynamic terrain
  for (const t of g.terrain) {
    if (!vis(g, t.x + t.w / 2, t.y + t.h / 2, Math.max(t.w, t.h))) continue;
    drawTerrain(ctx, g, t);
  }

  // zones (under entities)
  for (const z of g.zones) {
    if (!z.alive || !vis(g, z.x, z.y, z.r + 40)) continue;
    drawZone(ctx, g, z);
  }

  // pickups
  for (const p of g.pickups) {
    if (!p.alive || !vis(g, p.x, p.y, 30)) continue;
    if (!crowdedScene) shadow(ctx, p.x, p.y + 8, 9, 0.2);
    switch (p.kind) {
      case "coin": drawCoin(ctx, p.x, p.y, p.phase); break;
      case "gem": drawGem(ctx, p.x, p.y, p.phase); break;
      case "medkit": drawMedkit(ctx, p.x, p.y, p.phase); break;
      case "xp": drawXpOrb(ctx, p.x, p.y, p.phase); break;
      case "nuke": drawNuke(ctx, p.x, p.y, p.phase); break;
      case "vacuum": drawVacuum(ctx, p.x, p.y, p.phase); break;
      case "doubler": drawDoubler(ctx, p.x, p.y, p.phase); break;
      default: drawCrate(ctx, p.x, p.y, p.phase); break;
    }
  }

  // mines
  for (const m of g.mines) {
    if (!m.alive || !vis(g, m.x, m.y, 40)) continue;
    drawMine(ctx, m.x, m.y, g.time, m.color);
    if (!m.friendly) { ctx.strokeStyle = "rgba(255,77,77,0.3)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 7); ctx.stroke(); }
  }

  // depth-sorted entities
  let n = 0;
  if (inRun || g.state !== "title") {
    for (const z of g.zombies) if (z.alive && vis(g, z.x, z.y, 80) && n < items.length) { const it = items[n++]; it.y = z.y; it.t = 0; it.o = z; }
    for (const t of g.turrets) if (t.alive && n < items.length) { const it = items[n++]; it.y = t.y; it.t = 2; it.o = t; }
  }
  if (inRun && g.primary && n < items.length) { const it = items[n++]; it.y = g.py; it.t = 1; it.o = null; }
  drawOrder.length=n; for(let i=0;i<n;i++)drawOrder[i]=items[i];
  drawOrder.sort(byDepth);
  for (const it of drawOrder) {
    if (it.t === 0) drawZombie(ctx, g, it.o as Zombie);
    else if (it.t === 1) drawPlayer(ctx, g);
    else { const t = it.o as { x: number; y: number; aim: number }; drawTurret(ctx, t.x, t.y, t.aim, g.time); }
  }

  // orbit blades
  if (inRun && g.perks.has("orbit")) for (let k = 0; k < 2; k++) { const a = g.orbitA + k * Math.PI; drawOrbitBlade(ctx, g.px + Math.cos(a) * 80, g.py - 12 + Math.sin(a) * 80, a); }

  // player projectiles
  for (const b of g.bullets) {
    if (!b.alive || !vis(g, b.x, b.y, 40)) continue;
    if (b.spec === "lob") { drawGrenade(ctx, b.x, b.y - Math.sin((b.age / 1.1) * Math.PI) * 30, g.time); continue; }
    if (b.spec === "mine") { drawMine(ctx, b.x, b.y, g.time, b.color); continue; }
    drawBulletShape(ctx, b.shape, b.x, b.y, Math.atan2(b.vy, b.vx), b.crit ? "#ffd24d" : b.color, b.tracer, g.time);
  }

  // enemy projectiles
  for (const b of g.ebullets) {
    if (!b.alive || !vis(g, b.x, b.y, 30)) continue;
    if (b.arc) { shadow(ctx, b.sx + (b.tx - b.sx) * b.t, b.sy + (b.ty - b.sy) * b.t + 14, 7, 0.25); }
    ctx.fillStyle = b.color; ctx.globalAlpha = 0.25;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.9, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(b.x - b.r * 0.25, b.y - b.r * 0.25, b.r * 0.38, 0, 7); ctx.fill();
  }

  // beams
  for (const b of g.beams) if (b.alive) drawBeamFx(ctx, b.x1, b.y1, b.x2, b.y2, b.life, b.maxLife, b.color, b.width);

  // Only decorative particles are capped. Attack warnings, enemies and shots are kept.
  let seenParticles=0,particleLimit=g.lowFx()?55:crowdedScene?95:220;
  for (const p of g.particles) {
    if (seenParticles>=particleLimit)break;
    if (!p.alive || !vis(g, p.x, p.y, 20)) continue;
    seenParticles++;
    const a = Math.max(0, p.life / p.maxLife);
    if (p.shape === 2) {
      ctx.globalAlpha = a * 0.45; ctx.fillStyle = "#c8ced8";
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
    } else if (p.shape === 1) {
      ctx.globalAlpha = Math.min(1, a * 2); ctx.fillStyle = p.color;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size, -p.size * 0.4, p.size * 2, p.size * 0.8); ctx.restore();
    } else {
      ctx.globalAlpha = a; ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }
  ctx.globalAlpha = 1;

  // Floating text (not critical HUD or arena warnings)
  let floatCount=0;
  for (const t of g.texts) {
    if(crowdedScene && floatCount>25) break;
    if (!t.alive || !vis(g, t.x, t.y, 60)) continue;
    floatCount++;
    const a = Math.min(1, t.life * 2.2);
    ctx.globalAlpha = a;
    ctx.font = `bold ${t.size}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0,0,0,0.75)"; ctx.fillText(t.txt, t.x + 1, t.y + 1.5);
    ctx.fillStyle = t.color; ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;

  // crosshair / aim assist guide
  if (g.state === "playing") drawAimGuide(ctx, g);

  ctx.restore();
}

function drawTerrain(ctx: CanvasRenderingContext2D, g: Game, t: { x: number; y: number; w: number; h: number; kind: string; phase: number }): void {
  const tm = g.time;
  const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
  ctx.save();
  switch (t.kind) {
    case "lava": {
      const pulse = 0.55 + Math.sin(tm * 2 + t.phase) * 0.15;
      const gr = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(t.w, t.h) * 0.62);
      gr.addColorStop(0, `rgba(255,220,90,${pulse + 0.3})`); gr.addColorStop(0.5, `rgba(255,90,20,${pulse})`); gr.addColorStop(1, "rgba(120,20,0,0.0)");
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(cx, cy, t.w / 2, t.h / 2, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = "rgba(255,200,80,0.6)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, cy, t.w / 2 - 3, t.h / 2 - 3, 0, 0, 7); ctx.stroke();
      break;
    }
    case "mud": {
      ctx.fillStyle = "rgba(60,40,20,0.55)"; ctx.beginPath(); ctx.ellipse(cx, cy, t.w / 2, t.h / 2, 0, 0, 7); ctx.fill();
      ctx.fillStyle = "rgba(90,64,34,0.5)"; ctx.beginPath(); ctx.ellipse(cx - 6, cy - 4, t.w / 2.6, t.h / 2.8, 0, 0, 7); ctx.fill();
      if (!g.lowFx()) { ctx.fillStyle = "rgba(160,120,70,0.5)"; for (let i = 0; i < 3; i++) { const a = tm * 0.6 + i * 2.1; ctx.beginPath(); ctx.arc(cx + Math.cos(a) * t.w * 0.25, cy + Math.sin(a) * t.h * 0.22, 3 + Math.sin(tm * 3 + i) * 1.5, 0, 7); ctx.fill(); } }
      break;
    }
    case "ice": {
      ctx.fillStyle = "rgba(160,225,255,0.22)"; ctx.beginPath(); ctx.ellipse(cx, cy, t.w / 2, t.h / 2, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = "rgba(230,250,255,0.5)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(cx, cy, t.w / 2, t.h / 2, 0, 0, 7); ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.beginPath(); ctx.moveTo(cx - t.w * 0.3, cy - t.h * 0.1); ctx.lineTo(cx + t.w * 0.1, cy + t.h * 0.2); ctx.stroke();
      break;
    }
    case "toxic": {
      ctx.fillStyle = "rgba(120,220,60,0.28)"; ctx.beginPath(); ctx.ellipse(cx, cy, t.w / 2, t.h / 2, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = "rgba(182,255,77,0.55)"; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, cy, t.w / 2, t.h / 2, 0, 0, 7); ctx.stroke();
      if (!g.lowFx()) { ctx.fillStyle = "rgba(210,255,120,0.6)"; for (let i = 0; i < 4; i++) { const a = tm * 1.1 + i * 1.6, r = 2 + ((tm * 2 + i) % 1) * 4; ctx.beginPath(); ctx.arc(cx + Math.cos(a * 1.3) * t.w * 0.28, cy + Math.sin(a) * t.h * 0.25, r, 0, 7); ctx.fill(); } }
      break;
    }
    case "spikes": {
      const c = g.terrainCycle(t as never);
      ctx.fillStyle = "rgba(20,14,10,0.55)"; ctx.fillRect(t.x, t.y, t.w, t.h);
      ctx.strokeStyle = c.warn ? `rgba(255,77,77,${0.5 + Math.sin(tm * 24) * 0.4})` : "rgba(160,150,130,0.4)"; ctx.lineWidth = 2; ctx.strokeRect(t.x, t.y, t.w, t.h);
      ctx.fillStyle = c.active ? "#d8d2c0" : "#5a5448";
      const rise = c.active ? 1 : 0.28;
      for (let sx = t.x + 14; sx < t.x + t.w - 8; sx += 22) for (let sy = t.y + 14; sy < t.y + t.h - 8; sy += 22) {
        ctx.beginPath(); ctx.moveTo(sx - 5, sy + 6); ctx.lineTo(sx, sy + 6 - 16 * rise); ctx.lineTo(sx + 5, sy + 6); ctx.fill();
      }
      break;
    }
    case "electric": {
      const c = g.terrainCycle(t as never);
      ctx.fillStyle = "rgba(10,20,40,0.5)"; ctx.fillRect(t.x, t.y, t.w, t.h);
      ctx.strokeStyle = c.active ? "#7de3ff" : c.warn ? `rgba(255,210,77,${0.4 + Math.sin(tm * 24) * 0.4})` : "rgba(125,227,255,0.25)"; ctx.lineWidth = 2; ctx.strokeRect(t.x, t.y, t.w, t.h);
      if (c.active) {
        ctx.strokeStyle = "#d0f4ff"; ctx.lineWidth = 2; ctx.beginPath();
        for (let k = 0; k < 3; k++) { let px = t.x + 6, py = t.y + (k + 0.5) * t.h / 3; ctx.moveTo(px, py); while (px < t.x + t.w - 6) { px += 14; py += Math.sin(px * 0.31 + tm * 13 + k * 2.4) * 9; ctx.lineTo(px, Math.max(t.y + 3, Math.min(t.y + t.h - 3, py))); } }
        ctx.stroke();
      }
      break;
    }
  }
  ctx.restore();
}

function drawZone(ctx: CanvasRenderingContext2D, g: Game, z: { x: number; y: number; r: number; life: number; maxLife: number; color: string; kind: string }): void {
  const a = Math.min(1, z.life / (z.maxLife * 0.4));
  ctx.save();
  if (z.kind === "vortex") {
    ctx.strokeStyle = z.color; ctx.lineWidth = 3;
    for (let k = 0; k < 3; k++) { ctx.globalAlpha = 0.5 * a; ctx.beginPath(); const rr = z.r * (1 - ((g.time * 0.9 + k / 3) % 1)); ctx.arc(z.x, z.y, rr, 0, 7); ctx.stroke(); }
    ctx.globalAlpha = 0.22 * a; ctx.fillStyle = z.color; ctx.beginPath(); ctx.arc(z.x, z.y, z.r * 0.55, 0, 7); ctx.fill();
    ctx.restore(); return;
  }
  if (z.kind === "well") {
    ctx.globalAlpha = 0.85 * a; ctx.fillStyle = "#0a0414"; ctx.beginPath(); ctx.arc(z.x, z.y, z.r * 0.3, 0, 7); ctx.fill();
    ctx.strokeStyle = z.color; ctx.lineWidth = 3;
    for (let k = 0; k < 3; k++) { ctx.globalAlpha = 0.6 * a; ctx.beginPath(); ctx.arc(z.x, z.y, z.r * (1 - ((g.time * 1.4 + k / 3) % 1)), 0, 7); ctx.stroke(); }
    ctx.restore(); return;
  }
  if (z.kind === "smoke") {
    ctx.globalAlpha = 0.28 * a; ctx.fillStyle = "#8a98a8";
    for (let k = 0; k < 5; k++) { const ang = g.time * 0.4 + k * 1.3; ctx.beginPath(); ctx.arc(z.x + Math.cos(ang) * z.r * 0.4, z.y + Math.sin(ang) * z.r * 0.4, z.r * 0.55, 0, 7); ctx.fill(); }
    ctx.restore(); return;
  }
  ctx.globalAlpha = 0.26 * a; ctx.fillStyle = z.color;
  ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, 7); ctx.fill();
  ctx.globalAlpha = 0.5 * a; ctx.strokeStyle = z.color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(z.x, z.y, z.r * (0.9 + Math.sin(g.time * 5) * 0.06), 0, 7); ctx.stroke();
  if (z.kind === "fire" && !g.lowFx()) {
    ctx.globalAlpha = 0.8 * a; ctx.fillStyle = "#ffd24d";
    for (let k = 0; k < 3; k++) { const ang = g.time * 3 + k * 2.1; ctx.beginPath(); ctx.arc(z.x + Math.cos(ang) * z.r * 0.5, z.y + Math.sin(ang) * z.r * 0.4 - ((g.time * 30 + k * 9) % 14), 2.5, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}

// Preserve critical attack cues even when darkness masks enemies and scenery.
function renderDangerOverlay(ctx: CanvasRenderingContext2D, g: Game): void {
  ctx.save();
  worldTransform(ctx, g);
  for (const t of g.teles) {
    if (!t.alive) continue;
    const f = Math.max(0, Math.min(1, t.t / Math.max(0.01, t.dur)));
    ctx.save();
    ctx.strokeStyle = t.color;
    if (t.shape === "circle") {
      if (!vis(g, t.x, t.y, t.r + 6)) { ctx.restore(); continue; }
      ctx.fillStyle = t.color;
      ctx.globalAlpha = 0.06 + 0.10 * f;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = Math.max(2.5, 1.65 / g.zoom);
      ctx.setLineDash([10, 5]);
      ctx.stroke();
      ctx.lineWidth = 1.8;
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.67;
      ctx.beginPath(); ctx.arc(t.x, t.y, t.r * f, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.globalAlpha = 0.22 + 0.33 * f;
      ctx.lineWidth = Math.max(2, t.w * (0.32 + 0.68 * f));
      ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x2, t.y2); ctx.stroke();
      ctx.globalAlpha = 0.98;
      ctx.lineWidth = Math.max(2, 1.4 / g.zoom);
      ctx.setLineDash([10, 5]);
      ctx.stroke();
    }
    ctx.restore();
  }
  for (const z of g.zombies) {
    if (!z.alive || z.spawnT > 0) continue;
    if (z.boss ? z.atk && z.atkStage === 0 :
      z.aiState === 1 && (z.kind === "leaper" || z.kind === "sniper" || z.kind === "screamer")) {
      renderEnemyCue(ctx, g, z);
    }
  }
  drawSectorObjective(ctx,g.sectorObjective,g.zoom);
  drawBossCircuit(ctx, g);
  ctx.restore();
}

function renderEnemyCue(ctx: CanvasRenderingContext2D, g: Game, z: Zombie): void {
  // attack telegraphs that belong to the zombie itself
  ctx.save();
  if (z.boss && z.atk && z.atkStage === 0) {
    const k = 1 - z.atkT / Math.max(0.01, z.atkDur);
    ctx.globalAlpha = 0.49 + 0.37 * k;
    ctx.strokeStyle = z.boss.colors.glow;
    ctx.setLineDash([12, 6]);
    if (z.atk === "charge" || z.atk === "beam" || z.atk === "sweep" || z.atk === "volley") {
      ctx.lineWidth = z.atk === "charge" ? 14 + 40 * k : z.atk === "volley" ? 3 : 4 + 22 * k;
      ctx.beginPath(); ctx.moveTo(z.x, z.y - 14); ctx.lineTo(z.x + Math.cos(z.angle) * 1100, z.y - 14 + Math.sin(z.angle) * 1100); ctx.stroke();
    } else if (z.atk === "blink") {
      ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(z.tx, z.ty, 44 * (1.2 - k * 0.3), 0, 7); ctx.stroke();
    }
  }
  if (z.kind === "leaper" && z.aiState === 1) { ctx.globalAlpha = 0.6; ctx.strokeStyle = "#ff4d4d"; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.moveTo(z.x, z.y); ctx.lineTo(z.tx, z.ty); ctx.stroke(); }
  if (z.kind === "sniper" && z.aiState === 1) { ctx.globalAlpha = reducedMotion(g.lowFx(), g.settings.shake) ? 0.85 : 0.71 + Math.sin(g.time * 8) * 0.11; ctx.strokeStyle = "#ff3d3d"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(z.x, z.y - 10); ctx.lineTo(g.px, g.py - 10); ctx.stroke(); }
  if (z.kind === "screamer" && z.aiState === 1) { ctx.globalAlpha = 0.5; ctx.strokeStyle = "#ff7ad9"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(z.x, z.y - 14, 30 + (1 - z.aiT / 0.7) * 40, 0, 7); ctx.stroke(); }
  ctx.restore();

}

function drawZombie(ctx: CanvasRenderingContext2D, g: Game, z: Zombie): void {
  const def = z.def;
  const base = (def.radius / 17) * def.scale / (def.scale || 1);
  const scale = base * (z.elite ? 1.22 : 1) * (z.boss ? 1.15 : 1) * (z.affix === "thick" ? 1.15 : 1);
  const glowCol = z.boss ? z.boss.colors.glow : z.affix ? ELITE_AFFIXES[z.affix].color : undefined;
  shadow(ctx, z.x, z.y + 2, def.radius * (z.elite ? 1.3 : 1) * (z.boss ? 1.2 : 1), 0.3);

  if (z.boss && (z.spawnT > 0 || z.phaseT > 0)) {
    const reduced = reducedMotion(g.lowFx(), g.settings.shake);
    const r = z.def.radius * (reduced ? 1.38 : 1.38 + Math.sin(g.time * 9) * 0.11);
    ctx.save(); ctx.strokeStyle = z.boss.colors.glow; ctx.globalAlpha = 0.82; ctx.lineWidth = 3;
    ctx.setLineDash(z.phaseT > 0 ? [4, 5] : [16, 8]);
    ctx.beginPath(); ctx.arc(z.x, z.y, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }

  ctx.save();
  ctx.translate(z.x, z.y);
  if (z.spawnT > 0) { ctx.globalAlpha = Math.max(0, 1 - z.spawnT / 0.6); if (!reducedMotion(g.lowFx(), g.settings.shake)) ctx.translate(0, -z.spawnT * 30); }
  let tint: string | undefined;
  if (z.stunT > 0) tint = "#9fe9ff"; else if (z.slowT > 0 && z.slowMul < 0.9) tint = "#3ec6ff"; else if (z.buffT > 0) tint = "#ff7ad9"; else if (z.burnT > 0) tint = "#ff7a3d";
  let alpha = z.kind === "ghost" ? 0.55 : undefined;
  if (z.kind === "stalker") alpha = Math.max(0.1, z.alpha);
  if (z.boss && z.atk === "blink" && z.atkStage === 0) alpha = 0.4;
  const crouch = z.kind === "leaper" && z.aiState === 1;
  if (crouch) ctx.scale(1.12, 0.82);
  const aimA = z.facing || Math.atan2(g.py - z.y, g.px - z.x);
  drawHumanoid(ctx, {
    colors: { skin: def.colors.skin, skinDark: def.colors.skinDark, suit: def.colors.cloth, suitDark: def.colors.skinDark, accent: def.colors.cloth, visor: def.colors.eye },
    hat: "none", aim: aimA, walkPhase: z.phase, moving: true, hurt: z.flash, scale, zombie: true,
    bigArms: z.kind === "brute" || z.kind === "boss" || z.kind === "tank" || z.kind === "bloater",
    crawler: z.kind === "crawler" || z.kind === "swarmer" || z.kind === "mini",
    glow: glowCol, alpha, extra: def.extra, tint, time: g.time,
  });
  ctx.restore();

  // shield bubble (boss / elite)
  if ((z.boss && z.shieldUp) || z.shieldHp > 0) {
    ctx.save();
    ctx.globalAlpha = 0.28 + Math.sin(g.time * 8) * 0.08;
    ctx.fillStyle = "#7de3ff";
    ctx.beginPath(); ctx.arc(z.x, z.y - 20 * scale, def.radius * 1.5, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.8; ctx.strokeStyle = "#cdf6ff"; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }
  if (z.kind === "exploder" && z.fuseT > 0) {
    ctx.strokeStyle = `rgba(255,46,46,${0.5 + Math.sin(g.time * 30) * 0.3})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(z.x, z.y - 10, 30 + (1 - z.fuseT / 0.65) * 40, 0, 7); ctx.stroke();
  }
  // hp bar
  if (!z.boss && (z.hp < z.maxHp || z.elite) && z.spawnT <= 0) {
    const w = 30 * (z.elite ? 1.5 : 1) * Math.max(0.8, scale), y = z.y - 52 * scale;
    ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(z.x - w / 2, y, w, 4);
    ctx.fillStyle = z.elite ? glowCol ?? "#ffd24d" : "#ff4d4d"; ctx.fillRect(z.x - w / 2, y, w * Math.max(0, z.hp / z.maxHp), 4);
    if (z.shieldHp > 0) { ctx.fillStyle = "#7de3ff"; ctx.fillRect(z.x - w / 2, y - 3, w * Math.min(1, z.shieldHp / (z.maxHp * 0.6)), 2); }
    if (z.elite && !g.lowFx() && z.affix) { ctx.font = `bold 10px ${FONT}`; ctx.textAlign = "center"; ctx.fillStyle = glowCol ?? "#fff"; ctx.fillText(ELITE_AFFIXES[z.affix].faName, z.x, y - 8); }
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, g: Game): void {
  const slot = g.activeSlot();
  const d = slot?.def;
  shadow(ctx, g.px, g.py + 2, 14, 0.35);
  // dash afterimages
  if (g.dashT > 0) { for (let i = 1; i <= 3; i++) { ctx.save(); ctx.globalAlpha = 0.18 / i; ctx.translate(g.px - g.pvx * 0.012 * i, g.py - g.pvy * 0.012 * i); drawHumanoid(ctx, { colors: g.charColors, hat: g.char.hat, aim: g.aim, walkPhase: g.walkPhase, moving: true, hurt: 0, scale: 1 }); ctx.restore(); } }
  ctx.save();
  ctx.translate(g.px, g.py);
  let alpha = 1;
  if (g.invisT > 0) alpha = 0.35;
  else if (g.iframes > 0 && Math.floor(g.time * 20) % 2 === 0) alpha = 0.55;
  const reload = slot && slot.reloadT > 0 ? 1 - slot.reloadT / Math.max(0.01, slot.reloadMax) : 0;
  drawHumanoid(ctx, {
    colors: g.charColors, hat: g.char.hat, aim: g.aim, walkPhase: g.walkPhase, moving: g.moving, hurt: g.hurt, scale: 1, alpha,
    gun: d?.model, gunColor: d?.color, recoil: g.recoil, charge: g.chargeFrac(), spin: slot?.spin ?? 0, reload, time: g.time,
    glow: g.skillT > 0 && g.char.skill === "overdrive" ? "#ff9d2e" : g.powerDmgT > 0 ? "#ff6b6b" : undefined,
  });
  ctx.restore();
  // shield bubble
  if (g.shieldT > 0) {
    ctx.save(); ctx.globalAlpha = reducedMotion(g.lowFx(), g.settings.shake) ? 0.32 : 0.3 + Math.sin(g.time * 7) * 0.07; ctx.fillStyle = "#6ee7a0";
    ctx.beginPath(); ctx.arc(g.px, g.py - 20, 30, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.9; ctx.strokeStyle = "#c8ffe0"; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  }
  if (g.lastStandT > 0) { ctx.save(); ctx.strokeStyle = "#ffd24d"; ctx.lineWidth = 3; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(g.px, g.py - 20, 34, 0, 7); ctx.stroke(); ctx.restore(); }
  // muzzle flash
  if (g.muzzleT > 0 && d) {
    const f = shotFeedback(d.model);
    const phase = Math.max(0, Math.min(1, g.muzzleT / 0.07));
    const off = d.model === "akimbo" ? (slot?.alt ?? 0) * 5 : 0;
    const cs = Math.cos(g.muzzleAng), sn = Math.sin(g.muzzleAng);
    const x = g.px + cs * f.length - sn * off, y = g.py - 14 + sn * f.length + cs * off;
    const reduced = reducedMotion(g.lowFx(), g.settings.shake);
    const size = (9 + d.recoil * 3) * (reduced ? 0.70 : 0.8 + phase * 0.24);
    ctx.save();
    ctx.globalAlpha = reduced ? 0.68 : 0.48 + phase * 0.45;
    drawMuzzleFlash(ctx, x, y, g.muzzleAng, f.style, size, d.tracer);
    if (!reduced && f.signature !== "none") {
      const travel = 1 - phase;
      ctx.translate(x, y); ctx.rotate(g.muzzleAng);
      ctx.strokeStyle = d.tracer; ctx.lineWidth = 1.8;
      ctx.globalAlpha = phase * 0.75;
      ctx.beginPath();
      switch (f.signature) {
        case "fan":
          for (const spread of [-0.42, 0, 0.42]) {
            const len = (13 + travel * 30) * (spread === 0 ? 1.22 : 1);
            ctx.moveTo(5, 0); ctx.lineTo(Math.cos(spread) * len, Math.sin(spread) * len);
          }
          break;
        case "line": ctx.moveTo(8, 0); ctx.lineTo(22 + travel * 38, 0); break;
        case "coil": ctx.ellipse(10 + 12 * travel, 0, 2.5 + travel * 6, 8 + travel * 8, 0, 0, Math.PI * 2); break;
        case "ring": ctx.arc(9 + travel * 12, 0, 4 + travel * 16, 0, Math.PI * 2); break;
        case "disc":
          ctx.arc(12, 0, 13 + travel * 5, g.time * 25, g.time * 25 + Math.PI * 1.35);
          break;
        case "arc":
          ctx.moveTo(3, 0); ctx.lineTo(12, -6); ctx.lineTo(16, 3); ctx.lineTo(31 + travel * 10, 0);
          break;
        case "spark": ctx.moveTo(6, -2); ctx.lineTo(16 + travel * 14, -2); ctx.moveTo(5, 3); ctx.lineTo(14 + travel * 9, 3); break;
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  // charge ring
  const cf = g.chargeFrac();
  if (cf > 0.02 && d) {
    ctx.save(); ctx.strokeStyle = d.color; ctx.lineWidth = 3; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.arc(g.px + Math.cos(g.aim) * 34, g.py - 14 + Math.sin(g.aim) * 34, 14 * (1.3 - cf * 0.5), -Math.PI / 2, -Math.PI / 2 + cf * Math.PI * 2); ctx.stroke(); ctx.restore();
  }
}

function drawAimGuide(ctx: CanvasRenderingContext2D, g: Game): void {
  const d = g.activeSlot()?.def;
  if (!d) return;
  const showLaser = d.model === "sniper" || d.model === "laser" || d.model === "rail" || g.markShots > 0;
  const ax = g.px + Math.cos(g.aim) * 34, ay = g.py - 14 + Math.sin(g.aim) * 34;
  if (showLaser && (g.muzzleT > 0 || g.chargeFrac() > 0.02)) {
    ctx.save(); ctx.globalAlpha = 0.18 + g.chargeFrac() * 0.5; ctx.strokeStyle = g.markShots > 0 ? "#ff4d6d" : "#ff3d3d"; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(g.aim) * 900, ay + Math.sin(g.aim) * 900); ctx.stroke(); ctx.restore();
  }
  if (g.input.isTouchDevice) {
    if (g.input.aim.active) { ctx.save(); ctx.globalAlpha = 0.3; ctx.strokeStyle = "#fff"; ctx.setLineDash([4, 8]); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(g.aim) * 130, ay + Math.sin(g.aim) * 130); ctx.stroke(); ctx.restore(); }
  }
}

// ================================================================ screen-space effects

function renderScreenFx(ctx: CanvasRenderingContext2D, g: Game, W: number, H: number, inRun: boolean): void {
  const map = g.map;
  // map tint
  ctx.fillStyle = map.tint; ctx.fillRect(0, 0, W, H);

  // weather
  const wth = map.weather;
  if (wth !== "none" && g.weatherP.length && !reducedMotion(g.lowFx(), g.settings.shake)) {
    ctx.save();
    const t = g.time;
    for (const p of g.weatherP) {
      let x = (p.x * W + (wth === "rain" ? t * 70 * p.v : wth === "dust" ? t * 160 * p.v : Math.sin(t * 0.6 + p.s * 9) * 30)) % W;
      let y = ((p.y + t * (wth === "rain" ? 0.9 : wth === "snow" ? 0.12 : wth === "embers" ? -0.1 : wth === "spores" ? -0.03 : 0.01) * p.v) % 1);
      if (y < 0) y += 1;
      y *= H; if (x < 0) x += W;
      if (wth === "rain") { ctx.strokeStyle = "rgba(160,200,255,0.35)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 14 * p.s); ctx.stroke(); }
      else if (wth === "snow") { ctx.fillStyle = "rgba(240,250,255,0.75)"; ctx.fillRect(x, y, 2.4 * p.s, 2.4 * p.s); }
      else if (wth === "embers") { ctx.fillStyle = `rgba(255,${120 + (p.s * 80) | 0},40,0.8)`; ctx.fillRect(x, y, 2.4 * p.s, 2.4 * p.s); }
      else if (wth === "spores") { ctx.fillStyle = "rgba(170,255,150,0.45)"; ctx.beginPath(); ctx.arc(x, y, 2 * p.s, 0, 7); ctx.fill(); }
      else if (wth === "dust") { ctx.strokeStyle = "rgba(255,210,150,0.22)"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 18 * p.s, y + 2); ctx.stroke(); }
      else if (wth === "fog" && !g.lowFx()) { ctx.fillStyle = "rgba(200,215,200,0.045)"; ctx.beginPath(); ctx.arc(x, y, 90 * p.s, 0, 7); ctx.fill(); }
    }
    ctx.restore();
  }
  if (!inRun) return;

  const px = (g.px - g.camX) * g.zoom, py = (g.py - g.camY - 14) * g.zoom;
  // darkness (map base + blackout mutator)
  const blackout = g.mutator === "blackout";
  const dark = Math.min(g.campaignContract === "blackout" ? 0.58 : 1, Math.max(map.darkness, blackout ? 0.92 : g.mutator === "fog" ? 0.25 : 0));
  if (dark > 0.02) {
    const r = (blackout ? 190 : 380) * g.zoom;
    const gr = ctx.createRadialGradient(px, py, r * 0.25, px, py, r * (blackout ? 1.1 : 2.2));
    gr.addColorStop(0, "rgba(0,0,8,0)"); gr.addColorStop(1, `rgba(0,0,8,${dark})`);
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }
  if (g.mutator === "fog") { ctx.fillStyle = "rgba(170,182,196,0.16)"; ctx.fillRect(0, 0, W, H); }
  if (g.mutator === "bloodmoon") { ctx.fillStyle = "rgba(160,0,10,0.10)"; ctx.fillRect(0, 0, W, H); }
  // vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  // Edge-only feedback preserves arena contrast, even at low HP.
  if (g.state === "playing") {
    const reduced = reducedMotion(g.lowFx(), g.settings.shake);
    const lowHp = isLowHealth(g.hp, g.maxHp);
    const intro = g.bossIntroT > 0 && g.bossRef?.boss;
    const phase = (g.bossRef?.phaseT ?? 0) > 0;
    if (lowHp || g.hurt > 0) {
      const beat = reduced ? 0.34 : 0.32 + Math.sin(g.time * 4.5) * 0.075;
      drawEdgeBands(ctx, W, H, "#ff465f", Math.max(lowHp ? beat : 0, reduced ? 0 : g.hurt * 0.25), 6);
    }
    if (intro || phase) {
      const strength = reduced ? 0.58 : 0.56 + Math.sin(g.time * 7) * 0.14;
      drawEdgeBands(ctx, W, H, g.bossRef?.boss?.colors.glow ?? "#ffd24d", strength, 3);
    }
    // A nuke should feel large, not blank the screen with a white flash.
    if (g.nukeFlash > 0 && !reduced) {
      const q = Math.max(0, Math.min(1, g.nukeFlash));
      ctx.save(); ctx.globalAlpha = q * 0.37; ctx.lineWidth = 2 + q * 7; ctx.strokeStyle = "#ffda88";
      ctx.beginPath(); ctx.arc(px, py, 38 + (1 - q) * Math.max(W, H) * 0.56, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
  void MUTATORS; void ZOMBIES;
}

function drawEdgeBands(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, alpha: number, width: number): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, width);
  ctx.fillRect(0, h - width, w, width);
  ctx.fillRect(0, width, width, h - width * 2);
  ctx.fillRect(w - width, width, width, h - width * 2);
  ctx.restore();
}

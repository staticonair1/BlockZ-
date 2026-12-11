import { waveVariant, type Variant } from "./sectorVariants";
/**
 * enemies.ts — zombie spawning (pack patterns, themes, elites, mutators) and per-kind AI.
 */
import type { Game } from "./game";
import { ZOMBIES, ELITE_AFFIXES, waveComposition, type ZombieKind, type EliteAffix } from "./data";
import type { Zombie } from "./types";
import { obtain } from "./util";
import { allowRangedThreat, directorBudget, hasLatePressure, interceptAngle, interceptorOrigin, nextBeat, threatWeight } from "./battlePressure";
import { updateBoss, initBoss } from "./bosses";

const random = (g: Game) => g.campaignSector ? g.waveRandom() : Math.random();
const rr = (g:Game,a:number,b:number) => a+(b-a)*random(g);

// State follows the pooled enemy instance only until its next spawn.
const variants = new WeakMap<Zombie,{v:Variant;cd:number;warn:number;x:number;y:number}>();
const introduced = new WeakMap<Game,{wave:number;seed:number}>();
export const resetVariantBeat = (g:Game):void => {introduced.delete(g);};
const wallSlide = new WeakMap<Zombie, { points: Array<[number,number]>; ttl: number }>();
const WALK_STEPS = [0.55, -0.55, 1.05, -1.05, 1.55, -1.55, 2.0, -2.0];
const HEAVY_CAP: Partial<Record<ZombieKind, (w: number) => number>> = {
  tank: (w) => 2 + Math.floor(w / 10), sniper: () => 3, summoner: () => 3, medic: () => 3, screamer: () => 3, shocker: () => 4, bloater: (w) => 3 + Math.floor(w / 12), riot: (w) => 5 + Math.floor(w / 8),
};

export function placeZombie(g: Game, z: Zombie, kind: ZombieKind, x: number, y: number, hpMul: number, speedMul: number): void {
  wallSlide.delete(z); variants.delete(z);
  const def = ZOMBIES[kind];
  z.kind = kind; z.def = def; z.boss = null; z.elite = false; z.affix = null;
  z.x = x; z.y = y;
  let hp = def.hp * hpMul * g.diff.hp;
  if (g.mutator === "armored") hp *= 1.4;
  if (g.mutator === "swarm") hp *= 0.7;
  z.maxHp = z.hp = hp;
  z.shieldHp = 0;
  z.speed = def.speed * speedMul * (0.9 + random(g) * 0.2) * (g.mutator === "bloodmoon" ? 1.25 : 1) * (g.char.passive === "evade" ? 0.94 : 1);
  z.dmgMul = 1; z.hitCd = 0.4; z.shootCd = 1 + random(g) * 2; z.flash = 0; z.phase = random(g) * 6.28;
  z.spawnT = g.mutator === "fog" ? 0.15 : 0.6; z.kbx = 0; z.kby = 0; z.mode = 0; z.bs = 0; z.angle = 0; z.shieldUp = false; z.fuseT = 0;
  z.stunT = 0; z.slowT = 0; z.slowMul = 1; z.burnT = 0; z.burnDps = 0; z.buffT = 0; z.revived = false; z.resurge = false;
  z.aiState = 0; z.aiT = 1 + random(g) * 2.5; z.aiA = random(g) * 6.28; z.tx = 0; z.ty = 0; z.strafe = random(g) < 0.5 ? -1 : 1;
  z.alpha = 1; z.trailT = 0; z.facing = 0; z.hitFlag = 0;
  z.bphase = 1; z.atk = null; z.atkStage = 0; z.atkT = 0; z.atkDur = 0; z.atkN = 0; z.lastAtk = null; z.nextT = 2; z.phaseT = 0; z.vx = 0; z.vy = 0; z.auxT = 0;
}

function makeElite(g: Game, z: Zombie): void {
  const keys = Object.keys(ELITE_AFFIXES) as EliteAffix[];
  z.elite = true;
  z.affix = keys[(random(g) * keys.length) | 0];
  z.maxHp = z.hp = z.maxHp * 2.6;
  z.dmgMul = 1.4;
  if (z.affix === "swift") z.speed *= 1.35;
  if (z.affix === "thick") { z.maxHp = z.hp = z.maxHp * 1.6; z.speed *= 0.9; }
  if (z.affix === "shielded") z.shieldHp = z.maxHp * 0.6;
  void g;
}

function aliveOfKind(g: Game, kind: ZombieKind): number {
  let n = 0;
  for (const z of g.zombies) if (z.alive && z.kind === kind) n++;
  return n;
}

function pickKind(g: Game): ZombieKind {
  const comp = waveComposition(g.wave, g.theme).map(c => ({...c, weight: c.weight * threatWeight(g, c.kind)}));
  for (let tries = 0; tries < 4; tries++) {
    let total = 0;
    for (const c of comp) total += c.weight;
    let r = random(g) * total, kind: ZombieKind = "walker";
    for (const c of comp) { r -= c.weight; if (r <= 0) { kind = c.kind; break; } }
    const cap = HEAVY_CAP[kind];
    if (!cap || aliveOfKind(g, kind) < cap(g.wave)) return kind;
  }
  return "walker";
}

type Pattern = "edge" | "side" | "ring" | "corner";

function spawnPos(g: Game, pattern: Pattern, side: number): { x: number; y: number } | null {
  const m = 46;
  const rand = (a: number,b: number) => a + random(g) * (b - a);
  for (let tries = 0; tries < 8; tries++) {
    let x = 0, y = 0;
    if (pattern === "ring") {
      const a = random(g) * Math.PI * 2, r = rand(520, 760);
      x = g.px + Math.cos(a) * r; y = g.py + Math.sin(a) * r;
    } else if (pattern === "corner") {
      const cx = side % 2 === 0 ? m : g.aw - m, cy = side < 2 ? m : g.ah - m;
      x = cx + rand(-120, 120); y = cy + rand(-120, 120);
    } else {
      const s = pattern === "side" ? side : (random(g) * 4) | 0;
      if (s === 0) { x = rand(m, g.aw - m); y = m; }
      else if (s === 1) { x = g.aw - m; y = rand(m, g.ah - m); }
      else if (s === 2) { x = rand(m, g.aw - m); y = g.ah - m; }
      else { x = m; y = rand(m, g.ah - m); }
    }
    x = Math.max(m, Math.min(g.aw - m, x)); y = Math.max(m, Math.min(g.ah - m, y));
    if (Math.hypot(x - g.px, y - g.py) < 430) continue;
    if (g.hitObstacle(x, y, 26)) continue;
    return { x, y };
  }
  if (hasLatePressure(g)) {
    // Defer this pack if every valid region is blocked instead of spawning in contact.
    for (const [x,y] of [[m,m],[g.aw-m,m],[g.aw-m,g.ah-m],[m,g.ah-m],[g.aw/2,m],[g.aw/2,g.ah-m]]) {
      if (Math.hypot(x-g.px,y-g.py)>=430 && !g.hitObstacle(x,y,28)) return {x,y};
    }
    return null;
  }
  const a = random(g) * Math.PI * 2;
  return { x: Math.max(m, Math.min(g.aw - m, g.px + Math.cos(a) * 600)), y: Math.max(m, Math.min(g.ah - m, g.py + Math.sin(a) * 600)) };
}

export function updateSpawning(g: Game, dt: number): void {
  if (g.zombiesLeft <= 0) return;
  g.spawnT -= dt;
  if (g.spawnT > 0) return;
  let alive = 0;
  for (const z of g.zombies) if (z.alive) alive++;
  const cap = Math.min(125, 38 + g.wave * 2.6);
  if (alive >= cap) { g.spawnT = 0.25; return; }
  if (hasLatePressure(g)) nextBeat(g);
  const budget = directorBudget(g);
  const cutoff = interceptorOrigin(g);
  const rand = (a: number,b: number) => a + random(g) * (b - a);
  const horde = g.waveKind === "horde";
  let pack = Math.min(g.zombiesLeft, Math.max(1, 2 + budget.pack + ((random(g) * (horde ? 7 : 4)) | 0)));
  const pr = random(g);
  const pattern: Pattern = pr < 0.38 ? "edge" : pr < 0.62 ? "side" : pr < 0.84 ? "ring" : "corner";
  const side = (random(g) * 4) | 0;
  const herdKind = random(g) < 0.5 ? pickKind(g) : null;
  if (herdKind === "swarmer" && !cutoff) pack = Math.min(g.zombiesLeft, pack * 3);
  if (cutoff) pack = Math.min(pack, 3);
  if (hasLatePressure(g)) pack = Math.min(pack, cap - alive);
  const center = cutoff ?? spawnPos(g, pattern, side);
  if (!center) { g.spawnT = 0.35; return; }
  let spawned = 0;
  const last = introduced.get(g);
  const twist = g.campaignSector && !cutoff && (last?.wave !== g.wave || last.seed !== g.runSeed) ? waveVariant(g.wave,g.campaignSector) : null;
  for (let i = 0; i < pack; i++) {
    const spread = cutoff ? 32 : 70;
    let p = cutoff || pattern === "ring" || herdKind ? {x:center.x+rand(-spread,spread), y:center.y+rand(-spread,spread)} : spawnPos(g, pattern, side);
    if (!p) continue;
    p = { x: Math.max(40, Math.min(g.aw - 40, p.x)), y: Math.max(40, Math.min(g.ah - 40, p.y)) };
    if (hasLatePressure(g) && (Math.hypot(p.x-g.px,p.y-g.py)<425 || g.hitObstacle(p.x,p.y,26))) p = center;
    let kind: ZombieKind = cutoff ? (i === 0 && g.wave >= 30 ? "leaper" : "runner") : herdKind ?? pickKind(g);
    // A herd kind is picked once, so re-check each member as living slots fill.
    // Avoid spawning a whole pack of medics/snipers through a single permitted choice.
    if (twist && spawned === 0) kind = twist.kind;
    const capForKind = HEAVY_CAP[kind];
    if (g.campaignSector && capForKind && aliveOfKind(g, kind) >= capForKind(g.wave)) kind = pickKind(g);
    const z = obtain(g.zombies);
    if (!z) break;
    spawned++;
    const wantElite = g.eliteQueue > 0 || (g.wave >= 6 && random(g) < Math.min(0.2, 0.05 + g.wave * 0.004) * (g.mutator === "frenzy" ? 2.4 : 1));
    if (g.eliteQueue > 0) { g.eliteQueue--; if (kind === "swarmer" || kind === "mini") kind = "brute"; }
    placeZombie(g, z, kind, Math.max(40, Math.min(g.aw - 40, p.x)), Math.max(40, Math.min(g.ah - 40, p.y)), g.scale.hpMul, g.scale.speedMul);
    if (twist && spawned === 1 && kind === twist.kind) {
      variants.set(z,{v:twist,cd:3.5,warn:0,x:0,y:0});
      introduced.set(g,{wave:g.wave,seed:g.runSeed});
      z.def = {...z.def, faName:twist.label, colors:{...z.def.colors,eye:twist.tone,cloth:twist.tone}};
      z.spawnT=Math.max(z.spawnT,0.9);
      g.toast(`دشمن ویژه: ${twist.label}`,twist.tone);
      g.audio.variantNotice(twist.id);
    }
    if (cutoff) { z.spawnT = Math.max(z.spawnT, 0.85); z.strafe = 1; }
    if (!variants.has(z) && !cutoff && wantElite && kind !== "swarmer" && kind !== "mini") makeElite(g, z);
    if (g.mutator === "resurge") z.resurge = true;
  }
  g.zombiesLeft -= spawned;
  if (cutoff && spawned) g.toast("⚠ فشار از جناح", "#ffd24d");
  const base = Math.max(0.28, 1.35 - g.wave * 0.04) / g.diff.spawn;
  g.spawnT = base * budget.pace * (horde ? 0.6 : 1) * (0.8 + random(g) * 0.5);
}

export function spawnMinion(g: Game, kind: ZombieKind, x: number, y: number, hpScale = 1): Zombie | null {
  const z = obtain(g.zombies);
  if (!z) return null;
  placeZombie(g, z, kind, Math.max(40, Math.min(g.aw - 40, x)), Math.max(40, Math.min(g.ah - 40, y)), g.scale.hpMul * hpScale, g.scale.speedMul);
  z.spawnT = 0.35;
  return z;
}

export function spawnBoss(g: Game): void {
  const z = obtain(g.zombies);
  if (!z) return;
  const b = g.bossDefinition();
  const tier = g.wave / 5;
  // far side from the player
  const ang = Math.atan2(g.ah / 2 - g.py, g.aw / 2 - g.px) + (g.waveRandom() - 0.5) * 0.6;
  const x = Math.max(120, Math.min(g.aw - 120, g.px + Math.cos(ang) * 620));
  const y = Math.max(120, Math.min(g.ah - 120, g.py + Math.sin(ang) * 620));
  placeZombie(g, z, "boss", x, y, 1, 1);
  z.boss = b;
  z.def = { ...ZOMBIES.boss, radius: b.radius, damage: b.damage, score: b.score, coins: [b.coins, b.coins + 20], colors: b.colors, extra: b.extra, speed: b.speed };
  z.maxHp = z.hp = b.hp * (g.campaignSector ? (1 + (Math.min(tier, 10) - 1) * 0.48 + Math.max(0, tier - 10) * 0.20) : (1 + (tier - 1) * 0.6)) * g.diff.hp;
  z.speed = b.speed;
  z.spawnT = 1.5;
  z.nextT = 2.6;
  initBoss(z);
  g.bossAlive = true; g.bossRef = z;
}

// ================================================================ update

export function updateMutator(g: Game, dt: number): void {
  if (g.mutator === "toxicstorm") {
    g.toxicT -= dt;
    if (g.toxicT <= 0) {
      g.toxicT = 1.1;
      const tx = g.px + rr(g, -380, 380), ty = g.py + rr(g, -300, 300);
      const x = Math.max(60, Math.min(g.aw - 60, tx)), y = Math.max(60, Math.min(g.ah - 60, ty));
      g.fireArcPoison(x, y - 420, x, y, 0);
    }
  }
}

export function updateZombies(g: Game, dt: number): void {
  const px = g.px, py = g.py;
  for (let zi = 0; zi < g.zombies.length; zi++) {
    const z = g.zombies[zi];
    if (!z.alive) continue;
    z.phase += dt * 8;
    z.flash = Math.max(0, z.flash - dt * 6);
    if (z.hitFlag > 0) z.hitFlag -= dt;
    if (z.hitCd > 0) z.hitCd -= dt;
    // statuses
    if (z.slowT > 0) { z.slowT -= dt; if (z.slowT <= 0) z.slowMul = 1; }
    if (z.buffT > 0) z.buffT -= dt;
    if (z.burnT > 0) {
      z.burnT -= dt;
      z.hp -= z.burnDps * dt * (z.boss ? 0.5 : 1);
      if (((g.time * 10) | 0) % 3 === 0) g.spawnParticle(z.x, z.y - 14, "#ff9d2e", 2.2, 40, 0.3, -60);
      if (z.hp <= 0) { g.killZombie(z); continue; }
      if (z.burnT <= 0) z.burnDps = 0;
    }
    if (z.spawnT > 0) { z.spawnT -= dt; z.alpha = 1 - Math.max(0, z.spawnT) / 0.6; continue; }

    // knockback
    z.x += z.kbx * dt; z.y += z.kby * dt;
    const kd = Math.pow(0.002, dt);
    z.kbx *= kd; z.kby *= kd;

    const dx = px - z.x, dy = py - z.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const nx = dx / dist, ny = dy / dist;
    z.facing = Math.atan2(dy, dx);
    if (z.stunT > 0) { z.stunT -= dt; keepInside(g, z); continue; }

    let spd = z.speed * (z.slowT > 0 ? z.slowMul : 1) * (z.buffT > 0 ? 1.35 : 1) * g.zombieTerrainSlow(z.x, z.y);
    if (g.invisT > 0 && !z.boss) spd *= 0.6;

    if (z.boss) {
      updateBoss(g, z, dt, dist, nx, ny);
    } else {
      z.alpha = z.kind === "ghost" ? 0.55 + Math.sin(z.phase * 0.3) * 0.15 : z.alpha < 1 ? Math.min(1, z.alpha + dt * 3) : 1;
      const special=variants.get(z);
      const effective= special?.v.tactic==="cut" && dist>160 && Math.hypot(g.pvx,g.pvy)>65 ?
        Math.atan2(g.py+g.pvy*0.65-z.y,g.px+g.pvx*0.65-z.x):null;
      if(effective!==null)stepPursuit(g,z,effective,spd,dt);
      else runAI(g, z, dt, dist, nx, ny, spd);
      if(special && special.v.tactic!=="cut"){
        special.cd-=dt;
        if(special.warn>0){
          special.warn-=dt;
          if(z.flash>0.6 && special.v.tactic==="jam"){special.warn=0;special.cd=4;}
          else if(special.warn<=0){
            g.addZone(special.x,special.y,65,special.v.tactic==="wake"?11:8,2.1,false,special.v.tone,
              special.v.tactic==="wake"?"fire":"shock");
          }
        }else if(special.cd<=0&&dist<490){
          special.cd=5.8;special.warn=1.15;
          special.x=g.px;special.y=g.py;
          // Neutral visual telegraph; actual gameplay zone is applied only on the next timer.
          g.tele("circle",special.x,special.y,65,1.15,"warning",0,special.v.tone);
        }
      }
    }

    // affix behaviours
    if (z.affix === "toxic") {
      z.trailT -= dt;
      if (z.trailT <= 0) { z.trailT = 0.9; g.addZone(z.x, z.y, 38, 12, 3, false, "#b6ff4d", "poison"); }
    }

    keepInside(g, z);
    if (z.kind !== "ghost") g.collideObstaclesZombie(z);

    // separation (grid)
    const nn = g.near(z.x, z.y, z.def.radius * 2 + 6);
    let checked = 0;
    for (let k = 0; k < nn && checked < 8; k++) {
      const oi = g.nearBuf[k];
      if (oi === zi) continue;
      const o = g.zombies[oi];
      if (!o.alive || o.spawnT > 0) continue;
      checked++;
      const ox = z.x - o.x, oy = z.y - o.y;
      const od = Math.hypot(ox, oy) || 0.001;
      const minD = (z.def.radius * z.def.scale + o.def.radius * o.def.scale) * 0.75;
      if (od < minD) { const push = (minD - od) * 0.5 * (o.boss ? 0.2 : 1); z.x += (ox / od) * push; z.y += (oy / od) * push; }
    }

    // contact damage
    contact(g, z, dist, nx, ny);
  }
}

function keepInside(g: Game, z: Zombie): void {
  z.x = Math.max(24, Math.min(g.aw - 24, z.x));
  z.y = Math.max(24, Math.min(g.ah - 24, z.y));
}

function contact(g: Game, z: Zombie, dist: number, nx: number, ny: number): void {
  if (z.kind === "exploder" || z.kind === "medic" || z.kind === "sniper") return;
  if (z.boss && (z.phaseT > 0 || z.atk === "blink" && z.atkStage === 0)) return;
  const reach = z.def.radius * z.def.scale + 16;
  if (dist < reach && z.hitCd <= 0 && g.invisT <= 0) {
    z.hitCd = z.def.hitCooldown;
    g.hurtPlayer(z.def.damage * z.dmgMul, -nx, -ny, z);
    if (z.kind === "burner") g.burnPlayerT = Math.max(g.burnPlayerT, 3);
    if (z.kind === "shocker") g.stunPlayerT = Math.max(g.stunPlayerT, 0.25);
  }
}

function step(z: Zombie, ang: number, spd: number, dt: number): void {
  z.x += Math.cos(ang) * spd * dt;
  z.y += Math.sin(ang) * spd * dt;
}

/** Steer common pursuers around low-angle wall contacts; no teleport and no per-frame global pathfinding. */
function stepPursuit(g: Game, z: Zombie, angle: number, spd: number, dt: number): void {
  if (!g.campaignSector) { step(z, angle, spd, dt); return; }
  const r = z.def.radius * z.def.scale;
  const stride = Math.max(12, spd * dt * 5);
  const canStep = (a: number) => {
    const x = z.x + Math.cos(a) * stride, y = z.y + Math.sin(a) * stride;
    return x >= 28 && y >= 28 && x <= g.aw - 28 && y <= g.ah - 28 &&
      !g.hitObstacle(x, y, Math.max(4, r + 0.5));
  };
  const old = wallSlide.get(z);
  if (old) {
    old.ttl -= dt;
    while(old.points.length && Math.hypot(z.x-old.points[0][0],z.y-old.points[0][1]) < Math.max(10,spd*dt*2)) old.points.shift();
    if (old.ttl > 0 && old.points.length) {
      const [x,y]=old.points[0];
      const next=Math.atan2(y-z.y,x-z.x);
      if(canStep(next)){step(z,next,spd,dt);return;}
    }
    wallSlide.delete(z);
  }
  if (canStep(angle)) { step(z, angle, spd, dt); return; }
  const fx=z.x+Math.cos(angle)*stride,fy=z.y+Math.sin(angle)*stride;
  const obstacle=g.obstacles.find(o=>Math.hypot(fx-Math.max(o.x,Math.min(fx,o.x+o.w)),fy-Math.max(o.y,Math.min(fy,o.y+o.h)))<r+1);
  if(obstacle) {
    const pad=r+16;
    const l=obstacle.x-pad,t=obstacle.y-pad,h=obstacle.y+obstacle.h+pad,w=obstacle.x+obstacle.w+pad;
    const route:Array<Array<[number,number]>> = [[ [l,t],[l,h] ],[[w,t],[w,h]],[[l,t],[w,t]],[[l,h],[w,h]]];
    let best:Array<[number,number]>|null=null,cost=Infinity;
    for(const pair of route)for(const route of [pair,[...pair].reverse()]){
      const [[x,y],[xx,yy]]=route;
      if(route.some(([x,y])=>x<32||y<32||x>g.aw-32||y>g.ah-32||g.hitObstacle(x,y,r+3)))continue;
      if(!canStep(Math.atan2(y-z.y,x-z.x)))continue;
      const d=Math.hypot(z.x-x,z.y-y)+Math.hypot(x-xx,y-yy)+Math.hypot(xx-g.px,yy-g.py);
      if(d<cost){best=route;cost=d;}
    }
    if(best){
      wallSlide.set(z,{points:[...best],ttl:Math.min(7,Math.max(1.2,cost/spd))});
      step(z,Math.atan2(best[0][1]-z.y,best[0][0]-z.x),spd,dt);return;
    }
  }
  for(const turn of WALK_STEPS){
    const candidate=angle+turn*z.strafe;
    if(canStep(candidate)){step(z,candidate,spd,dt);return;}
  }
  step(z, angle, spd, dt);
}

function runAI(g: Game, z: Zombie, dt: number, dist: number, nx: number, ny: number, spd: number): void {
  const toPlayer = Math.atan2(ny, nx);
  switch (z.kind) {
    case "runner": case "crawler": {
      // curved flanking approach
      const w = dist > 150 ? Math.sin(z.phase * 0.12 + z.aiA) * 0.6 : 0;
      const angle = interceptAngle(g, z.kind, z.strafe, z.x, z.y, dist, z.aiA);
      stepPursuit(g, z, angle ?? toPlayer + w, spd, dt);
      break;
    }
    case "swarmer": case "mini": {
      const w = Math.sin(z.phase * 0.5 + z.aiA) * 0.9;
      step(z, toPlayer + w, spd, dt);
      break;
    }
    case "leaper": {
      z.aiT -= dt;
      if (z.aiState === 0) {
        const angle = interceptAngle(g, z.kind, z.strafe, z.x, z.y, dist, z.aiA);
        step(z, angle ?? toPlayer + Math.sin(z.phase * 0.1) * 0.35, spd, dt);
        if (dist < 300 && dist > 110 && z.aiT <= 0) { z.aiState = 1; z.aiT = 0.55; z.angle = toPlayer; z.tx = g.px; z.ty = g.py; }
      } else if (z.aiState === 1) {
        z.angle = toPlayer; // keeps tracking until the last moment
        z.tx = g.px; z.ty = g.py;
        if (z.aiT <= 0) { z.aiState = 2; z.aiT = 0.36; z.angle = Math.atan2(z.ty - z.y, z.tx - z.x); }
      } else if (z.aiState === 2) {
        step(z, z.angle, 600, dt);
        if (dist < z.def.radius + 24 && z.hitCd <= 0) { z.hitCd = 0.9; g.hurtPlayer(z.def.damage * 1.15, Math.cos(z.angle), Math.sin(z.angle), z); }
        if (z.aiT <= 0) { z.aiState = 3; z.aiT = 0.5; for (let i = 0; i < 6; i++) g.spawnParticle(z.x, z.y, "#9fe9e0", 3, 120, 0.4, 60); }
      } else if (z.aiT <= 0) { z.aiState = 0; z.aiT = 2 + random(g) * 1.6; }
      break;
    }
    case "screamer": {
      // keeps its distance, periodically screams: nearby zombies get a speed buff
      if (dist < 250) step(z, toPlayer + Math.PI, spd, dt);
      else if (dist > 380) step(z, toPlayer, spd, dt);
      else step(z, toPlayer + z.strafe * Math.PI / 2, spd * 0.6, dt);
      z.aiT -= dt;
      if (z.aiState === 0 && z.aiT <= 0) { z.aiState = 1; z.aiT = 0.7; }
      else if (z.aiState === 1 && z.flash > 0.45 && g.campaignSector) {
        z.aiState = 0; z.aiT = 3.8;
        g.addText(z.x, z.y - 35, "جیغ قطع شد", "#7de3ff");
      } else if (z.aiState === 1 && z.aiT <= 0) {
        if (!allowRangedThreat(g)) { z.aiT = 0.25; break; }
        z.aiState = 0; z.aiT = 6.5;
        g.audio.sfx("boss");
        for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; g.spawnParticleV(z.x, z.y - 14, Math.cos(a) * 240, Math.sin(a) * 240, "#ff7ad9", 3, 0.5); }
        for (const o of g.zombies) if (o.alive && Math.hypot(o.x - z.x, o.y - z.y) < 480) o.buffT = Math.max(o.buffT, 5);
        if (dist < 300) g.slowPlayerT = Math.max(g.slowPlayerT, g.campaignSector ? 0.72 : 1.2);
        g.addText(z.x, z.y - 40, "جیغ!", "#ff7ad9");
      }
      break;
    }
    case "stalker": {
      z.aiT -= dt;
      const near = dist < 190;
      const targetAlpha = near || z.flash > 0 ? 0.95 : 0.13;
      z.alpha += (targetAlpha - z.alpha) * Math.min(1, dt * 5);
      if (z.aiState === 0) {
        step(z, toPlayer + z.strafe * (dist > 230 ? 1.05 : 0.5), spd, dt);
        if (z.aiT <= 0 && dist < 380) { z.aiState = 1; z.aiT = 0.65; z.angle = toPlayer; }
      } else {
        step(z, z.angle, spd * 2.6, dt);
        if (z.aiT <= 0) { z.aiState = 0; z.aiT = 2.4 + random(g) * 1.5; z.strafe = -z.strafe; }
      }
      break;
    }
    case "medic": {
      let target: Zombie | null = null, td = 520;
      for (const o of g.zombies) {
        if (!o.alive || o === z || o.kind === "medic" || o.hp >= o.maxHp * 0.92 || o.spawnT > 0) continue;
        const d = Math.hypot(o.x - z.x, o.y - z.y);
        if (d < td) { td = d; target = o; }
      }
      if (target) {
        if (td > 90) step(z, Math.atan2(target.y - z.y, target.x - z.x), spd * 1.2, dt);
        if (td < 160) {
          target.hp = Math.min(target.maxHp, target.hp + target.maxHp * 0.14 * dt);
          if (((g.time * 8) | 0) % 2 === 0) g.spawnParticle(target.x, target.y - 14, "#6ee7a0", 2.4, 30, 0.4, -50);
        }
      } else if (dist > 330) step(z, toPlayer, spd, dt);
      else if (dist < 220) step(z, toPlayer + Math.PI, spd, dt);
      break;
    }
    case "burner": {
      step(z, toPlayer, spd, dt);
      z.trailT -= dt;
      if (z.trailT <= 0) { z.trailT = 0.5; g.addZone(z.x, z.y, 28, 11 + g.wave * 0.2, 2.6, false, "#ff7a3d", "fire"); }
      break;
    }
    case "shocker": {
      if (dist > 270) step(z, toPlayer, spd, dt);
      else if (dist < 170) step(z, toPlayer + Math.PI, spd * 0.7, dt);
      else step(z, toPlayer + z.strafe * Math.PI / 2, spd * 0.5, dt);
      z.aiT -= dt;
      if (z.aiT <= 0 && dist < 520) {
        if (!allowRangedThreat(g)) { z.aiT = 0.25; break; }
        z.aiT = Math.max(2.2, 3.6 - g.wave * 0.04);
        g.tele("circle", g.px, g.py, 52, 0.85, "bolt", 20 + g.wave * 0.2, "#7de3ff");
        if (g.wave >= 18 && (!g.campaignSector || g.perimeterPressure > 3)) {
          const a=Math.atan2(g.pvy,g.pvx)+Math.PI/2*(random(g)<0.5?-1:1);
          g.tele("circle", g.px + Math.cos(a)*110, g.py + Math.sin(a)*110, 46, 1.12, "bolt", 18, "#7de3ff");
        }
      }
      break;
    }
    case "sniper": {
      if (dist < 360) step(z, toPlayer + Math.PI, spd * 1.1, dt);
      else if (dist > 540) step(z, toPlayer, spd, dt);
      else step(z, toPlayer + z.strafe * Math.PI / 2, spd * 0.5, dt);
      z.aiT -= dt;
      if (z.aiState === 0 && z.aiT <= 0 && dist < 640) { z.aiState = 1; z.aiT = 0.6; }
      else if (z.aiState === 1) {
        z.tx = g.px; z.ty = g.py - 10;
        if (z.aiT <= 0) {
          if (!allowRangedThreat(g)) { z.aiT = 0.3; break; }
          z.aiState = 2; z.aiT = 0.75;
          const t = g.tele("line", z.x, z.y - 10, 0, 0.75, "lockshot", 22 + g.wave * 0.3, "#ff4d4d", { x2: z.tx, y2: z.ty, w: 8, tx: z.tx, ty: z.ty });
          if (t) { const a = Math.atan2(z.ty - (z.y - 10), z.tx - z.x); t.x2 = z.x + Math.cos(a) * 1100; t.y2 = z.y - 10 + Math.sin(a) * 1100; t.tx = t.x2; t.ty = t.y2; }
        }
      } else if (z.aiState === 2 && z.aiT <= 0) { z.aiState = 0; z.aiT = Math.max(2.4, 4 - g.wave * 0.05); z.strafe = -z.strafe; }
      break;
    }
    case "spitter": {
      if (dist > 250) step(z, toPlayer, spd, dt);
      else if (dist < 150) step(z, toPlayer + Math.PI, spd * 0.8, dt);
      else step(z, toPlayer + z.strafe * Math.PI / 2, spd * 0.5, dt);
      z.shootCd -= dt;
      if (z.shootCd <= 0 && dist < 420) {
        z.shootCd = Math.max(1.3, 2.6 - g.wave * 0.04);
        g.fireArcPoison(z.x, z.y, g.px + rr(g, -30, 30), g.py + rr(g, -30, 30), 7);
        if (g.wave >= 12 && random(g) < 0.4) g.fireArcPoison(z.x, z.y, g.px + rr(g, -90, 90), g.py + rr(g, -90, 90), 7);
      }
      break;
    }
    case "exploder": {
      if (z.mode === 0) {
        step(z, toPlayer, spd, dt);
        if (dist < 78) { z.mode = 1; z.fuseT = 0.65; g.audio.sfx("fuse"); }
      } else {
        z.fuseT -= dt;
        if (z.fuseT <= 0) {
          z.alive = false;
          for (let i = 0; i < 20; i++) g.spawnParticle(z.x, z.y, i % 2 ? "#ff7a3d" : "#ffd24d", 4, 240, 0.6, 100);
          g.audio.sfx("explode"); g.shake(8);
          if (dist < 110) g.hurtPlayer(z.def.damage * z.dmgMul, -(g.px - z.x), -(g.py - z.y), null);
          for (const o of g.zombies) if (o.alive && o !== z && Math.hypot(o.x - z.x, o.y - z.y) < 100) { o.hp -= 40; o.flash = 1; if (o.hp <= 0) g.killZombie(o); }
        }
      }
      break;
    }
    case "summoner": {
      if (dist < 280) step(z, toPlayer + Math.PI, spd, dt);
      else if (dist > 420) step(z, toPlayer, spd, dt);
      z.shootCd -= dt;
      if (z.shootCd <= 0) {
        z.shootCd = Math.max(3.4, 6.2 - g.wave * 0.05);
        let alive = 0; for (const o of g.zombies) if (o.alive) alive++;
        if (alive < (hasLatePressure(g) ? 75 : 105)) {
          const n = 2 + (g.wave >= 20 && (!g.campaignSector || g.perimeterPressure > 3) ? 1 : 0);
          for (let i = 0; i < n; i++) spawnMinion(g, g.wave >= 15 && i === 0 ? "runner" : "walker", z.x + rr(g, -40, 40), z.y + rr(g, -40, 40), 0.7);
          for (let i = 0; i < 10; i++) g.spawnParticle(z.x, z.y, "#e14dff", 3, 120, 0.5);
        }
      }
      break;
    }
    case "tank": {
      step(z, toPlayer, spd, dt);
      z.aiT -= dt;
      if (z.aiT <= 0 && dist < 260) { z.aiT = 6.5; g.tele("circle", z.x, z.y, 140, 0.8, "slam", 22 + g.wave * 0.25, "#a8b8c8"); }
      break;
    }
    case "brute": {
      const rage = z.hp < z.maxHp * 0.35 ? 1.55 : 1;
      step(z, toPlayer, spd * rage, dt);
      break;
    }
    case "bloater": {
      step(z, toPlayer, spd, dt);
      break;
    }
    default:
      stepPursuit(g, z, toPlayer, spd, dt);
  }
}

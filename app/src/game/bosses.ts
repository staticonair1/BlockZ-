/**
 * bosses.ts — phased boss AI. Each boss has 3 phases (100-60 / 60-30 / 30-0 % hp) with a growing
 * attack pool. Attacks run as: windup (telegraph) -> exec -> recover, then a short cooldown.
 */
import type { Game } from "./game";
import type { Zombie } from "./types";
import type { BossAttack } from "./data";
import { spawnMinion } from "./enemies";
import { circuitAttacks, circuitVentBusy, forgetBossCircuit, isFinalCircuitBoss, prepareCircuitWall, tickBossCircuit, wallGeometry } from "./bossCircuit";
import { resetPeriodicBoss, tickPeriodicBoss } from "./periodicBoss";
import { clearBossLane, planBossRoute } from "./bossRoute";

const TIMING: Record<BossAttack, { wind: number; exec: number; rec: number }> = {
  burst: { wind: 0.6, exec: 0.35, rec: 0.7 }, spiral: { wind: 0.5, exec: 2.6, rec: 0.8 }, volley: { wind: 0.5, exec: 0.9, rec: 0.6 },
  charge: { wind: 0.95, exec: 0.75, rec: 1.5 }, slam: { wind: 0.9, exec: 0.1, rec: 0.9 }, leapslam: { wind: 0.6, exec: 0.55, rec: 1.0 },
  beam: { wind: 1.1, exec: 0.8, rec: 0.9 }, sweep: { wind: 1.0, exec: 2.2, rec: 0.9 }, venom: { wind: 0.6, exec: 0.5, rec: 0.8 },
  summon: { wind: 0.8, exec: 0.1, rec: 0.8 }, shield: { wind: 0.6, exec: 5.2, rec: 2.6 }, blink: { wind: 0.6, exec: 0.1, rec: 0.6 },
  meteor: { wind: 0.5, exec: 1.7, rec: 0.8 }, mines: { wind: 0.6, exec: 0.1, rec: 0.8 }, wall: { wind: 0.7, exec: 1.0, rec: 1.0 },
  vortex: { wind: 0.8, exec: 2.2, rec: 0.9 }, spikes: { wind: 0.8, exec: 0.1, rec: 1.0 }, fireTrail: { wind: 0.5, exec: 2.2, rec: 0.8 },
};

const rr = (g: Game, min: number, max: number) => min + g.waveRandom() * (max-min);

const RANGED = new Set(["titan", "phantom", "venom", "necro", "warden", "hive", "circuit-ghost", "circuit-core"]);
const routes = new WeakMap<Zombie,{ x:number; y:number; expires:number; points:{x:number;y:number}[] }>();

export function initBoss(z: Zombie): void {
  forgetBossCircuit(z);
  resetPeriodicBoss(z);
  routes.delete(z);
  z.bphase = 1; z.atk = null; z.atkStage = 0; z.atkT = 0; z.nextT = 2.6; z.phaseT = 0; z.lastAtk = null; z.auxT = 0; z.atkN = 0; z.alpha = 1;
}

function enterPhase(g: Game, z: Zombie, ph: number): void {
  z.bphase = ph;
  z.phaseT = 1.4;
  z.atk = null; z.shieldUp = false; z.nextT = 1.6;
  g.shake(11); g.audio.sfx("boss_phase"); g.vibrate(120);
  g.warnText = ph === 2 ? "فاز ۲ — خشمگین‌تر!" : "فاز ۳ — جنون!"; g.warnT = 2.4;
  for (const b of g.ebullets) b.alive = false;
  for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2; g.spawnParticleV(z.x, z.y - 20, Math.cos(a) * 320, Math.sin(a) * 320, z.boss!.colors.glow, 4, 0.7); }
  for (const o of g.zombies) if (o.alive && o !== z) {
    const dx = o.x - z.x, dy = o.y - z.y, d = Math.hypot(dx, dy) || 1;
    if (d < 260) { o.kbx += dx / d * 500; o.kby += dy / d * 500; }
  }
  const dx = g.px - z.x, dy = g.py - z.y, d = Math.hypot(dx, dy) || 1;
  if (d < 300) { g.pvx += dx / d * 500; g.pvy += dy / d * 500; g.dashT = Math.max(g.dashT, 0.2); }
  if (ph === 3) z.speed *= 1.2;
  const n = ph === 2 ? 3 : 5;
  for (let i = 0; i < n; i++) spawnMinion(g, z.boss!.minion, z.x + rr(g, -100, 100), z.y + rr(g, -100, 100), 0.8);
}

export function updateBoss(g: Game, z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
  const b = z.boss!;
  const frac = z.hp / z.maxHp;
  const ph = frac > 0.6 ? 1 : frac > 0.3 ? 2 : 3;
  if (ph > z.bphase) enterPhase(g, z, ph);
  z.alpha = 1;
  tickBossCircuit(g,z,dt);
  if (tickPeriodicBoss(g,z,dt)) return;
  if (z.phaseT > 0) { z.phaseT -= dt; return; }
  const toP = Math.atan2(ny, nx);
  const speedMul = (ph === 3 ? 1.25 : ph === 2 ? 1.1 : 1) * g.diff.spawn * 0.9 + 0.1;

  if (z.atk) {
    runAttack(g, z, dt, dist, toP);
    return;
  }
  // idle movement
  const pref = RANGED.has(b.id) ? 340 : 190;
  const spd = z.speed * speedMul;
  if (dist > pref + 50 && isFinalCircuitBoss(z)) {
    const radius = b.radius * 1.12;
    const target = { x:g.px, y:g.py };
    let route = routes.get(z);
    if (!route || (g.time >= route.expires && Math.hypot(route.x-target.x,route.y-target.y)>110) ||
        (g.time >= route.expires && !route.points.length)) {
      route = {...target,expires:g.time+0.65,points:planBossRoute(z,target,g.obstacles,radius,g.aw,g.ah)};
      routes.set(z,route);
    }
    while(route.points.length && Math.hypot(z.x-route.points[0].x,z.y-route.points[0].y)<8)route.points.shift();
    const p = route.points[0];
    if(p) {
      const d=Math.hypot(p.x-z.x,p.y-z.y), k=Math.min(spd*dt,d)/Math.max(1,d);
      const next = {x:z.x+(p.x-z.x)*k,y:z.y+(p.y-z.y)*k};
      if (clearBossLane(z,next,g.obstacles,b.radius*0.88)) {z.x=next.x;z.y=next.y;}
      else if(g.time>=route.expires) route.points=[];
    }
  }
  else if (dist > pref + 50) {
    // When the direct lane intersects a wall, try an open tangent before pushing into it.
    const look = Math.max(64, b.radius * 1.65);
    const blocked = (a: number) => {
      const x = z.x + Math.cos(a) * look, y = z.y + Math.sin(a) * look;
      return x < 36 || y < 36 || x > g.aw - 36 || y > g.ah - 36 ||
        g.obstacles.some(o => x >= o.x - b.radius && x <= o.x + o.w + b.radius &&
          y >= o.y - b.radius && y <= o.y + o.h + b.radius);
    };
    let a = toP;
    if (blocked(a)) a = [a + z.strafe * 0.95, a - z.strafe * 0.95, a + z.strafe * 1.7, a - z.strafe * 1.7]
      .find(candidate => !blocked(candidate)) ?? a;
    z.x += Math.cos(a) * spd * dt; z.y += Math.sin(a) * spd * dt;
  }
  else if (dist < pref - 70) { z.x -= nx * spd * 0.7 * dt; z.y -= ny * spd * 0.7 * dt; }
  else { z.x += Math.cos(toP + z.strafe * 1.5708) * spd * 0.5 * dt; z.y += Math.sin(toP + z.strafe * 1.5708) * spd * 0.5 * dt; }
  z.nextT -= dt;
  if (z.nextT <= 0 && !circuitVentBusy(z)) pickAttack(g, z, toP);
}

function pickAttack(g: Game, z: Zombie, toP: number): void {
  const pool = circuitAttacks(z, z.boss!.attacks[z.bphase - 1]);
  let a = pool[(g.waveRandom() * pool.length) | 0];
  if (pool.length > 1 && a === z.lastAtk) a = pool[(g.waveRandom() * pool.length) | 0];
  if (pool.length > 1 && a === z.lastAtk) a = pool[(pool.indexOf(a) + 1) % pool.length];
  if (a === "summon") {
    let alive = 0; for (const o of g.zombies) if (o.alive) alive++;
    if (alive > 55) a = pool.find((p) => p !== "summon") ?? "burst";
  }
  startAttack(g, z, a, toP);
}

function startAttack(g: Game, z: Zombie, a: BossAttack, toP: number): void {
  z.atk = a; z.lastAtk = a; z.atkStage = 0; z.atkN = 0; z.auxT = 0;
  const t = TIMING[a];
  z.atkDur = t.wind; z.atkT = t.wind;
  z.angle = toP;
  const b = z.boss!;
  const dmg = b.damage;
  const ph = z.bphase;
  switch (a) {
    case "slam": g.tele("circle", z.x, z.y, 150 + ph * 18, t.wind, "slam", dmg * 0.9, b.colors.glow, { ref: ph >= 2 ? 1 : 0 }); break;
    case "leapslam":
      z.tx = g.px; z.ty = g.py; z.vx = z.x; z.vy = z.y;
      g.tele("circle", z.tx, z.ty, 140, t.wind + t.exec, "slam", dmg, b.colors.glow, { ref: 1 }); break;
    case "spikes": {
      const n = 9 + ph;
      for (let i = 1; i <= n; i++) {
        const d = 80 * i;
        g.tele("circle", z.x + Math.cos(toP) * d, z.y + Math.sin(toP) * d, 46, t.wind + i * 0.1, "spike", dmg * 0.7, b.colors.glow);
      }
      break;
    }
    case "blink": {
      const ang = g.waveRandom() * Math.PI * 2;
      z.tx = Math.max(100, Math.min(g.aw - 100, g.px + Math.cos(ang) * 230));
      z.ty = Math.max(100, Math.min(g.ah - 100, g.py + Math.sin(ang) * 230));
      break;
    }
    case "wall": prepareCircuitWall(g,z,toP); break;
    case "charge": z.atkN = 0; break;
    default: break;
  }
  if (a === "volley" || a === "burst") g.audio.sfx("fuse");
}

function runAttack(g: Game, z: Zombie, dt: number, dist: number, toP: number): void {
  const a = z.atk!;
  const b = z.boss!;
  const ph = z.bphase;
  const T = TIMING[a];
  z.atkT -= dt;

  if (z.atkStage === 0) {
    // ---- windup: aim tracking for lines
    if (a === "beam" || a === "sweep" || a === "charge" || a === "volley") {
      if (z.atkT > 0.35) {
        const da = toP - z.angle;
        const wrap = Math.atan2(Math.sin(da), Math.cos(da));
        z.angle += Math.max(-4 * dt, Math.min(4 * dt, wrap));
      }
    }
    if (z.atkT <= 0) {
      z.atkStage = 1; z.atkT = T.exec; z.atkDur = T.exec; z.auxT = 0;
      onExec(g, z, a, toP);
    }
    return;
  }

  if (z.atkStage === 1) {
    tickExec(g, z, a, dt, dist, toP);
    if (z.atkT <= 0) {
      z.atkStage = 2; z.atkT = T.rec; z.atkDur = T.rec;
      if (a === "shield" && z.shieldUp) { z.shieldUp = false; g.addText(z.x, z.y - 60, "سپر شکست!", "#7de3ff", 20); g.audio.sfx("empty"); }
    }
    return;
  }

  // ---- recover
  if (a === "charge" && z.atkN === 0 && ph >= 3 && z.atkT > T.rec - 0.05) { /* fallthrough: decide chain below */ }
  if (z.atkT <= 0) {
    const chain = a === "charge" && ph >= 3 && z.atkN === 0 && g.waveRandom() < 0.6;
    z.atk = null;
    z.nextT = (ph === 1 ? 1.5 : ph === 2 ? 1.1 : 0.75) * rr(g, 0.8, 1.2) / (0.6 + g.diff.spawn * 0.4);
    if (chain) { startAttack(g, z, "charge", Math.atan2(g.py - z.y, g.px - z.x)); z.atkN = 1; z.atkT = 0.5; }
  }
}

function ring(g: Game, z: Zombie, n: number, speed: number, dmg: number, off: number, color: string): void {
  for (let i = 0; i < n; i++) {
    const a = off + (i / n) * Math.PI * 2;
    g.fireEBullet(z.x, z.y - 12, Math.cos(a) * speed, Math.sin(a) * speed, dmg, 3.2, { color, r: 6 });
  }
}

function onExec(g: Game, z: Zombie, a: BossAttack, toP: number): void {
  const b = z.boss!;
  const ph = z.bphase;
  const dmg = b.damage;
  const col = b.colors.glow;
  switch (a) {
    case "burst": {
      ring(g, z, 12 + ph * 4, 220 + ph * 20, dmg * 0.5, g.waveRandom() * 6.28, col);
      if (ph >= 2) ring(g, z, 12 + ph * 4, 160, dmg * 0.5, g.waveRandom() * 6.28, col);
      g.audio.sfx("shoot_plasma"); g.shake(4); break;
    }
    case "spiral": z.angle = g.waveRandom() * 6.28; break;
    case "volley": fan(g, z, 4 + ph * 2, 0.2 + ph * 0.04, 330, dmg * 0.55, col, z.angle, ph >= 3 ? 1.1 : 0); break;
    case "charge": z.vx = Math.cos(z.angle) * 760; z.vy = Math.sin(z.angle) * 760; z.hitFlag = 0; g.audio.sfx("dash"); break;
    case "leapslam": z.vx = z.x; z.vy = z.y; g.audio.sfx("dash"); break;
    case "beam": g.audio.sfx("beam"); break;
    case "sweep": z.auxT = g.waveRandom() < 0.5 ? -1 : 1; g.audio.sfx("beam"); break;
    case "venom": {
      const n = 1 + ph * 2;
      for (let i = 0; i < n; i++) g.fireArcPoison(z.x, z.y, g.px + (i ? rr(g, -170, 170) : 0), g.py + (i ? rr(g, -170, 170) : 0), 10);
      break;
    }
    case "summon": {
      const n = ph === 1 ? 3 : ph === 2 ? 4 : 6;
      for (let i = 0; i < n; i++) spawnMinion(g, b.minion, z.x + rr(g, -120, 120), z.y + rr(g, -120, 120), 0.8);
      for (let i = 0; i < 14; i++) g.spawnParticle(z.x, z.y, col, 3, 160, 0.6);
      g.addText(z.x, z.y - 50, "احضار!", col); break;
    }
    case "shield": {
      // The City shield stays directional even during this pattern. Its power
      // comes only from the actual relays, not the generic invulnerability flag.
      z.shieldUp = b.id !== "circuit-ghost"; z.auxT = 1.2;
      if (z.shieldUp) g.addText(z.x, z.y - 60, "سپر فعال!", "#7de3ff", 20);
      break;
    }
    case "blink": {
      for (let i = 0; i < 16; i++) g.spawnParticle(z.x, z.y - 14, col, 3, 200, 0.5);
      z.x = z.tx; z.y = z.ty;
      for (let i = 0; i < 16; i++) g.spawnParticle(z.x, z.y - 14, col, 3, 200, 0.5);
      fan(g, z, 5 + ph * 2, 0.25, 360, dmg * 0.5, col, Math.atan2(g.py - z.y, g.px - z.x), 0);
      g.audio.sfx("dash"); break;
    }
    case "meteor": z.atkN = 0; z.auxT = 0; break;
    case "mines": {
      const n = 3 + ph * 2;
      for (let i = 0; i < n; i++) {
        const a2 = g.waveRandom() * 6.28, d = rr(g, 90, 280);
        g.placeMine(Math.max(60, Math.min(g.aw - 60, g.px + Math.cos(a2) * d)), Math.max(60, Math.min(g.ah - 60, g.py + Math.sin(a2) * d)), 95, dmg * 0.9, false, b.id === "venom");
      }
      break;
    }
    case "wall": wall(g, z); z.auxT = 0.9; break;
    case "vortex": g.addZone(z.x, z.y, 330, dmg * 1.3, 2.2, false, col, "vortex"); g.audio.sfx("beam"); break;
    case "fireTrail": z.angle = toP; z.auxT = 0; break;
    default: break;
  }
}

function fan(g: Game, z: Zombie, n: number, spread: number, speed: number, dmg: number, color: string, ang: number, homing: number): void {
  for (let i = 0; i < n; i++) {
    const a = ang + (i - (n - 1) / 2) * spread;
    g.fireEBullet(z.x + Math.cos(a) * 30, z.y - 12 + Math.sin(a) * 30, Math.cos(a) * speed, Math.sin(a) * speed, dmg, 3, { color, r: 5.5, homing });
  }
  g.audio.sfx("shoot_smg");
}

function wall(g: Game, z: Zombie): void {
  const b = z.boss!;
  const fixed = wallGeometry(z);
  const a0 = fixed?.angle ?? Math.atan2(g.py - z.y, g.px - z.x);
  const px = -Math.sin(a0), py = Math.cos(a0);
  const gap = fixed?.gap ?? rr(g, -380, 380);
  for (let s = -560; s <= 560; s += 42) {
    if (Math.abs(s - gap) < (fixed?.half ?? 78)) continue;
    const x = z.x + px * s, y = z.y + py * s;
    g.fireEBullet(x, y, Math.cos(a0) * 235, Math.sin(a0) * 235, b.damage * 0.5, 4.5, { color: b.colors.glow, r: 6 });
  }
  g.audio.sfx("shoot_plasma");
}

function beamHit(g: Game, z: Zombie, ang: number, dmg: number): void {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const ox = z.x, oy = z.y - 14, len = 1300;
  g.addBeam(ox, oy, ox + dx * len, oy + dy * len, z.boss!.colors.glow, 14, 0.07);
  const rx = g.px - ox, ry = (g.py - 12) - oy;
  const proj = rx * dx + ry * dy;
  if (proj > 0 && proj < len && Math.abs(rx * dy - ry * dx) < 26 && z.hitFlag <= 0) {
    z.hitFlag = 0.3;
    g.hurtPlayer(dmg, dx, dy, null);
  }
}

function tickExec(g: Game, z: Zombie, a: BossAttack, dt: number, dist: number, toP: number): void {
  const b = z.boss!;
  const ph = z.bphase;
  const dmg = b.damage;
  const col = b.colors.glow;
  const prog = 1 - z.atkT / Math.max(0.001, z.atkDur);
  switch (a) {
    case "spiral": {
      z.auxT -= dt;
      if (z.auxT <= 0) {
        z.auxT = 0.075;
        z.angle += 0.42;
        const arms = ph >= 3 ? 3 : 2;
        for (let k = 0; k < arms; k++) {
          const ang = z.angle + (k / arms) * Math.PI * 2;
          g.fireEBullet(z.x, z.y - 12, Math.cos(ang) * 205, Math.sin(ang) * 205, dmg * 0.4, 3.4, { color: col, r: 5 });
        }
        if (((g.time * 12) | 0) % 3 === 0) g.audio.sfx("shoot_smg");
      }
      break;
    }
    case "volley": {
      z.auxT += dt;
      if (z.auxT > 0.45 && ph >= 2 && z.atkN === 0) { z.atkN = 1; fan(g, z, 3 + ph * 2, 0.26, 360, dmg * 0.5, col, Math.atan2(g.py - z.y, g.px - z.x), ph >= 3 ? 1.4 : 0); }
      break;
    }
    case "charge": {
      const sp = 1;
      const nx2 = z.x + z.vx * dt * sp, ny2 = z.y + z.vy * dt * sp;
      if (g.hitObstacle(nx2, ny2, 24) || nx2 < 40 || nx2 > g.aw - 40 || ny2 < 40 || ny2 > g.ah - 40) {
        z.atkT = 0; g.shake(10); g.audio.sfx("explode");
        for (let i = 0; i < 12; i++) g.spawnParticle(z.x, z.y, "#a8b8c8", 4, 220, 0.5, 200);
        g.tele("circle", z.x, z.y, 110, isFinalCircuitBoss(z) ? 0.55 : 0.05, "slam", dmg * 0.6, col);
      } else { z.x = nx2; z.y = ny2; }
      if (((g.time * 30) | 0) % 2 === 0) g.spawnParticle(z.x, z.y, col, 3, 60, 0.3);
      if (dist < z.def.radius + 24 && z.hitFlag <= 0) { z.hitFlag = 1; g.hurtPlayer(dmg * 1.3, Math.cos(z.angle), Math.sin(z.angle), z); }
      break;
    }
    case "leapslam": {
      const f = prog;
      z.x = z.vx + (z.tx - z.vx) * f; z.y = z.vy + (z.ty - z.vy) * f;
      break;
    }
    case "beam": beamHit(g, z, z.angle, dmg * 1.05); break;
    case "sweep": {
      const arc = ph >= 3 ? 3.4 : 2.2;
      const ang = z.angle + z.auxT * (prog - 0.5) * arc;
      beamHit(g, z, ang, dmg * 0.9);
      if (ph >= 3) beamHit(g, z, ang + Math.PI, dmg * 0.9);
      break;
    }
    case "meteor": {
      z.auxT -= dt;
      const total = 4 + ph * 3;
      if (z.auxT <= 0 && z.atkN < total) {
        z.auxT = z.atkDur / total;
        const first = z.atkN < 2;
        g.tele("circle", first ? g.px : g.px + rr(g, -220, 220), first ? g.py : g.py + rr(g, -180, 180), 72, 1.0, "meteor", dmg * 0.9, col);
        z.atkN++;
      }
      break;
    }
    case "wall": {
      z.auxT -= dt;
      if (z.auxT <= 0 && ph >= 3 && z.atkN === 0 && !isFinalCircuitBoss(z)) { z.atkN = 1; wall(g, z); }
      break;
    }
    case "shield": {
      z.auxT -= dt;
      if (z.auxT <= 0) {
        z.auxT = ph === 1 ? 2.4 : 1.8;
        let alive = 0; for (const o of g.zombies) if (o.alive) alive++;
        if (alive < 60) spawnMinion(g, b.minion, z.x + rr(g, -110, 110), z.y + rr(g, -110, 110), 0.8);
        if (ph >= 2) fan(g, z, 5, 0.3, 300, dmg * 0.45, col, Math.atan2(g.py - z.y, g.px - z.x), 0);
      }
      break;
    }
    case "fireTrail": {
      const da = Math.atan2(Math.sin(toP - z.angle), Math.cos(toP - z.angle));
      z.angle += Math.max(-2.2 * dt, Math.min(2.2 * dt, da));
      const nx2 = z.x + Math.cos(z.angle) * z.speed * 2.6 * dt, ny2 = z.y + Math.sin(z.angle) * z.speed * 2.6 * dt;
      if (!g.hitObstacle(nx2, ny2, 24) && nx2 > 40 && nx2 < g.aw - 40 && ny2 > 40 && ny2 < g.ah - 40) { z.x = nx2; z.y = ny2; }
      z.auxT -= dt;
      if (z.auxT <= 0) { z.auxT = 0.16; g.addZone(z.x, z.y, 36, 14 + g.wave * 0.3, 3.2, false, "#ff7a3d", "fire"); }
      if (dist < z.def.radius + 22 && z.hitFlag <= 0) { z.hitFlag = 0.9; g.hurtPlayer(dmg * 0.8, Math.cos(z.angle), Math.sin(z.angle), z); }
      break;
    }
    default: break;
  }
}

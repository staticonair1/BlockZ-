/**
 * game.ts — BlockZ II core: run state, entities, systems (waves, stages, maps,
 * combat, bosses, pickups, upgrades, perks, talents, profiles), persistence.
 * Rendering lives in render.ts.
 */

import {
  CHARACTERS, WEAPONS, ZOMBIES, UPGRADES, PERKS, TALENTS, BOSSES,
  type CharacterDef, type WeaponDef, type ZombieDef, type ZombieKind, type UpgradeDef,
  type BossDef, type MapDef, type PerkDef, type TalentDef,
  waveScale, waveComposition, isBossWave, waveSize, upgradeCost, bossForWave,
  stageForWave, mapForStage, xpNeed,
} from "./data";
import { Profiles, type ProfileSave } from "./profiles";
import type { Input2D } from "./input2d";
import type { AudioSystem } from "./audio";

export type UiState =
  | "profile" | "profileNew" | "title" | "select" | "arsenal" | "talents"
  | "perk" | "playing" | "shop" | "paused" | "gameover";

const ARENA_W = 2600;
const ARENA_H = 1800;
const MAGNET_BASE = 95;

// ---------------------------------------------------------------- entities

interface Zombie {
  alive: boolean;
  x: number; y: number;
  kind: ZombieKind;
  def: ZombieDef;
  boss: BossDef | null;
  elite: boolean;
  hp: number; maxHp: number;
  speed: number;
  hitCd: number;
  shootCd: number;    // spit / summon timer
  flash: number;
  phase: number;
  spawnT: number;
  kbx: number; kby: number;
  // behaviors
  mode: number;       // boss state machine step / exploder armed
  bs: number;         // boss sub-timer
  angle: number;      // locked aim (charge/beam)
  shieldUp: boolean;  // necro
  fuseT: number;      // exploder fuse
  vortex: number;     // spawn anim
}

interface Bullet {
  alive: boolean;
  x: number; y: number;
  vx: number; vy: number;
  dmg: number;
  pierce: number;
  aoe: number;
  kb: number;
  color: string; tracer: string;
  life: number;
  lob: boolean;
}

interface EBullet {
  alive: boolean;
  x: number; y: number;
  vx: number; vy: number;
  dmg: number;
  life: number;
  arc: boolean;        // lobbed poison: travels start→target over dur
  sx: number; sy: number; tx: number; ty: number; dur: number; t: number;
  poison: boolean;
}

interface Particle {
  alive: boolean;
  x: number; y: number;
  vx: number; vy: number;
  life: number; maxLife: number;
  size: number;
  color: string;
  grav: number;
}

type PickupKind =
  | "coin" | "gem" | "medkit" | "crate" | "xp"
  | "nuke" | "vacuum" | "doubler" | "p_dmg" | "p_rate" | "p_shield" | "p_speed";

interface Pickup {
  alive: boolean;
  x: number; y: number;
  kind: PickupKind;
  value: number;
  phase: number;
}

interface FloatText {
  alive: boolean;
  x: number; y: number;
  txt: string;
  color: string;
  life: number;
}

/** Damage-over-time area (poison pools, fire patches). */
interface Zone {
  alive: boolean;
  x: number; y: number;
  r: number;
  dps: number;
  life: number; maxLife: number;
  friendly: boolean;
  color: string;
}

/** One-shot line visual (laser beam, tesla arcs, boss telegraph). */
interface BeamFx {
  alive: boolean;
  x1: number; y1: number; x2: number; y2: number;
  life: number; maxLife: number;
  color: string;
  width: number;
}

function makePool<T extends { alive: boolean }>(n: number, factory: () => T): T[] {
  const arr: T[] = [];
  for (let i = 0; i < n; i++) arr.push(factory());
  return arr;
}

function obtain<T extends { alive: boolean }>(pool: T[]): T | null {
  for (const it of pool) if (!it.alive) { it.alive = true; return it; }
  return null;
}

// ---------------------------------------------------------------- weapon slot

interface WeaponSlot {
  def: WeaponDef;
  ammo: number;
  fireT: number;
  reloadT: number;
  temp: boolean;
}

// ---------------------------------------------------------------- game

export class Game {
  profiles = new Profiles();

  // meta-progression (persisted per profile)
  wallet = { coins: 0, gems: 0 };
  unlocked = new Set<string>(["pistol"]);
  selectedChar = "ranger";
  selectedWeapon = "pistol";
  highScore = 0;
  totalKills = 0;
  bestWave = 0;
  level = 1;
  xp = 0;
  talentPoints = 0;
  talents: Record<string, number> = {};
  profileName = "";
  profileColor = "#35e0b0";

  // flow
  state: UiState = "profile";
  prevState: UiState = "title";
  time = 0;

  // profile-new screen
  newName = "قهرمان";

  // run
  char: CharacterDef = CHARACTERS[0];
  px = ARENA_W / 2; py = ARENA_H / 2;
  pvx = 0; pvy = 0;
  aim = -Math.PI / 2;
  hp = 100; maxHp = 100;
  walkPhase = 0;
  moving = false;
  hurt = 0;
  iframes = 0;
  dashT = 0; dashCd = 0;
  shieldT = 0;
  powerDmgT = 0; powerRateT = 0; powerSpeedT = 0;
  vacuumT = 0; doublerT = 0;
  nukeFlash = 0;
  coinsAtRunStart = 0;
  regenAcc = 0;
  charRegenT = 0;

  primary: WeaponSlot | null = null;
  secondary: WeaponSlot | null = null;
  usingSecondary = false;
  upgrades: Record<string, number> = {};
  perks = new Set<string>();
  perkChoices: PerkDef[] = [];

  stage = 1;
  map: MapDef = mapForStage(1);
  obstacles = this.map.obstacles;
  stageBannerT = 0;

  wave = 0;
  kills = 0;
  score = 0;
  zombiesLeft = 0;
  spawnT = 0;
  bossAlive = false;
  bossRef: Zombie | null = null;
  waveBannerT = 0;

  zombies: Zombie[] = makePool(120, () => ({
    alive: false, x: 0, y: 0, kind: "walker", def: ZOMBIES.walker, boss: null, elite: false,
    hp: 0, maxHp: 0, speed: 0, hitCd: 0, shootCd: 0, flash: 0, phase: 0, spawnT: 0,
    kbx: 0, kby: 0, mode: 0, bs: 0, angle: 0, shieldUp: false, fuseT: 0, vortex: 0,
  }));
  bullets: Bullet[] = makePool(240, () => ({
    alive: false, x: 0, y: 0, vx: 0, vy: 0, dmg: 0, pierce: 0, aoe: 0, kb: 0,
    color: "#fff", tracer: "#fff", life: 0, lob: false,
  }));
  ebullets: EBullet[] = makePool(140, () => ({
    alive: false, x: 0, y: 0, vx: 0, vy: 0, dmg: 0, life: 0,
    arc: false, sx: 0, sy: 0, tx: 0, ty: 0, dur: 0, t: 0, poison: false,
  }));
  particles: Particle[] = makePool(420, () => ({
    alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 0, color: "#fff", grav: 0,
  }));
  pickups: Pickup[] = makePool(170, () => ({ alive: false, x: 0, y: 0, kind: "coin", value: 1, phase: 0 }));
  texts: FloatText[] = makePool(60, () => ({ alive: false, x: 0, y: 0, txt: "", color: "#fff", life: 0 }));
  zones: Zone[] = makePool(28, () => ({ alive: false, x: 0, y: 0, r: 60, dps: 20, life: 0, maxLife: 1, friendly: false, color: "#b6ff4d" }));
  beams: BeamFx[] = makePool(24, () => ({ alive: false, x1: 0, y1: 0, x2: 0, y2: 0, life: 0, maxLife: 0.2, color: "#fff", width: 4 }));

  camX = 0; camY = 0;
  shakeT = 0; shakeMag = 0;
  bgBlocks: Array<{ x: number; y: number; s: number; c: string; k: number }> = [];

  // per-frame UI button registry (render.ts fills, input reads)
  buttons: Array<{ x: number; y: number; w: number; h: number; onTap: () => void }> = [];

  constructor(public input: Input2D, public audio: AudioSystem) {
    if (this.profiles.current) {
      this.loadProfile();
      this.state = "title";
    }
    // decorative voxel blocks on the arena floor (deterministic)
    let seed = 1234567;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 200; i++) {
      this.bgBlocks.push({
        x: rnd() * ARENA_W, y: rnd() * ARENA_H,
        s: 8 + rnd() * 24,
        c: "#1a2434",
        k: rnd() < 0.18 ? 1 : 0, // 1 = tall deco (tree/rock/column)
      });
    }
    this.applyMapDecor();
  }

  // ------------------------------------------------------------ profiles / persistence

  loadProfile(): void {
    const p = this.profiles.current;
    if (!p) return;
    const d = this.profiles.readSave(p.id);
    this.wallet.coins = d.coins;
    this.wallet.gems = d.gems;
    this.unlocked = new Set(d.unlocked);
    this.selectedChar = d.selectedChar;
    this.selectedWeapon = d.selectedWeapon;
    this.highScore = d.highScore;
    this.totalKills = d.totalKills;
    this.bestWave = d.bestWave;
    this.level = d.level;
    this.xp = d.xp;
    this.talentPoints = d.talentPoints;
    this.talents = { ...d.talents };
    this.profileName = p.name;
    this.profileColor = p.color;
  }

  save(): void {
    const p = this.profiles.current;
    if (!p) return;
    const d: ProfileSave = {
      coins: this.wallet.coins,
      gems: this.wallet.gems,
      unlocked: [...this.unlocked],
      selectedChar: this.selectedChar,
      selectedWeapon: this.selectedWeapon,
      highScore: this.highScore,
      totalKills: this.totalKills,
      bestWave: this.bestWave,
      level: this.level,
      xp: this.xp,
      talentPoints: this.talentPoints,
      talents: { ...this.talents },
      runs: 0,
    };
    this.profiles.writeSave(p.id, d);
  }

  switchProfile(id: string): void {
    this.profiles.switchTo(id);
    this.loadProfile();
    this.save();
    this.state = "title";
    this.audio.sfx("ui");
  }

  createProfile(): void {
    const p = this.profiles.create(this.newName);
    this.newName = "قهرمان";
    this.loadProfile();
    this.state = "title";
    this.audio.sfx("upgrade");
  }

  // ------------------------------------------------------------ talents (meta)

  talentLevel(id: string): number {
    return this.talents[id] ?? 0;
  }

  buyTalent(def: TalentDef): boolean {
    const lvl = this.talentLevel(def.id);
    if (lvl >= def.max || this.talentPoints < 1) return false;
    this.talentPoints--;
    this.talents[def.id] = lvl + 1;
    this.audio.sfx("talent");
    this.save();
    return true;
  }

  // ------------------------------------------------------------ derived stats

  dmgMul(): number {
    return (1 + 0.15 * (this.upgrades["dmg"] ?? 0) + 0.04 * this.talentLevel("t_dmg")) *
      (this.powerDmgT > 0 ? 1.5 : 1);
  }
  rateMul(): number {
    return (1 + 0.12 * (this.upgrades["rate"] ?? 0) + 0.03 * this.talentLevel("t_rate")) *
      (this.powerRateT > 0 ? 1.5 : 1);
  }
  speedMul(): number {
    return (1 + 0.08 * (this.upgrades["speed"] ?? 0)) * (this.powerSpeedT > 0 ? 1.4 : 1) *
      (this.perks.has("feet") ? 1.1 : 1);
  }
  magnetR(): number {
    return MAGNET_BASE * (1 + 0.4 * (this.upgrades["magnet"] ?? 0)) *
      (this.perks.has("greed") ? 1.6 : 1);
  }
  extraProjectiles(): number {
    return this.upgrades["multi"] ?? 0;
  }
  extraPierce(): number {
    return this.upgrades["pierce"] ?? 0;
  }
  critChance(): number {
    return Math.min(0.6, 0.07 * (this.upgrades["crit"] ?? 0) + 0.02 * this.talentLevel("t_crit") +
      (this.char.passive === "crit" ? 0.1 : 0));
  }
  armor(): number {
    return Math.min(0.5, 0.02 * this.talentLevel("t_armor") +
      (this.char.passive === "armor" ? 0.1 : 0) + (this.perks.has("tough") ? 0.1 : 0));
  }
  regenRate(): number {
    return 0.8 * (this.upgrades["regen"] ?? 0) + 0.25 * this.talentLevel("t_regen") +
      (this.char.passive === "regen" ? 0.2 : 0);
  }
  coinMul(): number {
    return (1 + 0.08 * this.talentLevel("t_coin")) *
      (this.char.passive === "coin" ? 1.1 : 1) *
      (this.perks.has("merchant") ? 1.25 : 1) * (this.doublerT > 0 ? 2 : 1);
  }
  xpMul(): number {
    return 1 + 0.1 * this.talentLevel("t_xp");
  }
  dashCdMax(): number {
    return Math.max(0.7, this.char.dashCd *
      (1 - 0.04 * this.talentLevel("t_dash")) *
      (this.char.passive === "volt" ? 0.8 : 1) *
      (1 - 0.1 * (this.upgrades["dash"] ?? 0)));
  }
  activeSlot(): WeaponSlot | null {
    return this.usingSecondary && this.secondary ? this.secondary : this.primary;
  }

  // ------------------------------------------------------------ run lifecycle

  startRun(): void {
    this.char = CHARACTERS.find((c) => c.id === this.selectedChar) ?? CHARACTERS[0];
    const wdef = WEAPONS.find((w) => w.id === this.selectedWeapon) ?? WEAPONS[0];
    this.px = ARENA_W / 2; this.py = ARENA_H / 2;
    this.pvx = 0; this.pvy = 0;
    this.aim = -Math.PI / 2;
    this.maxHp = this.char.hp + 6 * this.talentLevel("t_hp");
    this.hp = this.maxHp;
    this.hurt = 0; this.iframes = 0;
    this.dashT = 0; this.dashCd = 0;
    this.shieldT = 0; this.powerDmgT = 0; this.powerRateT = 0; this.powerSpeedT = 0;
    this.vacuumT = 0; this.doublerT = 0; this.nukeFlash = 0;
    this.primary = this.makeSlot(wdef, false);
    this.secondary = null;
    this.usingSecondary = false;
    this.upgrades = {};
    this.perks.clear();
    this.perkChoices = [];
    this.wave = 0;
    this.stage = 1;
    this.map = mapForStage(1);
    this.obstacles = this.map.obstacles;
    this.applyMapDecor();
    this.kills = 0;
    this.score = 0;
    this.bossAlive = false;
    this.bossRef = null;
    this.coinsAtRunStart = this.wallet.coins;
    this.regenAcc = 0; this.charRegenT = 0;
    this.clearPools();
    this.prevState = "title";
    this.state = "playing";
    this.audio.startMusic(1);
    this.nextWave();
  }

  private clearPools(): void {
    for (const z of this.zombies) z.alive = false;
    for (const b of this.bullets) b.alive = false;
    for (const b of this.ebullets) b.alive = false;
    for (const p of this.pickups) p.alive = false;
    for (const t of this.texts) t.alive = false;
    for (const z of this.zones) z.alive = false;
    for (const b of this.beams) b.alive = false;
  }

  private applyMapDecor(): void {
    const palette = this.map.decoColors;
    let seed = 424242;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    this.bgBlocks.forEach((b, i) => {
      b.c = palette[(i + ((rnd() * palette.length) | 0)) % palette.length];
      b.k = (i % 9 === 0) ? 1 : 0;
    });
  }

  private makeSlot(def: WeaponDef, temp: boolean): WeaponSlot {
    return { def, ammo: def.magSize, fireT: 0, reloadT: 0, temp };
  }

  private nextWave(): void {
    this.wave++;
    const newStage = stageForWave(this.wave);
    if (newStage !== this.stage) {
      this.stage = newStage;
      this.map = mapForStage(this.stage);
      this.obstacles = this.map.obstacles;
      this.applyMapDecor();
      this.stageBannerT = 3.2;
      this.audio.sfx("wave");
    }
    this.zombiesLeft = isBossWave(this.wave) ? Math.round(waveSize(this.wave) * 0.45) : waveSize(this.wave);
    this.spawnT = 1.2;
    this.resetCrateCost();
    this.waveBannerT = 2.4;
    if (isBossWave(this.wave)) {
      this.spawnBoss();
      this.audio.sfx("boss");
      this.audio.startMusic(2);
    } else {
      this.audio.sfx("wave");
      this.audio.startMusic(1);
    }
  }

  // ------------------------------------------------------------ update

  update(dt: number): void {
    this.time += dt;
    if (this.input.consume("Escape")) this.onEscape();
    if (this.input.consume("KeyM")) { this.audio.toggleMute(); this.audio.sfx("ui"); }

    switch (this.state) {
      case "playing": this.updatePlaying(dt); break;
      case "shop":
        if (this.input.consume("Space") || this.input.consume("Enter")) this.closeShop();
        break;
      case "perk": break;
      case "title":
        if (this.input.consume("Space") || this.input.consume("Enter")) { this.audio.sfx("ui"); this.state = "select"; }
        break;
      case "select":
        if (this.input.consume("Space") || this.input.consume("Enter")) this.startRun();
        break;
      case "profileNew": this.updateProfileNew(); break;
      case "paused": if (this.input.consume("Space")) this.togglePause(); break;
      case "gameover":
        if (this.input.consume("Space") || this.input.consume("Enter")) { this.audio.sfx("ui"); this.state = "select"; }
        break;
      default: break;
    }

    this.input.captureText = this.state === "profileNew";

    // ambient particles on menus
    if (this.state !== "playing" && this.state !== "shop") {
      if (((this.time * 60) | 0) % 6 === 0) {
        const p = obtain(this.particles);
        if (p) {
          p.x = Math.random() * ARENA_W; p.y = Math.random() * ARENA_H;
          p.vx = (Math.random() - 0.5) * 12; p.vy = -8 - Math.random() * 16;
          p.life = p.maxLife = 2.5; p.size = 2 + Math.random() * 3;
          p.color = ["#3ec6ff", "#b46bff", "#35e0b0"][(Math.random() * 3) | 0];
          p.grav = 0;
        }
      }
      this.updateParticles(dt);
    }
    this.input.endStep();
  }

  private updateProfileNew(): void {
    const ev = this.input.textEvents;
    while (ev.length) {
      const e = ev.shift()!;
      if (e === "\b") this.newName = this.newName.slice(0, -1);
      else if (e === "\n") this.createProfile();
      else if (this.newName.length < 14) this.newName += e;
    }
  }

  private onEscape(): void {
    if (this.state === "playing" || this.state === "paused") this.togglePause();
    else if (this.state === "talents" && this.prevState === "paused") {
      this.audio.sfx("ui");
      this.state = "paused";
    } else if (this.state === "arsenal" || this.state === "select" || this.state === "talents") {
      this.audio.sfx("ui");
      this.state = "title";
    } else if (this.state === "profileNew") {
      this.audio.sfx("ui");
      this.state = "profile";
    } else if (this.state === "profile") {
      if (this.profiles.current) { this.audio.sfx("ui"); this.state = "title"; }
    }
  }

  togglePause(): void {
    if (this.state === "playing") {
      this.prevState = this.state;
      this.state = "paused";
      this.audio.sfx("ui");
    } else if (this.state === "paused") {
      this.state = this.prevState;
      this.audio.sfx("ui");
    }
  }

  private updatePlaying(dt: number): void {
    const inp = this.input;

    // --- movement
    const speed = this.char.speed * this.speedMul();
    this.moving = inp.moveX !== 0 || inp.moveY !== 0;
    if (this.moving) this.walkPhase += dt * 11;
    else this.walkPhase += dt * 2;

    if (this.dashT > 0) {
      this.dashT -= dt;
    } else {
      this.pvx = inp.moveX * speed;
      this.pvy = inp.moveY * speed;
    }

    // dash
    this.dashCd -= dt;
    const dashKey = inp.consume("ShiftLeft") || inp.consume("ShiftRight") || inp.consume("Space");
    if (dashKey && this.dashCd <= 0) {
      let dx = inp.moveX, dy = inp.moveY;
      if (dx === 0 && dy === 0) { dx = Math.cos(this.aim); dy = Math.sin(this.aim); }
      const len = Math.hypot(dx, dy) || 1;
      this.pvx = (dx / len) * speed * 3.6;
      this.pvy = (dy / len) * speed * 3.6;
      this.dashT = 0.16;
      this.dashCd = this.dashCdMax();
      this.iframes = Math.max(this.iframes, 0.3);
      this.audio.sfx("dash");
      for (let i = 0; i < 10; i++) this.spawnParticle(this.px, this.py, "#c084ff", 3, 60, 0.4);
    }

    this.px += this.pvx * dt;
    this.py += this.pvy * dt;
    this.px = Math.max(30, Math.min(ARENA_W - 30, this.px));
    this.py = Math.max(30, Math.min(ARENA_H - 30, this.py));
    this.collideObstaclesPlayer();

    // --- aim
    if (inp.aim.active) {
      const dx = inp.aim.x - inp.aim.ox;
      const dy = inp.aim.y - inp.aim.oy;
      if (Math.hypot(dx, dy) > 14) this.aim = Math.atan2(dy, dx);
    } else if (inp.mouseX !== null && inp.mouseY !== null && !inp.isTouchDevice) {
      const wx = inp.mouseX + this.camX;
      const wy = inp.mouseY + this.camY;
      this.aim = Math.atan2(wy - this.py, wx - this.px);
    }

    // --- firing
    const wantFire = inp.mouseDown || inp.aim.active;
    const slot = this.activeSlot();
    if (slot) {
      slot.fireT -= dt;
      if (slot.reloadT > 0) {
        slot.reloadT -= dt;
        if (slot.reloadT <= 0) {
          slot.ammo = slot.def.magSize;
          this.audio.sfx("reload");
        }
      } else if (wantFire && slot.fireT <= 0) {
        if (slot.ammo <= 0) {
          this.startReload(slot);
        } else {
          this.fire(slot);
        }
      }
      if (inp.consume("KeyR") && slot.reloadT <= 0 && slot.ammo < slot.def.magSize) this.startReload(slot);
      if (slot.temp && slot.ammo <= 0 && slot.reloadT <= 0) {
        if (slot === this.secondary) { this.secondary = null; this.usingSecondary = false; }
        else this.primary = null;
        this.audio.sfx("ui");
      }
    }
    if (inp.consume("KeyQ") || inp.consume("Digit1") || inp.consume("Digit2")) this.swapWeapon();

    // --- timers
    this.iframes -= dt;
    this.hurt = Math.max(0, this.hurt - dt * 3);
    this.shieldT -= dt;
    this.powerDmgT -= dt;
    this.powerRateT -= dt;
    this.powerSpeedT -= dt;
    this.vacuumT -= dt;
    this.doublerT -= dt;
    this.nukeFlash = Math.max(0, this.nukeFlash - dt * 1.4);
    this.shakeT = Math.max(0, this.shakeT - dt);
    if (this.waveBannerT > 0) this.waveBannerT -= dt;
    if (this.stageBannerT > 0) this.stageBannerT -= dt;

    // --- regen
    const regen = this.regenRate();
    if (regen > 0 && this.hp < this.maxHp) {
      this.regenAcc += regen * dt;
      if (this.regenAcc >= 1) {
        this.hp = Math.min(this.maxHp, this.hp + Math.floor(this.regenAcc));
        this.regenAcc %= 1;
      }
    }
    if (this.char.passive === "regen") {
      this.charRegenT += dt;
      if (this.charRegenT >= 10) {
        this.charRegenT = 0;
        this.hp = Math.min(this.maxHp, this.hp + 2);
        this.addText(this.px, this.py - 30, "+۲", "#6ee7a0");
      }
    }

    // --- spawning
    if (this.zombiesLeft > 0) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        const pack = Math.min(this.zombiesLeft, 2 + ((Math.random() * 5) | 0));
        for (let i = 0; i < pack; i++) this.spawnZombie();
        this.zombiesLeft -= pack;
        this.spawnT = Math.max(0.42, 1.4 - this.wave * 0.045);
      }
    }

    this.updateZombies(dt);
    this.updateBullets(dt);
    this.updateEBullets(dt);
    this.updateZones(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateTexts(dt);
    this.updateBeams(dt);
    this.updateCamera(dt);

    // --- wave clear
    if (this.zombiesLeft === 0 && !this.zombies.some((z) => z.alive)) {
      this.onWaveClear();
    }
  }

  private onWaveClear(): void {
    const bonus = Math.round((20 + this.wave * 12) * this.coinMul());
    this.wallet.coins += bonus;
    this.score += 100 * this.wave;
    if (this.wave > this.bestWave) this.bestWave = this.wave;
    this.save();
    this.audio.sfx("win");
    // perk choice (owned perks excluded; up to 6 perks per run)
    const available = PERKS.filter((p) => !this.perks.has(p.id));
    if (available.length > 0 && this.perks.size < 6) {
      this.perkChoices = [];
      const pool = [...available];
      while (this.perkChoices.length < 3 && pool.length > 0) {
        const i = (Math.random() * pool.length) | 0;
        this.perkChoices.push(pool.splice(i, 1)[0]);
      }
      this.state = "perk";
    } else {
      this.state = "shop";
    }
  }

  pickPerk(def: PerkDef): void {
    this.perks.add(def.id);
    this.audio.sfx("perk");
    this.perkChoices = [];
    this.state = "shop";
  }

  closeShop(): void {
    if (this.state !== "shop") return;
    this.audio.sfx("ui");
    this.state = "playing";
    this.nextWave();
  }

  // ------------------------------------------------------------ combat

  private startReload(slot: WeaponSlot): void {
    slot.reloadT = slot.def.reloadTime;
    this.audio.sfx("empty");
  }

  private fire(slot: WeaponSlot): void {
    const d = slot.def;
    slot.fireT = 1 / (d.fireRate * this.rateMul());
    slot.ammo--;
    const baseDmg = d.damage * this.dmgMul();

    if (d.special === "chain") { this.fireTesla(baseDmg); this.afterShot(slot, d); return; }
    if (d.special === "beam") { this.fireLaser(baseDmg); this.afterShot(slot, d); return; }

    const n = d.projectiles + this.extraProjectiles();
    const volleys = this.perks.has("doubler") && Math.random() < 0.18 ? 2 : 1;
    for (let v = 0; v < volleys; v++) {
      for (let i = 0; i < n; i++) {
        const b = obtain(this.bullets);
        if (!b) break;
        const spreadOffset = n > 1 ? (i - (n - 1) / 2) * 0.09 : 0;
        const a = this.aim + spreadOffset + (Math.random() - 0.5) * d.spread * 2;
        const mx = this.px + Math.cos(this.aim) * 30;
        const my = this.py - 14 + Math.sin(this.aim) * 30;
        b.x = mx; b.y = my;
        b.vx = Math.cos(a) * d.bulletSpeed;
        b.vy = Math.sin(a) * d.bulletSpeed;
        b.dmg = baseDmg;
        b.pierce = d.pierce + this.extraPierce();
        b.aoe = d.aoe;
        b.kb = d.knockback;
        b.color = d.color;
        b.tracer = d.tracer;
        b.lob = d.special === "lob";
        b.life = d.special === "flame" ? 0.3 : b.lob ? 1.15 : 1.6;
      }
    }
    if (d.special === "flame") {
      const mx = this.px + Math.cos(this.aim) * 30;
      const my = this.py - 14 + Math.sin(this.aim) * 30;
      for (let i = 0; i < 5; i++) {
        this.spawnParticle(mx, my, i % 2 ? "#ff7a3d" : "#ffb36b", 3 + Math.random() * 3, 140 + Math.random() * 90, 0.28);
      }
    }
    this.afterShot(slot, d);
  }

  private afterShot(slot: WeaponSlot, d: WeaponDef): void {
    const mx = this.px + Math.cos(this.aim) * 34;
    const my = this.py - 14 + Math.sin(this.aim) * 34;
    for (let i = 0; i < 3; i++) this.spawnParticle(mx, my, d.tracer, 2, 90, 0.15);
    this.shake(Math.min(6, 1.5 + d.damage * 0.05));
    this.audio.sfx(
      d.id === "pistol" ? "shoot_pistol" :
      d.id === "shotgun" ? "shoot_shotgun" :
      d.id === "smg" || d.id === "minigun" ? "shoot_smg" :
      d.id === "railgun" ? "shoot_railgun" :
      d.id === "plasma" ? "shoot_plasma" :
      d.id === "flame" ? "shoot_flame" :
      d.id === "crossbow" ? "shoot_crossbow" :
      d.id === "grenade" ? "shoot_grenade" :
      d.id === "tesla" ? "shoot_tesla" : "shoot_laser",
    );
  }

  /** Tesla: instant chain lightning to nearest zombie in aim cone, chaining to 4 more. */
  private fireTesla(dmg: number): void {
    const range = 520;
    let first: Zombie | null = null;
    let bestD = range;
    for (const z of this.zombies) {
      if (!z.alive || z.spawnT > 0) continue;
      const dx = z.x - this.px, dy = z.y - this.py;
      const dist = Math.hypot(dx, dy);
      if (dist > range || dist < 1) continue;
      const diff = Math.abs(angDiff(Math.atan2(dy, dx), this.aim));
      if (diff < 0.75 && dist < bestD) { bestD = dist; first = z; }
    }
    const mx = this.px + Math.cos(this.aim) * 30;
    const my = this.py - 14 + Math.sin(this.aim) * 30;
    if (!first) {
      const b = obtain(this.beams);
      if (b) {
        b.x1 = mx; b.y1 = my; b.x2 = mx + Math.cos(this.aim) * 90; b.y2 = my + Math.sin(this.aim) * 90;
        b.life = b.maxLife = 0.12; b.color = "#7de3ff"; b.width = 2.5;
      }
      return;
    }
    let prev = { x: mx, y: my };
    let cur: Zombie | null = first;
    let d = dmg;
    const hit = new Set<Zombie>();
    for (let hop = 0; hop < 4 && cur; hop++) {
      const bb = obtain(this.beams);
      if (bb) {
        bb.x1 = prev.x; bb.y1 = prev.y; bb.x2 = cur.x; bb.y2 = cur.y - 12;
        bb.life = bb.maxLife = 0.18; bb.color = "#7de3ff"; bb.width = 4;
      }
      hit.add(cur);
      this.damageZombie(cur, d, 0, 0);
      for (let i = 0; i < 4; i++) this.spawnParticle(cur.x, cur.y - 12, "#d0f4ff", 2, 120, 0.2);
      d *= 0.68;
      prev = { x: cur.x, y: cur.y - 12 };
      // next chain target
      let next: Zombie | null = null;
      let nd = 175;
      for (const z of this.zombies) {
        if (!z.alive || z.spawnT > 0 || hit.has(z)) continue;
        const dist = Math.hypot(z.x - prev.x, z.y - prev.y);
        if (dist < nd) { nd = dist; next = z; }
      }
      cur = next;
    }
  }

  /** Laser: instant piercing beam along aim, length 950. */
  private fireLaser(dmg: number): void {
    const len = 950;
    const x2 = this.px + Math.cos(this.aim) * len;
    const y2 = this.py - 14 + Math.sin(this.aim) * len;
    const mx = this.px + Math.cos(this.aim) * 30;
    const my = this.py - 14 + Math.sin(this.aim) * 30;
    const bb = obtain(this.beams);
    if (bb) {
      bb.x1 = mx; bb.y1 = my; bb.x2 = x2; bb.y2 = y2;
      bb.life = bb.maxLife = 0.22; bb.color = "#ff2e88"; bb.width = 7;
    }
    const dx = Math.cos(this.aim), dy = Math.sin(this.aim);
    for (const z of this.zombies) {
      if (!z.alive || z.spawnT > 0) continue;
      const rx = z.x - this.px, ry = (z.y - 12) - (this.py - 14);
      const proj = rx * dx + ry * dy;
      if (proj < 0 || proj > len) continue;
      const perp = Math.abs(rx * dy - ry * dx);
      if (perp < 13 + z.def.radius) {
        this.damageZombie(z, dmg, dx * 140, dy * 140);
      }
    }
    this.audio.sfx("shoot_laser");
  }

  swapWeapon(): void {
    if (!this.secondary) return;
    this.usingSecondary = !this.usingSecondary;
    this.audio.sfx("ui");
  }

  private explode(x: number, y: number, radius: number, dmg: number, fireZone = false): void {
    for (let i = 0; i < 16; i++) this.spawnParticle(x, y, "#ffb02e", 4, 220, 0.5, 120);
    for (let i = 0; i < 8; i++) this.spawnParticle(x, y, "#ff6b3d", 5, 150, 0.7, 60);
    for (const z of this.zombies) {
      if (!z.alive) continue;
      const dx = z.x - x, dy = z.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius + z.def.radius) {
        this.damageZombie(z, dmg, dx / (dist || 1) * 300, dy / (dist || 1) * 300);
      }
    }
    if (fireZone) this.addZone(x, y, 62, 26, 3.2, true, "#ff7a3d");
    this.shake(5);
    this.audio.sfx("explode");
  }

  private addZone(x: number, y: number, r: number, dps: number, life: number, friendly: boolean, color: string): void {
    const z = obtain(this.zones);
    if (!z) return;
    z.x = x; z.y = y; z.r = r; z.dps = dps; z.life = z.maxLife = life; z.friendly = friendly; z.color = color;
  }

  private damageZombie(z: Zombie, dmg: number, kbx: number, kby: number): void {
    if (z.boss?.attack === "necro" && z.shieldUp) {
      // shield absorbs everything
      this.spawnParticle(z.x, z.y - 20, "#7de3ff", 2, 80, 0.2);
      this.audio.sfx("empty");
      return;
    }
    let final = dmg;
    let crit = false;
    if (Math.random() < this.critChance()) { final *= 2.2; crit = true; }
    if (z.boss && this.perks.has("hunter")) final *= 1.15;
    if (z.boss && z.mode === 3) final *= 1.5; // stunned Brutus
    z.hp -= final;
    z.flash = 1;
    if (crit) this.addText(z.x, z.y - z.def.radius * 2 - 22, "بحرانی!", "#ffd24d");
    const resist = z.kind === "brute" || z.kind === "boss" ? 0.25 : z.kind === "tank" ? 0.15 : z.kind === "ghost" ? 0.4 : 1;
    z.kbx += kbx * resist;
    z.kby += kby * resist;
    this.audio.sfx("zombie_hit");
    if (z.hp <= 0) this.killZombie(z);
  }

  private killZombie(z: Zombie): void {
    z.alive = false;
    if (z === this.bossRef) { this.bossAlive = false; this.bossRef = null; }
    this.kills++;
    this.totalKills++;
    this.score += z.def.score * (z.elite ? 3 : 1);
    this.grantXp(Math.round((z.def.score / 8 + 1) * (z.elite ? 3 : 1) * this.xpMul()));
    if (this.perks.has("vampire")) this.hp = Math.min(this.maxHp, this.hp + 1.5);
    // voxel gibs
    const c = z.def.colors;
    const gibN = z.boss ? 46 : z.elite ? 22 : 12;
    for (let i = 0; i < gibN; i++) {
      this.spawnParticle(z.x, z.y, i % 3 === 0 ? c.cloth : i % 2 === 0 ? c.skin : c.skinDark,
        3 + Math.random() * 4, 160 + Math.random() * 160, 0.6 + Math.random() * 0.4, 320);
    }
    if (z.boss) {
      this.dropBossLoot(z);
      this.shake(10);
      this.audio.startMusic(1);
    } else {
      this.dropLoot(z);
    }
    this.audio.sfx("zombie_die");
  }

  private dropLoot(z: Zombie): void {
    const lucky = this.perks.has("lucky") ? 2 : 1;
    const [cmin, cmax] = z.def.coins;
    const coins = Math.round((cmin + ((Math.random() * (cmax - cmin + 1)) | 0)) * this.coinMul()) * (z.elite ? 3 : 1);
    for (let i = 0; i < Math.min(coins, 14); i++) this.dropPickup(z.x, z.y, "coin", 1);
    if (Math.random() < Math.min(0.9, z.def.gemChance * lucky)) this.dropPickup(z.x, z.y, "gem", z.elite ? 2 : 1);
    if (Math.random() < 0.045 * lucky) this.dropPickup(z.x, z.y, "medkit", 25);
    if (Math.random() < 0.13) this.dropPickup(z.x, z.y, "xp", z.elite ? 3 : 1 + ((Math.random() * 2) | 0));
    if (z.elite) {
      if (Math.random() < 0.6) this.dropPickup(z.x, z.y, "gem", 1);
      if (Math.random() < 0.15) this.dropPickup(z.x, z.y, "nuke", 0);
      if (Math.random() < 0.1) this.dropPickup(z.x, z.y, "doubler", 0);
    }
    if (z.kind === "tank" && Math.random() < 0.25) this.dropPickup(z.x, z.y, "vacuum", 0);
  }

  private dropBossLoot(z: Zombie): void {
    const b = z.boss!;
    this.dropPickup(z.x, z.y, "crate", 0);
    this.dropPickup(z.x + 24, z.y, "nuke", 0);
    for (let i = 0; i < b.gems; i++) this.dropPickup(z.x + (Math.random() - 0.5) * 60, z.y + (Math.random() - 0.5) * 60, "gem", 1);
    const coins = Math.round(b.coins * this.coinMul());
    for (let i = 0; i < Math.min(coins, 22); i++) this.dropPickup(z.x, z.y, "coin", 1);
  }

  private grantXp(amount: number): void {
    this.xp += amount;
    let need = xpNeed(this.level);
    while (this.xp >= need) {
      this.xp -= need;
      this.level++;
      this.talentPoints++;
      need = xpNeed(this.level);
      this.addText(this.px, this.py - 46, `سطح ${this.level}! +۱ تلنت`, "#7de3ff");
      this.audio.sfx("levelup");
      for (let i = 0; i < 18; i++) this.spawnParticle(this.px, this.py - 16, "#7de3ff", 3, 200, 0.7, 120);
      this.save();
    }
  }

  // ------------------------------------------------------------ zombies

  private aliveZombieCount(): number {
    let n = 0;
    for (const z of this.zombies) if (z.alive) n++;
    return n;
  }

  private edgeSpawnPos(): { x: number; y: number } {
    for (let tries = 0; tries < 8; tries++) {
      const side = (Math.random() * 4) | 0;
      let x = 0, y = 0;
      if (side === 0) { x = Math.random() * ARENA_W; y = 40; }
      else if (side === 1) { x = Math.random() * ARENA_W; y = ARENA_H - 40; }
      else if (side === 2) { x = 40; y = Math.random() * ARENA_H; }
      else { x = ARENA_W - 40; y = Math.random() * ARENA_H; }
      if (Math.hypot(x - this.px, y - this.py) > 420) return { x, y };
    }
    return { x: 60, y: 60 };
  }

  private placeZombie(z: Zombie, def: ZombieDef, kind: ZombieKind, x: number, y: number, hpMul: number, speedMul: number): void {
    z.kind = kind;
    z.def = def;
    z.boss = null;
    z.elite = false;
    z.x = x; z.y = y;
    z.maxHp = z.hp = def.hp * hpMul;
    z.speed = def.speed * speedMul * (0.9 + Math.random() * 0.2);
    if (this.char.passive === "evade") z.speed *= 0.94;
    z.hitCd = 0; z.shootCd = 1 + Math.random();
    z.flash = 0; z.phase = Math.random() * 6.28;
    z.spawnT = 0.6;
    z.kbx = 0; z.kby = 0;
    z.mode = 0; z.bs = 0; z.angle = 0; z.shieldUp = false; z.fuseT = 0;
  }

  private spawnZombie(): void {
    const z = obtain(this.zombies);
    if (!z) return;
    const comp = waveComposition(this.wave);
    let total = 0;
    for (const c of comp) total += c.weight;
    let r = Math.random() * total;
    let kind: ZombieKind = "walker";
    for (const c of comp) { r -= c.weight; if (r <= 0) { kind = c.kind; break; } }
    const def = ZOMBIES[kind];
    const pos = this.edgeSpawnPos();
    const scale = waveScale(this.wave);
    this.placeZombie(z, def, kind, pos.x, pos.y, scale.hpMul, scale.speedMul);
    // elites: rare, buffed, glowing, better loot
    if (this.wave >= 7 && Math.random() < Math.min(0.2, 0.06 + this.wave * 0.004)) {
      z.elite = true;
      z.maxHp = z.hp = z.maxHp * 3.2;
      z.speed *= 1.08;
    }
  }

  private spawnBoss(): void {
    const z = obtain(this.zombies);
    if (!z) return;
    const def = ZOMBIES.boss;
    const boss = bossForWave(this.wave);
    const tier = this.wave / 5;
    const pos = this.edgeSpawnPos();
    this.placeZombie(z, def, "boss", pos.x, pos.y, 1, 1);
    z.boss = boss;
    z.def = { ...def, radius: boss.radius, damage: boss.damage, coins: [boss.coins, boss.coins], score: boss.score, colors: boss.colors };
    z.maxHp = z.hp = boss.hp * (1 + (tier - 1) * 0.55);
    z.speed = boss.speed;
    z.spawnT = 1;
    z.shootCd = 2.5;
    z.bs = 3;
    z.mode = 0;
    z.shieldUp = boss.attack === "necro";
    this.bossAlive = true;
    this.bossRef = z;
  }

  private updateZombies(dt: number): void {
    for (const z of this.zombies) {
      if (!z.alive) continue;
      z.phase += dt * 8;
      z.flash = Math.max(0, z.flash - dt * 5);
      if (z.spawnT > 0) { z.spawnT -= dt; continue; }

      const dx = this.px - z.x;
      const dy = this.py - z.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist, ny = dy / dist;

      z.x += z.kbx * dt; z.y += z.kby * dt;
      z.kbx *= Math.pow(0.001, dt); z.kby *= Math.pow(0.001, dt);

      if (z.boss) { this.updateBoss(z, dt, dist, nx, ny); }
      else if (z.kind === "exploder") { this.updateExploder(z, dt, dist, nx, ny); }
      else if (z.kind === "summoner") { this.updateSummoner(z, dt, dist, nx, ny); }
      else if (z.kind === "spitter") { this.updateSpitter(z, dt, dist, nx, ny); }
      else {
        z.x += nx * z.speed * dt;
        z.y += ny * z.speed * dt;
      }

      z.x = Math.max(20, Math.min(ARENA_W - 20, z.x));
      z.y = Math.max(20, Math.min(ARENA_H - 20, z.y));
      if (z.kind !== "ghost") this.collideObstaclesZombie(z);

      // separation (cheap O(n²) — capped pool)
      for (const o of this.zombies) {
        if (!o.alive || o === z) continue;
        const sx = z.x - o.x, sy = z.y - o.y;
        const sd = Math.hypot(sx, sy);
        const min = z.def.radius + o.def.radius;
        if (sd > 0 && sd < min) {
          const push = (min - sd) / min * 60 * dt;
          z.x += (sx / sd) * push;
          z.y += (sy / sd) * push;
        }
      }

      // contact damage
      z.hitCd -= dt;
      if (z.kind !== "exploder" && dist < z.def.radius + 16 && z.hitCd <= 0) {
        z.hitCd = z.def.hitCooldown;
        this.hurtPlayer(z.def.damage, nx, ny, z);
      }
    }
  }

  private updateSpitter(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    let mx = nx, my = ny;
    if (dist < 300) { mx = -nx * 0.6; my = -ny * 0.6; }
    z.x += mx * z.speed * dt;
    z.y += my * z.speed * dt;
    z.shootCd -= dt;
    if (z.shootCd <= 0 && dist < 380) {
      z.shootCd = 2.4;
      const b = obtain(this.ebullets);
      if (b) {
        b.x = z.x; b.y = z.y - 10;
        b.vx = nx * 300; b.vy = ny * 300;
        b.dmg = z.def.damage + 4;
        b.life = 3; b.arc = false; b.poison = false;
      }
    }
  }

  private updateSummoner(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    let mx = nx, my = ny;
    if (dist < 260) { mx = -nx * 0.7; my = -ny * 0.7; }
    z.x += mx * z.speed * dt;
    z.y += my * z.speed * dt;
    z.shootCd -= dt;
    if (z.shootCd <= 0) {
      z.shootCd = 6;
      if (this.aliveZombieCount() < 100) {
        for (let i = 0; i < 2; i++) {
          const s = obtain(this.zombies);
          if (!s) break;
          const a = Math.random() * Math.PI * 2;
          this.placeZombie(s, ZOMBIES.walker, "walker", z.x + Math.cos(a) * 46, z.y + Math.sin(a) * 46, waveScale(this.wave).hpMul, waveScale(this.wave).speedMul);
          s.spawnT = 0.8;
        }
        this.audio.sfx("wave");
        this.addText(z.x, z.y - 40, "احضار!", "#e14dff");
      }
    }
  }

  private updateExploder(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    if (z.fuseT <= 0) {
      z.x += nx * z.speed * dt;
      z.y += ny * z.speed * dt;
      if (dist < 95) {
        z.fuseT = 0.5;
        this.audio.sfx("empty");
      }
    } else {
      z.fuseT -= dt;
      z.flash = Math.max(z.flash, 0.5 + Math.sin(this.time * 30) * 0.5);
      if (z.fuseT <= 0) {
        // detonation: hurts player and nearby zombies alike
        if (Math.hypot(this.px - z.x, this.py - z.y) < 110) {
          const d = Math.hypot(this.px - z.x, this.py - z.y) || 1;
          this.hurtPlayer(z.def.damage, (this.px - z.x) / d, (this.py - z.y) / d, null);
        }
        for (const o of this.zombies) {
          if (!o.alive || o === z) continue;
          if (Math.hypot(o.x - z.x, o.y - z.y) < 110) {
            o.hp -= 45;
            o.flash = 1;
            if (o.hp <= 0) this.killZombie(o);
          }
        }
        for (let i = 0; i < 20; i++) this.spawnParticle(z.x, z.y, "#ff7a3d", 5, 260, 0.55, 100);
        this.shake(7);
        this.audio.sfx("explode");
        z.alive = false;
        this.kills++;
        this.totalKills++;
        this.score += z.def.score;
        if (Math.random() < 0.5 * this.coinMul()) this.dropPickup(z.x, z.y, "coin", 1);
      }
    }
  }

  // ------------------------------------------------------------ boss AI

  private updateBoss(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    const b = z.boss!;
    z.bs -= dt;
    switch (b.attack) {
      case "burst": {
        z.x += nx * z.speed * dt;
        z.y += ny * z.speed * dt;
        if (z.bs <= 0) {
          z.bs = 4.2;
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2 + this.time;
            this.fireEBullet(z.x, z.y, Math.cos(a) * 240, Math.sin(a) * 240, 16, 4);
          }
          this.shake(6);
          this.audio.sfx("shoot_plasma");
        }
        z.shootCd -= dt;
        if (z.shootCd <= 0) {
          z.shootCd = 10;
          for (let i = 0; i < 3; i++) this.summonMinion(z, "walker");
          this.addText(z.x, z.y - 60, "به من ملحق شوید!", "#ff2e88");
        }
        break;
      }
      case "charge": {
        if (z.mode === 0) { // stalk
          z.x += nx * z.speed * dt;
          z.y += ny * z.speed * dt;
          if (z.bs <= 0) { z.mode = 1; z.bs = 0.85; z.angle = Math.atan2(ny, nx); this.audio.sfx("charge"); }
        } else if (z.mode === 1) { // windup (telegraph)
          z.flash = Math.max(z.flash, 0.6);
          if (z.bs <= 0) { z.mode = 2; z.bs = 0.72; this.shake(4); }
        } else if (z.mode === 2) { // charging
          z.x += Math.cos(z.angle) * 640 * dt;
          z.y += Math.sin(z.angle) * 640 * dt;
          this.spawnParticle(z.x, z.y, "#ffb02e", 4, 60, 0.3);
          if (dist < z.def.radius + 20 && z.hitCd <= 0) {
            z.hitCd = 0.5;
            this.hurtPlayer(b.damage + 10, Math.cos(z.angle), Math.sin(z.angle), z);
          }
          if (this.hitObstacle(z.x, z.y, z.def.radius) || z.bs <= 0) {
            z.mode = 3; z.bs = 1.6; this.shake(8); this.audio.sfx("explode");
            for (let i = 0; i < 14; i++) this.spawnParticle(z.x, z.y, "#a8b8c8", 4, 200, 0.5);
          }
        } else { // stunned — damage window
          if (z.bs <= 0) { z.mode = 0; z.bs = 3.0; }
        }
        break;
      }
      case "venom": {
        let mx = nx, my = ny;
        if (dist < 240) { mx = -nx * 0.5; my = -ny * 0.5; }
        z.x += mx * z.speed * dt;
        z.y += my * z.speed * dt;
        if (z.bs <= 0) {
          z.bs = 3.0;
          for (let i = -1; i <= 1; i++) {
            const a = Math.atan2(ny, nx) + i * 0.3;
            this.fireArcPoison(z, this.px, this.py, a);
          }
          this.audio.sfx("shoot_grenade");
        }
        z.shootCd -= dt;
        if (z.shootCd <= 0) {
          z.shootCd = 12;
          for (let i = 0; i < 2; i++) this.summonMinion(z, "spitter");
          this.addText(z.x, z.y - 60, "فرزندانم!", "#b6ff4d");
        }
        break;
      }
      case "beam": {
        if (z.mode === 0) { // chase
          z.x += nx * z.speed * dt;
          z.y += ny * z.speed * dt;
          if (z.bs <= 0) { z.mode = 1; z.bs = 1.1; z.angle = Math.atan2(ny, nx); this.audio.sfx("charge"); }
        } else if (z.mode === 1) { // aiming — track player, telegraph
          z.angle = Math.atan2(ny, nx);
          z.flash = Math.max(z.flash, 0.4);
          if (z.bs <= 0) { z.mode = 2; z.bs = 0.6; this.audio.sfx("beam"); this.shake(6); }
        } else { // firing
          const x2 = z.x + Math.cos(z.angle) * 1100;
          const y2 = z.y + Math.sin(z.angle) * 1100;
          const bb = obtain(this.beams);
          if (bb) {
            bb.x1 = z.x; bb.y1 = z.y - 14; bb.x2 = x2; bb.y2 = y2;
            bb.life = bb.maxLife = 0.1; bb.color = "#4dd2ff"; bb.width = 16;
          }
          const rdx = Math.cos(z.angle), rdy = Math.sin(z.angle);
          const rx = this.px - z.x, ry = (this.py - 14) - (z.y - 14);
          const proj = rx * rdx + ry * rdy;
          const perp = Math.abs(rx * rdy - ry * rdx);
          if (proj > 0 && proj < 1100 && perp < 24) {
            this.hurtPlayer(38, rdx, rdy, null);
          }
          if (z.bs <= 0) { z.mode = 0; z.bs = 3.4; }
        }
        z.shootCd -= dt;
        if (z.shootCd <= 0) {
          z.shootCd = 5.5;
          for (let i = -1; i <= 1; i++) {
            const a = Math.atan2(ny, nx) + i * 0.18;
            this.fireEBullet(z.x, z.y - 10, Math.cos(a) * 300, Math.sin(a) * 300, 15, 3);
          }
        }
        break;
      }
      case "necro": {
        z.x += nx * z.speed * dt * (z.shieldUp ? 1.15 : 1);
        z.y += ny * z.speed * dt * (z.shieldUp ? 1.15 : 1);
        if (z.bs <= 0) {
          if (z.shieldUp) { z.shieldUp = false; z.bs = 5; this.addText(z.x, z.y - 60, "سپرم شکست!", "#7de3ff"); }
          else { z.shieldUp = true; z.bs = 6; this.audio.sfx("wave"); }
        }
        if (z.shieldUp) {
          z.shootCd -= dt;
          if (z.shootCd <= 0) {
            z.shootCd = 3;
            this.summonMinion(z, Math.random() < 0.5 ? "walker" : "runner");
          }
        } else {
          z.shootCd -= dt;
          if (z.shootCd <= 0) {
            z.shootCd = 1.8;
            for (let i = -2; i <= 2; i++) {
              const a = Math.atan2(ny, nx) + i * 0.14;
              this.fireEBullet(z.x, z.y - 10, Math.cos(a) * 320, Math.sin(a) * 320, 14, 3);
            }
          }
        }
        break;
      }
    }
  }

  private fireEBullet(x: number, y: number, vx: number, vy: number, dmg: number, life: number): void {
    const b = obtain(this.ebullets);
    if (!b) return;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.dmg = dmg; b.life = life;
    b.arc = false; b.poison = false; b.t = 0;
  }

  private fireArcPoison(z: Zombie, tx: number, ty: number, angle: number): void {
    const b = obtain(this.ebullets);
    if (!b) return;
    const dist = Math.hypot(tx - z.x, ty - z.y);
    const reach = Math.min(dist, 520);
    b.arc = true; b.poison = true;
    b.sx = z.x; b.sy = z.y - 10;
    b.tx = z.x + Math.cos(angle) * reach;
    b.ty = z.y - 10 + Math.sin(angle) * reach;
    b.dur = 0.9; b.t = 0;
    b.dmg = 14; b.life = 3;
    b.x = b.sx; b.y = b.sy; b.vx = 0; b.vy = 0;
  }

  private summonMinion(z: Zombie, kind: ZombieKind): void {
    const s = obtain(this.zombies);
    if (!s) return;
    const a = Math.random() * Math.PI * 2;
    const scale = waveScale(this.wave);
    this.placeZombie(s, ZOMBIES[kind], kind, z.x + Math.cos(a) * 60, z.y + Math.sin(a) * 60, scale.hpMul * 0.8, scale.speedMul);
    s.spawnT = 0.8;
  }

  // ------------------------------------------------------------ projectiles

  private updateBullets(dt: number): void {
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.life -= dt;
      if (b.life <= 0) {
        if (b.lob) this.explode(b.x, b.y, b.aoe, b.dmg, true);
        b.alive = false;
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < 0 || b.x > ARENA_W || b.y < 0 || b.y > ARENA_H) { b.alive = false; continue; }
      if (this.pointInObstacle(b.x, b.y)) {
        if (b.lob) this.explode(b.x, b.y, b.aoe, b.dmg, true);
        else for (let i = 0; i < 3; i++) this.spawnParticle(b.x, b.y, "#8a98a8", 2, 90, 0.2);
        b.alive = false;
        continue;
      }

      for (const z of this.zombies) {
        if (!z.alive || z.spawnT > 0) continue;
        const dx = z.x - b.x, dy = (z.y - 12) - b.y;
        if (dx * dx + dy * dy < (z.def.radius + 4) * (z.def.radius + 4)) {
          if (b.lob) {
            this.explode(b.x, b.y, b.aoe, b.dmg, true);
            b.alive = false;
            break;
          }
          if (b.aoe > 0) {
            this.explode(b.x, b.y, b.aoe, b.dmg);
            b.alive = false;
            break;
          }
          const sp = Math.hypot(b.vx, b.vy) || 1;
          this.damageZombie(z, b.dmg, (b.vx / sp) * b.kb, (b.vy / sp) * b.kb);
          this.spawnParticle(b.x, b.y, "#aee6ff", 2, 100, 0.2, 0);
          if (b.pierce > 0) { b.pierce--; }
          else { b.alive = false; break; }
        }
      }
    }
  }

  private updateEBullets(dt: number): void {
    for (const b of this.ebullets) {
      if (!b.alive) continue;
      if (b.arc) {
        b.t += dt / b.dur;
        if (b.t >= 1) {
          b.alive = false;
          this.addZone(b.tx, b.ty, 72, 20, 4.5, false, "#b6ff4d");
          for (let i = 0; i < 6; i++) this.spawnParticle(b.tx, b.ty, "#b6ff4d", 3, 90, 0.5);
          continue;
        }
        const f = b.t;
        b.x = b.sx + (b.tx - b.sx) * f;
        b.y = b.sy + (b.ty - b.sy) * f - Math.sin(f * Math.PI) * 60;
        continue;
      }
      b.life -= dt;
      if (b.life <= 0) { b.alive = false; continue; }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const dx = this.px - b.x, dy = (this.py - 12) - b.y;
      if (dx * dx + dy * dy < 22 * 22) {
        b.alive = false;
        const d = Math.hypot(dx, dy) || 1;
        this.hurtPlayer(b.dmg, -dx / d, -dy / d, null);
      }
    }
  }

  private updateZones(dt: number): void {
    for (const z of this.zones) {
      if (!z.alive) continue;
      z.life -= dt;
      if (z.life <= 0) { z.alive = false; continue; }
      if (((this.time * 4) | 0) % 2 === 0) {
        this.spawnParticle(z.x + (Math.random() - 0.5) * z.r * 1.6, z.y + (Math.random() - 0.5) * z.r * 1.2, z.color, 3, 30, 0.5, -40);
      }
      if (z.friendly) {
        for (const zz of this.zombies) {
          if (!zz.alive || zz.spawnT > 0) continue;
          if (Math.hypot(zz.x - z.x, zz.y - z.y) < z.r + zz.def.radius) {
            zz.hp -= z.dps * dt;
            zz.flash = Math.max(zz.flash, 0.3);
            if (zz.hp <= 0) this.killZombie(zz);
          }
        }
      } else {
        if (Math.hypot(this.px - z.x, this.py - z.y) < z.r + 8) {
          this.hurtPlayer(z.dps * dt, 0, 0, null, true);
        }
      }
    }
  }

  // ------------------------------------------------------------ obstacles

  private pointInObstacle(x: number, y: number): boolean {
    for (const o of this.obstacles) {
      if (x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) return true;
    }
    return false;
  }

  private hitObstacle(x: number, y: number, r: number): boolean {
    for (const o of this.obstacles) {
      const cx = Math.max(o.x, Math.min(x, o.x + o.w));
      const cy = Math.max(o.y, Math.min(y, o.y + o.h));
      if (Math.hypot(x - cx, y - cy) < r) return true;
    }
    return false;
  }

  private pushOutOfObstacles(x: number, y: number, r: number): { x: number; y: number } {
    let px = x, py = y;
    for (const o of this.obstacles) {
      const cx = Math.max(o.x, Math.min(px, o.x + o.w));
      const cy = Math.max(o.y, Math.min(py, o.y + o.h));
      const dx = px - cx, dy = py - cy;
      const d = Math.hypot(dx, dy);
      if (d < r) {
        if (d > 0.001) {
          px = cx + (dx / d) * r;
          py = cy + (dy / d) * r;
        } else {
          // inside: push out along smallest axis
          const left = px - o.x, right = o.x + o.w - px;
          const top = py - o.y, bottom = o.y + o.h - py;
          const m = Math.min(left, right, top, bottom);
          if (m === left) px = o.x - r;
          else if (m === right) px = o.x + o.w + r;
          else if (m === top) py = o.y - r;
          else py = o.y + o.h + r;
        }
      }
    }
    return { x: px, y: py };
  }

  private collideObstaclesPlayer(): void {
    const p = this.pushOutOfObstacles(this.px, this.py, 18);
    this.px = p.x; this.py = p.y;
  }

  private collideObstaclesZombie(z: Zombie): void {
    const p = this.pushOutOfObstacles(z.x, z.y, z.def.radius * 0.7);
    z.x = p.x; z.y = p.y;
  }

  // ------------------------------------------------------------ pickups

  private dropPickup(x: number, y: number, kind: PickupKind, value: number): void {
    const p = obtain(this.pickups);
    if (!p) return;
    p.x = x + (Math.random() - 0.5) * 30;
    p.y = y + (Math.random() - 0.5) * 30;
    p.kind = kind;
    p.value = value;
    p.phase = Math.random() * 6.28;
  }

  private updatePickups(dt: number): void {
    const mr = this.magnetR();
    for (const p of this.pickups) {
      if (!p.alive) continue;
      p.phase += dt * 3;
      const dx = this.px - p.x, dy = this.py - p.y;
      const dist = Math.hypot(dx, dy);
      const special = p.kind === "nuke" || p.kind === "vacuum" || p.kind === "doubler";
      if (dist < mr && !special || this.vacuumT > 0 && !special) {
        const pull = this.vacuumT > 0 ? 1500 : 420 * (1 - dist / mr) + 120;
        p.x += (dx / (dist || 1)) * pull * dt;
        p.y += (dy / (dist || 1)) * pull * dt;
      }
      if (dist < 26) {
        p.alive = false;
        this.collectPickup(p);
      }
    }
  }

  private collectPickup(p: Pickup): void {
    switch (p.kind) {
      case "coin":
        this.wallet.coins += p.value;
        this.score += 2;
        this.audio.sfx("coin");
        this.addText(p.x, p.y, "+۱", "#ffd24d");
        break;
      case "gem":
        this.wallet.gems += p.value;
        this.audio.sfx("gem");
        this.addText(p.x, p.y, `+${p.value} جم`, "#c084ff");
        break;
      case "medkit":
        this.hp = Math.min(this.maxHp, this.hp + p.value);
        this.audio.sfx("heal");
        this.addText(p.x, p.y, "+جان", "#6ee7a0");
        break;
      case "xp":
        this.grantXp(Math.round(p.value * this.xpMul()));
        this.audio.sfx("xp");
        break;
      case "nuke": {
        this.audio.sfx("nuke");
        this.nukeFlash = 1;
        this.shake(13);
        for (const z of this.zombies) {
          if (z.alive && !z.boss) this.killZombie(z);
        }
        for (const b of this.ebullets) b.alive = false;
        this.addText(this.px, this.py - 40, "پاک‌سازی کامل!", "#ff2e2e");
        break;
      }
      case "vacuum":
        this.vacuumT = 1.6;
        this.audio.sfx("powerup");
        this.addText(p.x, p.y, "مکش همهٔ غنائم!", "#ffd24d");
        break;
      case "doubler":
        this.doublerT = 25;
        this.audio.sfx("powerup");
        this.addText(p.x, p.y, "سکه ×۲ — ۲۵ ثانیه", "#ffd24d");
        break;
      case "crate": {
        this.audio.sfx("crate");
        const roll = Math.random();
        if (roll < 0.4) {
          const pool = WEAPONS.filter((w) => w.id !== this.activeSlot()?.def.id);
          const def = pool[(Math.random() * pool.length) | 0];
          this.secondary = this.makeSlot(def, true);
          this.usingSecondary = true;
          this.addText(p.x, p.y, def.faName + " موقت!", "#ffb02e");
        } else if (roll < 0.55) {
          this.powerDmgT = 10;
          this.addText(p.x, p.y, "آسیب ×۱.۵ — ۱۰ ثانیه", "#ff6b6b");
        } else if (roll < 0.68) {
          this.powerRateT = 10;
          this.addText(p.x, p.y, "سرعت شلیک ×۱.۵ — ۱۰ ثانیه", "#3ec6ff");
        } else if (roll < 0.8) {
          this.powerSpeedT = 10;
          this.addText(p.x, p.y, "سرعت ×۱.۴ — ۱۰ ثانیه", "#6ee7a0");
        } else if (roll < 0.9) {
          this.shieldT = 8;
          this.addText(p.x, p.y, "سپر — ۸ ثانیه", "#6ee7a0");
        } else {
          this.vacuumT = 2;
          this.addText(p.x, p.y, "مکش غنائم!", "#ffd24d");
        }
        break;
      }
      case "p_dmg": this.powerDmgT = 10; this.audio.sfx("powerup"); break;
      case "p_rate": this.powerRateT = 10; this.audio.sfx("powerup"); break;
      case "p_shield": this.shieldT = 8; this.audio.sfx("powerup"); break;
      case "p_speed": this.powerSpeedT = 10; this.audio.sfx("powerup"); break;
    }
  }

  // ------------------------------------------------------------ shop (between waves)

  buyUpgrade(def: UpgradeDef): boolean {
    const lvl = this.upgrades[def.id] ?? 0;
    if (lvl >= def.max) return false;
    const cost = upgradeCost(def, lvl);
    if (this.wallet.coins < cost) return false;
    this.wallet.coins -= cost;
    this.upgrades[def.id] = lvl + 1;
    if (def.id === "hp") {
      this.maxHp += 25;
      this.hp = this.maxHp;
    }
    this.audio.sfx("upgrade");
    this.save();
    return true;
  }

  buyWeapon(def: WeaponDef): boolean {
    if (this.unlocked.has(def.id)) {
      this.selectedWeapon = def.id;
      this.save();
      this.audio.sfx("ui");
      return true;
    }
    if (this.wallet.coins < def.price) return false;
    this.wallet.coins -= def.price;
    this.unlocked.add(def.id);
    this.selectedWeapon = def.id;
    this.audio.sfx("upgrade");
    this.save();
    return true;
  }

  buyHeal(): boolean {
    if (this.hp >= this.maxHp) return false;
    const cost = 40;
    if (this.wallet.coins < cost) return false;
    this.wallet.coins -= cost;
    this.hp = Math.min(this.maxHp, this.hp + 50);
    this.audio.sfx("heal");
    return true;
  }

  private cratesBought = 0;
  crateCost(): number {
    return 120 + 80 * this.cratesBought;
  }
  resetCrateCost(): void {
    this.cratesBought = 0;
  }

  buyMysteryCrate(): void {
    const cost = this.crateCost();
    if (this.wallet.coins < cost) { this.audio.sfx("empty"); return; }
    this.wallet.coins -= cost;
    this.cratesBought++;
    const roll = Math.random();
    if (roll < 0.4) {
      const coins = 60 + ((Math.random() * 90) | 0);
      this.wallet.coins += coins;
      this.addText(this.px, this.py - 30, `+${coins} سکه`, "#ffd24d");
    } else if (roll < 0.6) {
      const gems = 1 + ((Math.random() * 3) | 0);
      this.wallet.gems += gems;
      this.addText(this.px, this.py - 30, `+${gems} جم`, "#c084ff");
    } else if (roll < 0.8) {
      const pool = WEAPONS.filter((w) => w.id !== this.activeSlot()?.def.id);
      const def = pool[(Math.random() * pool.length) | 0];
      this.secondary = this.makeSlot(def, true);
      this.usingSecondary = true;
      this.addText(this.px, this.py - 30, def.faName + " موقت!", "#ffb02e");
    } else {
      this.hp = this.maxHp;
      this.shieldT = Math.max(this.shieldT, 5);
      this.addText(this.px, this.py - 30, "التیام کامل + سپر!", "#6ee7a0");
    }
    this.audio.sfx("crate");
    this.save();
  }

  // ------------------------------------------------------------ damage to player

  private hurtPlayer(dmg: number, nx: number, ny: number, src: Zombie | null, dot = false): void {
    if (!dot) {
      if (this.iframes > 0) return;
      if (this.shieldT > 0) {
        this.audio.sfx("ui");
        this.iframes = 0.4;
        return;
      }
    }
    const final = dmg * (1 - this.armor());
    this.hp -= final;
    if (!dot) {
      this.iframes = 0.7;
      this.hurt = 1;
      this.pvx += nx * 260;
      this.pvy += ny * 260;
      this.dashT = Math.max(this.dashT, 0.12);
      this.shake(7);
      this.audio.sfx("player_hurt");
      if (src && this.perks.has("thorns")) {
        src.hp -= 12;
        src.flash = 1;
        if (src.hp <= 0) this.killZombie(src);
      }
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.gameOver();
    }
  }

  private gameOver(): void {
    this.state = "gameover";
    if (this.score > this.highScore) this.highScore = this.score;
    if (this.wave > this.bestWave) this.bestWave = this.wave;
    this.save();
    this.audio.sfx("lose");
    this.audio.startMusic(0);
    for (let i = 0; i < 30; i++) {
      this.spawnParticle(this.px, this.py, i % 2 === 0 ? this.char.colors.suit : this.char.colors.accent, 4, 240, 0.8, 300);
    }
  }

  // ------------------------------------------------------------ fx

  private spawnParticle(x: number, y: number, color: string, size: number, speed: number, life: number, grav = 0): void {
    const p = obtain(this.particles);
    if (!p) return;
    p.x = x; p.y = y;
    const a = Math.random() * Math.PI * 2;
    p.vx = Math.cos(a) * speed * (0.3 + Math.random() * 0.7);
    p.vy = Math.sin(a) * speed * (0.3 + Math.random() * 0.7) - speed * 0.25;
    p.life = p.maxLife = life;
    p.size = size;
    p.color = color;
    p.grav = grav;
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  private updateBeams(dt: number): void {
    for (const b of this.beams) {
      if (!b.alive) continue;
      b.life -= dt;
      if (b.life <= 0) b.alive = false;
    }
  }

  private addText(x: number, y: number, txt: string, color: string): void {
    const t = obtain(this.texts);
    if (!t) return;
    t.x = x; t.y = y - 20;
    t.txt = txt;
    t.color = color;
    t.life = 1.1;
  }

  private updateTexts(dt: number): void {
    for (const t of this.texts) {
      if (!t.alive) continue;
      t.life -= dt;
      t.y -= 34 * dt;
      if (t.life <= 0) t.alive = false;
    }
  }

  private shake(mag: number): void {
    this.shakeMag = Math.max(this.shakeMag * (this.shakeT > 0 ? 1 : 0), mag);
    this.shakeT = 0.22;
  }

  private updateCamera(dt: number): void {
    const vw = window.innerWidth, vh = window.innerHeight;
    const tx = this.px - vw / 2;
    const ty = this.py - vh / 2;
    const k = 1 - Math.pow(0.0001, dt);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    this.camX = Math.max(0, Math.min(ARENA_W - vw, this.camX));
    this.camY = Math.max(0, Math.min(ARENA_H - vh, this.camY));
  }

  // ------------------------------------------------------------ UI plumbing

  handleTap(x: number, y: number): boolean {
    for (const b of this.buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        b.onTap();
        return true;
      }
    }
    return false;
  }

  uiHitTest(x: number, y: number): boolean {
    for (const b of this.buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return true;
    }
    return false;
  }

  arenaSize(): { w: number; h: number } {
    return { w: ARENA_W, h: ARENA_H };
  }
}

function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

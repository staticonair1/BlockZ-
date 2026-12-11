/**
 * game.ts — BlockZ II core: run state, entities, systems (waves, stages, maps,
 * combat, bosses, pickups, upgrades, perks, talents, profiles), persistence.
 * Rendering lives in render.ts.
 */

import {
  CHARACTERS, WEAPONS, ZOMBIES, UPGRADES, PERKS, TALENTS, BOSSES, SYNERGY_META,
  type CharacterDef, type WeaponDef, type ZombieDef, type ZombieKind, type UpgradeDef,
  type BossDef, type MapDef, type MapObstacle, type PerkDef, type TalentDef,
  waveScale, isBossWave, waveSize, upgradeCost, bossForWave,
  stageForWave, mapForStage, xpNeed,
} from "./data";
import {
  DEFAULT_HUD_PREFS, Profiles, readHudPrefs, writeHudPrefs,
  type HudPrefs, type ProfileSave, type RunCheckpoint,
} from "./profiles";
import { CrowdGrid } from "./crowd";
import { bossRhythm, brokenRing, crookedFan, staggeredRing, type BossPose } from "./eclipseBoss";
import {
  LIVE_CROWD_LIMIT, MAX_ACTIVE_CARRIERS, buildFieldObjective, buildRushOffer, carrierBudget, configureRelayBranch,
  fieldPoint, fieldSchedule, findAltRelayPoint, reservePerPack, stepFieldObjective, stepRushOffer,
  type FieldKind, type FieldObjective, type PowerRouteChoice, type RushOffer,
} from "./survival";
import { AIM_DRAG_THRESHOLD, type Input2D } from "./input2d";
import type { AudioSystem } from "./audio";
import { storage } from "./storage";
import { bossPath, circleEntry, rectEntry, wavePressure, updateMastery, ORBITAL_KILLS, ORBITAL_MIN_WAVE } from "./escalation";

import { CAMPAIGN_MAPS, CAMPAIGN_WAVES, campaignRole, campaignWave } from "./campaign";
import { SeededRng, hashInts } from "./rng";
import { TACTICAL_PACTS, drawPactOffers, type TacticalPact } from "./pacts";

export type UiState =
  | "profile" | "profileNew" | "title" | "select" | "arsenal" | "talents" | "settings"
  | "perk" | "playing" | "shop" | "paused" | "gameover" | "confirmRestart";

const ARENA_W = 2600;
const ARENA_H = 1800;
const MAGNET_BASE = 95;
const CROWD_CAPACITY = 144;
type WaveEvent = "normal" | "rush" | "flank" | "bounty" | "toxic";
const EVENT_LABEL = {
  normal: "", rush: "موج هجوم", flank: "محاصره از دو جناح",
  bounty: "موج جایزه ×۲", toxic: "پاتک سمی",
} as const;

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
  flank: number;
  lane: number;
  chillT: number;
  warningT: number;
  warningRange: number;
  warningRadius: number;
  warningX: number;
  warningY: number;
  warningColor: string;
  nextPattern: number;
  bossPose: BossPose;
  poseT: number;
  bossEnraged: boolean;
  bossCycle: number;
  bossCooldown: number;
  bossSide: -1 | 1;
  bossFollowup: boolean;
  bossTargetDist: number;
  bossAnchor: Zombie | null;
  anchorOwner: Zombie | null;
  ritualPulse: number;
  wardT: number;
  markT: number;
  facing: number;
  minionsLeft: number;
  bossBurstsLeft: number;
  bossBeatT: number;
  bossPhaseAngle: number;
}

interface Bullet {
  alive: boolean;
  x: number; y: number;
  originX: number; originY: number;
  vx: number; vy: number;
  dmg: number;
  pierce: number;
  aoe: number;
  kb: number;
  color: string; tracer: string;
  life: number;
  lob: boolean;
  curve: number;
  chill: boolean;
  ricochet: number;
  vortex: boolean;
  hit: Set<Zombie>;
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
  kind?: "acid" | "shock" | "fire";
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

export interface MapGate {
  id: string;
  x: number; y: number; w: number; h: number;
  timer: number; cycle: number; warnAt: number; closeAt: number;
  state: "open" | "warning" | "closed";
  label: string;
}

export interface ArenaVent {
  id: string;
  x: number; y: number; r: number;
  timer: number; cycle: number; warnAt: number; activeAt: number;
  state: "idle" | "warning" | "active";
}

export interface LabQuarantine {
  id: string;
  x: number; y: number; r: number;
  timer: number; cycle: number; warnAt: number; activeAt: number;
  state: "safe" | "warning" | "active";
}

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
  dashArmed = 0;
  private sinceHurt = 0;
  private runSeed = 0;
  private waveEvent: WaveEvent = "normal";
  waveEventLabel = "";
  waveEventDescription = "";
  campaignMap = 1;
  selectedCampaignMap = 1;
  campaignWon = false;
  private clearedCampaignMaps = 0;
  private campaignPlan = campaignWave(0, 1, 0);
  private bankedEconomy: Pick<ProfileSave, "coins" | "gems" | "level" | "xp" | "talentPoints" | "totalKills"> | null = null;
  fieldObjective: FieldObjective | null = null;
  powerRoute: PowerRouteChoice = "none";
  shotRecoilT = 0;
  gridConduitAngle = 0;
  surgeRemaining = 0;
  private fieldPlan: FieldKind | null = null;
  private waveElapsed = 0;
  private mastery = 0;
  private killsAtWaveStart = 0;
  private pressure = wavePressure(1, 0, 0);
  private finalBossPhase = 0;
  private finalBossChain = 0;
  private bossRoute: { x: number; y: number }[] = [];
  private routeClock = 0;
  private routeGoal = { x: 0, y: 0 };
  orbitalCharge = 0;
  orbitalUsed = false;
  orbitalRing = 0;
  private surgeDone = false;
  private spawnedThisWave = 0;
  private carrierReinforcements = 0;
  private checkpoint: RunCheckpoint | null = null;
  private waveRng = new SeededRng(1);
  private shopRng = new SeededRng(1);
  nextWaveScreechBuff = 0;
  private waveScreechBoost = 0;
  foundryGates: MapGate[] = [];
  foundryVents: ArenaVent[] = [];
  labQuarantines: LabQuarantine[] = [];
  shieldT = 0;
  powerDmgT = 0; powerRateT = 0; powerSpeedT = 0;
  vacuumT = 0; doublerT = 0;
  nukeFlash = 0;
  coinsAtRunStart = 0;
  regenAcc = 0;

  primary: WeaponSlot | null = null;
  secondary: WeaponSlot | null = null;
  usingSecondary = false;
  upgrades: Record<string, number> = {};
  perks = new Set<string>();
  activePacts = new Set<string>();
  perkChoices: PerkDef[] = [];
  shopOffers: UpgradeDef[] = [];
  pactOffers: TacticalPact[] = [];
  pactTaken = false;
  reduceMotion = storage.get<boolean>("blockz2.reduceMotion", false);
  hudPrefs: HudPrefs = readHudPrefs();
  introSeen = false;
  tutorialSeen = false;
  introT = 0;
  bossIntroT = 0;
  storyBanner: { title: string; sub: string; color: string; ttl: number } | null = null;
  gridPower = 0.08;
  targetGridPower = 0.08;
  seenAimHint = false;
  seenDashHint = false;
  rushOffer: RushOffer | null = null;
  private rushPlanned = false;
  comboCount = 0;
  comboTimer = 0;
  bestCombo = 0;
  bossDefeated = false;
  private critEchoCd = 0;
  private coilT = 0;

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

  private readonly crowd = new CrowdGrid(ARENA_W, ARENA_H, CROWD_CAPACITY);
  zombies: Zombie[] = makePool(CROWD_CAPACITY, () => ({
    alive: false, x: 0, y: 0, kind: "walker", def: ZOMBIES.walker, boss: null, elite: false,
    hp: 0, maxHp: 0, speed: 0, hitCd: 0, shootCd: 0, flash: 0, phase: 0, spawnT: 0,
    kbx: 0, kby: 0, mode: 0, bs: 0, angle: 0, shieldUp: false, fuseT: 0, vortex: 0,
    flank: 0, lane: 0, chillT: 0, warningT: 0, warningRange: 0, warningRadius: 0, warningX: 0, warningY: 0,
    warningColor: "#ff8080", nextPattern: 0,
    bossPose: "idle", poseT: 0, bossEnraged: false, bossCycle: 0, bossCooldown: 0,
    bossSide: 1, bossFollowup: false, bossTargetDist: 0, bossAnchor: null, anchorOwner: null,
    ritualPulse: 0, wardT: 0, markT: 0, facing: 0, minionsLeft: 0, bossBurstsLeft: 0, bossBeatT: 0, bossPhaseAngle: 0,
  }));
  bullets: Bullet[] = makePool(240, () => ({
    alive: false, x: 0, y: 0, originX: 0, originY: 0, vx: 0, vy: 0, dmg: 0, pierce: 0, aoe: 0, kb: 0,
    color: "#fff", tracer: "#fff", life: 0, lob: false, curve: 0, chill: false, ricochet: 0, vortex: false, hit: new Set(),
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
  buttons: Array<{ x: number; y: number; w: number; h: number; onTap: () => void; state?: "normal" | "disabled" }> = [];
  pressedBtnIdx = -1;
  pressedBtnT = 0;
  focusedBtnIdx = -1;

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
    this.introSeen = !!d.introSeen;
    this.tutorialSeen = !!d.tutorialSeen;
    this.profileName = p.name;
    this.profileColor = p.color;
    this.clearedCampaignMaps = Number.isInteger(d.clearedCampaignMaps) ? Math.min(3, Math.max(0, d.clearedCampaignMaps!)) : 0;
    this.bankedEconomy = null;
    this.campaignWon = false;
    this.checkpoint = this.profiles.readCheckpoint(p.id);
    this.selectedCampaignMap = this.checkpointMap() || this.maxCampaignMap();
    this.campaignMap = this.selectedCampaignMap;
  }

  save(): void {
    const p = this.profiles.current;
    if (!p) return;
    if (this.state === "perk" || this.state === "shop") this.captureCheckpoint(this.wave + 1);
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
      introSeen: this.introSeen,
      tutorialSeen: this.tutorialSeen,
      clearedCampaignMaps: this.clearedCampaignMaps,
      campaignCheckpoint: this.checkpoint,
      ...(this.bankedEconomy ?? {}),
    };
    this.profiles.writeSave(p.id, d);
  }

  switchProfile(id: string): void {
    this.profiles.switchTo(id);
    this.state = "title";
    this.loadProfile();
    this.save();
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
    if (lvl >= def.max || this.talentPoints < 1 || (this.bankedEconomy && this.bankedEconomy.talentPoints < 1)) return false;
    this.talentPoints--;
    if (this.bankedEconomy) this.bankedEconomy.talentPoints--;
    this.talents[def.id] = lvl + 1;
    this.audio.sfx("talent");
    this.save();
    return true;
  }

  // ------------------------------------------------------------ derived stats

  toggleReduceMotion(): boolean {
    this.reduceMotion = !this.reduceMotion;
    storage.set("blockz2.reduceMotion", this.reduceMotion);
    this.audio.sfx("ui");
    return this.reduceMotion;
  }

  setBtnScale(v: number): void {
    this.hudPrefs = {
      ...this.hudPrefs,
      btnScale: Math.max(0.85, Math.min(1.3, Math.round(v * 20) / 20)),
    };
    writeHudPrefs(this.hudPrefs);
    this.audio.sfx("ui");
  }

  setBtnOpacity(v: number): void {
    this.hudPrefs = {
      ...this.hudPrefs,
      btnOpacity: Math.max(0.45, Math.min(1.0, Math.round(v * 20) / 20)),
    };
    writeHudPrefs(this.hudPrefs);
    this.audio.sfx("ui");
  }

  resetHudPrefs(): void {
    this.hudPrefs = { ...DEFAULT_HUD_PREFS };
    writeHudPrefs(this.hudPrefs);
    this.audio.sfx("ui");
  }

  resetAllSettings(): void {
    this.resetHudPrefs();
    this.audio.resetSettings?.();
    this.reduceMotion = false;
    storage.set("blockz2.reduceMotion", false);
  }

  openSettings(from: UiState = this.state): void {
    this.prevState = from;
    this.state = "settings";
    this.focusedBtnIdx = -1;
    this.audio.sfx("ui");
  }

  skipIntro(): void {
    this.introT = 0;
    this.introSeen = true;
    this.save();
    this.audio.sfx("ui");
  }

  private setStoryBanner(title: string, sub: string, color: string, ttl = 4.4): void {
    this.storyBanner = { title, sub, color, ttl };
  }

  private bumpCombo(n = 1): void {
    this.comboCount += n;
    this.comboTimer = 3.2;
    if (this.comboCount > this.bestCombo) this.bestCombo = this.comboCount;
  }

  runOutcome(): { badge: string; text: string; color: string } {
    if (this.bossDefeated) {
      return {
        badge: "پیروزی در بخش صنعتی",
        text: "«شبح شبکه» شکست خورد و رلهٔ اصلی این بخش دوباره روشن شد.",
        color: "#2ee6d6",
      };
    }
    if (this.powerRoute === "safe") {
      return {
        badge: "اتصال امن شبکه",
        text: "رلهٔ تثبیت‌گر متصل شد و بخش صنعتی پیش از سقوط روشن ماند.",
        color: "#2ee6d6",
      };
    }
    if (this.powerRoute === "risky") {
      return {
        badge: "اضافه‌بار شبکه",
        text: "رله با جریان پرریسک روشن شد؛ شبح شبکه موج پرشتاب‌تری فرستاد.",
        color: "#ff9f43",
      };
    }
    if (this.wave >= 5) {
      return {
        badge: "درگیری با شبح شبکه",
        text: "به هستهٔ خاموشی رسیدی؛ دَش و تکمیل ترکیب در موج ۵ راه نجات است.",
        color: "#ff3b4e",
      };
    }
    return {
      badge: "خاموشی پابرجاست",
      text: "برق بخش صنعتی وصل نشد؛ در موج ۳ تا ۴ رله را متصل کن تا شهر روشن شود.",
      color: "#9fb0c4",
    };
  }

  isOverclockActive(slot: WeaponSlot | null = this.activeSlot()): boolean {
    const lvl = this.upgrades["overclock"] ?? 0;
    if (lvl <= 0 || !slot || slot.ammo <= 0) return false;
    return slot.ammo <= Math.max(1, Math.ceil(slot.def.magSize * 0.25));
  }

  private pactMul(key: "dmgMul" | "rateMul" | "speedMul" | "bossDmgMul" | "coinMul" | "dashCdMul" | "magMul" | "healMul" | "medkitDropMul" | "enemyDmgMul" | "enemySpeedMul" | "enemyHpMul" | "specialDmgMul"): number {
    let mul = 1;
    for (const id of this.activePacts) {
      const p = TACTICAL_PACTS.find(x => x.id === id);
      if (p && typeof p[key] === "number") mul *= p[key]!;
    }
    return mul;
  }
  private pactSum(key: "extraPierce" | "extraProj" | "critBonus" | "armorBonus" | "eliteBonus"): number {
    let sum = 0;
    for (const id of this.activePacts) {
      const p = TACTICAL_PACTS.find(x => x.id === id);
      if (p && typeof p[key] === "number") sum += p[key]!;
    }
    return sum;
  }
  magSizeFor(def: WeaponDef): number {
    return Math.max(1, Math.round(def.magSize * this.pactMul("magMul")));
  }

  dmgMul(): number {
    return (1 + 0.15 * (this.upgrades["dmg"] ?? 0) + 0.04 * this.talentLevel("t_dmg")) *
      (this.powerDmgT > 0 ? 1.5 : 1) * this.pactMul("dmgMul");
  }
  rateMul(): number {
    const ovc = this.isOverclockActive() ? 1 + 0.30 * (this.upgrades["overclock"] ?? 0) : 1;
    return (1 + 0.12 * (this.upgrades["rate"] ?? 0) + 0.03 * this.talentLevel("t_rate")) *
      (this.powerRateT > 0 ? 1.5 : 1) * ovc * this.pactMul("rateMul");
  }
  speedMul(): number {
    return (1 + 0.08 * (this.upgrades["speed"] ?? 0)) * (this.powerSpeedT > 0 ? 1.4 : 1) *
      (this.perks.has("feet") ? 1.1 : 1) * this.pactMul("speedMul");
  }
  magnetR(): number {
    return MAGNET_BASE * (1 + 0.4 * (this.upgrades["magnet"] ?? 0)) *
      (this.perks.has("greed") ? 1.6 : 1);
  }
  extraProjectiles(): number {
    return (this.upgrades["multi"] ?? 0) + this.pactSum("extraProj");
  }
  extraPierce(): number {
    return (this.upgrades["pierce"] ?? 0) + this.pactSum("extraPierce");
  }
  critChance(): number {
    const ovc = this.isOverclockActive() ? 0.20 * (this.upgrades["overclock"] ?? 0) : 0;
    return Math.min(0.85, 0.07 * (this.upgrades["crit"] ?? 0) + 0.02 * this.talentLevel("t_crit") +
      (this.char.passive === "crit" ? 0.1 : 0) + ovc + this.pactSum("critBonus"));
  }
  armor(): number {
    return Math.min(0.55, 0.02 * this.talentLevel("t_armor") +
      (this.char.passive === "armor" ? 0.1 : 0) + (this.perks.has("tough") ? 0.1 : 0) + this.pactSum("armorBonus"));
  }
  regenRate(): number {
    return 0.35 * (this.upgrades["regen"] ?? 0) + 0.12 * this.talentLevel("t_regen") +
      (this.char.passive === "regen" ? 0.13 : 0);
  }
  coinMul(): number {
    return (1 + 0.08 * this.talentLevel("t_coin")) *
      (this.char.passive === "coin" ? 1.1 : 1) *
      (this.perks.has("merchant") ? 1.25 : 1) * (this.doublerT > 0 ? 2 : 1) * this.pactMul("coinMul");
  }
  xpMul(): number {
    return 1 + 0.1 * this.talentLevel("t_xp");
  }
  dashCdMax(): number {
    return Math.max(0.65, this.char.dashCd *
      (1 - 0.04 * this.talentLevel("t_dash")) *
      (this.char.passive === "volt" ? 0.8 : 1) *
      (1 - 0.1 * (this.upgrades["dash"] ?? 0)) * this.pactMul("dashCdMul"));
  }
  activeSlot(): WeaponSlot | null {
    return this.usingSecondary && this.secondary ? this.secondary : this.primary;
  }

  computeBuildPower(): number {
    const w = this.primary?.def ?? WEAPONS[0];
    const starterDps = 13 * 3.6;
    const wDps = w.damage * w.fireRate * (1 + Math.max(0, w.projectiles - 1) * 0.55) *
      (1 + Math.min(3, w.pierce) * 0.2 + (w.aoe > 0 ? 0.45 : 0) + (w.special !== "none" ? 0.28 : 0));
    const weaponTier = Math.max(0, Math.min(0.42, (wDps / starterDps - 1) / 3.4));
    const statPower = (this.dmgMul() - 1) * 0.25 + (this.rateMul() - 1) * 0.28 +
      this.critChance() * 0.25 + this.extraPierce() * 0.06 + this.extraProjectiles() * 0.11;
    const modIds = [
      "overclock", "tesla_coil", "frost_nova", "shatter_crowd",
      "tempo_shot", "crit_echo", "dash_nova", "close_quarters", "chain_mark", "chain_arc", "shrapnel",
    ];
    let modLevels = 0;
    for (const id of modIds) modLevels += this.upgrades[id] ?? 0;
    let synergies = 0;
    for (const u of UPGRADES) {
      if ((this.upgrades[u.id] ?? 0) > 0 && u.synergyRequires?.some(r => (this.upgrades[r] ?? 0) > 0)) synergies++;
    }
    const modPower = Math.min(0.36, modLevels * 0.042 + synergies * 0.05);
    const perkPactPower = Math.min(0.22, this.perks.size * 0.025 + this.activePacts.size * 0.045);
    const hpRatio = this.hp / Math.max(1, this.maxHp);
    const relief = hpRatio < 0.4 ? -0.10 : 0;
    const rawPower = Math.max(0, Math.min(1, weaponTier + statPower + modPower + perkPactPower));
    return Math.max(0, rawPower + relief);
  }

  activeObstacles(): Array<{ x: number; y: number; w: number; h: number }> {
    if (this.obstacles.length === 0) return this.obstacles;
    const closed: Array<{ x: number; y: number; w: number; h: number }> = [];
    for (const g of this.foundryGates) if (g.state === "closed") closed.push(g);
    return closed.length > 0 ? [...this.obstacles, ...closed] : this.obstacles;
  }

  // ------------------------------------------------------------ run lifecycle

  maxCampaignMap(): number { return Math.min(CAMPAIGN_MAPS.length, this.clearedCampaignMaps + 1); }
  completedCampaignMaps(): number { return this.clearedCampaignMaps; }
  selectCampaignMap(id: number): boolean {
    if (!Number.isInteger(id) || id < 1 || id > this.maxCampaignMap()) return false;
    this.selectedCampaignMap = id;
    return true;
  }
  checkpointWave(): number { return this.checkpoint?.wave ?? 0; }
  checkpointMap(): number { return this.checkpoint ? this.checkpoint.campaignMap ?? 1 : 0; }

  checkpointIntermission(): "perk" | "shop" | null {
    return this.checkpoint?.intermission?.state ?? null;
  }

  requestStartRun(): void {
    if (this.checkpoint) {
      this.focusedBtnIdx = -1;
      this.buttons = [];
      this.state = "confirmRestart";
    } else this.startRun();
  }

  private restoreBankedEconomy(): void {
    if (!this.bankedEconomy) return;
    const c = this.bankedEconomy;
    this.wallet.coins = c.coins; this.wallet.gems = c.gems;
    this.level = c.level; this.xp = c.xp; this.talentPoints = c.talentPoints;
    this.totalKills = c.totalKills;
    this.bankedEconomy = null;
  }

  startRun(): void {
    this.restoreBankedEconomy();
    this.campaignMap = Number.isInteger(this.selectedCampaignMap) && this.selectedCampaignMap >= 1 && this.selectedCampaignMap <= this.maxCampaignMap() ? this.selectedCampaignMap : 1;
    this.runSeed = (Math.random() * 0x7fffffff) | 0;
    this.resetRun(this.selectedChar, this.selectedWeapon);
    this.nextWave();
  }

  resumeRun(): boolean {
    const c = this.checkpoint;
    const campaignMap = this.checkpointMap();
    if (!c || campaignMap > this.maxCampaignMap() || !["title", "select", "gameover"].includes(this.state)) return false;
    this.restoreBankedEconomy();
    this.campaignMap = campaignMap;
    this.selectedCampaignMap = campaignMap;
    this.runSeed = c.seed;
    this.resetRun(c.charId, c.weaponId);
    this.wave = c.wave - 1;
    this.hp = c.hp; this.maxHp = c.maxHp;
    this.kills = c.kills; this.score = c.score;
    const valid = UPGRADES.filter(u => Number.isInteger(c.upgrades[u.id]) && c.upgrades[u.id] >= 0);
    this.upgrades = Object.fromEntries(valid.map(u => [u.id, Math.min(u.max, c.upgrades[u.id])]));
    this.perks = new Set(c.perks.filter(id => PERKS.some(p => p.id === id)));
    this.activePacts = new Set((c.activePacts ?? []).filter(id => TACTICAL_PACTS.some(p => p.id === id)));
    this.nextWaveScreechBuff = typeof c.nextWaveScreechBuff === "number" && Number.isFinite(c.nextWaveScreechBuff)
      ? Math.max(0, Math.min(4, Math.floor(c.nextWaveScreechBuff))) : 0;
    if (this.primary && typeof c.primaryAmmo === "number" && Number.isFinite(c.primaryAmmo)) {
      this.primary.ammo = Math.min(this.magSizeFor(this.primary.def), Math.max(0, Math.floor(c.primaryAmmo)));
    }
    const secondary = WEAPONS.find(w => w.id === c.secondaryId);
    if (secondary && c.secondaryAmmo > 0) {
      this.secondary = this.makeSlot(secondary, true);
      this.secondary.ammo = Math.min(this.magSizeFor(secondary), c.secondaryAmmo);
      this.usingSecondary = !!c.secondarySelected;
    }
    if (typeof c.x === "number" && Number.isFinite(c.x)) this.px = Math.max(30, Math.min(ARENA_W - 30, c.x));
    if (typeof c.y === "number" && Number.isFinite(c.y)) this.py = Math.max(30, Math.min(ARENA_H - 30, c.y));
    this.targetGridPower = c.powerRoute === "safe" ? 0.58 : c.powerRoute === "risky" ? 0.80 : 0.08;
    this.gridPower = this.targetGridPower;
    this.bestCombo = typeof c.bestCombo === "number" && Number.isFinite(c.bestCombo) ? Math.max(0, c.bestCombo) : 0;
    this.powerRoute = c.powerRoute === "safe" || c.powerRoute === "risky" ? c.powerRoute : "none";
    this.mastery = typeof c.mastery === "number" && Number.isFinite(c.mastery) ? Math.min(1, Math.max(0, c.mastery)) : 0;
    this.orbitalCharge = typeof c.orbitalCharge === "number" && Number.isFinite(c.orbitalCharge) ?
      Math.min(ORBITAL_KILLS, Math.max(0, Math.floor(c.orbitalCharge))) : 0;
    const between = c.version === 2 ? c.intermission : undefined;
    if (between && this.wave >= 1 && (between.state === "perk" || between.state === "shop")) {
      this.shopRng.seed(
        typeof between.rngState === "number" && Number.isFinite(between.rngState)
          ? between.rngState
          : hashInts(this.runSeed, this.campaignMap, this.wave, 0x5599),
      );
      if (typeof between.rngState === "number" && Number.isFinite(between.rngState)) {
        this.shopRng.state = (between.rngState >>> 0) || 1;
      }
      const offerIds = Array.isArray(between.offerIds) ? between.offerIds.slice(0, 3) : [];
      this.shopOffers = offerIds.flatMap(id => UPGRADES.filter(u => u.id === id));
      if (!this.shopOffers.length) this.generateShopOffers();
      const perkIds = Array.isArray(between.perkIds) ? between.perkIds.slice(0, 3) : [];
      this.perkChoices = perkIds.flatMap(id => PERKS.filter(p => p.id === id && !this.perks.has(id)));
      const sane = (n: number) => Number.isInteger(n) ? Math.min(1000, Math.max(0, n)) : 0;
      this.shopRerolls = sane(between.rerolls);
      this.healsBought = sane(between.heals); this.cratesBought = sane(between.crates);
      this.shopTradeDone = between.weaponTrade === true;
      this.pactTaken = between.pactTaken === true;
      const pactIds = Array.isArray(between.pactIds) ? between.pactIds.slice(0, 2) : null;
      this.pactOffers = pactIds
        ? pactIds.flatMap(id => TACTICAL_PACTS.filter(p => p.id === id && !this.activePacts.has(id)))
        : drawPactOffers(this.activePacts, this.wave, this.shopRng);
      this.state = between.state === "perk" && this.perkChoices.length ? "perk" : "shop";
      this.save();
    } else {
      this.nextWave(typeof c.waveRngState === "number" && Number.isFinite(c.waveRngState) ? c.waveRngState : undefined);
    }
    return true;
  }

  private setCheckpoint(value: RunCheckpoint | null): void {
    this.checkpoint = value;
  }

  private captureCheckpoint(wave: number): void {
    if (!this.primary || wave < 1 || wave > CAMPAIGN_WAVES || this.hp <= 0) return;
    this.setCheckpoint({
      version: 2, campaignMap: this.campaignMap, wave, seed: this.runSeed,
      charId: this.char.id, weaponId: this.primary.def.id, primaryAmmo: this.primary.ammo,
      secondaryId: this.secondary?.def.id ?? null,
      secondaryAmmo: this.secondary?.ammo ?? 0, secondarySelected: this.usingSecondary,
      hp: this.hp, maxHp: this.maxHp, score: this.score, kills: this.kills,
      x: this.px, y: this.py, bestCombo: this.bestCombo,
      upgrades: { ...this.upgrades }, perks: [...this.perks],
      activePacts: [...this.activePacts],
      nextWaveScreechBuff: this.nextWaveScreechBuff,
      waveRngState: this.waveRng.state,
      powerRoute: this.powerRoute, mastery: this.mastery, orbitalCharge: this.orbitalCharge,
      ...((this.state === "perk" || this.state === "shop") ? {
        intermission: {
          state: this.state, perkIds: this.perkChoices.map(p => p.id), offerIds: this.shopOffers.map(u => u.id),
          rerolls: this.shopRerolls, heals: this.healsBought, crates: this.cratesBought, weaponTrade: this.shopTradeDone,
          pactIds: this.pactOffers.map(p => p.id), pactTaken: this.pactTaken, rngState: this.shopRng.state,
        },
      } : {}),
    });
  }

  private resetRun(charId: string, weaponId: string): void {
    this.campaignWon = false;
    this.char = CHARACTERS.find((c) => c.id === charId) ?? CHARACTERS[0];
    const wdef = WEAPONS.find((w) => w.id === weaponId) ?? WEAPONS[0];
    this.px = ARENA_W / 2; this.py = ARENA_H / 2;
    this.pvx = 0; this.pvy = 0;
    this.aim = -Math.PI / 2;
    this.maxHp = this.char.hp + 6 * this.talentLevel("t_hp");
    this.hp = this.maxHp;
    this.hurt = 0; this.iframes = 0;
    this.dashT = 0; this.dashCd = 0; this.dashArmed = 0; this.sinceHurt = 0;
    this.powerRoute = "none";
    this.shotRecoilT = 0;
    this.gridConduitAngle = 0;
    this.shieldT = 0; this.powerDmgT = 0; this.powerRateT = 0; this.powerSpeedT = 0;
    this.vacuumT = 0; this.doublerT = 0; this.nukeFlash = 0;
    this.activePacts.clear();
    this.primary = this.makeSlot(wdef, false);
    this.secondary = null;
    this.usingSecondary = false;
    this.upgrades = {};
    this.perks.clear();
    this.perkChoices = [];
    this.shopOffers = [];
    this.pactOffers = [];
    this.pactTaken = false;
    this.nextWaveScreechBuff = 0;
    this.shopRerolls = 0;
    this.coilT = 0;
    this.critEchoCd = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.mastery = 0;
    this.orbitalCharge = 0;
    this.orbitalUsed = false;
    this.orbitalRing = 0;
    this.bossDefeated = false;
    this.rushOffer = null;
    this.rushPlanned = false;
    this.gridPower = 0.08;
    this.targetGridPower = 0.08;
    this.bossIntroT = 0;
    this.storyBanner = null;
    this.introT = this.introSeen ? 0 : 7.2;
    if (!this.introSeen) this.introSeen = true;
    this.seenAimHint = this.tutorialSeen;
    this.seenDashHint = this.tutorialSeen;
    this.focusedBtnIdx = -1;
    this.input.clearPointers?.();
    this.wave = 0;
    this.stage = 1;
    this.map = CAMPAIGN_MAPS[this.campaignMap - 1].arena;
    this.obstacles = this.map.obstacles;
    this.applyMapDecor();
    this.kills = 0;
    this.score = 0;
    this.bossAlive = false;
    this.bossRef = null;
    this.coinsAtRunStart = this.wallet.coins;
    this.regenAcc = 0;
    this.clearPools();
    this.prevState = "title";
    this.state = "playing";
    this.audio.startMusic(1, this.campaignMap - 1);
    this.collideObstaclesPlayer();
  }

  private clearPools(): void {
    for (const z of this.zombies) z.alive = false;
    for (const b of this.bullets) b.alive = false;
    for (const b of this.ebullets) b.alive = false;
    for (const p of this.pickups) p.alive = false;
    for (const p of this.particles) p.alive = false;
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
    return { def, ammo: this.magSizeFor(def), fireT: 0, reloadT: 0, temp };
  }

  private nextWave(restoreRngState?: number): void {
    if (this.wave >= CAMPAIGN_WAVES) return;
    this.wave++;
    this.waveRng.seed(this.runSeed, this.campaignMap, this.wave, 0x7711);
    if (typeof restoreRngState === "number" && Number.isFinite(restoreRngState)) {
      this.waveRng.state = (restoreRngState >>> 0) || 1;
    }
    this.pactOffers = [];
    this.pactTaken = false;
    this.campaignPlan = campaignWave(this.campaignMap - 1, this.wave, this.runSeed);
    // Expiring effects do not carry across a wave entrance.
    this.hurt = 0; this.iframes = 0; this.sinceHurt = 0; this.regenAcc = 0;
    this.pvx = 0; this.pvy = 0; this.aim = -Math.PI / 2;
    this.dashCd = 0; this.dashT = 0; this.dashArmed = 0;
    this.shieldT = 0; this.powerDmgT = 0; this.powerRateT = 0; this.powerSpeedT = 0;
    this.vacuumT = 0; this.doublerT = 0; this.nukeFlash = 0; this.orbitalRing = 0;
    this.coilT = 0; this.critEchoCd = 0; this.comboCount = 0; this.comboTimer = 0;
    for (const weapon of [this.primary, this.secondary]) if (weapon) { weapon.fireT = 0; weapon.reloadT = 0; }
    this.killsAtWaveStart = this.kills;
    this.orbitalUsed = false;
    this.waveScreechBoost = this.nextWaveScreechBuff;
    this.nextWaveScreechBuff = 0;
    const build = this.computeBuildPower();
    this.pressure = wavePressure(this.campaignPlan.threatWave, this.mastery, build);
    if (this.waveScreechBoost > 0) {
      this.pressure = {
        ...this.pressure,
        reserves: this.pressure.reserves + this.waveScreechBoost * 9,
        interval: Math.max(0.55, this.pressure.interval * (1 - this.waveScreechBoost * 0.06)),
        specialistWeight: this.pressure.specialistWeight + this.waveScreechBoost * 0.45,
      };
    }
    this.waveEvent = this.campaignPlan.event.kind;
    this.waveEventLabel = this.campaignPlan.event.label;
    this.waveEventDescription = this.campaignPlan.event.desc;
    this.fieldObjective = null;
    this.rushOffer = null;
    this.fieldPlan = fieldSchedule(this.runSeed, this.wave);
    // Single power-route choice across Waves 2..4: if skipped on Wave 3, offer once more on Wave 4; never offer twice.
    if (this.wave === 4 && this.powerRoute === "none") this.fieldPlan = "relay";
    else if (this.wave <= 4 && this.powerRoute !== "none" && this.fieldPlan === "relay") this.fieldPlan = "cache";
    this.rushPlanned = !isBossWave(this.wave) && (this.wave === 2 || this.wave >= 4);
    if (isBossWave(this.wave)) this.gridConduitAngle = (this.runSeed % 8) * (Math.PI / 4);
    this.waveElapsed = 0; this.surgeRemaining = 0; this.surgeDone = false;
    this.spawnedThisWave = 0;
    this.carrierReinforcements = carrierBudget(this.wave);
    const newStage = stageForWave(this.wave);
    const oldMap = this.map;
    this.stage = newStage;
    this.map = this.campaignPlan.map;
    this.obstacles = this.map.obstacles;
    this.initSectorMechanics();
    if (oldMap.id !== this.map.id) {
      this.applyMapDecor();
      this.stageBannerT = 3.2;
      this.audio.sfx("wave");
    }
    this.collideObstaclesPlayer();
    this.updateCamera(1);
    this.bossRef = null;
    this.bossAlive = false;
    this.bossDefeated = false;
    this.zombiesLeft = isBossWave(this.wave) ? Math.round((waveSize(this.campaignPlan.threatWave) + this.pressure.reserves * 0.48) * 0.46) :
      Math.round((waveSize(this.campaignPlan.threatWave) + this.pressure.reserves) * this.campaignPlan.event.density);
    this.spawnT = 0.76;
    this.resetCrateCost();
    this.waveBannerT = 2.4;
    this.storyBanner = null;
    if (this.waveScreechBoost > 0) {
      this.setStoryBanner(
        `هشدار جیغ تقویت ×${this.waveScreechBoost}`,
        "فریاد موج قبل گلهٔ متخصص بیشتری به این نبرد کشاند!",
        "#e14dff",
        4.2,
      );
    } else if (this.wave === 1) {
      const msg = this.map.id === "foundry"
        ? "دروازه‌های حرارتی و دریچه‌های مذاب زمان‌بندی دارند — از مسیر باز رد شو."
        : this.map.id === "lab"
        ? "ناحیه‌های قرنطینه جابه‌جا می‌شوند و دیوارهای آزمایشگاه مسیر را عوض می‌کنند."
        : "خاموشی کامل — رلهٔ بخش صنعتی را پیدا کن تا شهر روشن شود.";
      this.setStoryBanner("اتصال رادیویی کنترل", msg, CAMPAIGN_MAPS[this.campaignMap - 1].accent, 4.6);
    }
    if (isBossWave(this.wave)) {
      this.spawnBoss();
      this.bossIntroT = 2.5;
      const boss = this.campaignPlan.boss ?? bossForWave(this.wave);
      if (boss) this.setStoryBanner("هشدار: " + boss.faName, boss.desc, boss.colors.glow, 4.4);
      this.audio.sfx("boss");
      this.audio.sfx("alert");
      this.audio.startMusic(2, this.campaignMap - 1);
    } else {
      this.audio.sfx("wave");
      this.audio.startMusic(1, this.campaignMap - 1);
    }
    this.captureCheckpoint(this.wave);
    this.bankedEconomy = {
      coins: this.wallet.coins, gems: this.wallet.gems, level: this.level, xp: this.xp,
      talentPoints: this.talentPoints, totalKills: this.totalKills,
    };
    this.save();
  }

  // ------------------------------------------------------------ update

  update(dt: number): void {
    this.time += dt;
    if (this.pressedBtnT > 0) {
      this.pressedBtnT = Math.max(0, this.pressedBtnT - dt);
      if (this.pressedBtnT === 0) this.pressedBtnIdx = -1;
    }
    if (this.input.consume("Escape")) this.onEscape();
    if (this.input.consume("KeyM")) { this.audio.toggleMute(); this.audio.sfx("ui"); }

    // Keyboard button focus navigation for accessibility across menu states
    if (this.state !== "playing" && this.state !== "profileNew" && this.buttons.length > 0) {
      if (this.input.consume("Tab") || this.input.consume("ArrowDown") || this.input.consume("ArrowRight")) {
        this.focusedBtnIdx = (this.focusedBtnIdx + 1) % this.buttons.length;
      } else if (this.input.consume("ArrowUp") || this.input.consume("ArrowLeft")) {
        this.focusedBtnIdx = this.focusedBtnIdx <= 0 ? this.buttons.length - 1 : this.focusedBtnIdx - 1;
      } else if (this.focusedBtnIdx >= 0 && this.focusedBtnIdx < this.buttons.length &&
          (this.input.consume("Enter") || this.input.consume("Space"))) {
        const b = this.buttons[this.focusedBtnIdx];
        this.pressedBtnIdx = this.focusedBtnIdx;
        this.pressedBtnT = 0.14;
        b.onTap();
        this.input.endStep();
        return;
      }
    } else if (this.state === "playing") {
      this.focusedBtnIdx = -1;
    }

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
        if (this.input.consume("Space") || this.input.consume("Enter")) this.requestStartRun();
        break;
      case "profileNew": this.updateProfileNew(); break;
      case "paused": if (this.input.consume("Space")) this.togglePause(); break;
      case "settings":
        if (this.input.consume("Space")) { this.audio.sfx("ui"); this.state = this.prevState; }
        break;
      case "gameover":
        if (this.input.consume("Space") || this.input.consume("Enter")) { this.audio.sfx("ui"); this.state = "select"; }
        break;
      default: break;
    }

    this.input.captureText = this.state === "profileNew";

    // ambient particles on menus (disabled in Reduce Motion mode)
    if (this.state !== "playing" && this.state !== "shop") {
      if (!this.reduceMotion && ((this.time * 60) | 0) % 6 === 0) {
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
    this.input.clearPointers?.();
    if (this.state === "playing" || this.state === "paused") this.togglePause();
    else if (this.state === "settings") {
      this.audio.sfx("ui");
      this.state = this.prevState;
    } else if (this.state === "talents" && this.prevState === "paused") {
      this.audio.sfx("ui");
      this.state = "paused";
    } else if (this.state === "confirmRestart") {
      this.focusedBtnIdx = -1;
      this.state = "select";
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
    if (this.state !== "playing" && this.state !== "paused") return;
    this.input.clearPointers?.();
    this.focusedBtnIdx = -1;
    // prevState is a submenu return address (settings/talents), not a live-run state.
    this.state = this.state === "paused" ? "playing" : "paused";
    this.audio.sfx("ui");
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
      this.dashArmed = 1.55;
      this.iframes = Math.max(this.iframes, 0.3);
      if (!this.seenDashHint) {
        this.seenDashHint = true;
        if (this.seenAimHint && !this.tutorialSeen) { this.tutorialSeen = true; this.save(); }
      }
      this.audio.sfx("dash");
      for (let i = 0; i < 10; i++) this.spawnParticle(this.px, this.py, "#c084ff", 3, 60, 0.4);
      const novaLvl = this.upgrades["dash_nova"] ?? 0;
      if (novaLvl > 0) {
        const novaR = 120 + novaLvl * 22;
        const novaDmg = (26 + novaLvl * 18) * this.dmgMul();
        for (const z of this.zombies) {
          if (!z.alive || z.spawnT > 0) continue;
          const zdx = z.x - this.px, zdy = z.y - this.py;
          const dist = Math.hypot(zdx, zdy);
          if (dist < novaR + z.def.radius) {
            this.damageZombie(z, novaDmg, (zdx / (dist || 1)) * 260, (zdy / (dist || 1)) * 260);
          }
        }
        const active = this.activeSlot();
        if (active && !active.temp) {
          active.reloadT = 0;
          active.ammo = Math.min(this.magSizeFor(active.def), active.ammo + 2 * novaLvl);
        }
        for (let i = 0; i < 14; i++) this.spawnParticle(this.px, this.py - 10, "#e5b3ff", 4, 210, 0.35);
        this.addText(this.px, this.py - 44, "موجِ دَش!", "#e5b3ff");
      }
      const frostLvl = this.upgrades["frost_nova"] ?? 0;
      if (frostLvl > 0) {
        const frostR = 135 + frostLvl * 22;
        for (const z of this.zombies) {
          if (!z.alive || z.spawnT > 0) continue;
          const zdx = z.x - this.px, zdy = z.y - this.py;
          const dist = Math.hypot(zdx, zdy);
          if (dist < frostR + z.def.radius) {
            z.chillT = Math.max(z.chillT, 1.8 + 0.4 * frostLvl);
            this.damageZombie(z, (12 + frostLvl * 8) * this.dmgMul(), (zdx / (dist || 1)) * 150, (zdy / (dist || 1)) * 150);
          }
        }
        for (let i = 0; i < 12; i++) this.spawnParticle(this.px, this.py - 10, "#67efff", 3.5, 190, 0.38);
        this.addText(this.px, this.py - 56, "موج یخی!", "#67efff");
      }
    }

    this.px += this.pvx * dt;
    this.py += this.pvy * dt;
    this.px = Math.max(30, Math.min(ARENA_W - 30, this.px));
    this.py = Math.max(30, Math.min(ARENA_H - 30, this.py));
    this.collideObstaclesPlayer();

    // --- aim
    if (inp.aim.active) {
      if (!this.seenAimHint) {
        this.seenAimHint = true;
        if (this.seenDashHint && !this.tutorialSeen) { this.tutorialSeen = true; this.save(); }
      }
      const dx = inp.aim.x - inp.aim.ox;
      const dy = inp.aim.y - inp.aim.oy;
      if (inp.aim.dragged || Math.hypot(dx, dy) > AIM_DRAG_THRESHOLD) {
        inp.aim.dragged = true;
        if (Math.hypot(dx, dy) > 4) this.aim = Math.atan2(dy, dx);
      } else {
        const wx = inp.aim.x + this.camX;
        const wy = inp.aim.y + this.camY;
        const adx = wx - this.px;
        const ady = wy - this.py;
        if (Math.hypot(adx, ady) > 4) this.aim = Math.atan2(ady, adx);
      }
    } else if (inp.mouseX !== null && inp.mouseY !== null && !inp.isTouchDevice) {
      const wx = inp.mouseX + this.camX;
      const wy = inp.mouseY + this.camY;
      this.aim = Math.atan2(wy - this.py, wx - this.px);
    }

    if (inp.consume("KeyE")) this.activateOrbital();

    // --- firing
    const wantFire = inp.mouseDown || inp.aim.active;
    const slot = this.activeSlot();
    if (slot) {
      slot.fireT -= dt;
      if (slot.reloadT > 0) {
        slot.reloadT -= dt;
        if (slot.reloadT <= 0) {
          slot.ammo = this.magSizeFor(slot.def);
          this.audio.sfx("reload");
        }
      } else if (wantFire && slot.fireT <= 0) {
        if (slot.ammo <= 0) {
          this.startReload(slot);
        } else {
          this.fire(slot);
        }
      }
      if (inp.consume("KeyR") && !slot.temp && slot.reloadT <= 0 && slot.ammo < this.magSizeFor(slot.def)) this.startReload(slot);
      if (slot.temp && slot.ammo <= 0 && slot.reloadT <= 0) {
        if (slot === this.secondary) { this.secondary = null; this.usingSecondary = false; }
        else this.primary = null;
        this.audio.sfx("ui");
      }
    }
    if (inp.consume("KeyQ") || inp.consume("Digit1") || inp.consume("Digit2")) this.swapWeapon();

    // --- timers & narrative easing
    this.iframes -= dt;
    this.shotRecoilT = Math.max(0, this.shotRecoilT - dt * 8.5);
    this.dashArmed = Math.max(0, this.dashArmed - dt);
    this.critEchoCd = Math.max(0, this.critEchoCd - dt);
    this.sinceHurt += dt;
    this.hurt = Math.max(0, this.hurt - dt * 3);
    this.shieldT -= dt;
    this.powerDmgT -= dt;
    this.powerRateT -= dt;
    this.powerSpeedT -= dt;
    this.vacuumT -= dt;
    this.doublerT -= dt;
    this.nukeFlash = Math.max(0, this.nukeFlash - dt * 1.8);
    this.orbitalRing = Math.max(0, this.orbitalRing - dt * 1.35);
    this.shakeT = Math.max(0, this.shakeT - dt);
    if (this.waveBannerT > 0) this.waveBannerT -= dt;
    if (this.stageBannerT > 0) this.stageBannerT -= dt;
    if (this.introT > 0) this.introT = Math.max(0, this.introT - dt);
    if (this.bossIntroT > 0) this.bossIntroT = Math.max(0, this.bossIntroT - dt);
    if (this.storyBanner) {
      this.storyBanner.ttl -= dt;
      if (this.storyBanner.ttl <= 0) this.storyBanner = null;
    }
    this.gridPower += (this.targetGridPower - this.gridPower) * Math.min(1, dt * 2.8);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }

    // --- passive tesla coil defense upgrade
    const coilLvl = this.upgrades["tesla_coil"] ?? 0;
    if (coilLvl > 0) {
      this.coilT -= dt;
      if (this.coilT <= 0) {
        const range = 155 + coilLvl * 20;
        let nearest: Zombie | null = null;
        let bestD = range;
        for (const z of this.zombies) {
          if (!z.alive || z.spawnT > 0) continue;
          const d = Math.hypot(z.x - this.px, z.y - this.py);
          if (d < bestD) { bestD = d; nearest = z; }
        }
        if (nearest) {
          this.coilT = Math.max(0.95, 1.8 - (coilLvl - 1) * 0.3);
          const bb = obtain(this.beams);
          if (bb) {
            bb.x1 = this.px; bb.y1 = this.py - 16;
            bb.x2 = nearest.x; bb.y2 = nearest.y - 12;
            bb.life = bb.maxLife = 0.18; bb.color = "#7de3ff"; bb.width = 3.5;
          }
          const dx = nearest.x - this.px, dy = nearest.y - this.py, d = Math.hypot(dx, dy) || 1;
          this.damageZombie(nearest, (22 + coilLvl * 16) * this.dmgMul(), (dx / d) * 90, (dy / d) * 90);
          for (let i = 0; i < 3; i++) this.spawnParticle(nearest.x, nearest.y - 10, "#7de3ff", 2, 110, 0.2);
        } else {
          this.coilT = 0.2;
        }
      }
    }

    // --- regen (rebalanced at higher wave pressure)
    const regen = this.sinceHurt >= 6 ? this.regenRate() * (1 - 0.55 * this.pressure.intensity) : 0;
    if (regen > 0 && this.hp < this.maxHp) {
      this.regenAcc += regen * dt;
      if (this.regenAcc >= 1) {
        this.hp = Math.min(this.maxHp, this.hp + Math.floor(this.regenAcc));
        this.regenAcc %= 1;
      }
    }

    this.waveElapsed += dt;
    if (this.surgeRemaining > 0) {
      this.surgeRemaining = Math.max(0, this.surgeRemaining - dt);
      if (this.surgeRemaining === 0) this.waveEventLabel = EVENT_LABEL[this.waveEvent];
    }

    // Ordinary packs reuse the fixed-size pool and never exceed the live cap.
    if (this.zombiesLeft > 0) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        const live = this.aliveZombieCount();
        if (!this.surgeDone && this.wave >= 4 && !isBossWave(this.wave) &&
            this.waveElapsed >= 25 && this.zombiesLeft >= 8 && live <= LIVE_CROWD_LIMIT - 8) {
          this.surgeDone = true;
          this.surgeRemaining = 7.5;
          this.waveEventLabel = EVENT_LABEL[this.waveEvent] ? `${EVENT_LABEL[this.waveEvent]} · فشار نهایی` : "فشار نهایی";
          this.audio.sfx("wave");
          this.addText(this.px, this.py - 52, "فشار نهایی!", "#ffa483");
        }
        const surge = this.waveEvent === "rush" || this.surgeRemaining > 0 ||
          (this.wave >= 18 && this.pressure.intensity > 0.18 && this.spawnedThisWave % 12 < 5);
        const pack = reservePerPack(this.zombiesLeft, live, this.waveRng.next(), surge);
        let spawned = 0;
        for (let i = 0; i < pack; i++) if (this.spawnZombie()) spawned++;
        this.zombiesLeft -= spawned;
        const factor = this.surgeRemaining > 0 ? 0.73 : 1;
        this.spawnT = pack > 0 ? Math.max(0.39, 1.05 - this.wave * 0.041) * (0.82 + this.waveRng.next() * 0.35) * factor * this.pressure.interval * this.campaignPlan.event.tempo : 0.26;
      }
    }

    this.updateSectorMechanics(dt);
    this.updateZombies(dt);
    this.updateBullets(dt);
    this.updateEBullets(dt);
    this.updateZones(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateTexts(dt);
    this.updateBeams(dt);
    this.updateCamera(dt);
    if (this.state === "playing") {
      this.updateField(dt);
      this.updateRushOffer(dt);
    }

    // --- wave clear
    if (this.state === "playing" && this.zombiesLeft === 0 && !this.zombies.some((z) => z.alive)) {
      this.onWaveClear();
    }
  }

  private updateRushOffer(dt: number): void {
    if (!this.rushOffer && this.rushPlanned && this.waveElapsed >= 11 &&
        (!this.fieldObjective || this.fieldObjective.state !== "active") &&
        (this.zombiesLeft >= 5 || this.aliveZombieCount() >= 4)) {
      this.rushPlanned = false;
      const at = fieldPoint(this.runSeed + 31, this.wave + 9, ARENA_W, ARENA_H, { x: this.px, y: this.py },
        (x, y) => this.hitObstacle(x, y, 56));
      if (at) {
        this.rushOffer = buildRushOffer(at.x, at.y, this.wave);
        this.audio.sfx("alert");
      }
    }
    if (!this.rushOffer || this.rushOffer.state !== "active") return;
    const outcome = stepRushOffer(this.rushOffer, dt, this.px, this.py);
    if (outcome === "claimed") this.activateRushOffer(this.rushOffer);
  }

  activateRushOffer(offer: RushOffer | null = this.rushOffer): boolean {
    if (!offer) return false;
    if (offer.state === "active") offer.state = "claimed";
    else if (offer.state !== "claimed") return false;
    this.wallet.coins += offer.bonusCoins;
    this.grantXp(offer.bonusXp);
    this.surgeRemaining = Math.max(this.surgeRemaining, 6.5);
    this.waveEventLabel = EVENT_LABEL[this.waveEvent] ? `${EVENT_LABEL[this.waveEvent]} · رویداد هجوم` : "رویداد هجوم";
    let spawned = 0;
    const budget = Math.min(offer.spawnPack, Math.max(0, LIVE_CROWD_LIMIT - this.aliveZombieCount()));
    for (let i = 0; i < budget; i++) {
      if (this.spawnZombie()) spawned++;
    }
    this.audio.sfx("alert");
    this.audio.startMusic(1.5, this.campaignMap - 1);
    this.addText(this.px, this.py - 50, `رویداد هجوم! +${offer.bonusCoins} سکه`, "#ff9f43");
    this.save();
    return spawned >= 0;
  }

  private updateField(dt: number): void {
    if (!this.fieldObjective && this.fieldPlan && this.waveElapsed >= (this.wave === 2 ? 6.5 : 8.5) &&
        (this.zombiesLeft >= 4 || this.aliveZombieCount() >= 5)) {
      const offer = this.fieldPlan;
      this.fieldPlan = null;
      const at = fieldPoint(this.runSeed, this.wave, ARENA_W, ARENA_H, { x: this.px, y: this.py },
        (x, y) => this.hitObstacle(x, y, offer === "relay" ? 70 : 46));
      if (at) {
        this.fieldObjective = buildFieldObjective(offer, at.x, at.y, this.wave);
        if (offer === "relay") {
          const safeAt = findAltRelayPoint(this.runSeed, this.wave, ARENA_W, ARENA_H, at, { x: this.px, y: this.py },
            (x, y) => this.hitObstacle(x, y, 70));
          if (safeAt) configureRelayBranch(this.fieldObjective, safeAt.x, safeAt.y);
        }
        this.audio.sfx("crate");
        // Cache draws a small local guard patrol when wave spawning is active.
        if (offer === "cache" && this.spawnT <= 2 && this.zombiesLeft >= 2) {
          for (let i = 0; i < 2; i++) {
            const gz = obtain(this.zombies);
            if (!gz) break;
            const ga = this.waveRng.next() * Math.PI * 2;
            const gx = Math.max(48, Math.min(ARENA_W - 48, at.x + Math.cos(ga) * 190));
            const gy = Math.max(48, Math.min(ARENA_H - 48, at.y + Math.sin(ga) * 190));
            if (Math.hypot(gx - this.px, gy - this.py) < 310 || this.hitObstacle(gx, gy, 24)) { gz.alive = false; continue; }
            const kind: ZombieKind = i === 0 ? "runner" : "walker";
            const sc = waveScale(this.wave);
            this.placeZombie(gz, ZOMBIES[kind], kind, gx, gy, sc.hpMul, sc.speedMul);
            this.zombiesLeft = Math.max(0, this.zombiesLeft - 1);
          }
        }
      }
    }
    const objective = this.fieldObjective;
    if (!objective || objective.state !== "active") return;
    let activeNearby = 0;
    let altNearby = 0;
    if (objective.kind === "relay") {
      const radius = objective.radius + 22;
      for (const z of this.zombies) {
        if (!z.alive || z.spawnT > 0 || (campaignRole(z.kind) === "lurker" && z.mode < 2)) continue;
        if (activeNearby < 2 && (z.x - objective.x) ** 2 + (z.y - objective.y) ** 2 < radius * radius) activeNearby++;
        if (objective.alt && altNearby < 2 && (z.x - objective.alt.x) ** 2 + (z.y - objective.alt.y) ** 2 < (objective.alt.radius + 20) ** 2) altNearby++;
        if (activeNearby >= 2 && (!objective.alt || altNearby >= 2)) break;
      }
    }
    const result = stepFieldObjective(objective, dt, this.px, this.py, activeNearby >= 2, altNearby >= 2);
    if (objective.kind === "relay" && objective.state === "active" &&
        (objective.progress > 0 || (objective.alt?.progress ?? 0) > 0) && !objective.wavePulseSent) {
      objective.wavePulseSent = true;
      const riskyStarted = objective.progress > 0;
      this.addText(
        riskyStarted ? objective.x : (objective.alt?.x ?? objective.x),
        (riskyStarted ? objective.y : (objective.alt?.y ?? objective.y)) - 44,
        riskyStarted ? "مسیر پرریسک فعال شد!" : "تثبیت‌گر امن روشن شد!",
        riskyStarted ? "#ff9f43" : "#2ee6d6",
      );
      if (riskyStarted && this.spawnT <= 2 && this.zombiesLeft >= 2 && this.aliveZombieCount() < LIVE_CROWD_LIMIT - 2) {
        this.spawnT = Math.min(this.spawnT, 0.18);
      }
    }
    if (result !== "completed") return;
    // The state transition above is one-shot. No reward from an expired or aborted field.
    const route = objective.kind === "relay" ? (objective.chosenRoute === "safe" ? "safe" : "risky") : "none";
    const coinsAwarded = objective.kind === "relay" && route === "safe" && objective.alt ? objective.alt.reward : objective.reward;
    this.wallet.coins += coinsAwarded;
    const slot = this.activeSlot();
    if (slot) {
      slot.ammo = this.magSizeFor(slot.def);
      slot.reloadT = 0;
    }
    if (objective.kind === "relay") {
      if (this.wave <= 4 && this.powerRoute === "none") this.powerRoute = route;
      this.targetGridPower = route === "safe" ? 0.58 : 0.80;
      this.audio.sfx("relay_lock");
      if (route === "safe") {
        this.shieldT = Math.max(this.shieldT, 4.5);
        this.hp = Math.min(this.maxHp, this.hp + 18);
        this.dashCd = 0;
        for (let i = 0; i < 12; i++) this.spawnParticle(objective.alt?.x ?? this.px, (objective.alt?.y ?? this.py) - 10, "#2ee6d6", 3.5, 190, 0.42);
        this.addText(objective.alt?.x ?? this.px, (objective.alt?.y ?? this.py) - 62, "مسیر امن قفل شد! +سپر", "#2ee6d6");
        this.setStoryBanner("رله متصل شد (مسیر امن)", "برق بخشی از شهر برگشت؛ سپر فعال شد و مسیر خروجی تثبیت گردید.", "#2ee6d6", 4.5);
      } else {
        this.wallet.gems += 1;
        this.shieldT = Math.max(this.shieldT, 4.0);
        this.powerRateT = Math.max(this.powerRateT, 8.0);
        this.powerDmgT = Math.max(this.powerDmgT, 5.0);
        this.dashCd = 0;
        for (const z of this.zombies) {
          if (!z.alive || z.spawnT > 0) continue;
          const dx = z.x - objective.x, dy = z.y - objective.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 220 + z.def.radius) {
            this.damageZombie(z, 45 * this.dmgMul(), (dx / (dist || 1)) * 320, (dy / (dist || 1)) * 320);
          }
        }
        for (let i = 0; i < 16; i++) this.spawnParticle(objective.x, objective.y - 10, "#ff9f43", 4, 240, 0.45);
        this.addText(objective.x, objective.y - 62, "شوک ایستگاه پرریسک!", "#ff9f43");
        this.setStoryBanner("رله با جریان پرریسک وصل شد!", "روشنایی بیشتر برگشت، اما شبح شبکه سیگنال این بخش را ردیابی می‌کند.", "#ff9f43", 4.5);
      }
    } else {
      this.hp = Math.min(this.maxHp, this.hp + 10);
      this.powerSpeedT = Math.max(this.powerSpeedT, 4.5);
      if (this.spawnT <= 2 && this.zombiesLeft > 0) this.spawnT = Math.min(this.spawnT, 0.12);
    }
    this.grantXp(objective.kind === "relay" ? (route === "risky" ? 26 : 18) : 14);
    this.addText(this.px, this.py - 48, `+${coinsAwarded.toLocaleString("fa-IR")} سکه`, "#ff9f43");
    this.audio.sfx("win");
    this.save();
  }

  private onWaveClear(): void {
    if (this.state !== "playing" || this.hp <= 0 || this.zombiesLeft !== 0 ||
        this.zombies.some(z => z.alive) || (this.wave === CAMPAIGN_WAVES && !this.bossDefeated)) return;
    this.input.clearPointers?.();
    this.bankedEconomy = null;
    if (this.fieldObjective?.state === "active") {
      this.fieldObjective.state = "failed";
      this.fieldObjective.contested = false;
      this.fieldObjective.remaining = 0;
    }
    if (this.rushOffer?.state === "active") this.rushOffer.state = "expired";
    this.rushPlanned = false;
    this.fieldPlan = null;
    this.surgeRemaining = 0;
    this.mastery = updateMastery(this.mastery, this.kills - this.killsAtWaveStart, this.waveElapsed, this.hp / this.maxHp);
    const bonus = Math.round((32 + this.wave * 15) * this.coinMul() * (this.waveEvent === "bounty" ? 2 : 1));
    this.wallet.coins += bonus;
    // A shop transition is the last safe moment to bank coins and gems.
    for (const p of this.pickups) {
      if (!p.alive) continue;
      if (p.kind === "coin") this.wallet.coins += p.value;
      if (p.kind === "gem") this.wallet.gems += p.value;
      if (p.kind === "crate" && isBossWave(this.wave)) this.collectPickup(p);
      p.alive = false;
    }
    for (const z of this.zones) z.alive = false;
    for (const b of this.bullets) b.alive = false;
    for (const b of this.ebullets) b.alive = false;
    this.score += 100 * this.wave;
    if (this.wave > this.bestWave) this.bestWave = this.wave;
    this.audio.sfx("win");
    if (this.wave === CAMPAIGN_WAVES) {
      this.campaignWon = true;
      if (this.campaignMap === this.clearedCampaignMaps + 1) this.clearedCampaignMaps++;
      this.selectedCampaignMap = Math.min(this.campaignMap + 1, this.maxCampaignMap());
      this.setCheckpoint(null);
      this.state = "gameover";
      this.highScore = Math.max(this.highScore, this.score);
      this.save();
      this.audio.startMusic(0);
      return;
    }
    this.shopRng.seed(this.runSeed, this.campaignMap, this.wave, 0x5599);
    this.generateShopOffers();
    this.pactOffers = drawPactOffers(this.activePacts, this.wave, this.shopRng);
    this.pactTaken = false;
    // perk choice (owned perks excluded; up to 6 perks per run)
    const available = PERKS.filter((p) => !this.perks.has(p.id));
    if (available.length > 0 && this.perks.size < 6) {
      this.perkChoices = [];
      const pool = [...available];
      while (this.perkChoices.length < 3 && pool.length > 0) {
        const i = this.shopRng.int(pool.length);
        this.perkChoices.push(pool.splice(i, 1)[0]);
      }
      this.state = "perk";
    } else {
      this.state = "shop";
    }
    this.save();
  }

  pickPerk(def: PerkDef): void {
    if (this.state !== "perk" || !this.perkChoices.some(p => p.id === def.id)) return;
    this.perks.add(def.id);
    this.audio.sfx("perk");
    this.perkChoices = [];
    if (this.shopOffers.length === 0) this.generateShopOffers();
    this.state = "shop";
    this.save();
  }

  closeShop(): void {
    if (this.state !== "shop") return;
    this.input.clearPointers?.();
    this.audio.sfx("ui");
    this.bankedEconomy = null;
    this.state = "playing";
    this.nextWave();
  }

  // ------------------------------------------------------------ combat

  private startReload(slot: WeaponSlot): void {
    const ovcLvl = this.upgrades["overclock"] ?? 0;
    slot.reloadT = slot.def.reloadTime / (1 + 0.25 * ovcLvl);
    this.audio.sfx("empty");
  }

  private fire(slot: WeaponSlot): void {
    const d = slot.def;
    slot.fireT = 1 / (d.fireRate * this.rateMul());
    slot.ammo--;
    const dashBonus = this.dashArmed > 0 ? 1.35 + 0.1 * this.talentLevel("t_dashcast") : 1;
    const specialBonus = d.special !== "none" ? this.pactMul("specialDmgMul") : 1;
    const baseDmg = d.damage * this.dmgMul() * dashBonus * specialBonus;
    if (dashBonus > 1) {
      this.dashArmed = 0;
      this.addText(this.px, this.py - 36, "شلیکِ دش", "#bfe5ff");
    }

    if (d.special === "shock") { this.firePulseRam(baseDmg); this.afterShot(slot, d); return; }
    if (d.special === "chain") { this.fireTesla(baseDmg); this.afterShot(slot, d); return; }
    if (d.special === "beam") { this.fireLaser(baseDmg); this.afterShot(slot, d); return; }

    const n = d.projectiles + this.extraProjectiles();
    const volleys = this.perks.has("doubler") && this.waveRng.chance(0.18) ? 2 : 1;
    const cqcLvl = this.upgrades["close_quarters"] ?? 0;
    const rangeMul = cqcLvl > 0 ? Math.max(0.65, 1 - 0.15 * cqcLvl) : 1;
    for (let v = 0; v < volleys; v++) {
      for (let i = 0; i < n; i++) {
        const b = obtain(this.bullets);
        if (!b) break;
        const fan = n > 1 ? ((i / (n - 1)) * 2 - 1) * (d.id === "shotgun" ? 0.38 : 0.14) : 0;
        const movingSpread = this.moving && ["smg", "minigun"].includes(d.id) ? 1.35 : 0.82;
        const spread = d.id === "shotgun" ? 0.044 : d.spread * movingSpread;
        const a = this.aim + fan + (this.waveRng.next() - 0.5) * spread * 2;
        // Collision starts at the player, while muzzle visuals stay at the gun tip.
        b.x = this.px; b.y = this.py - 14;
        b.originX = this.px; b.originY = this.py;
        b.vx = Math.cos(a) * d.bulletSpeed;
        b.vy = Math.sin(a) * d.bulletSpeed;
        b.dmg = baseDmg;
        b.pierce = d.pierce + this.extraPierce();
        b.aoe = d.aoe;
        b.kb = d.knockback;
        b.color = d.color;
        b.tracer = d.tracer;
        b.lob = d.special === "lob";
        b.curve = d.special === "curve" ? (i % 2 === 0 ? -1.08 : 1.08) : 0;
        b.chill = d.special === "frost";
        b.ricochet = d.special === "ricochet" ? 3 : 0;
        b.vortex = d.special === "vortex";
        b.hit.clear();
        b.life = (d.special === "flame" ? 0.32 : b.lob ? 0.82 :
          b.ricochet > 0 ? 1.9 : b.vortex ? 2.1 :
          d.id === "shotgun" ? 0.45 : d.id === "smg" ? 0.75 : 1.6) * rangeMul;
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
    this.shotRecoilT = (d.id === "shotgun" || d.special === "shock") ? 1.28 : d.id === "railgun" || d.special === "beam" || d.special === "vortex" ? 1.12 :
      d.fireRate > 8 ? 0.45 : 0.70;
    const mx = this.px + Math.cos(this.aim) * 34;
    const my = this.py - 14 + Math.sin(this.aim) * 34;
    const particles = d.special === "frost" ? 8 : d.special === "curve" || d.special === "ricochet" ? 6 : d.special === "vortex" ? 7 : d.projectiles > 3 ? 9 : 3;
    const radius = d.special === "frost" || d.special === "vortex" ? 4 : d.special === "curve" ? 3 : 2;
    for (let i = 0; i < particles; i++) this.spawnParticle(mx, my, d.tracer, radius, 85 + d.projectiles * 6, 0.15 + radius * 0.03);
    this.shake((d.id === "shotgun" || d.special === "shock") ? 5.3 : d.id === "railgun" || d.special === "beam" ? 4.7 :
      d.fireRate > 8 ? 0.85 : Math.min(4, 1.2 + d.damage * 0.035));
    this.audio.sfx(
      d.id === "pistol" ? "shoot_pistol" :
      d.id === "shotgun" ? "shoot_shotgun" :
      d.id === "smg" ? "shoot_smg" :
      d.id === "minigun" ? "shoot_minigun" :
      d.id === "railgun" ? "shoot_railgun" :
      d.special === "frost" ? "shoot_frost" :
      d.special === "curve" ? "shoot_crescent" :
      d.special === "shock" ? "shoot_pulse_ram" :
      d.special === "ricochet" ? "shoot_ricochet" :
      d.special === "vortex" ? "shoot_vortex" :
      d.id === "plasma" ? "shoot_plasma" :
      d.id === "flame" ? "shoot_flame" :
      d.id === "crossbow" ? "shoot_crossbow" :
      d.id === "grenade" ? "shoot_grenade" :
      d.id === "tesla" ? "shoot_tesla" : "shoot_laser",
    );
  }

  private firePulseRam(dmg: number): void {
    const radius = 175, opening = 0.63;
    const origin = { x: this.px, y: this.py - 13 };
    const obs = this.activeObstacles();
    for (const z of this.zombies) {
      if (!z.alive || z.spawnT > 0) continue;
      const dx = z.x - origin.x, dy = z.y - 12 - origin.y, d = Math.hypot(dx, dy);
      if (d > radius || Math.abs(angDiff(Math.atan2(dy, dx), this.aim)) > opening ||
          obs.some(o => rectEntry(origin, { x: z.x, y: z.y - 12 }, o) !== undefined)) continue;
      const falloff = 1 - 0.42 * (d / radius) ** 2;
      this.damageZombie(z, dmg * falloff, Math.cos(this.aim) * 365 * falloff, Math.sin(this.aim) * 365 * falloff, this.aim);
      this.spawnParticle(z.x, z.y - 12, "#ffc4fe", 3, 135, 0.26);
    }
    const slices = 8;
    let prev: { x: number; y: number } | null = null;
    for (let i = 0; i <= slices; i++) {
      const a = this.aim + opening * (2 * i / slices - 1);
      const far = { x: origin.x + Math.cos(a) * radius, y: origin.y + Math.sin(a) * radius };
      let t = 1;
      for (const o of obs) t = Math.min(t, rectEntry(origin, far, o) ?? 1);
      const end = { x: origin.x + (far.x - origin.x) * t, y: origin.y + (far.y - origin.y) * t };
      if (prev) {
        const b = obtain(this.beams);
        if (b) {
          b.x1 = prev.x; b.y1 = prev.y; b.x2 = end.x; b.y2 = end.y;
          b.color = "#ffc4fe"; b.life = b.maxLife = 0.16; b.width = 5;
        }
      }
      prev = end;
    }
  }

  /** Tesla: instant chain lightning to nearest zombie in aim cone, chaining to 4 more. */
  private fireTesla(dmg: number): void {
    const range = 520;
    let first: Zombie | null = null;
    let bestD = range;
    const obs = this.activeObstacles();
    for (const z of this.zombies) {
      if (!z.alive || z.spawnT > 0) continue;
      const dx = z.x - this.px, dy = z.y - this.py;
      const dist = Math.hypot(dx, dy);
      if (dist > range || dist < 1 || obs.some(o =>
        rectEntry({ x: this.px, y: this.py - 14 }, { x: z.x, y: z.y - 12 }, o) !== undefined)) continue;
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
      const cqcLvl = this.upgrades["close_quarters"] ?? 0;
      const close = cqcLvl > 0 && Math.hypot(cur.x - this.px, cur.y - this.py) <= 185;
      const cd = close ? d * (1 + 0.35 * cqcLvl) : d;
      this.damageZombie(cur, cd, 0, 0);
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
    const cqcLvl = this.upgrades["close_quarters"] ?? 0;
    const len = 950 * (cqcLvl > 0 ? Math.max(0.65, 1 - 0.15 * cqcLvl) : 1);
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
        const close = cqcLvl > 0 && Math.hypot(z.x - this.px, z.y - this.py) <= 185;
        const ld = close ? dmg * (1 + 0.35 * cqcLvl) : dmg;
        const lkb = close ? 140 * (1 + 0.5 * cqcLvl) : 140;
        this.damageZombie(z, ld, dx * lkb, dy * lkb, this.aim);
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
    if (fireZone) this.addZone(x, y, 62, 26, 3.2, true, "#ff7a3d", "fire");
    this.shake(5);
    this.audio.sfx("explode");
  }

  private addZone(x: number, y: number, r: number, dps: number, life: number, friendly: boolean, color: string, kind: "acid" | "shock" | "fire" = "acid"): void {
    const z = obtain(this.zones);
    if (!z) return;
    z.x = x; z.y = y; z.r = r; z.dps = dps; z.life = z.maxLife = life; z.friendly = friendly; z.color = color; z.kind = kind;
  }

  private isShieldFrontalHit(z: Zombie, hitAngle?: number): boolean {
    if (hitAngle === undefined) return false;
    if (z.boss?.id === "city_final" && (z.bossPose === "coil" || z.bossPose === "strike" || (this.finalBossPhase > 0 && z.bossPose === "idle"))) {
      return Math.cos(hitAngle - (z.angle + Math.PI)) > 0.35;
    }
    if (campaignRole(z.kind) !== "shielder") return false;
    return Math.cos(hitAngle - (z.facing + Math.PI)) > 0.28;
  }

  private damageZombie(z: Zombie, dmg: number, kbx: number, kby: number, hitAngle?: number, chainDepth = 0): void {
    if (z.boss?.attack === "necro" && z.shieldUp) {
      // shield absorbs everything
      this.spawnParticle(z.x, z.y - 20, "#7de3ff", 2, 80, 0.2);
      this.audio.sfx("empty");
      return;
    }
    if (campaignRole(z.kind) === "lurker" && z.mode === 0) this.wakeLurker(z);
    let final = dmg * (z.wardT > 0 && !z.boss ? 0.72 : 1);
    const shieldBlocked = this.isShieldFrontalHit(z, hitAngle);
    if (shieldBlocked) {
      final *= z.boss?.id === "city_final" ? 0.45 : 0.40;
      for (let i = 0; i < 3; i++) this.spawnParticle(z.x + Math.cos(z.facing) * 16, z.y - 12 + Math.sin(z.facing) * 16, "#ff9f43", 2.5, 130, 0.2);
      if (this.waveRng.chance(0.45)) this.addText(z.x, z.y - z.def.radius * 2 - 14, z.boss ? "سنگر!" : "سپر!", "#ff9f43");
    } else if (z.boss?.id === "city_final" && hitAngle !== undefined && Math.cos(hitAngle - z.angle) > 0.35) {
      final *= 1.15;
    }
    const shatterLvl = this.upgrades["shatter_crowd"] ?? 0;
    if (shatterLvl > 0 && z.chillT > 0) {
      final *= 1 + 0.28 * shatterLvl;
    }
    const markLvl = this.upgrades["chain_mark"] ?? 0;
    if (markLvl > 0 && !z.boss) {
      z.markT = Math.max(z.markT, 4.0);
    }
    const tempoLvl = this.upgrades["tempo_shot"] ?? 0;
    const tempoActive = tempoLvl > 0 && (this.dashArmed > 0 || this.isOverclockActive());
    const extraCrit = tempoActive ? 0.14 * tempoLvl : 0;
    const critMul = tempoActive ? 2.2 + 0.25 * tempoLvl : 2.2;
    let crit = false;
    if (Math.random() < Math.min(0.92, this.critChance() + extraCrit)) {
      final *= critMul;
      crit = true;
    }
    if (z.boss) {
      final *= this.pactMul("bossDmgMul");
      if (this.perks.has("hunter")) final *= 1.15;
    }
    if (z.boss && this.wave >= 20 && z.bossPose !== "recovery") final *= 1 - this.pressure.intensity * 0.30;
    if (z.boss && z.bossPose === "recovery") {
      const riskyOverload = z.boss.id === "gravos" && this.powerRoute === "risky";
      final *= riskyOverload ? 1.45 : z.boss.attack === "charge" ? 1.45 : z.boss.attack === "burst" && z.bossEnraged ? 1.35 : 1.17;
    }
    z.hp -= final;
    // Screecher war-cry interruption on heavy chunk hit
    if (z.kind === "screecher" && z.mode === 2 && (final >= z.maxHp * 0.25 || Math.hypot(kbx, kby) >= 120)) {
      z.mode = 0; z.bs = 0; z.ritualPulse = 0; z.warningT = 0; z.warningRadius = 0;
      z.shootCd = 4.5;
      this.addText(z.x, z.y - 38, "فریاد قطع شد!", "#6ee7a0");
    }
    z.flash = 1;
    if (crit) {
      this.addText(z.x, z.y - z.def.radius * 2 - 22, "بحرانی!", "#ffd24d");
      const echoLvl = this.upgrades["crit_echo"] ?? 0;
      if (echoLvl > 0 && this.critEchoCd <= 0) {
        const slot = this.activeSlot();
        if (slot && !slot.temp && slot.ammo < this.magSizeFor(slot.def)) slot.ammo++;
        this.critEchoCd = Math.max(0.35, 0.72 - 0.12 * echoLvl);
        this.bumpCombo(1);
        this.addText(z.x, z.y - z.def.radius * 2 - 38, "پژواک +۱", "#ffd24d");
      }
    }
    const resist = campaignRole(z.kind) === "brute" || campaignRole(z.kind) === "boss" ? 0.25 : campaignRole(z.kind) === "tank" || campaignRole(z.kind) === "shielder" ? 0.15 : campaignRole(z.kind) === "ghost" ? 0.4 : 1;
    z.kbx += kbx * resist;
    z.kby += kby * resist;
    this.audio.sfx("zombie_hit");
    if (z.hp <= 0) this.killZombie(z, chainDepth);
  }

  private killZombie(z: Zombie, chainDepth = 0, orbital = false): void {
    if (!z.alive) return;
    z.alive = false;
    if (!orbital && !z.boss && this.wave >= ORBITAL_MIN_WAVE && !this.orbitalUsed &&
        this.orbitalCharge < ORBITAL_KILLS && ++this.orbitalCharge === ORBITAL_KILLS) {
      this.addText(this.px, this.py - 48, "ضربهٔ مداری آماده!", "#ffd69a");
      this.audio.sfx("powerup");
    }
    if (z === this.bossRef) {
      this.bossAlive = false;
      this.bossRef = null;
      this.bossDefeated = true;
      this.bossIntroT = 0;
    }
    this.kills++;
    this.totalKills++;
    this.bumpCombo(1);
    this.score += z.def.score * (z.elite ? 3 : 1);
    this.grantXp(Math.round((z.def.score / 8 + 1) * (z.elite ? 3 : 1) * this.xpMul()));
    if (!orbital && this.perks.has("vampire")) {
      const vampHeal = Math.max(0.05, 0.22 * (1 - this.pressure.intensity * 0.72));
      this.hp = Math.min(this.maxHp, this.hp + vampHeal);
    }

    // Crowd synergy: shatter chilled deaths to knock back & chill nearby crowd
    const shatterLvl = !orbital && !z.boss ? (this.upgrades["shatter_crowd"] ?? 0) : 0;
    if (shatterLvl > 0 && z.chillT > 0) {
      const shR = 125;
      for (const o of this.zombies) {
        if (!o.alive || o === z || o.spawnT > 0) continue;
        const dx = o.x - z.x, dy = o.y - z.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist <= shR + o.def.radius) {
          o.chillT = Math.max(o.chillT, 1.2 + 0.25 * shatterLvl);
          o.kbx += (dx / dist) * (240 + 45 * shatterLvl);
          o.kby += (dy / dist) * (240 + 45 * shatterLvl);
        }
      }
      for (let i = 0; i < 8; i++) this.spawnParticle(z.x, z.y - 10, "#67efff", 3.5, 180, 0.34);
    }

    // Chain synergy: strictly bounded mark burst + chain arc (chainDepth === 0 prevents cascade recursion)
    if (!orbital && !z.boss && chainDepth === 0) {
      const markLvl = this.upgrades["chain_mark"] ?? 0;
      if (markLvl > 0 && z.markT > 0) {
        const nearby = this.zombies
          .filter(o => o.alive && o !== z && o.spawnT <= 0 && Math.hypot(o.x - z.x, o.y - z.y) <= 95)
          .sort((a, b) => Math.hypot(a.x - z.x, a.y - z.y) - Math.hypot(b.x - z.x, b.y - z.y))
          .slice(0, 3);
        const burstDmg = (14 + markLvl * 7) * this.dmgMul();
        for (const t of nearby) {
          this.damageZombie(t, burstDmg, 0, 0, undefined, 1);
          this.spawnParticle(t.x, t.y - 10, "#2ee6d6", 2.5, 110, 0.22);
        }
      }

      const arcLvl = this.upgrades["chain_arc"] ?? 0;
      if (arcLvl > 0) {
        const marked = z.markT > 0;
        const maxHops = marked ? Math.min(5, 2 + arcLvl) : Math.min(3, 1 + arcLvl);
        const jumpR = marked ? 175 : 130;
        const visited = new Set<Zombie>([z]);
        let prevX = z.x, prevY = z.y - 12;
        let arcDmg = (20 + arcLvl * 11) * this.dmgMul() * (marked ? 1.25 : 1);
        let hopsConnected = 0;
        for (let hop = 0; hop < maxHops; hop++) {
          let best: Zombie | null = null;
          let bestScore = Infinity;
          for (const cand of this.zombies) {
            if (!cand.alive || cand.spawnT > 0 || visited.has(cand)) continue;
            const d = Math.hypot(cand.x - prevX, cand.y - 12 - prevY);
            if (d > jumpR) continue;
            const scoreDist = cand.markT > 0 ? d * 0.7 : d;
            if (scoreDist < bestScore) { bestScore = scoreDist; best = cand; }
          }
          if (!best) break;
          visited.add(best);
          hopsConnected++;
          const bb = obtain(this.beams);
          if (bb) {
            bb.x1 = prevX; bb.y1 = prevY;
            bb.x2 = best.x; bb.y2 = best.y - 12;
            bb.life = bb.maxLife = 0.2; bb.color = "#2ee6d6"; bb.width = 3.5;
          }
          this.damageZombie(best, arcDmg, 0, 0, undefined, 1);
          this.spawnParticle(best.x, best.y - 12, "#2ee6d6", 2.5, 120, 0.22);
          prevX = best.x; prevY = best.y - 12;
          arcDmg *= 0.72;
        }
        if (hopsConnected > 0) this.audio.sfx("chain_pop");
      }
    }

    // shrapnel upgrade: burst cutting shards outward on non-boss kills
    const shrapLvl = !orbital && !z.boss ? (this.upgrades["shrapnel"] ?? 0) : 0;
    if (shrapLvl > 0) {
      const count = 3 + (shrapLvl - 1);
      const baseA = this.waveRng.next() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const b = obtain(this.bullets);
        if (!b) break;
        const a = baseA + i * (Math.PI * 2 / count);
        b.x = z.x; b.y = z.y - 10;
        b.originX = z.x; b.originY = z.y;
        b.vx = Math.cos(a) * 560;
        b.vy = Math.sin(a) * 560;
        b.dmg = (12 + shrapLvl * 9) * this.dmgMul();
        b.pierce = shrapLvl >= 3 ? 1 : 0;
        b.aoe = 0; b.kb = 70;
        b.color = "#ffb02e"; b.tracer = "#ffe283";
        b.lob = false; b.curve = 0; b.chill = false;
        b.hit.clear(); b.hit.add(z);
        b.life = 0.25;
      }
    }
    // voxel gibs
    const c = z.def.colors;
    const gibN = orbital ? 2 : z.boss ? 46 : z.elite ? 22 : 12;
    for (let i = 0; i < gibN; i++) {
      this.spawnParticle(z.x, z.y, i % 3 === 0 ? c.cloth : i % 2 === 0 ? c.skin : c.skinDark,
        3 + Math.random() * 4, 160 + Math.random() * 160, 0.6 + Math.random() * 0.4, 320);
    }
    if (z.boss) {
      this.dropBossLoot(z);
      this.shake(10);
      this.audio.startMusic(1, this.campaignMap - 1);
    } else {
      this.dropLoot(z);
    }
    if (!orbital) this.audio.sfx("zombie_die");
  }

  private dropLoot(z: Zombie): void {
    const lucky = this.perks.has("lucky") ? 2 : 1;
    const [cmin, cmax] = z.def.coins;
    const coins = Math.round((cmin + this.waveRng.int(cmax - cmin + 1)) * this.coinMul()) * (z.elite ? 3 : 1);
    this.dropPickup(z.x, z.y, "coin", Math.max(1, Math.round(coins * 1.35)));
    if (this.waveRng.chance(Math.min(0.9, z.def.gemChance * lucky))) this.dropPickup(z.x, z.y, "gem", z.elite ? 2 : 1);
    if (this.waveRng.chance(0.025 * lucky * (1 - 0.58 * this.pressure.intensity) * this.pactMul("medkitDropMul"))) {
      this.dropPickup(z.x, z.y, "medkit", 12);
    }
    if (this.waveRng.chance(0.13)) this.dropPickup(z.x, z.y, "xp", z.elite ? 3 : 1 + this.waveRng.int(2));
    if (z.elite) {
      if (this.waveRng.chance(0.6)) this.dropPickup(z.x, z.y, "gem", 1);
      if (this.wave < ORBITAL_MIN_WAVE && this.waveRng.chance(0.10)) this.dropPickup(z.x, z.y, "nuke", 0);
      if (this.waveRng.chance(0.1)) this.dropPickup(z.x, z.y, "doubler", 0);
    }
    if (campaignRole(z.kind) === "tank" && this.waveRng.chance(0.25)) this.dropPickup(z.x, z.y, "vacuum", 0);
  }

  private dropBossLoot(z: Zombie): void {
    const b = z.boss!;
    this.dropPickup(z.x, z.y, "crate", 0);
    if (this.wave < ORBITAL_MIN_WAVE) this.dropPickup(z.x + 24, z.y, "nuke", 0);
    for (let i = 0; i < b.gems; i++) this.dropPickup(z.x + (this.waveRng.next() - 0.5) * 60, z.y + (this.waveRng.next() - 0.5) * 60, "gem", 1);
    const coins = Math.round(b.coins * this.coinMul());
    this.dropPickup(z.x, z.y, "coin", Math.round(coins * 1.4));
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
      const side = this.waveRng.int(4);
      let x = 0, y = 0;
      if (side === 0) { x = this.waveRng.next() * ARENA_W; y = 40; }
      else if (side === 1) { x = this.waveRng.next() * ARENA_W; y = ARENA_H - 40; }
      else if (side === 2) { x = 40; y = this.waveRng.next() * ARENA_H; }
      else { x = ARENA_W - 40; y = this.waveRng.next() * ARENA_H; }
      if (Math.hypot(x - this.px, y - this.py) > 490 && !this.hitObstacle(x, y, 35)) return { x, y };
    }
    // Never use a fixed fallback corner next to the player.
    return { x: this.px < ARENA_W / 2 ? ARENA_W - 55 : 55,
      y: this.py < ARENA_H / 2 ? ARENA_H - 55 : 55 };
  }

  private ingressSpawnPos(): { x: number; y: number } {
    // At higher pressures, flank from multiple readable ingress points rather
    // than spending most of the wave waiting for one far-off edge column.
    const preferred = this.fieldObjective?.state === "active" && this.spawnedThisWave % 4 === 3 ? this.fieldObjective : null;
    for (let i = 0; i < 10; i++) {
      const momentum = Math.hypot(this.pvx, this.pvy);
      const cutoffRatio = this.wave >= 20 ? 2 : 1;
      const cutoff = !preferred && this.wave >= 13 && momentum > 45 && (this.spawnedThisWave % 5 <= cutoffRatio);
      const lane = this.spawnedThisWave % 2 ? 1 : -1;
      const degrees = cutoff ? Math.atan2(this.pvy, this.pvx) + lane * (0.42 + this.waveRng.next() * 0.52) : this.waveRng.next() * Math.PI * 2;
      const d = preferred ? 225 + this.waveRng.next() * 135 : 375 + this.waveRng.next() * 195;
      const x = (preferred?.x ?? this.px) + Math.cos(degrees) * d;
      const y = (preferred?.y ?? this.py) + Math.sin(degrees) * d;
      if (x < 44 || x > ARENA_W - 44 || y < 44 || y > ARENA_H - 44 ||
          (x - this.px) ** 2 + (y - this.py) ** 2 < 355 ** 2 || this.hitObstacle(x, y, 35)) continue;
      return { x, y };
    }
    return this.edgeSpawnPos();
  }

  private placeZombie(z: Zombie, def: ZombieDef, kind: ZombieKind, x: number, y: number, hpMul: number, speedMul: number): void {
    for (const b of this.bullets) if (b.alive) b.hit.delete(z);
    z.kind = kind;
    z.def = def;
    z.boss = null;
    z.elite = false;
    z.x = x; z.y = y;
    z.maxHp = z.hp = def.hp * hpMul * this.pactMul("enemyHpMul");
    z.speed = def.speed * speedMul * (0.9 + this.waveRng.next() * 0.2) * this.pactMul("enemySpeedMul");
    if (this.char.passive === "evade") z.speed *= 0.94;
    z.hitCd = 0; z.shootCd = kind === "screecher" ? 2.1 + this.waveRng.next() * 1.4 : 1 + this.waveRng.next();
    z.flash = 0; z.phase = this.waveRng.next() * 6.28;
    z.spawnT = 0.82;
    z.kbx = 0; z.kby = 0;
    z.mode = 0; z.bs = 0; z.angle = 0; z.shieldUp = false; z.fuseT = 0;
    z.flank = this.waveRng.chance(0.5) ? -1 : 1;
    z.lane = 24 + this.waveRng.next() * 76;
    z.chillT = 0; z.warningT = 0; z.warningRange = 0; z.warningRadius = 0;
    z.warningX = x; z.warningY = y; z.warningColor = "#ff8080"; z.nextPattern = 0;
    z.bossPose = "idle"; z.poseT = 0; z.bossEnraged = false; z.bossCycle = 0; z.bossCooldown = 0;
    z.bossSide = 1; z.bossFollowup = false; z.bossTargetDist = 0; z.bossAnchor = null; z.anchorOwner = null;
    z.ritualPulse = 0; z.wardT = 0; z.markT = 0;
    z.facing = Math.atan2(this.py - y, this.px - x);
    const role = campaignRole(kind);
    z.minionsLeft = kind === "brood" ? 3 : role === "carrier" ? 2 : role === "summoner" ? 4 : 0;
    z.bossBurstsLeft = 0; z.bossBeatT = 0; z.bossPhaseAngle = 0;
    if (kind === "lurker") z.bs = 5.6 + this.waveRng.next() * 2.7;
    if (role === "stalker") z.bs = kind === "hunter" ? 0.65 + this.waveRng.next() * 0.4 : 1.1 + this.waveRng.next() * 0.6;
    if (role === "carrier") z.shootCd = kind === "brood" ? 1.3 + this.waveRng.next() * 1.2 : 2.0 + this.waveRng.next() * 1.8;
  }

  private spawnZombie(): boolean {
    const z = obtain(this.zombies);
    if (!z) return false;
    const comp = this.campaignPlan.composition;
    let total = 0;
    const weight = (c: { kind: ZombieKind; weight: number }) => {
      const role = campaignRole(c.kind);
      if (this.waveEvent === "rush" && (role === "runner" || role === "crawler")) return c.weight * 2.45;
      if (this.waveEvent === "flank" && (role === "stalker" || role === "runner")) return c.weight * 2.45;
      if (this.waveEvent === "toxic" && (role === "spitter" || role === "warden")) return c.weight * 2.9;
      if (role === "stalker" || role === "shielder" || role === "warden" || role === "lurker")
        return c.weight * this.pressure.specialistWeight;
      return c.weight;
    };
    for (const c of comp) total += weight(c);
    let r = this.waveRng.next() * total;
    let kind: ZombieKind = "walker";
    for (const c of comp) { r -= weight(c); if (r <= 0) { kind = c.kind; break; } }
    const featured = comp.find(c => campaignRole(c.kind) !== c.kind && this.wave === Math.max(12, ZOMBIES[c.kind].minWave - (this.campaignMap - 1) * 9));
    if (featured && this.spawnedThisWave === 0) kind = featured.kind;
    if (this.wave === 2 && this.spawnedThisWave === 1) kind = "lurker";
    if (this.wave === 3 && this.spawnedThisWave === 2) kind = "shielder";
    if (this.wave === 4 && this.spawnedThisWave === 2) kind = "carrier";
    if (campaignRole(kind) === "carrier" && this.zombies.filter(o => o !== z && o.alive && campaignRole(o.kind) === "carrier").length >= MAX_ACTIVE_CARRIERS) kind = "walker";
    const def = ZOMBIES[kind];
    const pos = this.ingressSpawnPos();
    this.spawnedThisWave++;
    const scale = waveScale(this.campaignPlan.threatWave);
    this.placeZombie(z, def, kind, pos.x, pos.y, scale.hpMul, scale.speedMul);
    if (this.pressure.intensity > 0 && (kind === "runner" || kind === "stalker" || kind === "hunter" || kind === "ghost"))
      z.speed *= 1 + this.pressure.intensity * 0.39;
    // elites: rare, buffed, glowing, better loot
    const eliteChance = Math.min(0.28, 0.055 + this.wave * 0.0035 + this.waveScreechBoost * 0.03 + this.pactSum("eliteBonus"));
    if (this.wave >= 7 && kind !== "carrier" && this.waveRng.chance(eliteChance)) {
      z.elite = true;
      z.maxHp = z.hp = z.maxHp * this.pressure.eliteHp;
      z.speed *= 1.08;
    }
    return true;
  }

  private bossIngress(radius: number): { x: number; y: number } {
    const start = this.runSeed % 16;
    for (let i = 0; i < 16; i++) {
      const a = (start + i * 5) * Math.PI / 8;
      const d = 540 + (i % 3) * 55;
      const x = this.px + Math.cos(a) * d, y = this.py + Math.sin(a) * d;
      if (x >= 55 && x <= ARENA_W - 55 && y >= 55 && y <= ARENA_H - 55 && !this.hitObstacle(x, y, radius + 8)) return { x, y };
    }
    return this.edgeSpawnPos();
  }

  private spawnBoss(): void {
    const z = obtain(this.zombies);
    if (!z) return;
    const def = ZOMBIES.boss;
    const boss = this.campaignPlan.boss ?? bossForWave(this.wave);
    const tier = Math.max(1, this.campaignPlan.threatWave / 5);
    const pos = this.bossIngress(boss.radius);
    this.bossRoute = []; this.routeClock = 0;
    this.finalBossPhase = 0; this.finalBossChain = 0;
    this.placeZombie(z, def, "boss", pos.x, pos.y, 1, 1);
    z.boss = boss;
    z.def = { ...def, radius: boss.radius, damage: boss.damage, coins: [boss.coins, boss.coins], score: boss.score, colors: boss.colors };
    z.maxHp = z.hp = boss.hp * (1 + 0.48 * Math.min(4, tier - 1) + 2.6 * (1 - Math.exp(-Math.max(0, tier - 5) / 9)));
    z.speed = boss.speed;
    z.spawnT = 1;
    z.shootCd = 2.5;
    z.bs = 3;
    z.mode = 0;
    z.shieldUp = false;
    z.bossCooldown = 1.5;
    z.angle = Math.atan2(this.py - z.y, this.px - z.x);
    this.bossAlive = true;
    this.bossRef = z;
  }

  private updateZombies(dt: number): void {
    for (const z of this.zombies) {
      if (!z.alive) continue;
      z.phase += dt * 8;
      z.flash = Math.max(0, z.flash - dt * 5);
      z.warningT = Math.max(0, z.warningT - dt);
      z.chillT = Math.max(0, z.chillT - dt);
      z.ritualPulse = Math.max(0, z.ritualPulse - dt);
      z.wardT = Math.max(0, z.wardT - dt);
      z.markT = Math.max(0, z.markT - dt);
      if (z.spawnT > 0) { z.spawnT -= dt; continue; }

      const dx = this.px - z.x;
      const dy = this.py - z.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist, ny = dy / dist;
      const ox = z.x, oy = z.y;
      z.x += z.kbx * dt; z.y += z.kby * dt;
      const decay = Math.pow(0.001, dt);
      z.kbx *= decay; z.kby *= decay;

      if (campaignRole(z.kind) === "shielder") {
        const diff = angDiff(Math.atan2(dy, dx), z.facing);
        const maxTurn = 2.4 * dt;
        z.facing += Math.max(-maxTurn, Math.min(maxTurn, diff));
      }

      if (z.boss) this.updateBoss(z, dt, dist, nx, ny);
      else if (z.kind === "screecher") this.updateScreecher(z, dt, dist, nx, ny);
      else if (campaignRole(z.kind) === "exploder") this.updateExploder(z, dt, dist, nx, ny);
      else if (campaignRole(z.kind) === "summoner") this.updateSummoner(z, dt, dist, nx, ny);
      else if (campaignRole(z.kind) === "spitter" || campaignRole(z.kind) === "warden") this.updateSpitter(z, dt, dist, nx, ny);
      else if (campaignRole(z.kind) === "stalker") this.updateStalker(z, dt, dist, nx, ny);
      else if (campaignRole(z.kind) === "lurker") this.updateLurker(z, dt, dist, nx, ny);
      else if (campaignRole(z.kind) === "carrier") this.updateCarrier(z, dt, dist, nx, ny);
      else this.steerEnemy(z, dt, dist, nx, ny);

      if (z.chillT > 0) {
        if (z.kind === "screecher" && z.mode === 2) {
          z.mode = 0; z.bs = 0; z.ritualPulse = 0; z.warningT = 0; z.warningRadius = 0;
          z.shootCd = 4.2;
          this.addText(z.x, z.y - 38, "فریاد منجمد شد!", "#67efff");
        }
        const slow = z.boss ? 0.84 : 0.60;
        z.x = ox + (z.x - ox) * slow;
        z.y = oy + (z.y - oy) * slow;
      }
      this.finishZombiePosition(z);
    }

    // Positional, symmetric separation instead of weak velocity nudges.
    // Two passes also break up overlaps after knockback or obstacle correction.
    for (let pass = 0; pass < 2; pass++) {
      this.crowd.separate(this.zombies);
      for (const z of this.zombies) if (z.alive && z.spawnT <= 0) this.finishZombiePosition(z);
    }

    for (const z of this.zombies) {
      if (this.state !== "playing") break;
      if (!z.alive || z.spawnT > 0 || campaignRole(z.kind) === "exploder") continue;
      if (z.boss && z.bossPose !== "idle" && !(z.bossPose === "strike" && z.boss.attack === "charge")) continue;
      if (campaignRole(z.kind) === "stalker" && (z.mode === 1 || z.mode === 3)) continue;
      if (campaignRole(z.kind) === "lurker" && z.mode < 2) continue; // readable wind-up before lunge
      z.hitCd -= dt;
      const dx = this.px - z.x, dy = this.py - z.y, r = z.def.radius + 16;
      const d2 = dx * dx + dy * dy;
      if (d2 < r * r && z.hitCd <= 0) {
        const d = Math.sqrt(d2) || 1;
        z.hitCd = z.def.hitCooldown;
        this.hurtPlayer(z.def.damage, dx / d, dy / d, z);
      }
    }
  }

  private finishZombiePosition(z: Zombie): void {
    z.x = Math.max(20, Math.min(ARENA_W - 20, z.x));
    z.y = Math.max(20, Math.min(ARENA_H - 20, z.y));
    if (campaignRole(z.kind) !== "ghost") this.collideObstaclesZombie(z);
  }

  private steerEnemy(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    // Heavies (Wave 20+): pinch corridor gaps between obstacles and the player's perimeter loop
    const isHeavy = z.kind === "glacier" || z.kind === "shielder" || z.kind === "brute" || z.kind === "tank";
    const obs = this.activeObstacles();
    if (this.wave >= 20 && isHeavy && obs.length > 0 && dist > 110) {
      let bestPinch: { x: number; y: number } | null = null;
      let bestScore = Infinity;
      const futureX = this.px + this.pvx * 0.45;
      const futureY = this.py + this.pvy * 0.45;
      for (const o of obs) {
        const ocx = o.x + o.w * 0.5, ocy = o.y + o.h * 0.5;
        const dx = futureX - ocx, dy = futureY - ocy;
        const d = Math.hypot(dx, dy) || 1;
        if (d > 420) continue;
        const gx = Math.max(52, Math.min(ARENA_W - 52, ocx + (dx / d) * (Math.max(o.w, o.h) * 0.5 + 88)));
        const gy = Math.max(52, Math.min(ARENA_H - 52, ocy + (dy / d) * (Math.max(o.w, o.h) * 0.5 + 88)));
        const score = Math.hypot(gx - z.x, gy - z.y) + Math.hypot(gx - futureX, gy - futureY) * 0.55;
        if (score < bestScore && !this.hitObstacle(gx, gy, z.def.radius * 0.8)) {
          bestScore = score;
          bestPinch = { x: gx, y: gy };
        }
      }
      if (bestPinch && Math.hypot(bestPinch.x - z.x, bestPinch.y - z.y) > 28) {
        this.moveEnemy(z, bestPinch.x - z.x, bestPinch.y - z.y, dt);
        return;
      }
    }
    // Fast interceptors split wide and lead ahead of circular kiting so crowds
    // threaten escape corridors instead of collapsing into one trailing clump.
    const fast = campaignRole(z.kind) === "runner" || campaignRole(z.kind) === "crawler" || campaignRole(z.kind) === "ghost" || campaignRole(z.kind) === "stalker";
    const interceptor = fast && z.lane > 60;
    const lead = (interceptor ? 0.62 : fast ? 0.34 : 0.12) * Math.min(1, Math.max(0, (dist - 95) / 135));
    const lateral = z.flank * z.lane * (interceptor ? 1.35 : 1) * Math.min(1, Math.max(0, (dist - 55) / 155));
    this.moveEnemy(z, this.px + this.pvx * lead - ny * lateral - z.x,
      this.py + this.pvy * lead + nx * lateral - z.y, dt);
  }

  private moveEnemy(z: Zombie, dx: number, dy: number, dt: number): void {
    const len = Math.hypot(dx, dy) || 1;
    let x = dx / len, y = dy / len;
    const r = z.def.radius * 0.78;
    if (campaignRole(z.kind) !== "ghost" && this.hitObstacle(z.x + x * 44, z.y + y * 44, r)) {
      // Preserve tangential motion rather than walking into the midpoint of a wall.
      let tx = -y * z.flank, ty = x * z.flank;
      if (this.hitObstacle(z.x + tx * 40, z.y + ty * 40, r)) { tx = -tx; ty = -ty; }
      x = tx; y = ty;
    }
    z.x += x * z.speed * dt;
    z.y += y * z.speed * dt;
  }

  private updateScreecher(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    if (z.mode === 2) {
      z.bs -= dt;
      if (((this.time * 10) | 0) % 3 === 0) {
        this.spawnParticle(z.x, z.y - 12, "#e14dff", 2.8, 125, 0.25);
      }
      if (z.bs <= 0) {
        z.mode = 0;
        z.ritualPulse = 0;
        z.warningT = 0;
        z.warningRadius = 0;
        z.shootCd = 6.2 + this.waveRng.next() * 1.8;
        if (this.nextWaveScreechBuff < 3) {
          this.nextWaveScreechBuff++;
        }
        for (const o of this.zombies) {
          if (!o.alive || o === z || o.spawnT > 0) continue;
          if ((o.x - z.x) ** 2 + (o.y - z.y) ** 2 <= 280 ** 2) o.wardT = Math.max(o.wardT, 3.0);
        }
        this.audio.sfx("alert");
        this.addText(z.x, z.y - 44, "فریاد تقویت! موج بعد سخت‌تر شد", "#e14dff");
      }
      return;
    }
    const sign = dist < 190 ? -0.8 : dist > 410 ? 1 : 0;
    this.moveEnemy(z, nx * sign - ny * z.flank * 0.5, ny * sign + nx * z.flank * 0.5, dt);
    z.shootCd -= dt;
    if (z.shootCd <= 0 && dist < 540) {
      z.mode = 2;
      z.bs = 1.85;
      z.ritualPulse = 1.85;
      z.warningT = 1.85;
      z.warningRadius = 86;
      z.warningRange = 0;
      z.warningX = z.x;
      z.warningY = z.y;
      z.warningColor = "#e14dff";
      this.audio.sfx("screech");
    }
  }

  private updateStalker(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    z.bs -= dt;
    const isHunter = z.kind === "hunter" || this.wave >= 20;
    if (z.mode === 0) {
      if (dist > 135 && (this.pvx !== 0 || this.pvy !== 0)) {
        // Chord interception: compute tangential orbit velocity around arena center and cut across the chord
        let cutX = this.px + this.pvx * (isHunter ? 0.92 : 0.58) - ny * z.flank * (isHunter ? 28 : 48);
        let cutY = this.py + this.pvy * (isHunter ? 0.92 : 0.58) + nx * z.flank * (isHunter ? 28 : 48);
        if (isHunter) {
          const cx = ARENA_W * 0.5, cy = ARENA_H * 0.5;
          const rx = this.px - cx, ry = this.py - cy;
          const rad = Math.hypot(rx, ry) || 1;
          // angular velocity proxy around center
          const cross = rx * this.pvy - ry * this.pvx;
          if (Math.abs(cross) > rad * 40) {
            const theta = Math.atan2(ry, rx) + (cross / (rad * rad)) * 0.95;
            const chordX = cx + Math.cos(theta) * Math.min(rad * 0.88, rad);
            const chordY = cy + Math.sin(theta) * Math.min(rad * 0.88, rad);
            cutX = Math.max(54, Math.min(ARENA_W - 54, chordX));
            cutY = Math.max(54, Math.min(ARENA_H - 54, chordY));
          }
        }
        this.moveEnemy(z, cutX - z.x, cutY - z.y, dt);
      } else {
        this.steerEnemy(z, dt, dist, nx, ny);
      }
      const dashTrigger = isHunter ? 265 : 225;
      if (z.bs <= 0 && dist > 52 && dist < dashTrigger) {
        const lead = isHunter ? 0.24 : 0.16;
        z.angle = Math.atan2(this.py + this.pvy * lead - z.y, this.px + this.pvx * lead - z.x);
        z.mode = 1;
        z.bs = z.kind === "hunter" ? 0.46 : isHunter ? 0.54 : 0.62;
        z.warningT = z.bs; z.warningRadius = 0;
        z.warningRange = dashTrigger; z.warningColor = z.kind === "hunter" ? "#ffe291" : "#ff83c5";
      }
    } else if (z.mode === 1) {
      z.flash = Math.max(z.flash, 0.45);
      if (z.bs <= 0) { z.mode = 2; z.bs = 0.46; this.audio.sfx("charge"); }
    } else if (z.mode === 2) {
      const lungeV = z.kind === "hunter" ? 515 : 466;
      const dx = Math.cos(z.angle) * lungeV * dt, dy = Math.sin(z.angle) * lungeV * dt;
      if (this.hitObstacle(z.x + dx, z.y + dy, z.def.radius * 0.8) || z.bs <= 0) {
        z.mode = 3; z.bs = (z.kind === "hunter" ? 0.66 : 0.80) + this.waveRng.next() * 0.40;
      } else {
        z.x += dx; z.y += dy;
        this.spawnParticle(z.x, z.y, z.kind === "hunter" ? "#ffe291" : "#ff83c5", 3, 32, 0.28);
      }
    } else if (z.bs <= 0) {
      z.mode = 0; z.bs = (z.kind === "hunter" ? 0.72 : 1.05) + this.waveRng.next() * 0.85;
    }
  }

  private updateSpitter(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    const warden = campaignRole(z.kind) === "warden";
    const range = warden ? 465 : 405;
    if (z.mode === 1) {
      z.bs -= dt;
      if (z.bs <= 0) {
        z.mode = 0;
        z.shootCd = (warden ? 2.45 : 1.75) + this.waveRng.next() * 1.25;
        if (!warden && z.nextPattern === 1) this.fireArcPoison(z, z.warningX, z.warningY, z.angle, 0.98);
        else {
          const spread = warden ? 1 : 0;
          for (let i = -spread; i <= spread; i++) {
            const a = z.angle + i * 0.18;
            const v = warden ? 305 : 338;
            this.fireEBullet(z.x, z.y - 10, Math.cos(a) * v, Math.sin(a) * v, z.def.damage + 2, 2.65);
          }
        }
        this.audio.sfx("shoot_plasma");
      }
      return;
    }
    const sign = dist < 230 ? -1 : dist > 350 ? 1 : 0;
    this.moveEnemy(z, nx * sign - ny * z.flank * 0.45, ny * sign + nx * z.flank * 0.45, dt);
    z.shootCd -= dt;
    if (z.shootCd <= 0 && dist < range) {
      z.mode = 1; z.bs = warden ? 0.82 : 0.66;
      z.warningT = z.bs; z.warningRange = range;
      z.warningColor = warden ? "#8de7ff" : "#c7f363"; z.warningRadius = 0;
      const predict = warden ? 0.27 : 0.18;
      z.warningX = this.px + this.pvx * predict; z.warningY = this.py + this.pvy * predict;
      z.angle = Math.atan2(z.warningY - z.y, z.warningX - z.x);
      const camping = Math.hypot(this.pvx, this.pvy) < 85;
      const lobChance = this.waveEvent === "toxic" ? 0.72 : camping ? 0.46 : 0.30;
      z.nextPattern = !warden && this.wave >= 2 && this.waveRng.chance(lobChance) ? 1 : 0;
      if (z.nextPattern === 1) { z.warningRadius = 58; z.warningRange = 0; }
    }
  }

  private wakeLurker(z: Zombie): void {
    z.mode = 1;
    z.bs = 0.67;
    z.ritualPulse = 0.67;
    z.angle = Math.atan2(this.py - z.y, this.px - z.x);
    z.warningT = 0.67;
    z.warningColor = "#ff3b4e";
    z.warningRange = 175;
  }

  private updateLurker(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    z.bs -= dt;
    if (z.mode === 0) {
      // Wait, wake on proximity or timeout. Once last, quickly wake and approach.
      if (dist < 136 || z.bs <= 0 || (this.zombiesLeft === 0 && this.aliveZombieCount() <= 3)) this.wakeLurker(z);
      return;
    }
    if (z.mode === 1) {
      if (z.bs <= 0) {
        z.mode = 2;
        z.bs = 0.34;
        z.warningT = 0;
        this.audio.sfx("charge");
      }
      return;
    }
    if (z.mode === 2) {
      // Shadow ambush lunge along locked telegraph angle, then brief recovery
      const lungeSpeed = z.speed * 2.2;
      const dx = Math.cos(z.angle) * lungeSpeed * dt;
      const dy = Math.sin(z.angle) * lungeSpeed * dt;
      if (this.hitObstacle(z.x + dx, z.y + dy, z.def.radius * 0.78)) {
        z.mode = 3; z.bs = 0.48;
      } else {
        z.x += dx; z.y += dy;
        this.spawnParticle(z.x, z.y - 6, "#ff3b4e", 2.5, 28, 0.22);
        if (z.bs <= 0) { z.mode = 3; z.bs = 0.45; }
      }
      return;
    }
    if (z.mode === 3) {
      if (z.bs <= 0) z.mode = 4;
      return;
    }
    this.steerEnemy(z, dt, dist, nx, ny);
  }

  /** Choose a lane-blocking shock hazard ahead of player kiting without ever spawning on the player or sealing all escape routes. */
  safeCarrierHazardPos(z: Zombie): { x: number; y: number } | null {
    const r = 52;
    const activeShock = this.zones.filter(zn => zn.alive && zn.kind === "shock");
    if (activeShock.length >= 4) return null;
    const vLen = Math.hypot(this.pvx, this.pvy);
    const baseAngle = vLen > 25 ? Math.atan2(this.pvy, this.pvx) : Math.atan2(this.py - z.y, this.px - z.x);
    for (const off of [0, 0.52, -0.52, 1.04, -1.04]) {
      const a = baseAngle + off;
      const cx = this.px + Math.cos(a) * 145;
      const cy = this.py + Math.sin(a) * 145;
      if (cx < 72 || cx > ARENA_W - 72 || cy < 72 || cy > ARENA_H - 72) continue;
      if (Math.hypot(cx - this.px, cy - this.py) < r + 32) continue;
      if (this.hitObstacle(cx, cy, r * 0.65)) continue;
      if (activeShock.some(zn => Math.hypot(zn.x - cx, zn.y - cy) < r + zn.r * 0.85)) continue;
      // Ensure at least 3 of 8 radial escape directions around player stay unblocked
      let openLanes = 0;
      for (let k = 0; k < 8; k++) {
        const ea = k * (Math.PI / 4);
        const ex = this.px + Math.cos(ea) * 98;
        const ey = this.py + Math.sin(ea) * 98;
        if (ex < 42 || ex > ARENA_W - 42 || ey < 42 || ey > ARENA_H - 42) continue;
        if (this.hitObstacle(ex, ey, 22)) continue;
        if (Math.hypot(ex - cx, ey - cy) < r + 18) continue;
        if (activeShock.some(zn => Math.hypot(zn.x - ex, zn.y - ey) < zn.r + 16)) continue;
        openLanes++;
      }
      if (openLanes >= 3) return { x: cx, y: cy };
    }
    return null;
  }

  private updateCarrier(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    if (z.mode === 1) {
      z.bs -= dt;
      if (z.bs > 0) return;
      z.mode = 0;
      z.shootCd = 4.4 + this.waveRng.next() * 1.7;
      let protectedCount = 0;
      for (const o of this.zombies) {
        if (protectedCount >= 3) break;
        if (!o.alive || o.boss || o === z || campaignRole(o.kind) === "carrier" || (o.x - z.x) ** 2 + (o.y - z.y) ** 2 > 176 ** 2) continue;
        o.wardT = Math.max(o.wardT, 1.75);
        protectedCount++;
      }
      if (z.minionsLeft > 0 && this.carrierReinforcements > 0 &&
          this.aliveZombieCount() < LIVE_CROWD_LIMIT && (this.zombiesLeft > 0 || this.aliveZombieCount() > 2)) {
        const minion = this.summonMinion(z, "walker");
        if (minion) {
          z.minionsLeft--; this.carrierReinforcements--;
          minion.hp *= 0.8; minion.maxHp = minion.hp;
        }
      }
      const hazardPos = this.safeCarrierHazardPos(z);
      if (hazardPos) {
        this.addZone(hazardPos.x, hazardPos.y, 52, 14, 5.2, false, "#ff3b4e", "shock");
        for (let i = 0; i < 6; i++) this.spawnParticle(hazardPos.x, hazardPos.y, "#ff3b4e", 3, 95, 0.35);
      }
      return;
    }
    z.shootCd -= dt;
    if (z.shootCd <= 0 && dist < 450) {
      z.mode = 1; z.bs = 0.74; z.ritualPulse = z.bs;
      return;
    }
    const sign = dist < 130 ? 0.4 : 1;
    this.moveEnemy(z, nx * sign - ny * z.flank * 0.27, ny * sign + nx * z.flank * 0.27, dt);
  }

  private updateSummoner(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    let mx = nx, my = ny;
    if (dist < 260) { mx = -nx * 0.7; my = -ny * 0.7; }
    z.x += mx * z.speed * dt;
    z.y += my * z.speed * dt;
    z.shootCd -= dt;
    if (z.shootCd <= 0) {
      z.shootCd = 6;
      if (z.minionsLeft > 0 && this.aliveZombieCount() < LIVE_CROWD_LIMIT - 1) {
        const count = Math.min(2, z.minionsLeft);
        for (let i = 0; i < count; i++) {
          const s = obtain(this.zombies);
          if (!s) break;
          const a = this.waveRng.next() * Math.PI * 2;
          this.placeZombie(s, ZOMBIES.walker, "walker", z.x + Math.cos(a) * 46, z.y + Math.sin(a) * 46, waveScale(this.wave).hpMul, waveScale(this.wave).speedMul);
          s.spawnT = 0.8;
          z.minionsLeft--;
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
        if (this.waveRng.chance(0.5 * this.coinMul())) this.dropPickup(z.x, z.y, "coin", 1);
      }
    }
  }

  // ------------------------------------------------------------ boss AI

  private bossPose(z: Zombie, pose: BossPose, duration: number): void {
    z.bossPose = pose;
    z.poseT = duration;
    z.bs = duration;
  }

  private prepareBossStrike(z: Zombie, dist: number, nx: number, ny: number): void {
    const b = z.boss!;
    const rhythm = bossRhythm(b.attack, this.runSeed, z.bossCycle, z.bossEnraged);
    // Geometry is committed now. Running across the tell must always beat it.
    const lead = b.attack === "venom" ? 0.28 : b.attack === "charge" ? 0.14 : 0.11;
    const dx = this.px + this.pvx * lead - z.x;
    const dy = this.py + this.pvy * lead - z.y;
    z.angle = Math.atan2(dy || ny * 0.01, dx || nx * 0.01);
    z.bossTargetDist = Math.max(105, Math.min(425, dist + 35));
    if (b.attack === "charge" && z.bossFollowup) {
      this.bossPose(z, "coil", Math.max(0.65, rhythm.commit - 0.06));
    } else {
      this.bossPose(z, "coil", rhythm.commit);
    }
    this.audio.sfx("charge");
  }

  private pursueBoss(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    const attack = z.boss!.attack;
    const playerSpeed = Math.min(360, Math.max(this.char.speed * Math.min(this.speedMul(), 1.45), Math.hypot(this.pvx, this.pvy)));
    const lead = attack === "charge" ? 0.30 : attack === "necro" ? 0.18 : 0.08;
    const preferred = attack === "beam" ? 208 : attack === "venom" ? 160 : attack === "necro" ? 115 : 76;
    const routeRadius = z.def.radius * 0.74;
    const obs = this.activeObstacles();
    const covered = obs.some(o => rectEntry(z, { x: this.px, y: this.py }, o, routeRadius) !== undefined);
    const orbit = !covered && dist < preferred + 35;
    const tangent = attack === "charge" ? 0.08 : attack === "beam" ? 0.38 : attack === "venom" ? 0.93 : 0.57;
    const sign = dist < preferred ? -0.56 : 0.52;
    const goal = orbit
      ? { x: z.x + 82 * (nx * sign - ny * tangent * z.bossSide), y: z.y + 82 * (ny * sign + nx * tangent * z.bossSide) }
      : { x: this.px + this.pvx * lead, y: this.py + this.pvy * lead };
    this.routeClock -= dt;
    if (this.routeClock <= 0 || (this.bossRoute.length > 0 && Math.hypot(goal.x - this.routeGoal.x, goal.y - this.routeGoal.y) > 95)) {
      this.bossRoute = bossPath(z, goal, obs, routeRadius, ARENA_W, ARENA_H);
      this.routeGoal = goal;
      this.routeClock = 0.31;
    }
    while (this.bossRoute.length > 1 && Math.hypot(this.bossRoute[0].x - z.x, this.bossRoute[0].y - z.y) < 7) this.bossRoute.shift();
    const next = this.bossRoute[0];
    if (!next) return;
    const dx = next.x - z.x, dy = next.y - z.y, d = Math.hypot(dx, dy);
    if (d < 1) return;
    const closeSpeed = attack === "charge" ? 0.60 : attack === "venom" ? 0.56 : 0.47;
    const chaseRatio = dist > 265 || covered ? Math.min(1.38, 0.87 + (dist - 265) / 860 + this.pressure.intensity * 0.34 + (z.bossEnraged ? 0.11 : 0)) : closeSpeed;
    const step = Math.min(d, playerSpeed * Math.max(closeSpeed, chaseRatio) * dt);
    z.x += dx / d * step; z.y += dy / d * step;
  }

  private updateBoss(z: Zombie, dt: number, dist: number, nx: number, ny: number): void {
    const b = z.boss!;
    const final = this.wave === CAMPAIGN_WAVES;
    if (final && z.bossPose === "idle") {
      const ratio = z.hp / z.maxHp;
      const phase = ratio <= 0.29 ? 2 : ratio <= 0.68 ? 1 : 0;
      if (phase > this.finalBossPhase) {
        this.finalBossPhase++;
        const lastPhase = this.finalBossPhase === 2;
        z.bossEnraged = true;
        this.bossPose(z, "phase", 1.15);
        this.audio.sfx("boss");
        this.addText(z.x, z.y - 62, lastPhase ? "فاز ۳: دروازهٔ مرگ" : "فاز ۲: محاصره", b.colors.glow);
        // Freeze the targets at charge time: rings clearly signal the impact locations.
        const hx = this.px + this.pvx * 0.36, hy = this.py + this.pvy * 0.36;
        const axis = Math.atan2(this.py - z.y, this.px - z.x);
        for (let i = 0; i < (lastPhase ? 5 : 3); i++) {
          const offset = (i - 1) * (b.attack === "beam" ? 94 : 78);
          const tangential = b.attack === "necro" ? i % 2 * 64 : 0;
          const tx = Math.max(50, Math.min(ARENA_W - 50, hx - Math.sin(axis) * offset + Math.cos(axis) * tangential));
          const ty = Math.max(50, Math.min(ARENA_H - 50, hy + Math.cos(axis) * offset + Math.sin(axis) * tangential));
          this.fireArcPoison(z, tx, ty, Math.atan2(ty - z.y, tx - z.x), 1.08 + i * 0.12);
        }
        // Bespoke final-boss phase signatures
        if (b.id === "foundry_final") {
          for (const k of [-1, 1]) {
            const fx = Math.max(70, Math.min(ARENA_W - 70, this.px - Math.sin(axis) * 125 * k));
            const fy = Math.max(70, Math.min(ARENA_H - 70, this.py + Math.cos(axis) * 125 * k));
            this.addZone(fx, fy, 68, 16, 4.2, false, "#ff8c63", "fire");
          }
        } else if (b.id === "lab_final") {
          for (let s = 0; s < (lastPhase ? 2 : 1); s++) {
            const sa = this.summonMinion(z, "screecher");
            if (sa) { sa.anchorOwner = z; sa.hp = sa.maxHp = Math.min(130, sa.maxHp * 0.6); }
          }
        }
        return;
      }
    }
    z.warningT = 0; z.warningRange = 0; z.warningRadius = 0;
    z.poseT = Math.max(0, z.poseT - dt);
    z.bs = z.poseT;
    z.bossCooldown -= dt;
    const extremeRange = Math.max(190, Math.min(b.attack === "charge" ? 435 : 390, window.innerWidth * 0.72));
    // No new committed strike begins offscreen on compact mobile.
    const visible = z.x >= this.camX + 15 && z.x <= this.camX + window.innerWidth - 15 &&
      z.y >= this.camY + 15 && z.y <= this.camY + window.innerHeight - 15;

    if (z.bossPose === "idle") {
      z.angle = Math.atan2(ny, nx);
      this.pursueBoss(z, dt, dist, nx, ny);
      const covered = this.activeObstacles().some(o => rectEntry(z, { x: this.px, y: this.py }, o) !== undefined);
      if (z.bossCooldown > 0 || !visible || dist > extremeRange || covered) return;
      if (!z.bossEnraged && z.hp <= z.maxHp * (this.wave >= 20 ? 0.61 : 0.50)) {
        z.bossEnraged = true;
        z.bossBurstsLeft = 0;
        this.bossPose(z, "phase", 0.82);
        this.audio.sfx("boss");
        this.addText(z.x, z.y - 54, b.id === "gravos" ? "فاز ۲: اتصال کوتاه شبکه!" : "فاز ۲: تاجِ شکسته!", "#ff9f43");
        for (let i = 0; i < 20; i++) this.spawnParticle(z.x, z.y - 18, b.colors.glow, 4, 210, 0.55);
        return;
      }
      const rhythm = bossRhythm(b.attack, this.runSeed, z.bossCycle, z.bossEnraged);
      z.bossSide = rhythm.side;
      z.nextPattern = rhythm.variant;
      z.bossFollowup = false;
      this.finalBossChain = 0;
      if (rhythm.feint) {
        if (b.id === "city_final") z.bossSide = (z.bossSide === 1 ? -1 : 1);
        z.angle += z.bossSide * 0.48;
        this.bossPose(z, "twitch", rhythm.twitch + 0.12);
      } else {
        this.prepareBossStrike(z, dist, nx, ny);
      }
      return;
    }
    if (z.bossPose === "phase") {
      if (z.poseT <= 0) { this.bossPose(z, "idle", 0); z.bossCooldown = 0.6; }
      return;
    }
    if (z.bossPose === "twitch") {
      if (z.poseT <= 0) this.prepareBossStrike(z, dist, nx, ny);
      return;
    }
    if (z.bossPose === "coil") {
      if (z.poseT <= 0) this.releaseBossStrike(z);
      return;
    }
    if (z.bossPose === "recovery") {
      if (z.poseT <= 0) {
        z.bossCycle++;
        this.bossPose(z, "idle", 0);
        const safePause = b.id === "gravos" && this.powerRoute === "safe" ? 0.24 : 0;
        z.bossCooldown = (z.bossEnraged ? 0.64 : 1.0) * this.pressure.bossTempo + safePause;
      }
      return;
    }

    if (b.attack === "burst") {
      const routeVelMul = b.id === "gravos" ? (this.powerRoute === "safe" ? 0.86 : this.powerRoute === "risky" ? 1.12 : 1.0) : 1.0;
      if (z.bossBurstsLeft > 0) {
        z.bossBeatT -= dt;
        if (z.bossBeatT <= 0) {
          z.bossBurstsLeft--;
          if (z.nextPattern === 0) {
            const dirs = staggeredRing(z.bossPhaseAngle, 0.25);
            for (const [i, a] of dirs.entries()) {
              const velocity = (205 + (i % 2) * 32) * routeVelMul;
              this.fireEBullet(z.x, z.y - 10, Math.cos(a) * velocity, Math.sin(a) * velocity, 15, 3.25);
            }
          } else {
            const dirs = crookedFan(z.bossPhaseAngle, z.bossSide === 1 ? -1 : 1);
            for (const [i, a] of dirs.entries()) {
              const velocity = (262 + (i % 3) * 16) * routeVelMul;
              this.fireEBullet(z.x, z.y - 10, Math.cos(a) * velocity, Math.sin(a) * velocity, 15, 3.2);
            }
          }
          this.audio.sfx("shoot_plasma");
        }
      }
      if (z.poseT <= 0) this.finishBossAttack(z);
    } else if (b.attack === "charge") {
      const dx = Math.cos(z.angle), dy = Math.sin(z.angle);
      const speed = (z.bossEnraged ? 686 : 618) * (1 + this.pressure.intensity * 0.22);
      const x = z.x + dx * speed * dt, y = z.y + dy * speed * dt;
      const hitWall = x < 32 || y < 32 || x > ARENA_W - 32 || y > ARENA_H - 32 ||
        this.hitObstacle(x, y, z.def.radius * 0.84);
      if (!hitWall && z.poseT > 0) {
        z.x = x; z.y = y;
        const r = z.def.radius + 16;
        if ((this.px - x) ** 2 + (this.py - y) ** 2 < r * r && z.hitCd <= 0) {
          this.hurtPlayer(b.damage + 6, dx, dy, z);
          z.hitCd = 0.72;
        }
      } else if ((!hitWall && z.bossEnraged && z.nextPattern === 1 && !z.bossFollowup && dist > 100) ||
        (final && !hitWall && this.finalBossPhase > 0 && this.finalBossChain < this.finalBossPhase && dist > 90)) {
        this.finalBossChain++;
        // A second lunge is another readable commit, never a surprise immediate hit.
        z.bossFollowup = true;
        this.prepareBossStrike(z, dist, nx, ny);
      } else {
        this.finishBossAttack(z, hitWall ? 0.38 : 0);
      }
    } else if (b.attack === "beam") {
      if (z.poseT > 0) this.bossBeam(z);
      else if (this.wave >= 20 && z.bossEnraged && !z.bossFollowup && z.nextPattern === 1 && visible) {
        z.bossFollowup = true;
        z.nextPattern = 0;
        this.prepareBossStrike(z, dist, nx, ny);
      } else this.finishBossAttack(z);
    } else if (b.attack === "necro" && z.shieldUp) {
      const anchor = z.bossAnchor;
      if (z.poseT <= 0 || !anchor || !anchor.alive || anchor.anchorOwner !== z) {
        if (z.bossEnraged && (!anchor || !anchor.alive)) {
          for (let i = 0; i < 6; i++) {
            const a = z.angle + i * (Math.PI / 3);
            this.fireEBullet(z.x, z.y - 10, Math.cos(a) * 235, Math.sin(a) * 235, 13, 2.8);
          }
        }
        this.finishBossAttack(z, 0.5);
      }
    } else if (z.poseT <= 0) this.finishBossAttack(z);
  }

  private releaseBossStrike(z: Zombie): void {
    const b = z.boss!;
    const angle = z.angle;
    switch (b.attack) {
      case "burst": {
        const routeVelMul = b.id === "gravos" ? (this.powerRoute === "safe" ? 0.86 : this.powerRoute === "risky" ? 1.12 : 1.0) : 1.0;
        const gap = angle + z.bossSide * 0.72;
        const dirs = z.nextPattern === 0 ? brokenRing(gap, z.bossEnraged) : crookedFan(angle, z.bossSide);
        for (const [i, a] of dirs.entries()) {
          const velocity = (z.nextPattern === 0 ? (210 + i % 2 * 36) : (267 + (i % 3) * 17)) * routeVelMul;
          this.fireEBullet(z.x, z.y - 10, Math.cos(a) * velocity, Math.sin(a) * velocity, 16, 3.35);
        }
        // Powered risky grid channels feed extra high-voltage conduit bolts without closing escape lanes
        if (b.id === "gravos" && this.powerRoute === "risky") {
          for (const dir of [-1, 1]) {
            const ca = this.gridConduitAngle + (dir < 0 ? 0 : Math.PI);
            if (Math.abs(angDiff(ca, gap)) >= 0.46 && Math.abs(angDiff(ca, gap + Math.PI)) >= 0.46) {
              this.fireEBullet(z.x, z.y - 10, Math.cos(ca) * 290, Math.sin(ca) * 290, 15, 3.1);
            }
          }
        }
        if (z.bossEnraged) {
          z.bossPhaseAngle = z.nextPattern === 0 ? gap : angle;
          z.bossBurstsLeft = 1;
          z.bossBeatT = z.nextPattern === 0 ? 0.34 : 0.30;
          this.bossPose(z, "strike", 0.58);
        } else {
          z.bossBurstsLeft = 0;
          this.bossPose(z, "strike", 0.22);
        }
        this.audio.sfx("shoot_plasma");
        break;
      }
      case "charge":
        this.bossPose(z, "strike", z.bossEnraged ? 0.52 : 0.49);
        this.shake(4);
        break;
      case "venom": {
        // Offset impact clusters; the unchanged center or an outward lane remains
        // open in both fork directions. A real flying glob is the only pre-impact cue.
        const offsets = z.bossEnraged && z.nextPattern === 0 ? [-0.46, 0.04, 0.48]
          : z.nextPattern === 0 ? [-0.40, 0.31] : [-0.46, 0.05, 0.53];
        const radius = z.bossTargetDist;
        if (this.wave >= 20 && z.bossEnraged) {
          // A delayed far-side cut: a visible arc gives time to pick the other exit.
          const fl = angle - z.bossSide * 0.66;
          this.fireArcPoison(z, z.x + Math.cos(fl) * radius * 1.21, z.y + Math.sin(fl) * radius * 1.21, fl, 1.34);
        }
        offsets.forEach((offset, i) => {
          const a = angle + offset * z.bossSide;
          const d = radius * (i % 2 ? 0.91 : 1.04);
          this.fireArcPoison(z, z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, a, i % 2 ? 1.16 : 0.99);
        });
        this.bossPose(z, "strike", 0.24);
        this.audio.sfx("shoot_grenade");
        break;
      }
      case "beam":
        this.bossPose(z, "strike", z.bossEnraged ? 0.52 : 0.44);
        if (b.id === "foundry_final") {
          const d = Math.min(340, Math.max(150, z.bossTargetDist * 0.85));
          const perp = angle + Math.PI / 2;
          for (const k of [-1, 1]) {
            const sx = Math.max(70, Math.min(ARENA_W - 70, z.x + Math.cos(angle) * d + Math.cos(perp) * k * 108));
            const sy = Math.max(70, Math.min(ARENA_H - 70, z.y + Math.sin(angle) * d + Math.sin(perp) * k * 108));
            this.addZone(sx, sy, 56, 15, 3.0, false, "#ff8c63", "fire");
          }
        }
        this.audio.sfx("beam"); this.shake(5);
        break;
      case "necro": {
        if ((z.nextPattern === 1 || (b.id === "lab_final" && this.finalBossPhase > 0)) && this.aliveZombieCount() < 94) {
          const anchor = this.summonMinion(z, b.id === "lab_final" ? "screecher" : "warden");
          if (anchor) {
            anchor.anchorOwner = z;
            anchor.hp = anchor.maxHp = Math.min(150, anchor.maxHp * 0.65);
            z.bossAnchor = anchor;
            if (b.id === "lab_final") this.summonMinion(z, "glacier");
            else if (this.wave >= 25 && z.bossEnraged) this.summonMinion(z, "stalker");
            z.shieldUp = true;
            this.bossPose(z, "strike", 3.2);
            this.audio.sfx("wave");
            break;
          }
        }
        for (const direction of crookedFan(angle, z.bossSide)) {
          this.fireEBullet(z.x, z.y - 10, Math.cos(direction) * 285, Math.sin(direction) * 285, 14, 3.2);
        }
        this.bossPose(z, "strike", 0.22);
        break;
      }
    }
  }

  private finishBossAttack(z: Zombie, extra = 0): void {
    const b = z.boss!;
    const rhythm = bossRhythm(b.attack, this.runSeed, z.bossCycle, z.bossEnraged);
    z.shieldUp = false;
    z.bossAnchor = null;
    z.bossBurstsLeft = 0;
    this.bossPose(z, "recovery", Math.max(0.66, rhythm.punish * this.pressure.bossRecovery) + extra);
  }

  private bossBeam(z: Zombie): void {
    // Prism variant forks visibly while firing; committed pose stays locked.
    const offsets = z.nextPattern === 0 ? [0] : [-0.25, 0.34];
    for (const offset of offsets) {
      const a = z.angle + offset * z.bossSide;
      const dx = Math.cos(a), dy = Math.sin(a);
      let reach = 840;
      for (let i = 32; i < reach; i += 22) {
        if (this.pointInObstacle(z.x + dx * i, z.y + dy * i)) { reach = i; break; }
      }
      const beam = obtain(this.beams);
      if (beam) {
        beam.x1 = z.x; beam.y1 = z.y - 14; beam.x2 = z.x + dx * reach; beam.y2 = z.y - 14 + dy * reach;
        beam.life = beam.maxLife = 0.052; beam.color = "#9c9bff"; beam.width = offsets.length === 2 ? 11 : 16;
      }
      const rx = this.px - z.x, ry = this.py - z.y;
      const projection = rx * dx + ry * dy;
      if (projection > 0 && projection < reach && Math.abs(rx * dy - ry * dx) < (offsets.length === 2 ? 17 : 23)) {
        this.hurtPlayer(offsets.length === 2 ? 26 : 34, dx, dy, null);
      }
    }
  }

  private fireEBullet(x: number, y: number, vx: number, vy: number, dmg: number, life: number): void {
    const b = obtain(this.ebullets);
    if (!b) return;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.dmg = dmg; b.life = life;
    b.arc = false; b.poison = false; b.t = 0;
  }

  private fireArcPoison(z: Zombie, tx: number, ty: number, angle: number, duration = 0.9): void {
    const b = obtain(this.ebullets);
    if (!b) return;
    const dist = Math.hypot(tx - z.x, ty - z.y);
    const reach = Math.min(dist, 520);
    b.arc = true; b.poison = true;
    b.sx = z.x; b.sy = z.y - 10;
    b.tx = z.x + Math.cos(angle) * reach;
    b.ty = z.y - 10 + Math.sin(angle) * reach;
    b.dur = duration; b.t = 0;
    b.dmg = 14; b.life = 3;
    b.x = b.sx; b.y = b.sy; b.vx = 0; b.vy = 0;
  }

  private summonMinion(z: Zombie, kind: ZombieKind): Zombie | null {
    if (this.aliveZombieCount() >= LIVE_CROWD_LIMIT) return null;
    const s = obtain(this.zombies);
    if (!s) return null;
    const a = this.waveRng.next() * Math.PI * 2;
    const scale = waveScale(this.campaignPlan.threatWave);
    this.placeZombie(s, ZOMBIES[kind], kind, z.x + Math.cos(a) * 60, z.y + Math.sin(a) * 60, scale.hpMul * 0.8, scale.speedMul);
    s.spawnT = 0.8;
    return s;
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
      if (b.curve !== 0) {
        const a = b.curve * dt, c = Math.cos(a), s = Math.sin(a);
        const vx = b.vx;
        b.vx = vx * c - b.vy * s;
        b.vy = vx * s + b.vy * c;
      }
      if (b.vortex) {
        for (const z of this.zombies) {
          if (!z.alive || z.spawnT > 0 || z.boss) continue;
          const dx = b.x - z.x, dy = b.y - (z.y - 12);
          const dist = Math.hypot(dx, dy);
          if (dist > 14 && dist < 145) {
            const pull = (1 - dist / 145) * 140 * dt;
            z.x += (dx / dist) * pull;
            z.y += (dy / dist) * pull;
          }
        }
      }
      const ax = b.x, ay = b.y, bx = ax + b.vx * dt, by = ay + b.vy * dt;
      const from = { x: ax, y: ay }, to = { x: bx, y: by };
      const obs = this.activeObstacles();
      let wallT = Infinity;
      let hitObs: MapObstacle | null = null;
      for (const o of obs) {
        const wt = rectEntry(from, to, o);
        if (wt !== undefined && wt < wallT) { wallT = wt; hitObs = o; }
      }
      const contacts: { z: Zombie; t: number }[] = [];
      for (const z of this.zombies) {
        if (!z.alive || z.spawnT > 0 || b.hit.has(z)) continue;
        if (ax === b.originX && ay === b.originY - 14 && (z.x - ax) * b.vx + (z.y - 12 - ay) * b.vy < 0) continue;
        const t = circleEntry(ax, ay, bx, by, z.x, z.y - 12, z.def.radius + 4);
        // The circle may overlap a thin wall. Do not hit through it.
        if (t !== undefined && t < wallT &&
            !obs.some(o => rectEntry(from, { x: z.x, y: z.y - 12 }, o) !== undefined)) contacts.push({ z, t });
      }
      contacts.sort((a, b) => a.t - b.t);
      for (const { z, t } of contacts) {
        if (!z.alive) continue;
        b.x = ax + (bx - ax) * t;
        b.y = ay + (by - ay) * t;
        {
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
          b.hit.add(z);
          if (b.chill) z.chillT = Math.max(z.chillT, 1.65);
          const frostLvl = this.upgrades["frost_nova"] ?? 0;
          if (frostLvl > 0 && Math.hypot(z.x - b.originX, z.y - b.originY) <= 185) {
            z.chillT = Math.max(z.chillT, 1.4 + 0.25 * frostLvl);
          }
          const sp = Math.hypot(b.vx, b.vy) || 1;
          const cqcLvl = this.upgrades["close_quarters"] ?? 0;
          const close = cqcLvl > 0 && Math.hypot(z.x - b.originX, z.y - b.originY) <= 185;
          const bd = close ? b.dmg * (1 + 0.35 * cqcLvl) : b.dmg;
          const bkb = close ? b.kb * (1 + 0.5 * cqcLvl) : b.kb;
          const bulletAngle = Math.atan2(b.vy, b.vx);
          if (this.isShieldFrontalHit(z, bulletAngle)) b.pierce = 0;
          this.damageZombie(z, bd, (b.vx / sp) * bkb, (b.vy / sp) * bkb, bulletAngle);
          this.spawnParticle(b.x, b.y, b.vortex ? "#d7b3ff" : "#aee6ff", 2, 100, 0.2, 0);
          if (b.pierce > 0) { b.pierce--; }
          else { b.alive = false; break; }
        }
      }
      if (!b.alive) continue;
      if (wallT !== Infinity && hitObs) {
        if (b.ricochet > 0) {
          const hx = ax + (bx - ax) * wallT;
          const hy = ay + (by - ay) * wallT;
          const dxSide = Math.min(Math.abs(hx - hitObs.x), Math.abs(hx - (hitObs.x + hitObs.w)));
          const dySide = Math.min(Math.abs(hy - hitObs.y), Math.abs(hy - (hitObs.y + hitObs.h)));
          if (dxSide <= dySide) b.vx = -b.vx;
          else b.vy = -b.vy;
          const safeT = Math.max(0, wallT - 0.03);
          b.x = ax + (bx - ax) * safeT;
          b.y = ay + (by - ay) * safeT;
          b.ricochet--;
          b.hit.clear();
          for (let i = 0; i < 4; i++) this.spawnParticle(hx, hy, "#ffd98c", 2.5, 110, 0.22);
        } else {
          b.x = ax + (bx - ax) * wallT;
          b.y = ay + (by - ay) * wallT;
          if (b.lob) this.explode(b.x, b.y, b.aoe, b.dmg, true);
          else for (let i = 0; i < 3; i++) this.spawnParticle(b.x, b.y, "#8a98a8", 2, 90, 0.2);
          b.alive = false;
        }
      } else {
        b.x = bx; b.y = by;
        if (b.ricochet > 0 && (b.x < 16 || b.x > ARENA_W - 16 || b.y < 16 || b.y > ARENA_H - 16)) {
          if (b.x < 16 || b.x > ARENA_W - 16) {
            b.vx = -b.vx;
            b.x = Math.max(18, Math.min(ARENA_W - 18, b.x));
          }
          if (b.y < 16 || b.y > ARENA_H - 16) {
            b.vy = -b.vy;
            b.y = Math.max(18, Math.min(ARENA_H - 18, b.y));
          }
          b.ricochet--;
          b.hit.clear();
          for (let i = 0; i < 4; i++) this.spawnParticle(b.x, b.y, "#ffd98c", 2.5, 110, 0.22);
        } else if (b.x < 0 || b.x > ARENA_W || b.y < 0 || b.y > ARENA_H) {
          b.alive = false;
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
          this.addZone(b.tx, b.ty, 68, 12, 3.5, false, "#b6ff4d", "acid");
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
      if (this.pointInObstacle(b.x, b.y)) { b.alive = false; continue; }
      const dx = this.px - b.x, dy = (this.py - 12) - b.y;
      if (dx * dx + dy * dy < 22 * 22) {
        b.alive = false;
        const d = Math.hypot(dx, dy) || 1;
        this.hurtPlayer(b.dmg, -dx / d, -dy / d, null);
      }
    }
  }

  private updateZones(dt: number): void {
    let poisonDps = 0;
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
          poisonDps += z.dps;
        }
      }
    }
    if (poisonDps > 0) this.hurtPlayer(Math.min(29, poisonDps) * dt, 0, 0, null, true);
  }

  // ------------------------------------------------------------ sector mechanics & obstacles

  private initSectorMechanics(): void {
    const id = this.map.id;
    this.foundryGates = [];
    this.foundryVents = [];
    this.labQuarantines = [];
    if (id === "foundry") {
      this.foundryGates = [
        { id: "gate_north", x: 1360, y: 485, w: 260, h: 54, timer: 1.5, cycle: 14, warnAt: 7, closeAt: 9.2, state: "open", label: "دروازه کوره A" },
        { id: "gate_south", x: 980, y: 1268, w: 260, h: 54, timer: 8.5, cycle: 14, warnAt: 7, closeAt: 9.2, state: "open", label: "دروازه کوره B" },
      ];
      this.foundryVents = [
        { id: "vent_w", x: 920, y: 690, r: 78, timer: 2.0, cycle: 11, warnAt: 6.5, activeAt: 8.3, state: "idle" },
        { id: "vent_e", x: 1680, y: 1100, r: 78, timer: 7.5, cycle: 11, warnAt: 6.5, activeAt: 8.3, state: "idle" },
      ];
    } else if (id === "lab") {
      this.labQuarantines = [
        { id: "quar_nw", x: 600, y: 540, r: 145, timer: 2.0, cycle: 12, warnAt: 5.0, activeAt: 7.2, state: "safe" },
        { id: "quar_se", x: 2000, y: 1260, r: 145, timer: 8.0, cycle: 12, warnAt: 5.0, activeAt: 7.2, state: "safe" },
      ];
    }
  }

  private updateSectorMechanics(dt: number): void {
    if (this.obstacles.length === 0) return;
    let pushed = false;
    for (const g of this.foundryGates) {
      const prev = g.state;
      g.timer = (g.timer + dt) % g.cycle;
      g.state = g.timer >= g.closeAt ? "closed" : g.timer >= g.warnAt ? "warning" : "open";
      if (prev !== "warning" && g.state === "warning") this.audio.sfx("gate_warn");
      if (prev !== "closed" && g.state === "closed") {
        this.audio.sfx("gate_warn");
        pushed = true;
      }
    }
    if (pushed) {
      this.collideObstaclesPlayer();
      for (const z of this.zombies) if (z.alive && campaignRole(z.kind) !== "ghost") this.collideObstaclesZombie(z);
      this.routeClock = 0;
    }
    for (const v of this.foundryVents) {
      const prev = v.state;
      v.timer = (v.timer + dt) % v.cycle;
      v.state = v.timer >= v.activeAt ? "active" : v.timer >= v.warnAt ? "warning" : "idle";
      if (prev !== "active" && v.state === "active") {
        this.addZone(v.x, v.y, v.r, 15, v.cycle - v.activeAt, false, "#ff8c63", "fire");
      }
    }
    for (const q of this.labQuarantines) {
      q.timer = (q.timer + dt) % q.cycle;
      q.state = q.timer >= q.activeAt ? "active" : q.timer >= q.warnAt ? "warning" : "safe";
      if (q.state === "active" && Math.hypot(this.px - q.x, this.py - q.y) < q.r) {
        this.hurtPlayer(12 * dt, 0, 0, null, true);
      }
    }
  }

  private pointInObstacle(x: number, y: number): boolean {
    for (const o of this.activeObstacles()) {
      if (x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) return true;
    }
    return false;
  }

  private hitObstacle(x: number, y: number, r: number): boolean {
    for (const o of this.activeObstacles()) {
      const cx = Math.max(o.x, Math.min(x, o.x + o.w));
      const cy = Math.max(o.y, Math.min(y, o.y + o.h));
      if (Math.hypot(x - cx, y - cy) < r) return true;
    }
    return false;
  }

  private pushOutOfObstacles(x: number, y: number, r: number): { x: number; y: number } {
    let px = x, py = y;
    for (const o of this.activeObstacles()) {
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
    if (!p) {
      // Do not discard guaranteed economic rewards when the visual pool fills.
      if (kind === "coin") this.wallet.coins += value;
      if (kind === "gem") this.wallet.gems += value;
      return;
    }
    p.x = x + (this.waveRng.next() - 0.5) * 30;
    p.y = y + (this.waveRng.next() - 0.5) * 30;
    p.kind = kind;
    p.value = value;
    p.phase = this.waveRng.next() * 6.28;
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

  canActivateOrbital(): boolean {
    return this.state === "playing" && this.wave >= ORBITAL_MIN_WAVE && !this.orbitalUsed &&
      this.orbitalCharge >= ORBITAL_KILLS && this.zombies.some(z => z.alive && !z.boss && z.spawnT <= 0);
  }

  activateOrbital(): boolean {
    if (!this.canActivateOrbital()) return false;
    this.orbitalCharge = 0;
    this.orbitalUsed = true;
    this.orbitalBlast();
    return true;
  }

  private orbitalBlast(): void {
    this.audio.sfx("nuke");
    this.nukeFlash = this.reduceMotion ? 0.09 : 0.55;
    this.orbitalRing = 1;
    this.shake(this.reduceMotion ? 0 : 11);
    let kills = 0;
    for (const z of this.zombies) {
      if (!z.alive || z.boss || z.spawnT > 0) continue;
      this.killZombie(z, 1, true);
      kills++;
    }
    for (const b of this.ebullets) b.alive = false;
    for (const zone of this.zones) if (!zone.friendly) zone.alive = false;
    this.addText(this.px, this.py - 42, "ضربهٔ مداری • " + kills.toLocaleString("fa-IR") + " حذف", "#ffd69a");
  }

  private collectPickup(p: Pickup): void {
    switch (p.kind) {
      case "coin":
        this.wallet.coins += p.value;
        this.score += 2;
        this.audio.sfx("coin");
        this.addText(p.x, p.y, `+${p.value.toLocaleString("fa-IR")}`, "#ffd24d");
        break;
      case "gem":
        this.wallet.gems += p.value;
        this.audio.sfx("gem");
        this.addText(p.x, p.y, `+${p.value} جم`, "#c084ff");
        break;
      case "medkit":
        this.hp = Math.min(this.maxHp, this.hp + (p.value + 3 * this.talentLevel("t_triage")) * (1 - 0.35 * this.pressure.intensity) * this.pactMul("healMul"));
        this.audio.sfx("heal");
        this.addText(p.x, p.y, "+جان", "#6ee7a0");
        break;
      case "xp":
        this.grantXp(Math.round(p.value * this.xpMul()));
        this.audio.sfx("xp");
        break;
      case "nuke": {
        this.orbitalBlast();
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
        const roll = this.waveRng.next();
        if (roll < 0.4) {
          const pool = WEAPONS.filter((w) => w.id !== this.activeSlot()?.def.id);
          const def = pool[this.waveRng.int(pool.length)];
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
      this.hp = Math.min(this.maxHp, this.hp + 15);
    }
    this.audio.sfx("upgrade");
    this.save();
    return true;
  }

  buyWeapon(def: WeaponDef): boolean {
    if (this.bankedEconomy && !["title", "arsenal", "select"].includes(this.state)) return false;
    this.restoreBankedEconomy();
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

  shopWeaponOffer(): { def: WeaponDef; cost: number } | null {
    if (this.state !== "shop" || this.shopTradeDone) return null;
    const ids = this.wave <= 2 ? ["shotgun", "crescent"] : this.wave < 6
      ? ["crescent", "smg", "frost"] : ["frost", "railgun", "crossbow", "flame", "ricochet_saw", "plasma", "tesla", "pulse_ram", "grav_orb"];
    const options = ids.map(id => WEAPONS.find(w => w.id === id)!).filter(w => !!w && w.id !== this.primary?.def.id);
    if (!options.length) return null;
    const def = options[(this.wave - 1) % options.length];
    const cost = this.unlocked.has(def.id) ? 0 : Math.round(def.price * (this.wave <= 2 ? 0.68 : 0.82));
    return { def, cost };
  }

  buyShopWeapon(): boolean {
    const offer = this.shopWeaponOffer();
    if (!offer || this.wallet.coins < offer.cost) return false;
    this.wallet.coins -= offer.cost;
    this.unlocked.add(offer.def.id);
    this.selectedWeapon = offer.def.id;
    this.primary = this.makeSlot(offer.def, false);
    this.usingSecondary = false;
    this.shopTradeDone = true;
    this.audio.sfx("upgrade");
    this.save();
    return true;
  }

  healCost(): number { return 64 + this.healsBought * 48 + Math.floor(Math.max(0, this.wave - 4) / 8) * 14; }
  healAmount(): number { return Math.max(8, Math.round((22 + 3 * this.talentLevel("t_triage")) * (1 - 0.22 * this.pressure.intensity) * this.pactMul("healMul"))); }

  acceptPact(pact: TacticalPact): boolean {
    if (this.state !== "shop" || this.pactTaken || this.activePacts.has(pact.id)) return false;
    if (!this.pactOffers.some(p => p.id === pact.id)) return false;
    this.activePacts.add(pact.id);
    this.pactTaken = true;
    if (typeof pact.maxHpMul === "number") {
      this.maxHp = Math.max(40, Math.round(this.maxHp * pact.maxHpMul));
      this.hp = Math.min(this.maxHp, this.hp);
    }
    if (typeof pact.maxHpFlat === "number") {
      this.maxHp += pact.maxHpFlat;
      this.hp = Math.min(this.maxHp, this.hp + pact.maxHpFlat);
    }
    if (typeof pact.magMul === "number" && this.primary) {
      this.primary.ammo = Math.min(this.primary.ammo, this.magSizeFor(this.primary.def));
    }
    this.audio.sfx("perk");
    this.save();
    return true;
  }

  buyHeal(): boolean {
    if (this.hp >= this.maxHp) return false;
    const cost = this.healCost();
    if (this.wallet.coins < cost) return false;
    this.wallet.coins -= cost;
    this.hp = Math.min(this.maxHp, this.hp + this.healAmount());
    this.healsBought++;
    this.audio.sfx("heal");
    this.save();
    return true;
  }

  private cratesBought = 0;
  private healsBought = 0;
  private shopRerolls = 0;
  private shopTradeDone = false;

  private pickFromPool(pool: UpgradeDef[], count: number, avoidIds: Set<string>): UpgradeDef[] {
    const out: UpgradeDef[] = [];
    const primary = pool.filter(u => !avoidIds.has(u.id));
    const secondary = pool.filter(u => avoidIds.has(u.id));
    const draw = (src: UpgradeDef[]) => {
      const copy = [...src];
      while (out.length < count && copy.length > 0) {
        const idx = this.shopRng.int(copy.length);
        out.push(copy.splice(idx, 1)[0]);
      }
    };
    draw(primary);
    draw(secondary);
    return out;
  }

  generateShopOffers(avoidPrevious = false): UpgradeDef[] {
    const prev = avoidPrevious ? new Set(this.shopOffers.map(u => u.id)) : new Set<string>();
    const available = UPGRADES.filter(u => (this.upgrades[u.id] ?? 0) < u.max);
    const mods = available.filter(u => u.category === "mod");
    const stats = available.filter(u => u.category !== "mod");
    const chosenMods = this.pickFromPool(mods, Math.min(2, mods.length), prev);
    const chosenIds = new Set(chosenMods.map(u => u.id));
    const statFill = this.pickFromPool(stats.filter(u => !chosenIds.has(u.id)), 3 - chosenMods.length, prev);
    const result = [...chosenMods, ...statFill];
    if (result.length < 3) {
      const rest = available.filter(u => !result.some(r => r.id === u.id));
      result.push(...this.pickFromPool(rest, 3 - result.length, prev));
    }
    this.shopOffers = result;
    return this.shopOffers;
  }

  shopOfferChoices(): UpgradeDef[] {
    if (this.shopOffers.length === 0) return this.generateShopOffers();
    return this.shopOffers;
  }

  upgradeSynergyInfo(def: UpgradeDef): { pathName: string; color: string; statusText: string; completed: boolean } | null {
    if (!def.synergyPath) return null;
    const meta = SYNERGY_META[def.synergyPath];
    const reqs = def.synergyRequires ?? [];
    const matched = reqs.find(id => (this.upgrades[id] ?? 0) > 0);
    if (matched) {
      const partner = UPGRADES.find(u => u.id === matched);
      return {
        pathName: meta.faName,
        color: meta.color,
        statusText: `★ تکمیل ترکیب: ${partner?.faName ?? matched}`,
        completed: true,
      };
    }
    const hintPartner = reqs.length ? UPGRADES.find(u => u.id === reqs[0]) : null;
    return {
      pathName: meta.faName,
      color: meta.color,
      statusText: hintPartner ? `${meta.faName} • هم‌افزا با ${hintPartner.faName}` : meta.faName,
      completed: false,
    };
  }

  upgradeLockReason(def: UpgradeDef): string | null {
    const owned = this.upgrades[def.id] ?? 0;
    if (owned >= def.max) return "حداکثر سطح";
    const cost = upgradeCost(def, owned);
    if (this.wallet.coins < cost) return `کمبود ${(cost - this.wallet.coins).toLocaleString("fa-IR")} سکه`;
    return null;
  }

  rerollCost(): number { return 35 + this.shopRerolls * 25; }

  rerollShop(): boolean {
    if (this.state !== "shop") return false;
    const cost = this.rerollCost();
    if (this.wallet.coins < cost) { this.audio.sfx("empty"); return false; }
    this.wallet.coins -= cost;
    this.shopRerolls++;
    this.generateShopOffers(true);
    this.audio.sfx("ui");
    this.save();
    return true;
  }

  crateCost(): number {
    return 120 + 80 * this.cratesBought;
  }
  resetCrateCost(): void {
    this.cratesBought = 0;
    this.healsBought = 0;
    this.shopRerolls = 0;
    this.shopTradeDone = false;
  }

  buyMysteryCrate(): void {
    const cost = this.crateCost();
    if (this.wallet.coins < cost) { this.audio.sfx("empty"); return; }
    this.wallet.coins -= cost;
    this.cratesBought++;
    const roll = this.shopRng.next();
    if (roll < 0.4) {
      const coins = 60 + this.shopRng.int(90);
      this.wallet.coins += coins;
      this.addText(this.px, this.py - 30, `+${coins} سکه`, "#ffd24d");
    } else if (roll < 0.6) {
      const gems = 1 + this.shopRng.int(3);
      this.wallet.gems += gems;
      this.addText(this.px, this.py - 30, `+${gems} جم`, "#c084ff");
    } else if (roll < 0.8) {
      const pool = WEAPONS.filter((w) => w.id !== this.activeSlot()?.def.id);
      const def = pool[this.shopRng.int(pool.length)];
      this.secondary = this.makeSlot(def, true);
      this.usingSecondary = true;
      this.addText(this.px, this.py - 30, def.faName + " موقت!", "#ffb02e");
    } else {
      this.hp = Math.min(this.maxHp, this.hp + this.healAmount());
      this.shieldT = Math.max(this.shieldT, 4);
      this.addText(this.px, this.py - 30, "درمان فوری + سپر کوتاه!", "#6ee7a0");
    }
    this.audio.sfx("crate");
    this.save();
  }

  // ------------------------------------------------------------ damage to player

  private hurtPlayer(dmg: number, nx: number, ny: number, src: Zombie | null, dot = false): void {
    if (this.state !== "playing") return;
    if (!dot) {
      if (this.iframes > 0) return;
      if (this.shieldT > 0) {
        this.audio.sfx("ui");
        this.iframes = 0.4;
        return;
      }
    }
    const final = dmg * (1 - this.armor()) * this.pressure.enemyDamage * this.pactMul("enemyDmgMul");
    this.hp -= final;
    this.sinceHurt = 0; this.regenAcc = 0;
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
    this.input.clearPointers?.();
    this.restoreBankedEconomy();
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
    if (this.reduceMotion && Math.random() > 0.32) return;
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
    if (this.reduceMotion) return;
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
    for (let i = 0; i < this.buttons.length; i++) {
      const b = this.buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        this.pressedBtnIdx = i;
        this.pressedBtnT = 0.14;
        this.focusedBtnIdx = -1;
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

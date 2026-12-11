import { radioCaption } from "./circuitRadioCaptions";
import { combatPathById, combatPathCanPick, combatPathModifiers, combatPathOffers, precisionHitMultiplier } from "./combatBuilds";
import { compactCoinStacks, campaignCoinSynergy, purgeDropChance, arsenalPressure } from "./circuitEconomy";
import { chapterMessage, objectiveAt, tickObjective, type OptionalObjective } from "./sectorObjectives";
import { bossEntranceSound, isLowHealth, shotFeedback } from "./feedback";
import { bossCircuitDamage } from "./bossCircuit";
import { sweepCircle, sweepWall } from "./sweep";
/**
 * game.ts — BlockZ II core: run state, player, combat, pickups, shop, skills, checkpoints, meta progression.
 * Enemy behaviour lives in enemies.ts / bosses.ts, rendering in render.ts / screens.ts.
 */

import {
  CHARACTERS, WEAPONS, ZOMBIES, UPGRADES, PERKS, TALENTS, BOSSES, SKINS, DIFFICULTIES, MISSION_POOL, DAILY_REWARDS, ACHIEVEMENTS,
  BOOSTERS, CRATES, MUTATORS, THEMES,
  weaponLevelMul, WEAPON_MAX_LEVEL, weaponUpgradeCost, RARITY_META,
  waveScale, isBossWave, waveSize, upgradeCost, bossForWave, stageForWave, mapForStage, xpNeed,
  type CharacterDef, type WeaponDef, type ZombieKind, type UpgradeDef, type MapDef, type PerkDef, type TalentDef,
  type Price, type WaveTheme, type MutatorId, type WaveKind, type SkinDef, type CharacterColors, type DifficultyDef, type Rarity,
} from "./data";
import { Profiles, loadSettings, saveSettings, todayKey, type Checkpoint, type MissionItem, type ProfileSave, type Settings } from "./profiles";
import type { Input2D } from "./input2d";
import type { AudioSystem } from "./audio";
import type { Zombie, Bullet, EBullet, Particle, Pickup, FloatText, Zone, BeamFx, Telegraph, Mine, Turret, WeaponSlot, PickupKind } from "./types";
import { generateLayout, buildStaticLayer, makeDecalLayer, clearDecals, splat, scorch, type Obstacle, type Terrain, type DecalLayer, makeRng } from "./world";
import * as En from "./enemies";
import { campaignMap, CAMPAIGN_INTERVAL, CAMPAIGN_WAVES, finalBoss, isUnlocked, newCampaign,
  normalizeCampaign, plannedEvent, sectorDef, CONTRACTS, type CircuitPath, type Contract, type Role, type RunSave, type Sector } from "./campaign";
import * as Bo from "./bosses";

export type UiState =
  | "profile" | "profileNew" | "profileEdit" | "title" | "select" | "arsenal" | "talents" | "store" | "missions" | "settings"
  | "campaign" | "campaignWon" | "circuitBrief" | "sectorIntro" | "perk" | "playing" | "shop" | "paused" | "gameover";

export const MAGNET_BASE = 100;
export const MAX_ZOMBIES = 170;

import { makePool, obtain, angDiff } from "./util";
export { obtain, angDiff };

export interface Toast { txt: string; color: string; t: number }
export interface Reveal { title: string; sub: string; color: string; icon: string; t: number }
export interface UiBtn { x: number; y: number; w: number; h: number; onTap: () => void; clip?: { y0: number; y1: number } }

export class Game {
  profiles = new Profiles();
  settings: Settings = loadSettings();

  // ---------------------------------------------------------------- meta (persisted per profile)
  wallet = { coins: 0, gems: 0 };
  campaign = newCampaign();
  campaignSector: Sector | null = null;
  campaignChoice: Sector = "city";
  campaignRole: Role = "guard";
  get campaignResume() { return this.campaign.sectors[this.campaign.last]?.resume; }
  private restoringWave = false;
  private saveFailed = false;
  private campaignReplay = false;
  perimeterPressure = 0;
  private perimeterDirection = 0;
  waveRandom = Math.random;
  combatRandom = Math.random;
  fxRandom = Math.random;
  campaignPath: CircuitPath | null = null;
  circuitPractice = false;
  sectorObjective: OptionalObjective | null = null;
  pendingSectorIntro: {id:Sector; role:Role} | null = null;
  campaignContract: Contract | null = null;
  circuitHeat = 0;
  private circuitPurgeSpent = false;
  private circuitPurging = false;
  private heatLocked = false;
  campaignDirector = 0;
  deathCause = "";
  private waveElapsed = 0;
  private hazardBudget = Infinity;
  unlocked = new Set<string>(["pistol"]);
  unlockedChars = new Set<string>(["ranger"]);
  skinsOwned = new Set<string>();
  selectedSkin: Record<string, string> = {};
  weaponLevels: Record<string, number> = {};
  boosters: Record<string, number> = {};
  activeBoosters = new Set<string>();
  selectedChar = "ranger";
  selectedWeapon = "pistol";
  difficultyId = "normal";
  highScore = 0; totalKills = 0; bestWave = 0; bossesKilled = 0;
  level = 1; xp = 0; talentPoints = 0;
  talents: Record<string, number> = {};
  runs = 0; playTime = 0;
  missions: { day: string; items: MissionItem[] } = { day: "", items: [] };
  daily = { lastClaim: "", streak: 0 };
  achClaimed = new Set<string>();
  checkpoint: Checkpoint | null = null;
  profileName = "";
  profileColor = "#35e0b0";

  // ---------------------------------------------------------------- flow
  state: UiState = "profile";
  prevState: UiState = "title";
  time = 0;
  newName = "قهرمان";
  newColor = "#35e0b0";
  editId = "";
  confirmDelete = "";
  scrollY = 0;
  scrollMax = 0;
  tab = 0;                 // generic tab index for store/missions/arsenal screens
  toasts: Toast[] = [];
  reveal: Reveal | null = null;
  selectedWeaponInfo = "pistol";
  fps = 60; private fpsAcc = 0; private fpsN = 0;
  requestText: ((initial: string, cb: (s: string) => void) => void) | null = null;
  vibrate: (ms: number) => void = () => {};

  // ---------------------------------------------------------------- run: player
  char: CharacterDef = CHARACTERS[0];
  charColors: CharacterColors = CHARACTERS[0].colors;
  px = 1300; py = 900;
  pvx = 0; pvy = 0;
  aim = -Math.PI / 2;
  hp = 100; maxHp = 100;
  walkPhase = 0; moving = false;
  hurt = 0; iframes = 0;
  dashT = 0; dashCd = 0;
  shieldT = 0;
  powerDmgT = 0; powerRateT = 0; powerSpeedT = 0;
  vacuumT = 0; doublerT = 0; nukeFlash = 0;
  coinsAtRunStart = 0;
  regenAcc = 0; charRegenT = 0; sinceHurt = 99;
  slowPlayerT = 0; burnPlayerT = 0; stunPlayerT = 0;
  recoil = 0; muzzleT = 0; muzzleAng = 0;
  skillCd = 0; skillT = 0; markShots = 0; invisT = 0;
  adrenT = 0; adrenStacks = 0; lastStandReady = true; lastStandT = 0;
  reviveLeft = false; xpBoost = false;
  healsThisWave = 0; killStreakHeal = 0;
  orbitA = 0;
  dmgTakenThisWave = 0;
  combo = 0; comboT = 0; bestCombo = 0;
  runTime = 0;

  primary: WeaponSlot | null = null;
  secondary: WeaponSlot | null = null;
  usingSecondary = false;
  upgrades: Record<string, number> = {};
  perks = new Set<string>();
  perkChoices: PerkDef[] = [];
  rerolls = 0;

  // ---------------------------------------------------------------- run: world
  stage = 1;
  map: MapDef = mapForStage(1);
  aw = 2600; ah = 1800;
  obstacles: Obstacle[] = [];
  terrain: Terrain[] = [];
  staticLayer: HTMLCanvasElement | null = null;
  layerScale = 1;
  decal: DecalLayer | null = null;
  mapSeed = 1;
  stageBannerT = 0;
  runSeed = 1;
  weatherP: Array<{ x: number; y: number; s: number; v: number }> = [];

  // wave
  wave = 0; kills = 0; score = 0;
  zombiesLeft = 0; spawnT = 0;
  bossAlive = false; bossRef: Zombie | null = null;
  waveBannerT = 0;
  waveKind: WaveKind = "normal";
  theme: WaveTheme = "mixed";
  mutator: MutatorId | null = null;
  surviveT = 0;
  diff: DifficultyDef = DIFFICULTIES[0];
  scale = { hpMul: 1, speedMul: 1, dmgMul: 1 };
  runBosses = 0; runElites = 0; runCoins = 0;
  continuesLeft = 0;
  toxicT = 0;
  bossIntroT = 0;
  warnText = ""; warnT = 0;

  // pools
  zombies: Zombie[] = makePool(MAX_ZOMBIES, () => ({
    alive: false, x: 0, y: 0, kind: "walker", def: ZOMBIES.walker, boss: null, elite: false, affix: null,
    hp: 0, maxHp: 0, shieldHp: 0, speed: 0, dmgMul: 1, hitCd: 0, shootCd: 0, flash: 0, phase: 0, spawnT: 0,
    kbx: 0, kby: 0, mode: 0, bs: 0, angle: 0, shieldUp: false, fuseT: 0,
    stunT: 0, slowT: 0, slowMul: 1, burnT: 0, burnDps: 0, buffT: 0, revived: false, resurge: false,
    aiState: 0, aiT: 0, aiA: 0, tx: 0, ty: 0, strafe: 1, alpha: 1, trailT: 0, facing: 0,
    bphase: 1, atk: null, atkStage: 0, atkT: 0, atkDur: 0, atkN: 0, lastAtk: null, nextT: 2, phaseT: 0, vx: 0, vy: 0, hitFlag: 0, auxT: 0,
  }));
  bullets: Bullet[] = makePool(260, () => ({
    alive: false, x: 0, y: 0, vx: 0, vy: 0, dmg: 0, pierce: 0, aoe: 0, kb: 0, color: "#fff", tracer: "#fff",
    life: 0, age: 0, spec: "none", shape: "tracer", bounce: 0, slow: 0, burn: 0, crit: false, mark: false, hitIds: new Int32Array(24), hitN: 0, fromX: 0, fromY: 0,
  }));
  ebullets: EBullet[] = makePool(260, () => ({
    alive: false, x: 0, y: 0, vx: 0, vy: 0, dmg: 0, life: 0,
    arc: false, sx: 0, sy: 0, tx: 0, ty: 0, dur: 0, t: 0, poison: false, color: "#b6ff4d", r: 5, fire: false, homing: 0,
  }));
  particles: Particle[] = makePool(520, () => ({
    alive: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 0, color: "#fff", grav: 0, shape: 0, rot: 0,
  }));
  pickups: Pickup[] = makePool(190, () => ({ alive: false, x: 0, y: 0, kind: "coin", value: 1, phase: 0 }));
  texts: FloatText[] = makePool(90, () => ({ alive: false, x: 0, y: 0, txt: "", color: "#fff", life: 0, size: 15 }));
  zones: Zone[] = makePool(48, () => ({ alive: false, x: 0, y: 0, r: 60, dps: 20, life: 0, maxLife: 1, friendly: false, color: "#b6ff4d", kind: "poison", pull: 0 }));
  beams: BeamFx[] = makePool(32, () => ({ alive: false, x1: 0, y1: 0, x2: 0, y2: 0, life: 0, maxLife: 0.2, color: "#fff", width: 4 }));
  teles: Telegraph[] = makePool(64, () => ({ alive: false, shape: "circle", x: 0, y: 0, r: 60, x2: 0, y2: 0, w: 20, t: 0, dur: 1, fx: "slam", dmg: 0, color: "#ff4d4d", ref: 0, tx: 0, ty: 0 }));
  mines: Mine[] = makePool(28, () => ({ alive: false, x: 0, y: 0, t: 0, arm: 1, life: 10, r: 80, dmg: 30, friendly: false, color: "#ff9d2e", poison: false }));
  turrets: Turret[] = makePool(3, () => ({ alive: false, x: 0, y: 0, life: 0, fireT: 0, aim: 0 }));

  // spatial grid for zombies
  private gridCell = 70;
  private gridW = 1; private gridH = 1;
  private gridHead = new Int32Array(1);
  private gridNext = new Int32Array(MAX_ZOMBIES);
  nearBuf = new Int32Array(MAX_ZOMBIES);

  camX = 0; camY = 0; zoom = 1;
  viewW = 800; viewH = 480;
  shakeT = 0; shakeMag = 0;
  buttons: UiBtn[] = [];
  quality: "low" | "med" | "high" = "high";
  safeInsets = { l: 0, r: 0, t: 0, b: 0 };
  lowFx(): boolean { return this.quality === "low"; }

  constructor(public input: Input2D, public audio: AudioSystem) {
    if (this.profiles.current) {
      this.loadProfile();
      this.state = "title";
    }
    this.applySettings();
    this.setupMap(1, true);
  }

  // ================================================================ settings

  applySettings(): void {
    this.input.leftHanded = this.settings.leftHanded;
    this.audio.setFlags(this.settings.sfx, this.settings.music, this.settings.sfxVolume, this.settings.musicVolume);
    this.quality = this.settings.quality === "auto"
      ? (this.input.isTouchDevice || (typeof navigator !== "undefined" && navigator.hardwareConcurrency <= 4) ? "low" : "high")
      : this.settings.quality === "med" ? "med" : this.settings.quality === "low" ? "low" : "high";
  }

  changeSettings(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.applySettings();
  }

  // ================================================================ profiles / persistence

  loadProfile(): void {
    const p = this.profiles.current;
    if (!p) return;
    const d = this.profiles.readSave(p.id);
    const warn = this.profiles.saveWarning;
    this.saveFailed = false;
    if (warn === "recovered") this.toast("سیو آسیب دیده بود؛ آخرین نسخهٔ سالم بازیابی شد.", "#ffbb62");
    if (warn === "partial") this.toast("سیو ناقص است؛ فایل قبلی بازنویسی نمی‌شود.", "#ffbb62");
    if (warn === "blocked") this.toast("ذخیره‌سازی در این دستگاه در دسترس نیست.", "#ffbb62");
    this.wallet.coins = d.coins; this.wallet.gems = d.gems;
    this.unlocked = new Set(d.unlocked);
    this.unlockedChars = new Set(d.unlockedChars);
    this.skinsOwned = new Set(d.skinsOwned);
    this.selectedSkin = { ...d.selectedSkin };
    this.weaponLevels = { ...d.weaponLevels };
    this.boosters = { ...d.boosters };
    this.activeBoosters = new Set(d.activeBoosters);
    this.selectedChar = d.selectedChar;
    this.selectedWeapon = d.selectedWeapon;
    this.difficultyId = d.difficulty;
    this.highScore = d.highScore; this.totalKills = d.totalKills; this.bestWave = d.bestWave; this.bossesKilled = d.bosses;
    this.level = d.level; this.xp = d.xp; this.talentPoints = d.talentPoints;
    this.talents = { ...d.talents };
    this.runs = d.runs; this.playTime = d.playTime;
    this.missions = d.missions; this.daily = d.daily;
    this.achClaimed = new Set(d.achClaimed);
    this.checkpoint = d.checkpoint;
    this.campaign = normalizeCampaign(d.campaign);
    this.sectorObjective = null;
    this.circuitPractice = false;
    this.campaignSector = null;
    this.campaignChoice = this.campaign.last;
    this.profileName = p.name; this.profileColor = p.color;
    this.ensureMissions();
  }

  save(boundary = false): void {
    if (this.circuitPractice) return;
    // Economy and achievements earned mid-wave commit with the wave clear, not a close/reopen.
    if (this.campaignSector && (this.state === "playing" || this.state === "paused" || this.prevState === "paused" && this.state === "settings") && !boundary) return;
    if (this.campaignSector && (this.state === "shop" || this.state === "perk" || this.state === "circuitBrief")) this.storeCampaign(this.state);
    const p = this.profiles.current;
    if (!p) return;
    const d: ProfileSave = {
      coins: Math.floor(this.wallet.coins), gems: this.wallet.gems,
      unlocked: [...this.unlocked], unlockedChars: [...this.unlockedChars], skinsOwned: [...this.skinsOwned],
      selectedSkin: { ...this.selectedSkin }, weaponLevels: { ...this.weaponLevels }, boosters: { ...this.boosters },
      activeBoosters: [...this.activeBoosters],
      selectedChar: this.selectedChar, selectedWeapon: this.selectedWeapon, difficulty: this.difficultyId,
      highScore: this.highScore, totalKills: this.totalKills, bestWave: this.bestWave, bosses: this.bossesKilled,
      level: this.level, xp: this.xp, talentPoints: this.talentPoints, talents: { ...this.talents },
      runs: this.runs, playTime: this.playTime, missions: this.missions, daily: this.daily,
      achClaimed: [...this.achClaimed], checkpoint: this.checkpoint, campaign: this.campaign,
    };
    const written = this.profiles.writeSave(p.id, d);
    if (!written && !this.saveFailed) this.toast("ذخیره نشد؛ فضای دستگاه یا دسترسی ذخیره را بررسی کن.", "#ffbb62");
    this.saveFailed = !written;
  }

  switchProfile(id: string): void {
    this.profiles.switchTo(id);
    this.loadProfile();
    this.save();
    this.go("title");
    this.audio.sfx("ui");
  }

  createProfile(): void {
    this.profiles.create(this.newName, this.newColor);
    this.newName = "قهرمان";
    this.loadProfile();
    this.go("title");
    this.audio.sfx("upgrade");
    this.toast("به بلاک‌زد خوش آمدی! ۳۰۰ سکه و ۲ جم هدیه گرفتی", "#ffd24d");
  }

  deleteProfile(id: string): void {
    this.profiles.remove(id);
    this.confirmDelete = "";
    if (!this.profiles.current) this.go("profile");
    else this.loadProfile();
  }

  go(s: UiState): void {
    this.state = s;
    this.scrollY = 0; this.scrollMax = 0;
    this.tab = 0;
  }

  toast(txt: string, color = "#e8eef4"): void {
    this.toasts.push({ txt, color, t: 3.2 });
    if (this.toasts.length > 4) this.toasts.shift();
  }

  // ================================================================ meta actions (menus)

  canAfford(p: Price): boolean { return this.wallet.coins >= (p.coins ?? 0) && this.wallet.gems >= (p.gems ?? 0); }
  pay(p: Price): boolean {
    if (!this.canAfford(p)) { this.audio.sfx("empty"); return false; }
    this.wallet.coins -= p.coins ?? 0; this.wallet.gems -= p.gems ?? 0;
    return true;
  }

  buyCharacter(def: CharacterDef): void {
    if (this.unlockedChars.has(def.id)) { this.selectedChar = def.id; this.audio.sfx("ui"); this.save(); return; }
    if (!this.pay(def.price)) return;
    this.unlockedChars.add(def.id);
    this.selectedChar = def.id;
    this.audio.sfx("upgrade");
    this.save();
  }

  buySkin(s: SkinDef): void {
    if (this.skinsOwned.has(s.id)) {
      this.selectedSkin[s.charId] = this.selectedSkin[s.charId] === s.id ? "" : s.id;
      this.audio.sfx("ui"); this.save(); return;
    }
    if (!this.unlockedChars.has(s.charId)) { this.toast("ابتدا کاراکتر را باز کن", "#ff6b6b"); this.audio.sfx("empty"); return; }
    if (!this.pay(s.price)) return;
    this.skinsOwned.add(s.id);
    this.selectedSkin[s.charId] = s.id;
    this.audio.sfx("upgrade");
    this.save();
  }

  charColorsFor(def: CharacterDef): CharacterColors {
    const sk = SKINS.find((s) => s.id === this.selectedSkin[def.id]);
    return sk ? { ...def.colors, ...sk.colors } : def.colors;
  }

  buyBooster(id: string): void {
    const b = BOOSTERS.find((x) => x.id === id)!;
    if (!this.pay(b.price)) return;
    this.boosters[id] = (this.boosters[id] ?? 0) + 1;
    this.audio.sfx("upgrade");
    this.save();
  }

  toggleBooster(id: string): void {
    if ((this.boosters[id] ?? 0) < 1) return;
    if (this.activeBoosters.has(id)) this.activeBoosters.delete(id); else this.activeBoosters.add(id);
    this.audio.sfx("ui");
    this.save();
  }

  weaponLevel(id: string): number { return this.weaponLevels[id] ?? 0; }

  upgradeWeaponMeta(def: WeaponDef): void {
    const lvl = this.weaponLevel(def.id);
    if (lvl >= WEAPON_MAX_LEVEL) return;
    const cost = weaponUpgradeCost(def, lvl);
    if (!this.pay({ coins: cost })) return;
    this.weaponLevels[def.id] = lvl + 1;
    this.audio.sfx("upgrade");
    this.save();
  }

  buyWeapon(def: WeaponDef): boolean {
    if (this.unlocked.has(def.id)) {
      this.selectedWeapon = def.id;
      this.save();
      this.audio.sfx("ui");
      return true;
    }
    if (!this.pay({ coins: def.price })) return false;
    this.unlocked.add(def.id);
    this.selectedWeapon = def.id;
    this.audio.sfx("upgrade");
    this.save();
    return true;
  }

  setDifficulty(d: DifficultyDef): void {
    if (this.bestWave < d.unlockWave) { this.audio.sfx("empty"); this.toast(`برای باز شدن باید به موج ${d.unlockWave} برسی`, "#ff6b6b"); return; }
    this.difficultyId = d.id;
    this.audio.sfx("ui");
    this.save();
  }

  talentLevel(id: string): number { return this.talents[id] ?? 0; }

  branchPoints(branch: string): number {
    let n = 0;
    for (const t of TALENTS) if (t.branch === branch) n += this.talentLevel(t.id);
    return n;
  }

  buyTalent(def: TalentDef): boolean {
    const lvl = this.talentLevel(def.id);
    if (lvl >= def.max || this.talentPoints < 1) return false;
    if (this.branchPoints(def.branch) < def.req) { this.toast(`ابتدا ${def.req} امتیاز در این شاخه خرج کن`, "#ff6b6b"); this.audio.sfx("empty"); return false; }
    this.talentPoints--;
    this.talents[def.id] = lvl + 1;
    this.audio.sfx("talent");
    this.save();
    return true;
  }

  respecCost(): number { return 400 + this.level * 40; }
  respecTalents(): void {
    let pts = 0;
    for (const k of Object.keys(this.talents)) pts += this.talents[k];
    if (pts === 0) return;
    if (!this.pay({ coins: this.respecCost() })) return;
    this.talents = {};
    this.talentPoints += pts;
    this.audio.sfx("upgrade");
    this.save();
  }

  // ---------------------------------------------------------------- missions / rewards

  ensureMissions(): void {
    const day = todayKey();
    if (this.missions.day === day && this.missions.items.length) return;
    const rnd = makeRng(Array.from(day + this.profileName).reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7));
    const pool = [...MISSION_POOL];
    const items: MissionItem[] = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      const t = pool.splice(Math.floor(rnd() * pool.length), 1)[0];
      const target = t.targets[Math.min(t.targets.length - 1, Math.floor(rnd() * t.targets.length))];
      const mul = 1 + t.targets.indexOf(target) * 0.5;
      items.push({ type: t.type, target, progress: 0, claimed: false, coins: Math.round(t.coins * mul), gems: t.gems, xp: Math.round(t.xp * mul), label: t.faName(target) });
    }
    this.missions = { day, items };
  }

  track(type: MissionItem["type"], n = 1, absolute = false): void {
    for (const m of this.missions.items) {
      if (m.type !== type || m.claimed) continue;
      m.progress = absolute ? Math.max(m.progress, n) : m.progress + n;
    }
  }

  claimMission(i: number): void {
    const m = this.missions.items[i];
    if (!m || m.claimed || m.progress < m.target) return;
    m.claimed = true;
    this.wallet.coins += m.coins; this.wallet.gems += m.gems;
    this.grantXpMeta(m.xp);
    this.audio.sfx("win");
    this.toast(`پاداش مأموریت: ${m.coins} سکه${m.gems ? ` + ${m.gems} جم` : ""}`, "#ffd24d");
    this.save();
  }

  dailyAvailable(): boolean { return this.daily.lastClaim !== todayKey(); }

  claimDaily(): void {
    if (!this.dailyAvailable()) return;
    const prev = new Date(); prev.setDate(prev.getDate() - 1);
    const pk = `${prev.getFullYear()}-${prev.getMonth() + 1}-${prev.getDate()}`;
    const streak = this.daily.lastClaim === pk ? this.daily.streak : 0;
    const r = DAILY_REWARDS[streak % DAILY_REWARDS.length];
    this.wallet.coins += r.coins; this.wallet.gems += r.gems;
    this.daily = { lastClaim: todayKey(), streak: streak + 1 };
    this.audio.sfx("win");
    this.toast(`جایزهٔ روزانه: ${r.coins} سکه${r.gems ? ` + ${r.gems} جم` : ""}`, "#ffd24d");
    this.save();
  }

  achProgress(stat: string): number {
    return stat === "kills" ? this.totalKills : stat === "bestWave" ? this.bestWave : stat === "bosses" ? this.bossesKilled : this.runs;
  }

  claimAch(id: string): void {
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a || this.achClaimed.has(id) || this.achProgress(a.stat) < a.target) return;
    this.achClaimed.add(id);
    this.wallet.coins += a.coins; this.wallet.gems += a.gems;
    this.audio.sfx("win");
    this.toast(`دستاورد: ${a.faName} — ${a.coins} سکه + ${a.gems} جم`, "#ffd24d");
    this.save();
  }

  claimableCount(): number {
    let n = this.dailyAvailable() ? 1 : 0;
    for (const m of this.missions.items) if (!m.claimed && m.progress >= m.target) n++;
    for (const a of ACHIEVEMENTS) if (!this.achClaimed.has(a.id) && this.achProgress(a.stat) >= a.target) n++;
    return n;
  }

  grantXpMeta(amount: number): void {
    this.xp += amount;
    let need = xpNeed(this.level);
    while (this.xp >= need) {
      this.xp -= need;
      this.level++;
      this.talentPoints++;
      this.wallet.coins += 60 + this.level * 8;
      if (this.level % 5 === 0) this.wallet.gems += 2;
      need = xpNeed(this.level);
      this.audio.sfx("levelup");
    }
  }

  openCrate(id: string): void {
    const c = CRATES.find((x) => x.id === id)!;
    if (!this.pay(c.price)) return;
    const order: Rarity[] = ["common", "rare", "epic", "legendary"];
    const minIdx = order.indexOf(c.minRarity);
    const roll = Math.random();
    let rar: Rarity = roll < 0.55 ? "common" : roll < 0.83 ? "rare" : roll < 0.96 ? "epic" : "legendary";
    if (order.indexOf(rar) < minIdx) rar = c.minRarity;
    type Prize = { kind: "weapon" | "skin" | "char"; id: string; name: string; rarity: Rarity };
    const prizes: Prize[] = [];
    for (const w of WEAPONS) if (!this.unlocked.has(w.id) && w.rarity === rar && w.price > 0) prizes.push({ kind: "weapon", id: w.id, name: w.faName, rarity: w.rarity });
    for (const s of SKINS) if (!this.skinsOwned.has(s.id) && s.rarity === rar) prizes.push({ kind: "skin", id: s.id, name: "اسکین " + s.faName, rarity: s.rarity });
    for (const ch of CHARACTERS) if (!this.unlockedChars.has(ch.id) && ch.rarity === rar && (ch.price.coins ?? 0) > 0) prizes.push({ kind: "char", id: ch.id, name: ch.faName, rarity: ch.rarity });
    const meta = RARITY_META[rar];
    if (prizes.length === 0) {
      const coins = rar === "common" ? 400 : rar === "rare" ? 900 : rar === "epic" ? 1800 : 3500;
      const gems = rar === "legendary" ? 8 : rar === "epic" ? 4 : rar === "rare" ? 2 : 1;
      this.wallet.coins += coins; this.wallet.gems += gems;
      this.reveal = { title: `+${coins} سکه  +${gems} جم`, sub: `غنیمت ${meta.faLabel}`, color: meta.color, icon: "💰", t: 3 };
    } else {
      const p = prizes[Math.floor(Math.random() * prizes.length)];
      if (p.kind === "weapon") this.unlocked.add(p.id);
      else if (p.kind === "skin") this.skinsOwned.add(p.id);
      else this.unlockedChars.add(p.id);
      this.reveal = { title: p.name, sub: `${meta.faLabel} — جدید!`, color: meta.color, icon: p.kind === "weapon" ? "🔫" : p.kind === "skin" ? "🎨" : "🧑‍🚀", t: 3 };
    }
    this.audio.sfx("win");
    this.save();
  }

  // ================================================================ derived stats

  private upg(id: string): number { return this.upgrades[id] ?? 0; }
  berserkOn(): boolean { return this.perks.has("berserk") && this.hp < this.maxHp * 0.4; }

  dmgMul(): number {
    return (1 + 0.15 * this.upg("dmg") + 0.04 * this.talentLevel("t_dmg")) *
      (this.powerDmgT > 0 ? 1.5 : 1) * (this.berserkOn() ? 1.35 : 1) * (this.perks.has("glass") ? 1.4 : 1) * (this.campaignSector && this.campaignPath === "grid" ? 1.12 : 1) * (this.campaignContract === "overheat" ? 1.22 : 1);
  }
  rateMul(): number {
    return (1 + 0.12 * this.upg("rate") + 0.03 * this.talentLevel("t_rate")) *
      (this.powerRateT > 0 ? 1.5 : 1) * (this.skillT > 0 && this.char.skill === "overdrive" ? 1.6 : 1) * (this.berserkOn() ? 1.2 : 1) * combatPathModifiers(this.perks).fireRate;
  }
  speedMul(): number {
    return (1 + 0.08 * this.upg("speed")) * (this.powerSpeedT > 0 ? 1.4 : 1) * (this.perks.has("feet") ? 1.1 : 1) *
      (this.adrenT > 0 ? 1 + 0.2 * Math.min(1, this.adrenStacks / 3) : 1) * (this.slowPlayerT > 0 ? 0.55 : 1);
  }
  magnetR(): number {
    return MAGNET_BASE * (1 + 0.4 * this.upg("magnet") + 0.1 * this.talentLevel("t_magnet")) * (this.perks.has("greed") ? 1.6 : 1);
  }
  extraProjectiles(): number { return this.upg("multi"); }
  extraPierce(): number { return this.upg("pierce") + (this.markShots > 0 ? 3 : 0); }
  critChance(): number {
    return Math.min(0.7, 0.07 * this.upg("crit") + 0.02 * this.talentLevel("t_crit") + (this.char.passive === "crit" ? 0.1 : 0));
  }
  critMul(): number { return 2.2 + 0.1 * this.talentLevel("t_critdmg"); }
  armor(): number {
    return Math.min(0.55, 0.02 * this.talentLevel("t_armor") + 0.04 * this.upg("armor") +
      (this.char.passive === "armor" ? 0.1 : 0) + (this.perks.has("tough") ? 0.1 : 0));
  }
  regenRate(): number {
    if (this.diff.noRegen || this.sinceHurt < 4) return 0;
    return 0.3 * this.upg("regen") + 0.1 * this.talentLevel("t_regen");
  }
  coinMul(): number {
    const synergy = (1 + 0.08 * this.talentLevel("t_coin")) * (this.char.passive === "coin" ? 1.1 : 1) *
      (this.perks.has("merchant") ? 1.25 : 1) * (this.perks.has("bloodpact") ? 1.6 : 1) * (this.doublerT > 0 ? 2 : 1);
    return (this.campaignSector ? campaignCoinSynergy(synergy) : synergy) * this.diff.reward *
      (this.mutator ? MUTATORS.find(m => m.id === this.mutator)?.reward ?? 1 : 1);
  }
  xpMul(): number { return (1 + 0.1 * this.talentLevel("t_xp")) * (this.xpBoost ? 2 : 1); }
  luckMul(): number { return (1 + 0.08 * this.talentLevel("t_luck")) * (this.perks.has("lucky") ? 2 : 1); }
  medkitPower(): number { return (1 + 0.12 * this.talentLevel("t_medkit")) * (this.perks.has("scavenger") ? 1.5 : 1); }
  dashCdMax(): number {
    return Math.max(0.7, this.char.dashCd * (1 - 0.04 * this.talentLevel("t_dash")) *
      (this.char.passive === "volt" ? 0.8 : 1) * (1 - 0.1 * this.upg("dash")) * combatPathModifiers(this.perks).dashCooldown);
  }
  skillCdMax(): number { return this.char.skillCd * (1 - 0.12 * this.upg("skill")) * (this.campaignSector && this.campaignRole === "scout" ? 0.8 : 1) * combatPathModifiers(this.perks).cooldown; }
  reloadMul(): number { return (1 + 0.18 * this.upg("reload") + 0.05 * this.talentLevel("t_reload")) * (this.perks.has("gunsmith") ? 1.35 : 1); }
  activeSlot(): WeaponSlot | null { return this.usingSecondary && this.secondary ? this.secondary : this.primary; }
  iframeBonus(): number { return 0.05 * this.talentLevel("t_dodge"); }
  hasRevive(): boolean { return this.reviveLeft; }

  // ================================================================ map setup

  setupMap(stage: number, first = false): void {
    this.stage = stage;
    this.map = this.campaignSector ? campaignMap(this.campaignSector) : mapForStage(stage);
    if (this.campaignSector && this.campaignContract === "blackout") this.map = {...this.map, darkness: Math.max(this.map.darkness, 0.44)};
    this.aw = this.map.aw; this.ah = this.map.ah;
    this.mapSeed = (this.runSeed * 7919 + stage * 104729) >>> 0;
    const layout = generateLayout(this.map, this.mapSeed);
    this.obstacles = layout.obstacles;
    this.terrain = layout.terrain;
    this.layerScale = this.quality === "low" ? 0.5 : 0.75;
    this.staticLayer = buildStaticLayer(this.map, layout, this.layerScale, this.mapSeed);
    this.decal = makeDecalLayer(this.aw, this.ah, 0.4);
    // spatial grid
    this.gridW = Math.ceil(this.aw / this.gridCell); this.gridH = Math.ceil(this.ah / this.gridCell);
    this.gridHead = new Int32Array(this.gridW * this.gridH);
    // weather particles (screen-space)
    this.weatherP = [];
    if (this.map.weather !== "none") {
      const n = this.quality === "low" ? 30 : 70;
      for (let i = 0; i < n; i++) this.weatherP.push({ x: Math.random(), y: Math.random(), s: 0.5 + Math.random(), v: 0.4 + Math.random() });
    }
    if (first) { this.px = this.aw / 2; this.py = this.ah / 2; }
  }

  // ================================================================ spatial grid

  buildGrid(): void {
    this.gridHead.fill(-1);
    const cs = this.gridCell;
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      if (!z.alive) continue;
      const cx = Math.min(this.gridW - 1, Math.max(0, (z.x / cs) | 0));
      const cy = Math.min(this.gridH - 1, Math.max(0, (z.y / cs) | 0));
      const c = cy * this.gridW + cx;
      this.gridNext[i] = this.gridHead[c];
      this.gridHead[c] = i;
    }
  }

  /** Fills nearBuf with indices of zombies whose cell is within r of (x,y). Returns count. */
  near(x: number, y: number, r: number): number {
    const cs = this.gridCell;
    const x0 = Math.max(0, ((x - r) / cs) | 0), x1 = Math.min(this.gridW - 1, ((x + r) / cs) | 0);
    const y0 = Math.max(0, ((y - r) / cs) | 0), y1 = Math.min(this.gridH - 1, ((y + r) / cs) | 0);
    let n = 0;
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        for (let i = this.gridHead[cy * this.gridW + cx]; i !== -1; i = this.gridNext[i]) this.nearBuf[n++] = i;
      }
    }
    return n;
  }

  // ================================================================ run lifecycle

  offers: Array<{ id: string; kind: "perk" | "weapon" | "stat" | "shield" | "heal"; label: string; desc: string; cost: number; icon: string; taken: boolean; ref: string }> = [];
  cratesBought = 0;
  revives: number[] = [];
  eliteQueue = 0;
  runStartCoins = 0;

  private resetRunState(): void {
    this.runSeed = (Math.random() * 1e9) | 0;
    this.pendingShield = 0; this.campaignReplay = false; this.perimeterPressure = 0; this.perimeterDirection = 0;
    this.waveRandom = Math.random; this.combatRandom = Math.random;
    this.campaignPath = null; this.campaignContract = null; this.circuitHeat = 0; this.heatLocked = false;
    this.campaignDirector = 0; this.waveElapsed = 0; this.deathCause = "";
    this.diff = DIFFICULTIES.find((d) => d.id === this.difficultyId) ?? DIFFICULTIES[0];
    this.char = CHARACTERS.find((c) => c.id === this.selectedChar) ?? CHARACTERS[0];
    this.charColors = this.charColorsFor(this.char);
    this.maxHp = this.char.hp + 6 * this.talentLevel("t_hp");
    this.hp = this.maxHp;
    this.hurt = 0; this.iframes = 0; this.dashT = 0; this.dashCd = 0;
    this.shieldT = 0; this.powerDmgT = 0; this.powerRateT = 0; this.powerSpeedT = 0;
    this.vacuumT = 0; this.doublerT = 0; this.nukeFlash = 0;
    this.sinceHurt = 99; this.slowPlayerT = 0; this.burnPlayerT = 0; this.stunPlayerT = 0;
    this.skillCd = 6; this.skillT = 0; this.markShots = 0; this.invisT = 0;
    this.adrenT = 0; this.adrenStacks = 0; this.lastStandReady = true; this.lastStandT = 0;
    this.combo = 0; this.comboT = 0; this.bestCombo = 0;
    this.secondary = null; this.usingSecondary = false;
    this.upgrades = {}; this.perks.clear(); this.perkChoices = []; this.revives = [];
    this.runTime = 0;
    this.kills = 0; this.score = 0; this.runBosses = 0; this.runElites = 0; this.runCoins = 0;
    this.bossAlive = false; this.bossRef = null; this.eliteQueue = 0;
    this.mutator = null; this.theme = "mixed"; this.waveKind = "normal";
    this.regenAcc = 0; this.charRegenT = 0; this.cratesBought = 0; this.offers = [];
    this.xpBoost = false; this.reviveLeft = false;
    this.clearPools();
    if (this.talentLevel("k_second") > 0) this.revives.push(0.3);
    this.px = 0; this.py = 0;
  }

  private applyBoosters(): void {
    for (const id of [...this.activeBoosters]) {
      if ((this.boosters[id] ?? 0) < 1) { this.activeBoosters.delete(id); continue; }
      this.boosters[id]--;
      if (this.boosters[id] <= 0) this.activeBoosters.delete(id);
      if (id === "b_shield") this.shieldT = 15;
      else if (id === "b_revive") this.revives.push(0.4);
      else if (id === "b_xp") this.xpBoost = true;
      else if (id === "b_cash") this.wallet.coins += 300;
    }
  }

  startRun(): void { this.beginRun(null); }

  prepareSectorIntro(id:Sector, role:Role):void {
    if (!isUnlocked(this.campaign,id) || this.campaign.sectors[id]?.resume) return;
    this.pendingSectorIntro={id,role};
    this.go("sectorIntro");
    this.audio.radio(id,"intro");
  }

  cancelSectorIntro():void {
    this.audio.stopRadio();
    this.pendingSectorIntro=null;
    this.go("campaign");
  }

  acceptSectorIntro():void {
    const d=this.pendingSectorIntro;
    if(this.state!=="sectorIntro" || !d)return;
    this.pendingSectorIntro=null;
    this.audio.stopRadio();
    this.startCampaign(d.id,d.role);
  }

  startCampaign(id: Sector, role: Role): void {
    if (!isUnlocked(this.campaign, id) || this.campaign.sectors[id]?.resume) return;
    this.campaignChoice = id; this.campaignRole = role;
    this.campaign.last = id;
    this.campaign.sectors[id] ??= { best: 0 };
    this.beginRun(id);
    this.toast(sectorDef(id).radio, "#7de3ff");
  }

  private storeCampaign(phase: RunSave["phase"]): void {
    if (this.circuitPractice) return;
    if (!this.campaignSector || !this.primary) return;
    const slot = this.campaign.sectors[this.campaignSector] ??= {best: 0};
    slot.resume = {
      wave: this.wave, stage: this.stage, seed: this.runSeed, phase, role: this.campaignRole, retries: 0,
      path: this.campaignPath ?? undefined, contract: this.campaignContract ?? undefined,
      heat: this.circuitHeat, director: this.campaignDirector, replay: this.campaignReplay,
      charId: this.char.id, weaponId: this.primary.def.id, secondaryId: this.secondary?.def.id ?? null,
      upgrades: {...this.upgrades}, perks: [...this.perks], hp: this.hp, maxHp: this.maxHp,
      score: this.score, kills: this.kills, reviveLeft: false, xpBoost: this.xpBoost, skillLvl: 0, savedAt: Date.now(),
      difficulty: this.diff.id, x: this.px, y: this.py, usingSecondary: this.usingSecondary,
      ammo: this.primary.ammo, secondaryAmmo: this.secondary?.ammo ?? 0, secondaryTemp: this.secondary?.temp ?? false,
      revives: [...this.revives], pendingShield: this.pendingShield, shield: this.shieldT,
      dmgBoost: this.powerDmgT, skillCd: this.skillCd, dashCd: this.dashCd, rerolls: this.rerolls,
      heals: this.healsThisWave, crates: this.cratesBought, offers: this.offers.map(x => ({...x})),
      choices: this.perkChoices.map(x => x.id), runCoins: this.runCoins, runBosses: this.runBosses,
      runElites: this.runElites, runTime: this.runTime, bestCombo: this.bestCombo,
    };
  }

  continueCampaign(id = this.campaign.last): void {
    const run = this.campaign.sectors[id]?.resume;
    if (!isUnlocked(this.campaign, id) || !run) return;
    this.campaignSector = id; this.campaign.last = id;
    this.campaignRole = run.role;
    this.selectedChar = run.charId; this.difficultyId = run.difficulty;
    this.resetRunState();
    this.runSeed = run.seed;
    this.campaignPath = run.path === "shelter" || run.path === "grid" ? run.path : null;
    this.campaignContract = CONTRACTS.some(c => c.id === run.contract) ? run.contract! : null;
    this.circuitHeat = run.heat ?? 0; this.campaignDirector = run.director ?? 0; this.campaignReplay = !!run.replay;
    this.wave = run.wave;
    this.setupMap(1);
    this.px = Number.isFinite(run.x) ? run.x : this.aw / 2;
    this.py = Number.isFinite(run.y) ? run.y : this.ah / 2;
    this.camX = this.px - this.viewW / 2; this.camY = this.py - this.viewH / 2;
    this.clearDecalsNow();
    this.hp = run.hp; this.maxHp = run.maxHp;
    this.upgrades = {...run.upgrades}; this.perks = new Set(run.perks);
    const def = WEAPONS.find(w => w.id === run.weaponId) ?? WEAPONS[0];
    const secondary = WEAPONS.find(w => w.id === run.secondaryId);
    this.primary = this.makeSlot(def, false); this.primary.ammo = Math.min(this.primary.magMax, run.ammo);
    if (secondary) { this.secondary = this.makeSlot(secondary, run.secondaryTemp); this.secondary.ammo = Math.min(this.secondary.magMax, run.secondaryAmmo); }
    this.usingSecondary = !!this.secondary && run.usingSecondary;
    this.revives = [...run.revives]; this.pendingShield = run.pendingShield; this.shieldT = run.shield;
    this.powerDmgT = run.dmgBoost; this.skillCd = run.skillCd; this.dashCd = run.dashCd;
    this.rerolls = run.rerolls; this.healsThisWave = run.heals; this.cratesBought = run.crates;
    this.offers = run.offers.map(x => ({...x}));
    this.perkChoices = run.choices.flatMap(id => { const p = combatPathById(id) ?? PERKS.find(p => p.id === id); return p ? [p] : []; });
    this.kills = run.kills; this.score = run.score; this.runCoins = run.runCoins; this.runBosses = run.runBosses;
    this.runElites = run.runElites; this.runTime = run.runTime; this.bestCombo = run.bestCombo; this.xpBoost = run.xpBoost;
    this.go(run.phase); this.input.setMenuMode(run.phase !== "playing");
    if (run.phase === "playing") {
      this.wave--;
      this.restoringWave = true;
      try { this.nextWave(); } finally { this.restoringWave = false; }
    }
    this.save(true);
    this.toast(`ادامهٔ ${sectorDef(id).name} · موج ${run.wave}`, "#7de3ff");
  }

  startCircuitPractice(id: Sector, wave: 21 | 100): void {
    if (!isUnlocked(this.campaign, id) || !["campaign", "campaignWon"].includes(this.state)) return;
    this.circuitPractice = true;
    this.campaignSector = id; this.campaignChoice = id; this.campaignRole = "scout";
    this.resetRunState();
    this.circuitPractice = true;
    const tier = wave === 100 ? 6 : 2;
    this.upgrades = {dmg:tier+1,rate:tier,hp:tier,armor:Math.min(tier,4),multi:wave===100?2:1,ammo:tier,skill:2};
    this.primary = this.makeSlot(WEAPONS.find(w=>w.id==="rifle") ?? WEAPONS[0], false);
    this.maxHp += 25*tier; this.hp = this.maxHp;
    this.campaignPath = "shelter"; this.campaignContract = "none";
    this.setupMap(1,true);
    this.camX=this.px-this.viewW/2; this.camY=this.py-this.viewH/2;
    this.go("playing"); this.input.setMenuMode(false);
    this.wave=wave-1; this.nextWave();
    this.toast("حالت تمرین؛ سیو و پاداش اصلی دست‌نخورده می‌ماند.", "#7de3ff");
  }

  private finishCircuitPractice(message: string): void {
    const id = this.campaignSector;
    this.clearPools(); this.bossRef=null; this.bossAlive=false;
    this.loadProfile();
    if (id) this.campaignChoice=id;
    this.go("campaign"); this.input.setMenuMode(true); this.audio.startMusic(0);
    this.toast(message, "#7de3ff");
  }

  private beginRun(sector: Sector | null): void {
    this.campaignSector = sector;
    this.resetRunState();
    if (sector) {
      this.maxHp += this.campaignRole === "guard" ? 25 : this.campaignRole === "scout" ? -12 : -8;
      this.hp = this.maxHp;
    }
    const wdef = WEAPONS.find((w) => w.id === this.selectedWeapon) ?? WEAPONS[0];
    this.primary = this.makeSlot(wdef, false);
    this.wave = 0;
    this.continuesLeft = 0;
    this.coinsAtRunStart = this.wallet.coins;
    this.runs++;
    this.applyBoosters();
    this.setupMap(1);
    this.px = this.aw / 2; this.py = this.ah / 2;
    this.camX = this.px - this.viewW / 2; this.camY = this.py - this.viewH / 2;
    this.clearDecalsNow();
    this.prevState = "title";
    this.state = "playing";
    this.input.setMenuMode(false);
    this.audio.startMusic(1,this.campaignSector);
    if (!sector) this.save();
    this.nextWave();
  }

  continueFromCheckpoint(): void {
    const cp = this.checkpoint;
    if (!cp || cp.retries <= 0) return;
    this.campaignSector = null;
    cp.retries--;
    this.selectedChar = cp.charId;
    this.difficultyId = cp.difficulty;
    this.resetRunState();
    this.maxHp = cp.maxHp;
    this.upgrades = { ...cp.upgrades };
    for (const pk of cp.perks) this.perks.add(pk);
    if (this.perks.has("second")) this.revives.push(0.4);
    const wdef = WEAPONS.find((w) => w.id === cp.weaponId) ?? WEAPONS[0];
    this.primary = this.makeSlot(wdef, false);
    if (cp.secondaryId) { const sd = WEAPONS.find((w) => w.id === cp.secondaryId); if (sd) this.secondary = this.makeSlot(sd, false); }
    this.hp = Math.max(cp.hp, this.maxHp * 0.7);
    this.score = cp.score; this.kills = cp.kills;
    this.xpBoost = cp.xpBoost;
    this.wave = cp.wave;
    this.coinsAtRunStart = this.wallet.coins;
    this.continuesLeft = cp.retries;
    this.shieldT = 3;
    this.setupMap(stageForWave(cp.wave + 1));
    this.px = this.aw / 2; this.py = this.ah / 2;
    this.camX = this.px - this.viewW / 2; this.camY = this.py - this.viewH / 2;
    this.clearDecalsNow();
    this.state = "playing";
    this.input.setMenuMode(false);
    this.audio.startMusic(1,this.campaignSector);
    this.save();
    this.toast(`از چک‌پوینت موج ${cp.wave} ادامه می‌دهی — ${cp.retries} تلاش دیگر`, "#6ee7a0");
    this.nextWave();
  }

  saveCheckpoint(): void {
    if (!this.primary) return;
    this.checkpoint = {
      wave: this.wave, stage: this.stage, charId: this.char.id, weaponId: this.primary.def.id,
      secondaryId: this.secondary && !this.secondary.temp ? this.secondary.def.id : null,
      upgrades: { ...this.upgrades }, perks: [...this.perks], hp: this.hp, maxHp: this.maxHp,
      score: this.score, kills: this.kills, difficulty: this.diff.id, retries: 3,
      reviveLeft: false, xpBoost: this.xpBoost, skillLvl: 0, savedAt: Date.now(),
    };
    this.save();
    this.toast("✔ چک‌پوینت ذخیره شد", "#6ee7a0");
  }

  clearCheckpoint(): void { this.checkpoint = null; this.save(); }

  private clearDecalsNow(): void { if (this.decal) clearDecals(this.decal, this.aw, this.ah); }

  clearPools(): void {
    for (const z of this.zombies) z.alive = false;
    for (const b of this.bullets) b.alive = false;
    for (const b of this.ebullets) b.alive = false;
    for (const p of this.pickups) p.alive = false;
    for (const t of this.texts) t.alive = false;
    for (const z of this.zones) z.alive = false;
    for (const b of this.beams) b.alive = false;
    for (const t of this.teles) t.alive = false;
    for (const m of this.mines) m.alive = false;
    for (const t of this.turrets) t.alive = false;
  }

  makeSlot(def: WeaponDef, temp: boolean): WeaponSlot {
    const wl = weaponLevelMul(this.weaponLevel(def.id));
    const mag = Math.max(1, Math.round(def.magSize * wl.mag * (this.campaignSector && this.campaignRole === "tech" ? 1.18 : 1) * (1 + 0.2 * this.upg("ammo")) * (this.perks.has("gunsmith") ? 1.25 : 1)));
    return { def, ammo: mag, magMax: mag, fireT: 0, reloadT: 0, reloadMax: 1, temp, chargeT: 0, burstLeft: 0, burstT: 0, alt: 1, spin: 0 };
  }

  refreshMags(): void {
    for (const s of [this.primary, this.secondary]) {
      if (!s) continue;
      const wl = weaponLevelMul(this.weaponLevel(s.def.id));
      const nm = Math.max(1, Math.round(s.def.magSize * wl.mag * (this.campaignSector && this.campaignRole === "tech" ? 1.18 : 1) * (1 + 0.2 * this.upg("ammo")) * (this.perks.has("gunsmith") ? 1.25 : 1)));
      s.ammo = Math.min(nm, s.ammo + Math.max(0, nm - s.magMax));
      s.magMax = nm;
    }
  }

  // ---------------------------------------------------------------- waves

  nextWave(): void {
    this.audio.stopRadio();
    this.wave++;
    En.resetVariantBeat(this);
    const sector = this.campaignSector;
    const newStage = sector ? 1 : stageForWave(this.wave);
    const rndWave = sector ? makeRng((this.runSeed ^ Math.imul(this.wave, 2654435761)) >>> 0) : Math.random;
    this.waveRandom = rndWave;
    this.combatRandom = sector ? makeRng((this.runSeed ^ Math.imul(this.wave, 2246822519) ^ 0x4ab1) >>> 0) : Math.random;
    this.fxRandom = sector ? makeRng((this.runSeed ^ Math.imul(this.wave, 3266489917) ^ 0x7ffc) >>> 0) : Math.random;
    this.waveElapsed = 0; this.circuitHeat = 0; this.heatLocked = false; this.circuitPurgeSpent = false;
    this.perimeterPressure = 0; this.perimeterDirection = 0;
    if (sector) {
      this.clearPools();
      this.bossRef = null; this.bossAlive = false;
      this.campaignReplay = this.wave <= (this.campaign.sectors[sector]?.best ?? 0);
    }
    if (newStage !== this.stage) {
      this.setupMap(newStage);
      this.px = this.aw / 2; this.py = this.ah / 2;
      this.camX = this.px - this.viewW / 2; this.camY = this.py - this.viewH / 2;
      for (const z of this.zombies) z.alive = false;
      this.stageBannerT = 3.4;
      this.audio.sfx("wave");
    }
    if (!this.restoringWave) this.track("wave", this.wave, true);
    this.scale = waveScale(sector ? Math.min(this.wave, 50) : this.wave);
    if (sector && this.wave > 50) {
      this.scale.hpMul *= 1 + (this.wave - 50) / 180;
      this.scale.dmgMul *= 1 + (this.wave - 50) / 260;
    }
    this.healsThisWave = 0; this.dmgTakenThisWave = 0; this.lastStandReady = true;
    this.waveBannerT = 3;
    this.eliteQueue = 0; this.toxicT = 2;
    const boss = isBossWave(this.wave);
    this.sectorObjective = sector && !this.campaignReplay && !this.circuitPractice ?
      objectiveAt(sector,this.wave,this.runSeed,this.aw,this.ah,(x,y,r)=>this.hitObstacle(x,y,r)) : null;
    if (this.sectorObjective) this.toast("هدف اختیاری: برای فعال‌کردن رله، داخل حلقه بمان.", "#7de3ff");
    this.mutator = null; this.theme = "mixed";
    const base = waveSize(this.wave);
    const rnd = rndWave();
    if (boss) {
      this.waveKind = "boss";
    } else if (this.wave >= 3 && rnd < 0.13) this.waveKind = "survive";
    else if (this.wave >= 3 && rnd < 0.27) this.waveKind = "horde";
    else if (this.wave >= 4 && rnd < 0.36) this.waveKind = "elite";
    else this.waveKind = "normal";

    if (this.wave >= 4 && !boss) {
      const themes = Object.keys(THEMES) as WaveTheme[];
      if (rndWave() < 0.75) this.theme = themes[1 + ((rndWave() * (themes.length - 1)) | 0)];
      if (rndWave() < Math.min(0.55, 0.12 + this.wave * 0.02)) this.mutator = MUTATORS[(rndWave() * MUTATORS.length) | 0].id;
      if (sector) {
        this.waveKind = plannedEvent(this.wave, sector) ?? this.waveKind;
        // Don't stack poor visibility, enemy resurrection or suppression on a capture timer.
        if (this.sectorObjective && ["blackout","resurge","toxicstorm"].includes(this.mutator ?? "")) this.mutator=null;
      }
    }
    const sp = this.diff.spawn;
    let n = base * sp;
    if (sector && this.wave > 12) n *= 1 + this.campaignDirector * 0.55;
    if (sector && this.campaignPath === "grid") n *= 1.08;
    if (sector && this.campaignContract === "red") n *= 1.1;
    if (this.mutator === "swarm") n *= 1.4;
    if (this.waveKind === "horde") n *= 1.5;
    if (boss) n *= 0.4;
    this.zombiesLeft = Math.round(n);
    if (this.waveKind === "survive") { this.surviveT = 26 + this.wave * 0.6; this.zombiesLeft = 9999; }
    if (this.waveKind === "elite") { this.eliteQueue = 3 + Math.floor(this.wave / 6); this.zombiesLeft = Math.round(n * 0.4) + this.eliteQueue; }
    if (sector && this.campaignContract === "red" && !boss) this.eliteQueue += 2 + Math.floor(this.wave / 25);
    this.spawnT = 1.2;
    this.cratesBought = 0;
    if (boss) {
      En.spawnBoss(this);
      this.bossIntroT = 3;
      this.audio.sfx(bossEntranceSound(this.bossRef?.boss?.id));
      this.audio.startMusic(2,this.campaignSector);
      this.vibrate(180);
    } else {
      this.audio.sfx("wave");
      this.audio.startMusic(1,this.campaignSector);
    }
    if (sector && !this.restoringWave && !this.circuitPractice) {
      this.storeCampaign("playing");
      const slot = this.campaign.sectors[sector]!;
      if (this.wave === 1 || (this.wave - 1) % CAMPAIGN_INTERVAL === 0) {
        slot.milestone = slot.resume;
        if (this.wave > 1) this.toast(`چک‌پوینت موج ${this.wave - 1} ثبت شد`, "#6ee7a0");
      }
      this.save(true);
    }
  }

  bossDefinition() {
    if (!this.campaignSector) return bossForWave(this.wave);
    if (this.wave === CAMPAIGN_WAVES) return finalBoss(this.campaignSector);
    const offset = this.campaignSector === "city" ? 0 : this.campaignSector === "foundry" ? 3 : 6;
    return bossForWave(this.wave + offset * 5);
  }

  onWaveClear(): void {
    if (this.state !== "playing") return;
    const sector = this.campaignSector;
    if (sector && (this.zombiesLeft !== 0 || this.bossAlive || this.zombies.some(z => z.alive))) return;
    if (this.circuitPractice) { this.finishCircuitPractice("موج تمرینی پاک شد؛ پیشرفت اصلی تغییر نکرد."); return; }
    const kgold = this.talentLevel("k_gold") > 0 ? 1.5 : 1;
    const contractReward = CONTRACTS.find(c => c.id === this.campaignContract)?.reward ?? 1;
    let bonus = Math.round((20 + this.wave * 14) * this.coinMul() * kgold * contractReward);
    if (sector && this.wave >= 10 && this.waveElapsed >= 2) {
      // Small between-wave adjustment: clear speed and damage, smoothed to avoid a sudden spike.
      const speed = Math.max(-1, Math.min(1, (52 - this.waveElapsed) / 42));
      const damage = Math.min(1, this.dmgTakenThisWave / Math.max(1, this.maxHp));
      const dps = (slot: WeaponSlot | null) => slot ? slot.def.damage * slot.def.fireRate * slot.def.projectiles *
        weaponLevelMul(this.weaponLevel(slot.def.id)).dmg : 0;
      const power = arsenalPressure(dps(this.primary),dps(this.secondary),this.rateMul(),this.extraProjectiles());
      const target = 0.14 * speed - 0.13 * damage + power * 0.6;
      this.campaignDirector = Math.max(-0.09, Math.min(0.17, 0.72 * this.campaignDirector + 0.28 * target));
    }
    const perfect = this.dmgTakenThisWave === 0;
    if (perfect) { bonus = Math.round(bonus * 1.5); this.toast("موج بی‌نقص! پاداش ×۱.۵", "#ffd24d"); }
    if (!sector || !this.campaignReplay) {
      if (this.sectorObjective?.completed) {
        bonus += this.sectorObjective.reward;
        this.toast(`پاداش رله: +${this.sectorObjective.reward} سکه`, "#ffd24d");
      }
      this.wallet.coins += bonus; this.runCoins += bonus; this.track("coins", bonus);
    }
    this.score += 100 * this.wave;
    if (this.wave > this.bestWave) this.bestWave = this.wave;
    if (sector) {
      const slot = this.campaign.sectors[sector]!;
      slot.best = Math.max(slot.best, this.wave);
      if (this.wave === CAMPAIGN_WAVES) {
        delete slot.resume; delete slot.milestone;
        this.go("campaignWon"); this.input.setMenuMode(true); this.save();
        this.audio.sfx("win"); this.audio.startMusic(0);
        return;
      }
    } else this.save();
    this.audio.sfx("win");
    if (sector && this.wave % 20 === 0 && this.wave < CAMPAIGN_WAVES) {
      const beat=this.wave===20?"chapter2":this.wave===80?"chapter5":null;
      this.toast(beat ? radioCaption(sector,beat) : chapterMessage(sector,this.wave+1), "#7de3ff");
      if(beat&&!this.campaignReplay){this.audio.radio(sector,beat);const t=this.toasts[this.toasts.length - 1];if(t)t.t=7;}
    }
    this.input.setMenuMode(true);
    this.rerolls = 0;
    this.makeOffers();
    if (sector && this.wave >= 5 && (!this.campaignPath || !this.campaignContract)) {
      this.go("circuitBrief"); if(!this.campaignPath)this.audio.radio(sector,"brief");
    }
    else this.offerPerks();
    if (this.campaignSector) this.save();
  }

  choosePath(path: CircuitPath): void {
    if (this.state !== "circuitBrief" || this.campaignPath || !this.campaignSector) return;
    this.campaignPath = path;
    this.audio.stopRadio();
    this.save();
  }

  chooseContract(contract: Contract): void {
    if (this.state !== "circuitBrief" || !this.campaignPath || this.campaignContract || !this.campaignSector) return;
    this.campaignContract = contract;
    // Refresh only the display/layout derived from the same world seed.
    if (contract === "blackout") this.setupMap(1);
    this.offerPerks();
    this.save();
  }

  skipPerk(): void {
    if (this.state !== "perk") return;
    if (!this.campaignSector || !this.campaignReplay) this.wallet.coins += this.campaignSector ? 90 : 150;
    this.perkChoices = []; this.go("shop"); this.audio.sfx("coin");
    if (this.campaignSector) this.save();
  }

  private shopRandom(tag: number, index = 0): () => number {
    return this.campaignSector ? makeRng(this.runSeed ^ Math.imul(this.wave, 2654435761) ^ Math.imul(index + 1, 485759) ^ tag) : Math.random;
  }
  offerPerks(): void {
    const paths = combatPathOffers(!!this.campaignSector, this.wave, this.perks);
    if (paths) { this.perkChoices = paths; this.go("perk"); return; }
    const rnd = this.shopRandom(0xa61d,this.rerolls);
    const available = PERKS.filter((p) => !this.perks.has(p.id));
    if (available.length > 0 && this.perks.size < 10) {
      this.perkChoices = [];
      const pool = [...available];
      const weight = (r: Rarity) => (r === "common" ? 50 : r === "rare" ? 32 : r === "epic" ? 15 : 3);
      while (this.perkChoices.length < 3 && pool.length > 0) {
        let total = 0; for (const p of pool) total += weight(p.rarity);
        let r = rnd() * total, idx = 0;
        for (let i = 0; i < pool.length; i++) { r -= weight(pool[i].rarity); if (r <= 0) { idx = i; break; } }
        this.perkChoices.push(pool.splice(idx, 1)[0]);
      }
      this.go("perk");
    } else {
      this.go("shop");
    }
  }

  rerollCost(): number { return 80 * (this.rerolls + 1); }
  rerollPerks(): void {
    if(this.state!=="perk" || this.perkChoices.some(p=>combatPathById(p.id))) return;
    if (!this.pay({ coins: this.rerollCost() })) return;
    this.rerolls++;
    this.offerPerks();
    if (this.campaignSector) this.save();
    this.audio.sfx("ui");
  }

  pickPerk(def: PerkDef): void {
    if(this.state!=="perk" || !this.perkChoices.some(p=>p.id===def.id))return;
    const path = combatPathById(def.id);
    if (path) {
      if (!this.campaignSector || !combatPathCanPick(path.id, this.perkChoices, this.perks)) return;
      def = path;
    }
    this.perks.add(def.id);
    if (def.hpCost) { this.maxHp = Math.round(this.maxHp * (1 - def.hpCost)); this.hp = Math.min(this.hp, this.maxHp); }
    if (def.id === "second") this.revives.push(0.4);
    if (def.id === "gunsmith") this.refreshMags();
    this.audio.sfx("perk");
    this.perkChoices = [];
    this.go("shop");
    if (this.campaignSector) this.save();
  }

  makeOffers(): void {
    const rnd = this.shopRandom(0xb72d);
    this.offers = [];
    const w = this.wave;
    // perk offer
    const free = PERKS.filter((p) => !this.perks.has(p.id));
    if (free.length) {
      const p = free[(rnd() * free.length) | 0];
      this.offers.push({ id: "o_perk", kind: "perk", label: p.faName, desc: p.desc, cost: Math.round((p.rarity === "legendary" ? 900 : p.rarity === "epic" ? 650 : 420) * (1 + w * 0.03)), icon: p.icon, taken: false, ref: p.id });
    }
    // weapon offer (permanent secondary)
    const owned = WEAPONS.filter((x) => x.price > 0 && x.id !== this.primary?.def.id);
    const wd = owned[(rnd() * owned.length) | 0];
    this.offers.push({ id: "o_weapon", kind: "weapon", label: wd.faName, desc: "سلاح دوم تا پایان بازی (تعویض با Q)", cost: Math.round(wd.price * 0.3 + 160), icon: "🔫", taken: false, ref: wd.id });
    // random stat/shield/heal
    const r = rnd();
    if (r < 0.34) this.offers.push({ id: "o_stat", kind: "stat", label: "تقویت آسیب", desc: "یک سطح رایگان آسیب ×", cost: 140 + w * 12, icon: "💥", taken: false, ref: "dmg" });
    else if (r < 0.67) this.offers.push({ id: "o_shield", kind: "shield", label: "سپر ۲۰ثانیه‌ای", desc: "شروع موج بعد با سپر", cost: 120 + w * 6, icon: "🛡️", taken: false, ref: "" });
    else this.offers.push({ id: "o_stat", kind: "stat", label: "سرعت شلیک", desc: "یک سطح رایگان سرعت شلیک", cost: 140 + w * 12, icon: "⚡", taken: false, ref: "rate" });
  }

  buyOffer(i: number): void {
    const o = this.offers[i];
    if (!o || o.taken) return;
    if (!this.pay({ coins: o.cost })) return;
    o.taken = true;
    if (o.kind === "perk") { const p = PERKS.find((x) => x.id === o.ref)!; this.perks.add(p.id); if (p.hpCost) { this.maxHp = Math.round(this.maxHp * (1 - p.hpCost)); this.hp = Math.min(this.hp, this.maxHp); } if (p.id === "second") this.revives.push(0.4); if (p.id === "gunsmith") this.refreshMags(); }
    else if (o.kind === "weapon") { const wd = WEAPONS.find((x) => x.id === o.ref)!; this.secondary = this.makeSlot(wd, false); this.usingSecondary = false; }
    else if (o.kind === "stat") { const u = UPGRADES.find((x) => x.id === o.ref)!; if ((this.upgrades[u.id] ?? 0) < u.max) this.upgrades[u.id] = (this.upgrades[u.id] ?? 0) + 1; }
    else if (o.kind === "shield") this.pendingShield = 20;
    this.audio.sfx("upgrade");
    if (this.campaignSector) this.save();
  }
  pendingShield = 0;

  closeShop(): void {
    if (this.state !== "shop") return;
    this.audio.sfx("ui");
    if (!this.campaignSector && this.wave % 5 === 0) this.saveCheckpoint();
    this.go("playing");
    this.input.setMenuMode(false);
    if (this.pendingShield > 0) { this.shieldT = Math.max(this.shieldT, this.pendingShield); this.pendingShield = 0; }
    this.nextWave();
  }

  // ================================================================ update

  update(dt: number): void {
    this.time += dt;
    this.fpsAcc += dt; this.fpsN++;
    if (this.fpsAcc >= 0.5) { this.fps = Math.round(this.fpsN / this.fpsAcc); this.fpsAcc = 0; this.fpsN = 0; }
    for (const t of this.toasts) t.t -= dt;
    while (this.toasts.length && this.toasts[0].t <= 0) this.toasts.shift();
    if (this.reveal) { this.reveal.t -= dt; if (this.reveal.t <= 0) this.reveal = null; }

    if (this.input.consume("Escape")) this.onEscape();
    if (this.input.consume("KeyM")) { this.audio.toggleMute(); this.audio.sfx("ui"); }

    const menuLike = this.state !== "playing";
    this.input.setMenuMode(menuLike);

    switch (this.state) {
      case "playing": this.updatePlaying(dt); break;
      case "shop":
        if (this.input.consume("Space") || this.input.consume("Enter")) this.closeShop();
        break;
      case "title":
        if (this.input.consume("Space") || this.input.consume("Enter")) { this.audio.sfx("ui"); this.go("select"); }
        break;
      case "select":
        if (this.input.consume("Space") || this.input.consume("Enter")) this.startRun();
        break;
      case "profileNew": case "profileEdit": this.updateTextEntry(); break;
      case "paused": if (this.input.consume("Space")) this.togglePause(); break;
      case "gameover":
        if (this.input.consume("Space") || this.input.consume("Enter")) { this.audio.sfx("ui"); this.go("select"); }
        break;
      default: break;
    }

    this.input.captureText = this.state === "profileNew" || this.state === "profileEdit";

    if (this.state !== "playing") {
      // ambient menu particles
      if (((this.time * 60) | 0) % 8 === 0) {
        const p = obtain(this.particles);
        if (p) {
          p.x = Math.random() * this.aw; p.y = Math.random() * this.ah;
          p.vx = (Math.random() - 0.5) * 12; p.vy = -8 - Math.random() * 16;
          p.life = p.maxLife = 2.5; p.size = 2 + Math.random() * 3; p.shape = 0; p.rot = 0;
          p.color = ["#3ec6ff", "#b46bff", "#35e0b0"][(Math.random() * 3) | 0];
          p.grav = 0;
        }
      }
      this.updateParticles(dt);
      this.updateCamera(dt);
    }
    this.input.endStep();
  }

  private updateTextEntry(): void {
    const ev = this.input.textEvents;
    while (ev.length) {
      const e = ev.shift()!;
      if (e === "\b") this.newName = this.newName.slice(0, -1);
      else if (e === "\n") { if (this.state === "profileNew") this.createProfile(); else this.finishEdit(); }
      else if (this.newName.length < 14) this.newName += e;
    }
  }

  finishEdit(): void {
    if (this.editId) {
      this.profiles.rename(this.editId, this.newName);
      this.profiles.recolor(this.editId, this.newColor);
      this.loadProfile();
    }
    this.go("profile");
    this.audio.sfx("ui");
  }

  private onEscape(): void {
    switch (this.state) {
      case "playing": case "paused": this.togglePause(); break;
      case "talents": if (this.prevState === "paused") { this.audio.sfx("ui"); this.go("paused"); } else { this.audio.sfx("ui"); this.go("title"); } break;
      case "perk": case "shop": case "circuitBrief": if (this.campaignSector) this.quitToMenu(); break;
      case "sectorIntro": this.cancelSectorIntro(); break;
      case "campaign": case "campaignWon":
      case "arsenal": case "select": case "store": case "missions": case "settings":
        this.audio.sfx("ui"); this.go(this.prevState === "paused" && this.state === "settings" ? "paused" : "title"); break;
      case "profileNew": case "profileEdit": this.audio.sfx("ui"); this.go("profile"); break;
      case "profile": if (this.profiles.current) { this.audio.sfx("ui"); this.go("title"); } break;
      default: break;
    }
  }

  togglePause(): void {
    if (this.state === "playing") {
      this.prevState = this.state;
      this.go("paused");
      this.audio.sfx("ui");
    } else if (this.state === "paused") {
      this.state = "playing";
      this.input.setMenuMode(false);
      this.audio.sfx("ui");
    }
  }

  quitToMenu(): void {
    this.audio.stopRadio();
    if (this.circuitPractice) { this.finishCircuitPractice("از تمرین خارج شدی؛ سیو اصلی بدون تغییر است."); return; }
    this.clearPools();
    if (this.campaignSector && (this.state === "paused" || this.state === "playing")) this.loadProfile();
    else this.save();
    this.campaignSector = null;
    this.go("title");
    this.audio.startMusic(0);
  }

  // ---------------------------------------------------------------- terrain helpers (shared with render)

  terrainCycle(t: Terrain): { active: boolean; warn: boolean } {
    if (t.kind !== "spikes" && t.kind !== "electric") return { active: true, warn: false };
    const c = (this.time + t.phase) % 3.4;
    return { active: c > 2.5, warn: c > 1.8 && c <= 2.5 };
  }

  private terrainAt(x: number, y: number): Terrain | null {
    for (const t of this.terrain) if (x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h) return t;
    return null;
  }

  zombieTerrainSlow(x: number, y: number): number {
    const t = this.terrainAt(x, y);
    return t && t.kind === "mud" ? 0.55 : 1;
  }

  // ---------------------------------------------------------------- player

  private updatePlaying(dt: number): void {
    const inp = this.input;
    this.playTime += dt;
    this.runTime += dt; this.waveElapsed += dt;
    // Overlapping hazards stay dangerous, but several pools underfoot must not multiply damage without limit.
    this.hazardBudget = this.campaignSector ? (this.diff.noRegen ? 32 : 23) * dt : Infinity;
    if (this.campaignContract === "overheat") {
      this.circuitHeat = Math.max(0, this.circuitHeat - dt * (this.heatLocked ? 0.65 : 0.13));
      if (this.heatLocked && this.circuitHeat <= 0.34) this.heatLocked = false;
    }
    this.buildGrid();

    // timers
    this.iframes -= dt; this.hurt = Math.max(0, this.hurt - dt * 3);
    this.shieldT -= dt; this.powerDmgT -= dt; this.powerRateT -= dt; this.powerSpeedT -= dt;
    this.vacuumT -= dt; this.doublerT -= dt; this.skillT -= dt; this.skillCd -= dt;
    this.invisT -= dt; this.adrenT -= dt; this.lastStandT -= dt;
    this.slowPlayerT -= dt; this.burnPlayerT -= dt; this.stunPlayerT -= dt;
    this.sinceHurt += dt;
    this.nukeFlash = Math.max(0, this.nukeFlash - dt * 1.4);
    this.shakeT = Math.max(0, this.shakeT - dt);
    this.recoil = Math.max(0, this.recoil - dt * 9);
    this.muzzleT = Math.max(0, this.muzzleT - dt);
    this.orbitA += dt * 3.2;
    if (this.waveBannerT > 0) this.waveBannerT -= dt;
    if (this.stageBannerT > 0) this.stageBannerT -= dt;
    if (this.bossIntroT > 0) this.bossIntroT -= dt;
    if (this.warnT > 0) this.warnT -= dt;
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.burnPlayerT > 0) this.hurtPlayer(7 * dt, 0, 0, null, true, true);

    // movement
    const speed = this.char.speed * this.speedMul();
    const stunned = this.stunPlayerT > 0;
    this.moving = !stunned && (Math.abs(inp.moveX) > 0.05 || Math.abs(inp.moveY) > 0.05);
    this.walkPhase += dt * (this.moving ? 11 : 2);
    const terr = this.terrainAt(this.px, this.py);
    const onMud = terr?.kind === "mud", onIce = terr?.kind === "ice";
    const mul = onMud ? 0.55 : 1;
    if (this.dashT > 0) {
      this.dashT -= dt;
      if (this.perks.has("dashtrail") && ((this.time * 60) | 0) % 3 === 0) this.addZone(this.px, this.py, 34, 26, 1.2, true, "#7de3ff", "shock");
    } else if (onIce) {
      const tx = stunned ? 0 : inp.moveX * speed, ty = stunned ? 0 : inp.moveY * speed;
      const k = Math.min(1, dt * 2.2);
      this.pvx += (tx - this.pvx) * k; this.pvy += (ty - this.pvy) * k;
    } else {
      this.pvx = stunned ? 0 : inp.moveX * speed * mul;
      this.pvy = stunned ? 0 : inp.moveY * speed * mul;
    }
    if (inp.consume("ShiftLeft") || inp.consume("ShiftRight") || inp.consume("Space")) this.dash();
    if (inp.consume("KeyE")) this.useSkill();
    if (inp.consume("KeyR")) { const s = this.activeSlot(); if (s && s.reloadT <= 0 && s.ammo < s.magMax) this.startReload(s); }
    if (inp.consume("KeyQ") || inp.consume("Digit1") || inp.consume("Digit2")) this.swapWeapon();
    this.dashCd -= dt;

    this.px += this.pvx * dt; this.py += this.pvy * dt;
    this.px = Math.max(30, Math.min(this.aw - 30, this.px));
    this.py = Math.max(30, Math.min(this.ah - 30, this.py));
    this.collideObstaclesPlayer();
    this.updateTerrainDamage(dt);

    // aim
    this.updateAim();

    // weapon
    this.updateWeapon(dt);

    // regen
    const regen = this.regenRate() * (this.campaignSector && this.wave >= 20 ? 0.72 : 1);
    if (regen > 0 && this.hp < this.maxHp) {
      this.regenAcc += regen * dt;
      if (this.regenAcc >= 1) { this.hp = Math.min(this.maxHp, this.hp + Math.floor(this.regenAcc)); this.regenAcc %= 1; }
    }
    if (this.char.passive === "regen" && !this.diff.noRegen) {
      this.charRegenT += dt;
      if (this.charRegenT >= 10) {
        this.charRegenT = 0;
        this.hp = Math.min(this.maxHp, this.hp + 2);
        this.addText(this.px, this.py - 30, "+۲", "#6ee7a0");
      }
    }
    if (this.perks.has("laststand") && this.lastStandReady && this.hp < this.maxHp * 0.25 && this.hp > 0) {
      this.lastStandReady = false; this.lastStandT = 3;
      this.addText(this.px, this.py - 50, "ایستادگی!", "#ffd24d");
    }

    // spawning
    if (this.waveKind === "survive") {
      this.surviveT -= dt;
      if (this.surviveT <= 0) this.zombiesLeft = 0;
    }
    if (this.campaignSector && this.wave >= 16) {
      const nearEdge = Math.min(this.px, this.aw - this.px, this.py, this.ah - this.py) < 280;
      const rx = this.px - this.aw / 2, ry = this.py - this.ah / 2;
      const tangent = (rx * this.pvy - ry * this.pvx) / Math.max(1, Math.hypot(rx, ry));
      const dir = Math.sign(tangent);
      if (nearEdge && Math.abs(tangent) > 85 && (this.perimeterDirection === dir || !this.perimeterDirection)) {
        this.perimeterPressure = Math.min(7, this.perimeterPressure + dt);
      } else this.perimeterPressure = Math.max(0, this.perimeterPressure - dt * 2);
      this.perimeterDirection = dir;
    }
    En.updateSpawning(this, dt);
    En.updateMutator(this, dt);

    En.updateZombies(this, dt);
    this.updateBullets(dt);
    this.updateEBullets(dt);
    this.updateZones(dt);
    this.updateTelegraphs(dt);
    this.updateMines(dt);
    this.updateTurrets(dt);
    this.updateOrbit(dt);
    this.updatePickups(dt);
    this.updateParticles(dt);
    this.updateTexts(dt);
    this.updateBeams(dt);
    this.updateCamera(dt);
    if (this.state === "playing" && this.sectorObjective && tickObjective(this.sectorObjective,dt,this.px,this.py)) {
      this.audio.sfx("powerup");
      this.toast("رله فعال شد؛ پاداش پس از پاک‌سازی موج.", "#6ee7a0");
    }

    if (this.state === "playing" && this.zombiesLeft === 0 && !this.zombies.some((z) => z.alive)) this.onWaveClear();
  }

  private updateAim(): void {
    const inp = this.input;
    let target: number | null = null;
    if (inp.aim.active) {
      const dx = inp.aim.x - inp.aim.ox, dy = inp.aim.y - inp.aim.oy;
      const dead = Math.hypot(dx, dy) < 14;
      if (!dead) target = Math.atan2(dy, dx);
      if (this.settings.autoAim) {
        const t = this.autoAimTarget(dead ? null : target);
        if (t !== null) target = t;
      }
      if (target !== null) this.aim = target;
    } else if (inp.mouseX !== null && inp.mouseY !== null && !inp.isTouchDevice) {
      const wx = inp.mouseX / this.zoom + this.camX, wy = inp.mouseY / this.zoom + this.camY;
      this.aim = Math.atan2(wy - this.py, wx - this.px);
    } else if (this.settings.autoAim && inp.isTouchDevice && (Math.abs(inp.moveX) > 0.1 || Math.abs(inp.moveY) > 0.1)) {
      // moving without touching the aim side: loosely face the nearest enemy so the gun is never useless
      const t = this.autoAimTarget(null);
      if (t !== null) this.aim = t;
    }
  }

  /** Nearest visible zombie, preferring the stick direction when given. Returns lead-corrected angle. */
  private autoAimTarget(prefer: number | null): number | null {
    let best: Zombie | null = null, bestS = Infinity;
    const range = 640;
    for (const z of this.zombies) {
      if (!z.alive || z.spawnT > 0 || z.alpha < 0.2 && z.kind === "stalker") continue;
      const dx = z.x - this.px, dy = z.y - (this.py - 12);
      const d = Math.hypot(dx, dy);
      if (d > range) continue;
      let s = d;
      if (prefer !== null) {
        const da = Math.abs(angDiff(Math.atan2(dy, dx), prefer));
        if (da > 0.65) continue;
        s = d * (1 + da * 2.2);
      }
      if (z.boss) s *= 0.7;
      if (s < bestS) { bestS = s; best = z; }
    }
    if (!best) return null;
    return Math.atan2(best.y - 12 - this.py, best.x - this.px);
  }

  private updateTerrainDamage(dt: number): void {
    const t = this.terrainAt(this.px, this.py);
    if (!t) return;
    const c = this.terrainCycle(t);
    if (t.kind === "lava") this.hurtPlayer(26 * dt, 0, 0, null, true);
    else if (t.kind === "toxic") this.hurtPlayer(12 * dt, 0, 0, null, true);
    else if ((t.kind === "spikes" || t.kind === "electric") && c.active && this.iframes <= 0) {
      this.hurtPlayer(t.kind === "spikes" ? 20 : 16, 0, 0, null);
      if (t.kind === "electric") this.stunPlayerT = Math.max(this.stunPlayerT, 0.35);
    }
  }

  dash(): void {
    if (this.dashCd > 0 || this.state !== "playing" || this.stunPlayerT > 0) return;
    const inp = this.input;
    let dx = inp.moveX, dy = inp.moveY;
    if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) { dx = Math.cos(this.aim); dy = Math.sin(this.aim); }
    const len = Math.hypot(dx, dy) || 1;
    const speed = this.char.speed * this.speedMul();
    this.pvx = (dx / len) * speed * 3.6;
    this.pvy = (dy / len) * speed * 3.6;
    this.dashT = 0.16 * combatPathModifiers(this.perks).dashDuration;
    this.dashCd = this.dashCdMax();
    this.iframes = Math.max(this.iframes, 0.3);
    this.audio.sfx("dash");
    for (let i = 0; i < 10; i++) this.spawnParticle(this.px, this.py, "#c084ff", 3, 60, 0.4);
  }

  swapWeapon(): void {
    if (!this.secondary || !this.primary) return;
    this.usingSecondary = !this.usingSecondary;
    this.audio.sfx("ui");
  }

  // ---------------------------------------------------------------- skills

  skillReady(): boolean { return this.skillCd <= 0; }

  useSkill(): void {
    if (this.state !== "playing" || this.skillCd > 0) return;
    this.skillCd = this.skillCdMax();
    const path = combatPathModifiers(this.perks);
    if (path.controlRadius > 0) {
      const n = this.near(this.px, this.py, path.controlRadius);
      for (let k=0;k<n;k++) {
        const z=this.zombies[this.nearBuf[k]];
        if (!z.alive || z.boss || Math.hypot(z.x-this.px,z.y-this.py)>path.controlRadius) continue;
        z.slowT=Math.max(z.slowT,path.controlSeconds); z.slowMul=Math.min(z.slowMul,1-path.controlSlow);
      }
      this.addText(this.px,this.py-76,"نبض مهار","#7de3ff");
    }
    this.track("skill", 1);
    const sk = this.char.skill;
    const col = this.char.colors.accent;
    this.audio.sfx("powerup");
    this.addText(this.px, this.py - 52, this.char.skillFa + "!", col);
    const ring = (r: number, color = col) => { for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; this.spawnParticleV(this.px, this.py - 10, Math.cos(a) * r * 2.6, Math.sin(a) * r * 2.6 * 0.8, color, 4, 0.45); } };
    const base = 36 * this.dmgMul();
    switch (sk) {
      case "overdrive": this.skillT = 5; ring(80); break;
      case "shockwave": {
        ring(180, "#ffb02e");
        const n = this.near(this.px, this.py, 280);
        for (let k = 0; k < n; k++) { const z = this.zombies[this.nearBuf[k]]; const dx = z.x - this.px, dy = z.y - this.py, d = Math.hypot(dx, dy) || 1; if (d < 280) { this.damageZombie(z, base * 1.2, dx / d * 650, dy / d * 650); z.stunT = Math.max(z.stunT, 1.0); } }
        this.shake(10); this.audio.sfx("explode"); break;
      }
      case "blink": {
        this.invisT = 1; this.iframes = Math.max(this.iframes, 1.1);
        ring(130, "#c084ff");
        const n = this.near(this.px, this.py, 150);
        for (let k = 0; k < n; k++) { const z = this.zombies[this.nearBuf[k]]; if (Math.hypot(z.x - this.px, z.y - this.py) < 150) this.damageZombie(z, base * 2.6, 0, 0); }
        break;
      }
      case "pulse": {
        const heal = this.maxHp * 0.2 * this.medkitPower();
        this.hp = Math.min(this.maxHp, this.hp + heal); this.shieldT = Math.max(this.shieldT, 2);
        ring(110, "#6ee7a0"); this.audio.sfx("heal"); this.addText(this.px, this.py - 30, "+" + Math.round(heal), "#6ee7a0"); break;
      }
      case "storm": {
        const list: Zombie[] = [];
        for (const z of this.zombies) if (z.alive && z.spawnT <= 0 && Math.hypot(z.x - this.px, z.y - this.py) < 520) list.push(z);
        list.sort((a, b) => Math.hypot(a.x - this.px, a.y - this.py) - Math.hypot(b.x - this.px, b.y - this.py));
        for (const z of list.slice(0, 8)) {
          this.addBeam(this.px, this.py - 14, z.x, z.y - 12, "#7de3ff", 4, 0.22);
          this.damageZombie(z, base * 1.8, 0, 0); z.stunT = Math.max(z.stunT, 0.6);
        }
        this.audio.sfx("shoot_tesla"); this.shake(6); break;
      }
      case "smoke": {
        ring(200, "#9aa4b2");
        this.addZone(this.px, this.py, 230, 0, 4, true, "#8a98a8", "smoke");
        const n = this.near(this.px, this.py, 300);
        for (let k = 0; k < n; k++) { const z = this.zombies[this.nearBuf[k]]; if (Math.hypot(z.x - this.px, z.y - this.py) < 300) { z.slowT = 4; z.slowMul = 0.4; } }
        break;
      }
      case "inferno": {
        ring(170, "#ff7a3d");
        for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; this.addZone(this.px + Math.cos(a) * 150, this.py + Math.sin(a) * 150, 62, 42, 5, true, "#ff7a3d", "fire"); }
        this.addZone(this.px, this.py, 80, 42, 5, true, "#ff9d2e", "fire");
        this.audio.sfx("explode"); this.shake(7); break;
      }
      case "turret": {
        const t = obtain(this.turrets);
        if (t) { t.x = this.px + Math.cos(this.aim) * 40; t.y = this.py + Math.sin(this.aim) * 40; t.life = this.char.passive === "gadget" ? 18 : 12; t.fireT = 0; t.aim = this.aim; }
        ring(60, "#ffd24d"); break;
      }
      case "mark": this.markShots = 6; ring(90, "#ff4d6d"); break;
      case "freeze": {
        ring(240, "#9fe9ff");
        const n = this.near(this.px, this.py, 320);
        for (let k = 0; k < n; k++) { const z = this.zombies[this.nearBuf[k]]; if (Math.hypot(z.x - this.px, z.y - this.py) < 320) { z.stunT = Math.max(z.stunT, 2.5); z.slowT = 3.5; z.slowMul = 0.5; } }
        this.audio.sfx("beam"); this.shake(5); break;
      }
    }
  }

  // ================================================================ weapons

  startReload(slot: WeaponSlot): void {
    if (slot.reloadT > 0) return;
    slot.reloadMax = slot.def.reloadTime / this.reloadMul();
    slot.reloadT = slot.reloadMax;
    slot.chargeT = 0; slot.burstLeft = 0;
    this.audio.sfx("empty");
  }

  private updateWeapon(dt: number): void {
    const inp = this.input;
    const slot = this.activeSlot();
    const other = slot === this.primary ? this.secondary : this.primary;
    if (other && other.reloadT > 0) { other.reloadT -= dt; if (other.reloadT <= 0) other.ammo = other.magMax; }
    if (!slot) return;
    const wantFire = (inp.mouseDown || inp.aim.active) && this.stunPlayerT <= 0 && !this.heatLocked;
    if (!wantFire && inp.isTouchDevice) slot.burstLeft = 0;
    slot.fireT -= dt;
    slot.spin += dt * (wantFire && slot.ammo > 0 ? 38 : 6);
    if (slot.reloadT > 0) {
      slot.reloadT -= dt;
      if (slot.reloadT <= 0) { slot.ammo = slot.magMax; this.audio.sfx("reload"); }
    } else if (slot.burstLeft > 0) {
      slot.burstT -= dt;
      if (slot.burstT <= 0) {
        if (slot.ammo > 0) { this.shoot(slot); slot.burstLeft--; slot.burstT = slot.def.burstGap; } else slot.burstLeft = 0;
      }
    } else if (wantFire && slot.fireT <= 0) {
      if (slot.ammo <= 0) this.startReload(slot);
      else if (slot.def.charge > 0) {
        slot.chargeT += dt;
        if (slot.chargeT >= slot.def.charge) { slot.chargeT = 0; this.fire(slot); }
      } else this.fire(slot);
    }
    if (!wantFire && slot.chargeT > 0) slot.chargeT = Math.max(0, slot.chargeT - dt * 3);
    if (slot.ammo <= 0 && slot.reloadT <= 0 && slot.burstLeft <= 0) this.startReload(slot);
    if (slot.temp && slot.ammo <= 0) {
      if (slot === this.secondary) { this.secondary = null; this.usingSecondary = false; }
      this.audio.sfx("ui");
    }
  }

  chargeFrac(): number {
    const s = this.activeSlot();
    return s && s.def.charge > 0 ? Math.min(1, s.chargeT / s.def.charge) : 0;
  }

  private fire(slot: WeaponSlot): void {
    const d = slot.def;
    const wl = weaponLevelMul(this.weaponLevel(d.id));
    slot.fireT = 1 / (d.fireRate * wl.rate * this.rateMul());
    if (d.burst > 1) { slot.burstLeft = d.burst - 1; slot.burstT = d.burstGap; }
    this.shoot(slot);
  }

  private muzzlePos(d: WeaponDef, alt: number): { x: number; y: number } {
    const len = ({ pistol: 26, revolver: 30, akimbo: 26, shotgun: 38, smg: 30, rifle: 40, sniper: 50, rail: 42, plasma: 34, flame: 34, mini: 38, xbow: 34, launcher: 36, tesla: 34, laser: 34, sawl: 30, cryo: 32, toxin: 32, void: 32, mine: 34 } as Record<string, number>)[d.model] ?? 30;
    const off = d.model === "akimbo" ? alt * 5 : 0;
    return {
      x: this.px + Math.cos(this.aim) * len - Math.sin(this.aim) * off,
      y: this.py - 14 + Math.sin(this.aim) * len + Math.cos(this.aim) * off,
    };
  }

  private shoot(slot: WeaponSlot): void {
    if (this.campaignContract === "overheat" && this.heatLocked) return;
    const d = slot.def;
    const wl = weaponLevelMul(this.weaponLevel(d.id));
    slot.ammo--;
    slot.alt = -slot.alt;
    const baseDmg = d.damage * wl.dmg * this.dmgMul();
    if (this.campaignContract === "overheat") {
      this.circuitHeat = Math.min(1, this.circuitHeat + Math.max(0.06, 0.36 / d.fireRate));
      if (this.circuitHeat >= 1) { this.heatLocked = true; this.toast("هشدار: سلاح در حال خنک‌شدن", "#ffb02e"); }
    }
    const m = this.muzzlePos(d, slot.alt);
    this.muzzleAng = this.aim;
    this.muzzleT = 0.07;
    this.recoil = Math.min(1, 0.3 + d.recoil * 0.25);
    this.sinceHurt += 0; // (no-op: firing never delays regen)

    if (d.special === "chain") { this.fireTesla(baseDmg, m.x, m.y); this.afterShot(slot, d, m); return; }
    if (d.special === "beam") { this.fireLaser(baseDmg, m.x, m.y); this.afterShot(slot, d, m); return; }

    const n = d.projectiles + this.extraProjectiles();
    const volleys = this.perks.has("doubler") && this.combatRandom() < 0.18 ? 2 : 1;
    const slow = Math.max(d.slow, this.perks.has("frost") ? 0.25 : 0, this.char.passive === "chill" ? 0.12 : 0);
    const burn = Math.max(d.burn, this.perks.has("ignite") ? 5 : 0, this.char.passive === "ignite" ? 5 : 0);
    const marked = this.markShots > 0;
    for (let v = 0; v < volleys; v++) {
      for (let i = 0; i < n; i++) {
        const b = obtain(this.bullets);
        if (!b) break;
        const spreadOffset = n > 1 ? (i - (n - 1) / 2) * 0.09 : 0;
        const a = this.aim + (spreadOffset + (this.combatRandom() - 0.5) * d.spread * 2) * combatPathModifiers(this.perks).spread;
        b.x = this.px; b.y = this.py - 14; b.fromX = m.x; b.fromY = m.y;
        b.vx = Math.cos(a) * d.bulletSpeed; b.vy = Math.sin(a) * d.bulletSpeed;
        const crit = marked || this.combatRandom() < this.critChance();
        b.crit = crit; b.mark = marked;
        b.dmg = baseDmg * (crit ? this.critMul() : 1);
        b.pierce = d.pierce + this.extraPierce();
        b.aoe = d.aoe; b.kb = d.knockback;
        b.color = d.color; b.tracer = d.tracer; b.shape = d.shape;
        b.spec = d.special === "lob" ? "lob" : d.special === "mine" ? "mine" : d.special === "gravity" ? "gravity" : d.special === "poisonlob" ? "poisonlob" : "none";
        b.age = 0; b.hitN = 0;
        b.bounce = d.bounce + (this.perks.has("ricochet") ? 1 : 0);
        b.slow = slow; b.burn = burn;
        b.life = d.special === "flame" ? 0.34 : b.spec === "lob" ? 1.1 : b.spec === "mine" ? 0.5 : b.spec === "poisonlob" ? 0.9 : b.spec === "gravity" ? 1.05 : d.bounce > 0 ? 2.6 : 1.6;
        if (d.special === "flame") b.pierce = Math.max(b.pierce, 1);
      }
    }
    if (marked) { this.markShots--; if (this.markShots === 0) this.addText(this.px, this.py - 40, "نشانه تمام شد", "#ff4d6d"); }
    if (d.special === "flame") {
      for (let i = 0; i < 5; i++) this.spawnParticleV(m.x, m.y, Math.cos(this.aim + (this.fxRandom() - 0.5) * 0.7) * (140 + this.fxRandom() * 120), Math.sin(this.aim + (this.fxRandom() - 0.5) * 0.7) * (140 + this.fxRandom() * 120), i % 2 ? "#ff7a3d" : "#ffb36b", 3 + this.fxRandom() * 3, 0.28);
    }
    this.afterShot(slot, d, m);
  }

  private afterShot(slot: WeaponSlot, d: WeaponDef, m: { x: number; y: number }): void {
    for (let i = 0; i < 3; i++) this.spawnParticle(m.x, m.y, d.tracer, 2, 90, 0.15);
    if (d.casing && this.quality !== "low") {
      const side = this.aim + Math.PI / 2 + (this.fxRandom() - 0.5) * 0.6;
      const p = obtain(this.particles);
      if (p) {
        p.x = this.px + Math.cos(this.aim) * 14; p.y = this.py - 14 + Math.sin(this.aim) * 14;
        p.vx = Math.cos(side) * (60 + this.fxRandom() * 60); p.vy = Math.sin(side) * (60 + this.fxRandom() * 60) - 90;
        p.life = p.maxLife = 0.7; p.size = d.model === "shotgun" ? 4.5 : 3; p.color = d.model === "shotgun" ? "#d04a3a" : "#e8c46a"; p.grav = 500; p.shape = 1; p.rot = this.fxRandom() * 6;
      }
    }
    if ((d.model === "shotgun" || d.model === "sniper" || d.model === "launcher" || d.model === "revolver" || d.model === "rail") && this.quality !== "low") {
      for (let i = 0; i < 3; i++) {
        const p = obtain(this.particles);
        if (p) { p.x = m.x; p.y = m.y; p.vx = Math.cos(this.aim) * (40 + this.fxRandom() * 60) + (this.fxRandom() - 0.5) * 30; p.vy = Math.sin(this.aim) * (40 + this.fxRandom() * 60) - 20 + (this.fxRandom() - 0.5) * 30; p.life = p.maxLife = 0.55; p.size = 4 + this.fxRandom() * 4; p.color = "rgba(200,205,215,0.5)"; p.grav = -20; p.shape = 2; p.rot = 0; }
      }
    }
    this.shake(d.shake * 0.8);
    this.audio.sfx(shotFeedback(d.model).sound);
  }

  private fireTesla(dmg: number, mx: number, my: number): void {
    const range = 540;
    let first: Zombie | null = null;
    let bestD = range;
    const n = this.near(this.px, this.py, range);
    for (let k = 0; k < n; k++) {
      const z = this.zombies[this.nearBuf[k]];
      if (!z.alive || z.spawnT > 0) continue;
      const dx = z.x - this.px, dy = z.y - this.py;
      const dist = Math.hypot(dx, dy);
      if (dist > range || dist < 1) continue;
      const diff = Math.abs(angDiff(Math.atan2(dy, dx), this.aim));
      if (diff < 0.8 && dist < bestD) { bestD = dist; first = z; }
    }
    if (!first) { this.addBeam(mx, my, mx + Math.cos(this.aim) * 90, my + Math.sin(this.aim) * 90, "#7de3ff", 2.5, 0.12); return; }
    let prev = { x: mx, y: my };
    let cur: Zombie | null = first;
    let d = dmg;
    const hit = new Set<Zombie>();
    const crit = this.combatRandom() < this.critChance();
    for (let hop = 0; hop < 5 && cur; hop++) {
      this.addBeam(prev.x, prev.y, cur.x, cur.y - 12, "#7de3ff", 4, 0.2);
      hit.add(cur);
      this.damageZombie(cur, d * (crit ? this.critMul() : 1), 0, 0, { crit, stun: 0.25 });
      for (let i = 0; i < 4; i++) this.spawnParticle(cur.x, cur.y - 12, "#d0f4ff", 2, 120, 0.2);
      d *= 0.7;
      prev = { x: cur.x, y: cur.y - 12 };
      let next: Zombie | null = null;
      let nd = 185;
      const nn = this.near(prev.x, prev.y, nd);
      for (let k = 0; k < nn; k++) {
        const z = this.zombies[this.nearBuf[k]];
        if (!z.alive || z.spawnT > 0 || hit.has(z)) continue;
        const dist = Math.hypot(z.x - prev.x, z.y - prev.y);
        if (dist < nd) { nd = dist; next = z; }
      }
      cur = next;
    }
  }

  private fireLaser(dmg: number, mx: number, my: number): void {
    const dx = Math.cos(this.aim), dy = Math.sin(this.aim);
    const x0 = this.px, y0 = this.py - 14;
    const len = 980 * Math.min(1, sweepWall(x0,y0,dx*980,dy*980,this.obstacles).t);
    const x2 = x0 + dx * len, y2 = y0 + dy * len;
    this.addBeam(mx, my, x2, y2, "#ff2e88", 8, 0.24);
    const crit = this.markShots > 0 || this.combatRandom() < this.critChance();
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      if (!z.alive || z.spawnT > 0) continue;
      const rx = z.x - x0, ry = (z.y - 12) - y0;
      const proj = rx * dx + ry * dy;
      if (proj < 0 || proj > len) continue;
      const perp = Math.abs(rx * dy - ry * dx);
      if (perp < 13 + z.def.radius) this.damageZombie(z, dmg * (crit ? this.critMul() : 1) * precisionHitMultiplier(this.perks, Math.hypot(rx,ry)), dx * 140, dy * 140, { crit, burn: this.perks.has("ignite") ? 5 : 0 });
    }
    for (let i = 0; i < 8; i++) this.spawnParticle(x2, y2, "#ffb3d4", 3, 120, 0.3);
  }

  // ================================================================ projectiles

  private endBullet(b: Bullet): void {
    b.alive = false;
    if (b.spec === "lob") this.explode(b.x, b.y, b.aoe, b.dmg, { fire: true });
    else if (b.spec === "mine") this.placeMine(b.x, b.y, b.aoe, b.dmg, true);
    else if (b.spec === "gravity") {
      this.addZone(b.x, b.y, b.aoe, b.dmg, 1.7, true, "#7a4dff", "well");
      const well = this.zones.find((z) => z.alive && z.kind === "well" && z.x === b.x && z.y === b.y && z.life > 1.6); if (well) well.pull = 330;
    } else if (b.spec === "poisonlob") {
      this.explode(b.x, b.y, b.aoe, b.dmg, { color: "#b6ff4d", slow: 0.3 });
      this.addZone(b.x, b.y, b.aoe * 0.9, b.dmg * 1.3, 4, true, "#b6ff4d", "poison");
    }
  }

  private reflect(b: Bullet, hitX: boolean): void {
    if (hitX) b.vx = -b.vx; else b.vy = -b.vy;
    b.bounce--;
    b.hitN = 0; // blades may re-hit after bouncing
    this.spawnParticle(b.x, b.y, "#cfd8e0", 2, 80, 0.2);
  }

  private readonly projectileContacts: number[] = [];
  private readonly projectileFractions = new Float64Array(MAX_ZOMBIES);
  private readonly orderContacts = (a:number,b:number) => this.projectileFractions[a] - this.projectileFractions[b];

  private updateBullets(dt: number): void {
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.age += dt;
      b.life -= dt;
      if (b.life <= 0) { this.endBullet(b); continue; }
      const ox = b.x, oy = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.shape === "orb" && b.spec === "none" && this.quality !== "low" && ((b.age * 60) | 0) % 3 === 0) this.spawnParticle(b.x, b.y, b.color, 2.2, 10, 0.25);
      if (b.x < 0 || b.x > this.aw || b.y < 0 || b.y > this.ah) {
        if (b.bounce > 0) { this.reflect(b, b.x < 0 || b.x > this.aw); b.x = Math.max(1, Math.min(this.aw - 1, b.x)); b.y = Math.max(1, Math.min(this.ah - 1, b.y)); }
        else { if (b.spec !== "none") this.endBullet(b); b.alive = false; continue; }
      }
      const sx = b.x - ox, sy = b.y - oy;
      const wall = sweepWall(ox, oy, sx, sy, this.obstacles);
      const reach = Math.min(1, wall.t);
      const n = this.near(ox + sx * reach * 0.5, oy + sy * reach * 0.5, 125 + Math.hypot(sx, sy) * reach * 0.5);
      const contacts=this.projectileContacts; contacts.length=0;
      if (b.spec !== "mine") for (let k=0;k<n;k++) {
        const zi = this.nearBuf[k], z = this.zombies[zi];
        if (!z.alive || z.spawnT > 0) continue;
        const rr = z.def.radius * z.def.scale * (z.elite ? 1.2 : 1) + 5;
        const t = sweepCircle(ox,oy,sx,sy,z.x,z.y-12,rr);
        if(t < wall.t && t <= 1) { this.projectileFractions[zi]=t; contacts.push(zi); }
      }
      if(contacts.length>1)contacts.sort(this.orderContacts);
      for (const zi of contacts) {
        const t=this.projectileFractions[zi];
        const z = this.zombies[zi];
        if (!z.alive) continue;
        let seen = false;
        for (let h = 0; h < b.hitN; h++) if (b.hitIds[h] === zi) { seen = true; break; }
        if (seen) continue;
        b.x = ox + sx*t; b.y = oy + sy*t;
        if (b.spec === "lob" || b.spec === "gravity" || b.spec === "poisonlob") { this.endBullet(b); break; }
        if (b.aoe > 0) { this.explode(b.x, b.y, b.aoe, b.dmg, { color: b.color }); b.alive = false; break; }
        const sp = Math.hypot(b.vx, b.vy) || 1;
        this.damageZombie(z, b.dmg * precisionHitMultiplier(this.perks,Math.hypot(b.x-b.fromX,b.y-b.fromY)), (b.vx / sp) * b.kb, (b.vy / sp) * b.kb, { crit: b.crit, slow: b.slow, burn: b.burn });
        this.spawnParticle(b.x, b.y, "#aee6ff", 2, 100, 0.2, 0);
        if (this.perks.has("explosive") && this.combatRandom() < 0.12) this.explode(b.x, b.y, 55, b.dmg * 0.6, { silent: true, noChain: true });
        if (b.hitN < 24) b.hitIds[b.hitN++] = zi;
        if (b.pierce > 0) b.pierce--;
        else { b.alive = false; break; }
      }
      if (!b.alive) continue;
      b.x = ox + sx * reach; b.y = oy + sy * reach;
      if (wall.t <= 1) {
        if (b.bounce > 0) {
          b.x = ox + sx * Math.max(0, wall.t - 0.002);
          b.y = oy + sy * Math.max(0, wall.t - 0.002);
          this.reflect(b,wall.faceX);
        } else if (b.spec !== "none") this.endBullet(b);
        else { b.alive=false; this.spawnParticle(b.x,b.y,"#8a98a8",2,90,.2); }
      }
    }
  }

  fireEBullet(x: number, y: number, vx: number, vy: number, dmg: number, life: number, opts: { color?: string; r?: number; fire?: boolean; homing?: number } = {}): void {
    const b = obtain(this.ebullets);
    if (!b) return;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.dmg = dmg; b.life = life;
    b.arc = false; b.poison = false; b.t = 0;
    b.color = opts.color ?? "#b6ff4d"; b.r = opts.r ?? 5; b.fire = opts.fire ?? false; b.homing = opts.homing ?? 0;
  }

  fireArcPoison(sx: number, sy: number, tx: number, ty: number, dmg: number): void {
    const b = obtain(this.ebullets);
    if (!b) return;
    b.arc = true; b.poison = true; b.fire = false; b.homing = 0;
    b.sx = sx; b.sy = sy - 10; b.tx = tx; b.ty = ty;
    b.dur = 0.95; b.t = 0; b.dmg = dmg; b.life = 3;
    b.x = b.sx; b.y = b.sy; b.vx = 0; b.vy = 0; b.color = "#b6ff4d"; b.r = 6.5;
  }

  private updateEBullets(dt: number): void {
    for (const b of this.ebullets) {
      if (!b.alive) continue;
      if (b.arc) {
        b.t += dt / b.dur;
        if (b.t >= 1) {
          b.alive = false;
          this.addZone(b.tx, b.ty, 74, 22 + this.wave * 0.5, 4.5, false, "#b6ff4d", "poison");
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
      if (b.homing > 0) {
        const a = Math.atan2(this.py - 12 - b.y, this.px - b.x);
        const cur = Math.atan2(b.vy, b.vx);
        const sp = Math.hypot(b.vx, b.vy);
        const na = cur + Math.max(-b.homing * dt, Math.min(b.homing * dt, angDiff(a, cur)));
        b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < 0 || b.x > this.aw || b.y < 0 || b.y > this.ah || this.pointInObstacle(b.x, b.y)) { b.alive = false; continue; }
      const dx = this.px - b.x, dy = (this.py - 12) - b.y;
      if (dx * dx + dy * dy < (14 + b.r) * (14 + b.r)) {
        b.alive = false;
        const d = Math.hypot(dx, dy) || 1;
        this.hurtPlayer(b.dmg, -dx / d, -dy / d, null);
        if (b.fire) this.burnPlayerT = Math.max(this.burnPlayerT, 2.5);
      }
    }
  }

  // ================================================================ areas / effects

  addZone(x: number, y: number, r: number, dps: number, life: number, friendly: boolean, color: string, kind: Zone["kind"] = "poison"): void {
    const z = obtain(this.zones);
    if (!z) return;
    z.x = x; z.y = y; z.r = r; z.dps = dps; z.life = z.maxLife = life; z.friendly = friendly; z.color = color; z.kind = kind; z.pull = 0;
  }

  addBeam(x1: number, y1: number, x2: number, y2: number, color: string, width: number, life: number): void {
    const b = obtain(this.beams);
    if (!b) return;
    b.x1 = x1; b.y1 = y1; b.x2 = x2; b.y2 = y2; b.life = b.maxLife = life; b.color = color; b.width = width;
  }

  tele(shape: "circle" | "line", x: number, y: number, r: number, dur: number, fx: Telegraph["fx"], dmg: number, color: string, extra: Partial<Telegraph> = {}): Telegraph | null {
    const t = obtain(this.teles);
    if (!t) return null;
    t.shape = shape; t.x = x; t.y = y; t.r = r; t.dur = dur; t.t = 0; t.fx = fx; t.dmg = dmg; t.color = color;
    t.x2 = 0; t.y2 = 0; t.w = 24; t.ref = 0; t.tx = 0; t.ty = 0;
    Object.assign(t, extra);
    return t;
  }

  private updateTelegraphs(dt: number): void {
    for (const t of this.teles) {
      if (!t.alive) continue;
      t.t += dt;
      if (t.t < t.dur) continue;
      t.alive = false;
      this.resolveTelegraph(t);
    }
  }

  private resolveTelegraph(t: Telegraph): void {
    const hitPlayer = () => Math.hypot(this.px - t.x, this.py - t.y) < t.r + 14;
    switch (t.fx) {
      case "warning": return;
      case "slam": {
        if (hitPlayer() && t.dmg > 0) this.hurtPlayer(t.dmg, (this.px - t.x), (this.py - t.y), null);
        this.shake(9); this.audio.sfx("explode");
        for (let i = 0; i < 18; i++) this.spawnParticle(t.x, t.y, "#a8b8c8", 4, 260, 0.5, 120);
        if (this.decal) scorch(this.decal, t.x, t.y, t.r * 0.9);
        if (t.ref === 1) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; this.fireEBullet(t.x, t.y, Math.cos(a) * 250, Math.sin(a) * 250, t.dmg * 0.35, 2.4); }
        break;
      }
      case "meteor": {
        if (hitPlayer()) this.hurtPlayer(t.dmg, this.px - t.x, this.py - t.y, null);
        this.shake(6); this.audio.sfx("explode");
        for (let i = 0; i < 14; i++) this.spawnParticle(t.x, t.y, i % 2 ? "#ff7a3d" : "#ffd24d", 4, 220, 0.55, 80);
        this.addZone(t.x, t.y, t.r * 0.8, 16 + this.wave * 0.4, 3.5, false, "#ff7a3d", "fire");
        if (this.decal) scorch(this.decal, t.x, t.y, t.r);
        break;
      }
      case "spike": {
        if (hitPlayer()) this.hurtPlayer(t.dmg, this.px - t.x, this.py - t.y, null);
        for (let i = 0; i < 8; i++) this.spawnParticle(t.x, t.y, t.color, 3, 180, 0.4, 100);
        this.audio.sfx("zombie_hit");
        break;
      }
      case "bolt": {
        if (hitPlayer()) { this.hurtPlayer(t.dmg, 0, 0, null); this.stunPlayerT = Math.max(this.stunPlayerT, 0.5); }
        this.addBeam(t.x, t.y - 300, t.x, t.y, "#7de3ff", 7, 0.25);
        for (let i = 0; i < 10; i++) this.spawnParticle(t.x, t.y, "#d0f4ff", 3, 160, 0.3);
        this.audio.sfx("shoot_tesla");
        break;
      }
      case "blast": {
        if (t.dmg > 0 && hitPlayer()) this.hurtPlayer(t.dmg, this.px - t.x, this.py - t.y, null);
        break;
      }
      case "lockshot": {
        const a = Math.atan2(t.ty - t.y, t.tx - t.x);
        this.fireEBullet(t.x, t.y - 10, Math.cos(a) * 760, Math.sin(a) * 760, t.dmg, 1.6, { color: "#ff4d4d", r: 4 });
        this.addBeam(t.x, t.y - 10, t.x + Math.cos(a) * 60, t.y - 10 + Math.sin(a) * 60, "#ff9d9d", 4, 0.1);
        this.audio.sfx("shoot_railgun");
        break;
      }
      case "vortexEnd": break;
    }
  }

  placeMine(x: number, y: number, r: number, dmg: number, friendly: boolean, poison = false): void {
    const m = obtain(this.mines);
    if (!m) return;
    m.x = x; m.y = y; m.t = 0; m.arm = friendly ? 0.5 : 1.1; m.life = friendly ? 14 : 9; m.r = r; m.dmg = dmg; m.friendly = friendly; m.poison = poison;
    m.color = friendly ? "#ff9d2e" : poison ? "#b6ff4d" : "#ff4d4d";
  }

  private updateMines(dt: number): void {
    for (const m of this.mines) {
      if (!m.alive) continue;
      m.t += dt;
      m.life -= dt;
      let boom = m.life <= 0;
      if (m.t >= m.arm) {
        if (m.friendly) {
          const n = this.near(m.x, m.y, 50);
          for (let k = 0; k < n; k++) { const z = this.zombies[this.nearBuf[k]]; if (z.alive && z.spawnT <= 0 && Math.hypot(z.x - m.x, z.y - m.y) < 46 + z.def.radius * 0.5) { boom = true; break; } }
        } else if (Math.hypot(this.px - m.x, this.py - m.y) < 52) boom = true;
      }
      if (!boom) continue;
      m.alive = false;
      if (m.friendly) this.explode(m.x, m.y, m.r, m.dmg, { fire: true });
      else {
        for (let i = 0; i < 14; i++) this.spawnParticle(m.x, m.y, m.color, 4, 220, 0.5, 80);
        if (Math.hypot(this.px - m.x, this.py - m.y) < m.r) this.hurtPlayer(m.dmg, this.px - m.x, this.py - m.y, null);
        if (m.poison) this.addZone(m.x, m.y, m.r * 0.8, 20, 4, false, "#b6ff4d", "poison");
        this.shake(5); this.audio.sfx("explode");
        if (this.decal) scorch(this.decal, m.x, m.y, m.r * 0.7);
      }
    }
  }

  private updateTurrets(dt: number): void {
    for (const t of this.turrets) {
      if (!t.alive) continue;
      t.life -= dt;
      if (t.life <= 0) { t.alive = false; for (let i = 0; i < 8; i++) this.spawnParticle(t.x, t.y, "#ffd24d", 3, 120, 0.4); continue; }
      let best: Zombie | null = null, bd = 520;
      for (const z of this.zombies) {
        if (!z.alive || z.spawnT > 0) continue;
        const d = Math.hypot(z.x - t.x, z.y - t.y);
        if (d < bd) { bd = d; best = z; }
      }
      if (best) {
        t.aim = Math.atan2(best.y - 12 - t.y, best.x - t.x);
        t.fireT -= dt;
        if (t.fireT <= 0) {
          t.fireT = 0.16;
          const b = obtain(this.bullets);
          if (b) {
            b.x = t.x + Math.cos(t.aim) * 22; b.y = t.y + Math.sin(t.aim) * 22; b.fromX = b.x; b.fromY = b.y;
            const a = t.aim + (this.combatRandom() - 0.5) * 0.08;
            b.vx = Math.cos(a) * 820; b.vy = Math.sin(a) * 820;
            b.dmg = 11 * this.dmgMul() * (1 + this.wave * 0.04); b.pierce = 0; b.aoe = 0; b.kb = 40;
            b.color = "#ffd24d"; b.tracer = "#fff3c4"; b.shape = "tracer"; b.spec = "none"; b.life = 1.2; b.age = 0; b.hitN = 0; b.bounce = 0; b.slow = 0; b.burn = 0; b.crit = false; b.mark = false;
          }
        }
      }
    }
  }

  private updateOrbit(dt: number): void {
    if (!this.perks.has("orbit")) return;
    for (let k = 0; k < 2; k++) {
      const a = this.orbitA + k * Math.PI;
      const bx = this.px + Math.cos(a) * 80, by = this.py - 12 + Math.sin(a) * 80;
      const n = this.near(bx, by, 40);
      for (let j = 0; j < n; j++) {
        const z = this.zombies[this.nearBuf[j]];
        if (!z.alive || z.spawnT > 0 || z.hitFlag > 0) continue;
        if (Math.hypot(z.x - bx, z.y - 12 - by) < z.def.radius + 16) {
          z.hitFlag = 0.35;
          this.damageZombie(z, 20 * this.dmgMul(), Math.cos(a + 1.57) * 80, Math.sin(a + 1.57) * 80, { noNum: true });
        }
      }
    }
  }

  explode(x: number, y: number, radius: number, dmg: number, o: { fire?: boolean; color?: string; slow?: number; silent?: boolean; noChain?: boolean } = {}): void {
    const c1 = o.color ?? "#ffb02e";
    const cnt = this.quality === "low" ? 8 : 16;
    for (let i = 0; i < cnt; i++) this.spawnParticle(x, y, c1, 4, 220, 0.5, 120);
    for (let i = 0; i < cnt / 2; i++) this.spawnParticle(x, y, "#ff6b3d", 5, 150, 0.7, 60);
    const n = this.near(x, y, radius + 40);
    for (let k = 0; k < n; k++) {
      const z = this.zombies[this.nearBuf[k]];
      if (!z.alive) continue;
      const dx = z.x - x, dy = z.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius + z.def.radius) {
        this.damageZombie(z, dmg * (1 - Math.min(0.5, dist / (radius + 50) * 0.5)), dx / (dist || 1) * 300, dy / (dist || 1) * 300, { slow: o.slow, burn: o.fire ? 6 : 0 });
      }
    }
    if (o.fire) this.addZone(x, y, 62, 26 * this.dmgMul(), 3.2, true, "#ff7a3d", "fire");
    if (this.decal && !o.silent) scorch(this.decal, x, y, radius * 0.7);
    if (!o.silent) { this.shake(5); this.audio.sfx("explode"); }
  }

  private updateZones(dt: number): void {
    for (const z of this.zones) {
      if (!z.alive) continue;
      z.life -= dt;
      if (z.life <= 0) {
        z.alive = false;
        if (z.kind === "well") this.explode(z.x, z.y, z.r, z.dps, { color: "#b9a0ff" });
        else if (z.kind === "vortex" && Math.hypot(this.px - z.x, this.py - z.y) < z.r * 0.55) { this.hurtPlayer(z.dps, this.px - z.x, this.py - z.y, null); this.shake(8); }
        continue;
      }
      if (this.quality !== "low" && ((this.time * 6) | 0) % 2 === 0 && z.kind !== "smoke") {
        this.spawnParticle(z.x + (Math.random() - 0.5) * z.r * 1.6, z.y + (Math.random() - 0.5) * z.r * 1.2, z.color, 3, 30, 0.5, -40);
      }
      if (z.kind === "vortex") {
        const dx = z.x - this.px, dy = z.y - this.py, d = Math.hypot(dx, dy) || 1;
        if (d < z.r * 1.2) { this.px += (dx / d) * 170 * dt; this.py += (dy / d) * 170 * dt; }
        continue;
      }
      if (z.friendly) {
        const n = this.near(z.x, z.y, z.r + 40);
        for (let k = 0; k < n; k++) {
          const zz = this.zombies[this.nearBuf[k]];
          if (!zz.alive || zz.spawnT > 0) continue;
          const dx = z.x - zz.x, dy = z.y - zz.y, d = Math.hypot(dx, dy);
          if (d >= z.r + zz.def.radius) continue;
          if (z.kind === "well") { if (!zz.boss) { zz.x += (dx / (d || 1)) * z.pull * dt * 0.7; zz.y += (dy / (d || 1)) * z.pull * dt * 0.7; } continue; }
          if (z.kind === "smoke") { zz.slowT = Math.max(zz.slowT, 0.3); zz.slowMul = Math.min(zz.slowMul, 0.5); continue; }
          this.damageZombie(zz, z.dps * dt, 0, 0, { noNum: true, noSfx: true, burn: z.kind === "fire" ? 5 : 0, dot: true });
        }
      } else if (Math.hypot(this.px - z.x, this.py - z.y) < z.r + 8) {
        this.hurtPlayer(z.dps * dt, 0, 0, null, true);
        if (z.kind === "fire") this.burnPlayerT = Math.max(this.burnPlayerT, 1.8);
      }
    }
  }

  // ================================================================ obstacles

  pointInObstacle(x: number, y: number): boolean {
    for (const o of this.obstacles) if (x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) return true;
    return false;
  }
  hitObstacle(x: number, y: number, r: number): boolean {
    for (const o of this.obstacles) {
      const cx = Math.max(o.x, Math.min(x, o.x + o.w));
      const cy = Math.max(o.y, Math.min(y, o.y + o.h));
      if (Math.hypot(x - cx, y - cy) < r) return true;
    }
    return false;
  }
  pushOutOfObstacles(x: number, y: number, r: number): { x: number; y: number } {
    let px = x, py = y;
    for (const o of this.obstacles) {
      const cx = Math.max(o.x, Math.min(px, o.x + o.w));
      const cy = Math.max(o.y, Math.min(py, o.y + o.h));
      const dx = px - cx, dy = py - cy;
      const d = Math.hypot(dx, dy);
      if (d < r) {
        if (d > 0.001) { px = cx + (dx / d) * r; py = cy + (dy / d) * r; }
        else {
          const left = px - o.x, right = o.x + o.w - px, top = py - o.y, bottom = o.y + o.h - py;
          const mn = Math.min(left, right, top, bottom);
          if (mn === left) px = o.x - r; else if (mn === right) px = o.x + o.w + r; else if (mn === top) py = o.y - r; else py = o.y + o.h + r;
        }
      }
    }
    return { x: px, y: py };
  }
  private collideObstaclesPlayer(): void {
    const p = this.pushOutOfObstacles(this.px, this.py, 18);
    this.px = p.x; this.py = p.y;
  }
  collideObstaclesZombie(z: Zombie): void {
    const p = this.pushOutOfObstacles(z.x, z.y, z.def.radius * z.def.scale * 0.7);
    z.x = p.x; z.y = p.y;
  }

  // ================================================================ damage / death

  private lastHitSfx = 0;

  damageZombie(z: Zombie, dmg: number, kbx: number, kby: number,
    o: { crit?: boolean; slow?: number; burn?: number; stun?: number; noNum?: boolean; noSfx?: boolean; dot?: boolean } = {}): void {
    if (!z.alive) return;
    if (z.boss && z.phaseT > 0) return; // invulnerable during phase change
    if (z.shieldUp && z.boss) {
      this.spawnParticle(z.x, z.y - 20, "#7de3ff", 2, 80, 0.2);
      if (!o.dot && this.time - this.lastHitSfx > 0.08) { this.audio.sfx("shield_hit"); this.lastHitSfx = this.time; }
      return;
    }
    let final = dmg * bossCircuitDamage(this, z, kbx, kby);
    if (this.char.passive === "marksman" && Math.hypot(z.x - this.px, z.y - this.py) > 350) final *= 1.25;
    // riot shield: frontal hits are mostly absorbed
    if (z.kind === "riot" && (kbx !== 0 || kby !== 0)) {
      const from = Math.atan2(-kby, -kbx);
      const facing = Math.atan2(this.py - z.y, this.px - z.x);
      if (Math.abs(angDiff(from, facing)) < 1.0) { final *= 0.22; this.spawnParticle(z.x + Math.cos(facing) * 18, z.y - 8, "#cfd8e0", 2, 120, 0.2); if (!o.noSfx && this.time - this.lastHitSfx > 0.06) { this.audio.sfx("shield_hit"); this.lastHitSfx = this.time; } }
    }
    if (z.boss && this.perks.has("hunter")) final *= 1.15;
    if (z.boss && z.atkStage === 2 && (z.atk === "charge" || z.atk === "shield")) final *= 1.5;
    if (z.shieldHp > 0) {
      const ab = Math.min(z.shieldHp, final);
      z.shieldHp -= ab; final -= ab;
      this.spawnParticle(z.x, z.y - 18, "#7de3ff", 2, 80, 0.2);
      if (final <= 0) { z.flash = 0.5; return; }
    }
    z.hp -= final;
    z.flash = 1;
    if (o.crit) this.track("crit", 1);
    if (!o.noNum && this.settings.dmgNumbers && !o.dot && this.quality !== "low") this.addText(z.x + (Math.random() - 0.5) * 14, z.y - z.def.radius * 2 - 6, String(Math.round(final)), o.crit ? "#ffd24d" : "#e8eef4", o.crit ? 17 : 11);
    else if (o.crit && !o.noNum) this.addText(z.x, z.y - z.def.radius * 2 - 20, "بحرانی!", "#ffd24d");
    const resist = z.def.resist;
    z.kbx += kbx * resist; z.kby += kby * resist;
    if (o.slow && o.slow > 0 && !z.boss) { z.slowT = Math.max(z.slowT, 1.6); z.slowMul = Math.min(z.slowMul, 1 - o.slow); }
    if (o.burn && o.burn > 0) { z.burnT = Math.max(z.burnT, 2.2); z.burnDps = Math.max(z.burnDps, o.burn); }
    if (o.stun && !z.boss) z.stunT = Math.max(z.stunT, o.stun);
    if (!o.noSfx && !o.dot && this.time - this.lastHitSfx > 0.05) { this.audio.sfx("zombie_hit"); this.lastHitSfx = this.time; }
    if (z.hp > 0 && !z.boss) {
      const thr = (this.perks.has("executor") ? 0.15 : 0) + (this.talentLevel("k_exec") > 0 ? 0.12 : 0);
      if (thr > 0 && z.hp < z.maxHp * thr) z.hp = 0;
    }
    if (z.hp <= 0) this.killZombie(z);
  }

  killZombie(z: Zombie): void {
    if (!z.alive) return;
    // resurgence mutator: rise once more
    if (!this.circuitPurging && this.mutator === "resurge" && !z.revived && !z.boss && z.kind !== "mini") {
      z.revived = true; z.hp = z.maxHp * 0.35; z.stunT = 1.2; z.flash = 1; z.spawnT = 0;
      for (let i = 0; i < 8; i++) this.spawnParticle(z.x, z.y, "#b46bff", 3, 140, 0.5);
      this.addText(z.x, z.y - 30, "برخاست!", "#b46bff");
      return;
    }
    z.alive = false;
    if (z === this.bossRef) { this.bossAlive = false; this.bossRef = null; }
    this.kills++;
    if (!this.campaignReplay) { this.totalKills++; this.track("kills", 1); }
    // combo
    this.combo++; this.comboT = 2.6; if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    const cm = 1 + Math.min(1, Math.floor(this.combo / 5) * 0.1);
    this.score += Math.round(z.def.score * (z.elite ? 3 : 1) * cm);
    if (!this.circuitPurging && !this.campaignReplay && (this.combo === 10 || this.combo === 25 || this.combo === 50 || this.combo === 100)) {
      const bonus = this.combo * 4;
      this.wallet.coins += bonus; this.runCoins += bonus;
      this.addText(this.px, this.py - 70, `کمبو ${this.combo}! +${bonus}`, "#ffd24d", 20);
    }
    if (!this.circuitPurging && !this.campaignReplay) this.grantXp(Math.round((z.def.score / 8 + 1) * (z.elite ? 3 : 1) * this.xpMul()));
    if (!this.circuitPurging && this.perks.has("vampire")) { this.killStreakHeal++; if (this.killStreakHeal >= 4) { this.killStreakHeal = 0; this.healPlayer(1); } }
    if (this.perks.has("adrenaline")) { this.adrenT = 1.5; this.adrenStacks = Math.min(5, this.adrenStacks + 1); }
    if (z.elite) { this.runElites++; this.track("elite", 1); }
    const c = z.def.colors;
    const gibN = (z.boss ? 46 : z.elite ? 22 : 12) * (this.quality === "low" ? 0.5 : 1);
    for (let i = 0; i < gibN; i++) {
      this.spawnParticle(z.x, z.y, i % 3 === 0 ? c.cloth : i % 2 === 0 ? c.skin : c.skinDark, 3 + Math.random() * 4, 160 + Math.random() * 160, 0.6 + Math.random() * 0.4, 320);
    }
    if (this.decal) splat(this.decal, z.x, z.y, z.kind === "spitter" || z.kind === "bloater" ? "#7ba83a" : z.kind === "ghost" ? "#8ab8b0" : "#7a1e24", z.boss ? 30 : 11 * z.def.scale, z.boss ? 14 : 4);
    // death behaviours
    if (!this.circuitPurging && z.kind === "bloater") {
      this.addZone(z.x, z.y, 96, 18 + this.wave * 0.4, 5, false, "#b6ff4d", "poison");
      for (let i = 0; i < 3; i++) En.spawnMinion(this, "crawler", z.x + (this.combatRandom() - 0.5) * 50, z.y + (this.combatRandom() - 0.5) * 50);
      this.audio.sfx("explode");
    } else if (!this.circuitPurging && z.kind === "splitter") {
      for (let i = 0; i < 2; i++) En.spawnMinion(this, "mini", z.x + (i ? 16 : -16), z.y);
    }
    if (!this.circuitPurging && (this.mutator === "volatile" || z.affix === "volatile") && !z.boss) {
      for (let i = 0; i < 12; i++) this.spawnParticle(z.x, z.y, "#ff7a3d", 4, 200, 0.5, 80);
      if (Math.hypot(this.px - z.x, this.py - z.y) < 90) this.hurtPlayer(14, this.px - z.x, this.py - z.y, null);
      for (const o of this.zombies) if (o.alive && o !== z && Math.hypot(o.x - z.x, o.y - z.y) < 90) { o.hp -= 30; o.flash = 1; if (o.hp <= 0) this.killZombie(o); }
      this.audio.sfx("explode");
    }
    if (!this.circuitPurging && z.affix === "toxic") this.addZone(z.x, z.y, 70, 18, 4, false, "#b6ff4d", "poison");
    if (z.boss) {
      this.dropBossLoot(z);
      this.runBosses++;
      if (!this.campaignReplay) { this.bossesKilled++; this.track("boss", 1); }
      this.shake(12);
      this.vibrate(250);
      this.audio.startMusic(1,this.campaignSector);
      this.addText(z.x, z.y - 60, "باس شکست خورد!", z.boss.colors.glow, 24);
      for (const o of this.zombies) if (this.wave !== CAMPAIGN_WAVES || !this.campaignSector) if (o.alive && o !== z) { o.alive = false; for (let i = 0; i < 5; i++) this.spawnParticle(o.x, o.y, o.def.colors.skin, 3, 140, 0.4); }
      for (const b of this.ebullets) b.alive = false;
      for (const t of this.teles) t.alive = false;
      for (const m of this.mines) if (!m.friendly) m.alive = false;
    } else if (!this.circuitPurging) this.dropLoot(z);
    this.audio.sfx("zombie_die");
  }

  private healPlayer(amount: number): void {
    this.hp = Math.min(this.maxHp, this.hp + amount * (this.campaignPath === "shelter" ? 1.22 : 1));
  }

  private dropLoot(z: Zombie): void {
    const lucky = this.luckMul();
    const [cmin, cmax] = z.def.coins;
    const coins = Math.round((cmin + ((this.combatRandom() * (cmax - cmin + 1)) | 0)) * this.coinMul()) * (z.elite ? 3 : 1);
    for (const value of compactCoinStacks(coins, this.campaignSector ? 6 : 14)) this.dropPickup(z.x, z.y, "coin", value);
    if (this.combatRandom() < Math.min(0.9, z.def.gemChance * lucky)) this.dropPickup(z.x, z.y, "gem", z.elite ? 2 : 1);
    if (this.combatRandom() < 0.022 * lucky * (this.perks.has("scavenger") ? 2 : 1)) this.dropPickup(z.x, z.y, "medkit", 18);
    if (this.combatRandom() < 0.13) this.dropPickup(z.x, z.y, "xp", z.elite ? 3 : 1 + ((this.combatRandom() * 2) | 0));
    if (z.elite) {
      if (this.combatRandom() < 0.7) this.dropPickup(z.x, z.y, "gem", 1);
      if (this.combatRandom() < 0.18) this.dropPickup(z.x, z.y, "crate", 0);
      if (this.combatRandom() < purgeDropChance(!!this.campaignSector,this.wave,this.circuitPurgeSpent)) this.dropPickup(z.x, z.y, "nuke", 0);
      if (this.combatRandom() < 0.1) this.dropPickup(z.x, z.y, "doubler", 0);
    }
    if (z.kind === "tank" && this.combatRandom() < 0.25) this.dropPickup(z.x, z.y, "vacuum", 0);
    if (z.kind === "medic" && this.combatRandom() < 0.2) this.dropPickup(z.x, z.y, "medkit", 18);
  }

  private dropBossLoot(z: Zombie): void {
    const b = z.boss!;
    const tier = this.wave / 5;
    this.dropPickup(z.x, z.y, "crate", 0);
    if (!this.campaignSector || (this.wave >= 10 && !this.circuitPurgeSpent)) this.dropPickup(z.x + 24, z.y, "nuke", 0);
    this.dropPickup(z.x - 24, z.y, "medkit", 18);
    const gems = b.gems + Math.floor(tier / 3);
    for (let i = 0; i < gems; i++) this.dropPickup(z.x + (this.combatRandom() - 0.5) * 70, z.y + (this.combatRandom() - 0.5) * 70, "gem", 1);
    const coins = Math.round(b.coins * (1 + tier * 0.25) * this.coinMul());
    for (const value of compactCoinStacks(coins, this.campaignSector ? 10 : 24)) this.dropPickup(z.x, z.y, "coin", value);
    // meta bonus: guaranteed talent XP burst
    for (let i = 0; i < 4; i++) this.dropPickup(z.x, z.y, "xp", 8);
  }

  grantXp(amount: number): void {
    this.xp += amount;
    let need = xpNeed(this.level);
    while (this.xp >= need) {
      this.xp -= need;
      this.level++;
      this.talentPoints++;
      this.wallet.coins += 60 + this.level * 8;
      if (this.level % 5 === 0) { this.wallet.gems += 2; this.addText(this.px, this.py - 66, "+۲ جم!", "#c084ff"); }
      need = xpNeed(this.level);
      this.addText(this.px, this.py - 46, `سطح ${this.level}! +۱ تلنت`, "#7de3ff");
      this.audio.sfx("levelup");
      for (let i = 0; i < 18; i++) this.spawnParticle(this.px, this.py - 16, "#7de3ff", 3, 200, 0.7, 120);
      this.save();
    }
  }

  // ================================================================ pickups

  dropPickup(x: number, y: number, kind: PickupKind, value: number): void {
    const p = obtain(this.pickups);
    if (!p) return;
    p.x = x + (this.combatRandom() - 0.5) * 30; p.y = y + (this.combatRandom() - 0.5) * 30;
    p.kind = kind; p.value = value; p.phase = Math.random() * 6.28;
  }

  private updatePickups(dt: number): void {
    const mr = this.magnetR();
    for (const p of this.pickups) {
      if (!p.alive) continue;
      p.phase += dt * 3;
      const dx = this.px - p.x, dy = this.py - p.y;
      const dist = Math.hypot(dx, dy);
      const special = p.kind === "nuke" || p.kind === "vacuum" || p.kind === "doubler" || p.kind === "crate";
      if ((dist < mr && !special) || (this.vacuumT > 0 && !special)) {
        const pull = this.vacuumT > 0 ? 1500 : 420 * (1 - dist / mr) + 120;
        p.x += (dx / (dist || 1)) * pull * dt; p.y += (dy / (dist || 1)) * pull * dt;
      }
      if (dist < 28) { p.alive = false; this.collectPickup(p); }
    }
  }

  private collectPickup(p: Pickup): void {
    if (this.campaignReplay && ["coin", "gem", "xp"].includes(p.kind)) return;
    switch (p.kind) {
      case "coin": {
        this.wallet.coins += p.value; this.runCoins += p.value; this.score += 2;
        this.track("coins", p.value);
        this.audio.sfx("coin");
        if (this.quality !== "low") this.addText(p.x, p.y, "+" + p.value, "#ffd24d", 12);
        break;
      }
      case "gem": this.wallet.gems += p.value; this.audio.sfx("gem"); this.addText(p.x, p.y, `+${p.value} جم`, "#c084ff"); break;
      case "medkit": {
        const v = Math.round(p.value * this.medkitPower() * (this.maxHp / 110) * 0.8 + 8);
        this.healPlayer(v); this.audio.sfx("heal"); this.addText(p.x, p.y, `+${v}`, "#6ee7a0"); break;
      }
      case "xp": this.grantXp(Math.round(p.value * this.xpMul())); this.audio.sfx("xp"); break;
      case "nuke": {
        if (this.campaignSector && this.circuitPurgeSpent) break;
        this.circuitPurgeSpent = !!this.campaignSector;
        this.audio.sfx("nuke"); this.nukeFlash = 1; this.shake(13);
        this.circuitPurging = !!this.campaignSector;
        try { for (const z of this.zombies) if (z.alive && !z.boss) this.killZombie(z); }
        finally { this.circuitPurging = false; }
        for (const b of this.ebullets) b.alive = false;
        this.addText(this.px, this.py - 40, this.campaignSector ? "ضربهٔ مداری!" : "پاک‌سازی کامل!", "#ff2e2e", 20);
        break;
      }
      case "vacuum": this.vacuumT = 1.6; this.audio.sfx("powerup"); this.addText(p.x, p.y, "مکش همهٔ غنائم!", "#ffd24d"); break;
      case "doubler": this.doublerT = 25; this.audio.sfx("powerup"); this.addText(p.x, p.y, "سکه ×۲ — ۲۵ ثانیه", "#ffd24d"); break;
      case "crate": {
        this.audio.sfx("crate");
        const roll = this.combatRandom();
        if (roll < 0.36) {
          const pool = WEAPONS.filter((w) => w.id !== this.activeSlot()?.def.id);
          const def = pool[(this.combatRandom() * pool.length) | 0];
          this.secondary = this.makeSlot(def, true); this.usingSecondary = true;
          this.addText(p.x, p.y, def.faName + " موقت!", "#ffb02e", 17);
        } else if (roll < 0.52) { this.powerDmgT = 10; this.addText(p.x, p.y, "آسیب ×۱.۵ — ۱۰ ثانیه", "#ff6b6b"); }
        else if (roll < 0.66) { this.powerRateT = 10; this.addText(p.x, p.y, "سرعت شلیک ×۱.۵ — ۱۰ ثانیه", "#3ec6ff"); }
        else if (roll < 0.78) { this.powerSpeedT = 10; this.addText(p.x, p.y, "سرعت ×۱.۴ — ۱۰ ثانیه", "#6ee7a0"); }
        else if (roll < 0.9) { this.shieldT = 8; this.addText(p.x, p.y, "سپر — ۸ ثانیه", "#6ee7a0"); }
        else { this.skillCd = 0; this.addText(p.x, p.y, "مهارت ویژه شارژ شد!", "#c084ff"); }
        break;
      }
      case "p_dmg": this.powerDmgT = 10; this.audio.sfx("powerup"); break;
      case "p_rate": this.powerRateT = 10; this.audio.sfx("powerup"); break;
      case "p_shield": this.shieldT = 8; this.audio.sfx("powerup"); break;
      case "p_speed": this.powerSpeedT = 10; this.audio.sfx("powerup"); break;
      case "ammo": { const s = this.activeSlot(); if (s) s.ammo = s.magMax; break; }
    }
  }

  // ================================================================ shop (between waves)

  buyUpgrade(def: UpgradeDef): boolean {
    const lvl = this.upgrades[def.id] ?? 0;
    if (lvl >= def.max) return false;
    const cost = upgradeCost(def, lvl);
    if (this.wallet.coins < cost) { this.audio.sfx("empty"); return false; }
    this.wallet.coins -= cost;
    this.upgrades[def.id] = lvl + 1;
    if (def.id === "hp") { this.maxHp += 25; this.hp = Math.min(this.maxHp, this.hp + 25); }
    if (def.id === "ammo") this.refreshMags();
    this.audio.sfx("upgrade");
    this.save();
    return true;
  }

  healCost(): number { return 70 + this.wave * 10 + this.healsThisWave * 90; }
  buyHeal(): boolean {
    if (this.hp >= this.maxHp || this.healsThisWave >= 2) { this.audio.sfx("empty"); return false; }
    if (!this.pay({ coins: this.healCost() })) return false;
    this.healsThisWave++;
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.3);
    this.audio.sfx("heal");
    if (this.campaignSector) this.save();
    return true;
  }

  crateCost(): number { return 140 + 90 * this.cratesBought; }

  buyMysteryCrate(): void {
    const cost = this.crateCost();
    if (this.wallet.coins < cost) { this.audio.sfx("empty"); return; }
    this.wallet.coins -= cost;
    this.cratesBought++;
    const rnd = this.shopRandom(0xc83d,this.cratesBought);
    const roll = rnd();
    if (roll < 0.35) {
      const coins = Math.round(cost * (0.5 + rnd() * 1.1));
      this.wallet.coins += coins; this.reveal = { title: `+${coins} سکه`, sub: "صندوق شانسی", color: "#ffd24d", icon: "🪙", t: 2 };
    } else if (roll < 0.55) {
      const gems = 1 + ((rnd() * 3) | 0);
      this.wallet.gems += gems; this.reveal = { title: `+${gems} جم`, sub: "صندوق شانسی", color: "#c084ff", icon: "💎", t: 2 };
    } else if (roll < 0.78) {
      const pool = WEAPONS.filter((w) => w.id !== this.activeSlot()?.def.id);
      const def = pool[(rnd() * pool.length) | 0];
      this.secondary = this.makeSlot(def, true); this.usingSecondary = true;
      this.reveal = { title: def.faName, sub: "سلاح موقت (تا تمام شدن خشاب)", color: RARITY_META[def.rarity].color, icon: "🔫", t: 2 };
    } else if (roll < 0.9) {
      this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.35); this.shieldT = Math.max(this.shieldT, 5);
      this.reveal = { title: "التیام + سپر", sub: "صندوق شانسی", color: "#6ee7a0", icon: "💚", t: 2 };
    } else {
      this.powerDmgT = 20; this.reveal = { title: "آسیب ×۱.۵ — ۲۰ ثانیه", sub: "صندوق شانسی", color: "#ff6b6b", icon: "💥", t: 2 };
    }
    this.audio.sfx("crate");
    if (this.campaignSector) this.save();
  }

  // ================================================================ damage to player

  hurtPlayer(dmg: number, nx: number, ny: number, src: Zombie | null, dot = false, raw = false): void {
    if (this.state !== "playing") return;
    if (this.lastStandT > 0) return;
    if (!dot) {
      if (this.iframes > 0) return;
      if (this.shieldT > 0) { this.audio.sfx("ui"); this.iframes = 0.4; return; }
    } else if (this.shieldT > 0 || this.lastStandT > 0) return;
    const scaled = raw ? dmg : dmg * this.scale.dmgMul * this.diff.dmg;
    let final = scaled * (1 - this.armor()) * (this.campaignSector && this.campaignRole === "guard" ? 0.92 : 1);
    if (dot && this.campaignSector) {
      final = Math.min(final,this.hazardBudget);
      this.hazardBudget = Math.max(0,this.hazardBudget-final);
      if (final <= 0) return;
    }
    this.hp -= final;
    if (this.hp > 0 && isLowHealth(this.hp, this.maxHp) && !isLowHealth(this.hp + final, this.maxHp)) this.audio.sfx("low_hp");
    if (this.hp <= 0) this.deathCause = src?.boss?.faName ?? (src ? "ضربهٔ دشمن نزدیک" : dot ? "منطقهٔ خطر" : "پرتابه یا حملهٔ دوربرد");

    this.sinceHurt = 0;
    this.dmgTakenThisWave += final;
    if (!dot) {
      this.iframes = 0.55 + this.iframeBonus();
      this.hurt = 1;
      const d = Math.hypot(nx, ny) || 1;
      this.pvx += (nx / d) * 240; this.pvy += (ny / d) * 240;
      this.dashT = Math.max(this.dashT, 0.1);
      this.shake(7);
      this.vibrate(40);
      this.audio.sfx("player_hurt");
      if (src && this.perks.has("thorns")) { src.hp -= 18; src.flash = 1; if (src.hp <= 0) this.killZombie(src); }
      if (src?.affix === "vampiric") src.hp = Math.min(src.maxHp, src.hp + final * 2);
    }
    if (this.hp <= 0) this.onPlayerDown();
  }

  private onPlayerDown(): void {
    if (this.revives.length > 0) {
      const frac = this.revives.shift()!;
      this.hp = Math.max(1, this.maxHp * frac);
      this.iframes = 2.5; this.shieldT = Math.max(this.shieldT, 2.5);
      this.addText(this.px, this.py - 50, "زنده شدی!", "#ffd24d", 24);
      this.audio.sfx("levelup");
      this.shake(12);
      for (const z of this.zombies) {
        if (!z.alive) continue;
        const dx = z.x - this.px, dy = z.y - this.py, d = Math.hypot(dx, dy);
        if (d < 320) { z.kbx += dx / (d || 1) * 700; z.kby += dy / (d || 1) * 700; z.stunT = Math.max(z.stunT, 1); }
      }
      for (const b of this.ebullets) b.alive = false;
      for (let i = 0; i < 30; i++) this.spawnParticle(this.px, this.py - 16, "#ffd24d", 4, 260, 0.8, 100);
      return;
    }
    this.hp = 0;
    this.gameOver();
  }

  private gameOver(): void {
    if (this.circuitPractice) { this.finishCircuitPractice("تمرین تمام شد؛ برای تکرار همین‌جا شروع کن."); return; }
    if (this.campaignSector) {
      const id = this.campaignSector, sector = this.campaign.sectors[id];
      const latest = sector?.resume;
      const fallback = sector?.milestone;
      this.loadProfile(); // discard uncommitted in-wave resources
      this.campaignSector = id; this.campaign.last = id;
      const slot = this.campaign.sectors[id];
      if (slot && fallback && latest) {
        slot.resume = {...latest, wave: fallback.wave, phase: "playing", hp: Math.max(fallback.hp, latest.maxHp * 0.55),
          x: fallback.x, y: fallback.y};
        slot.resume.hp = Math.min(slot.resume.hp, slot.resume.maxHp);
      }
      this.go("gameover"); this.input.setMenuMode(true); this.save();
      this.audio.sfx("lose"); this.audio.startMusic(0); this.vibrate(300);
      return;
    }
    this.go("gameover");
    this.input.setMenuMode(true);
    if (this.score > this.highScore) this.highScore = this.score;
    if (this.wave > this.bestWave) this.bestWave = this.wave;
    if (this.checkpoint && this.checkpoint.retries <= 0) this.checkpoint = null;
    this.grantXpMeta(Math.round(this.wave * 6 + this.kills * 0.4));
    this.save();
    this.audio.sfx("lose");
    this.audio.startMusic(0);
    this.vibrate(300);
    for (let i = 0; i < 30; i++) this.spawnParticle(this.px, this.py, i % 2 === 0 ? this.charColors.suit : this.charColors.accent, 4, 240, 0.8, 300);
  }

  // ================================================================ fx helpers

  spawnParticle(x: number, y: number, color: string, size: number, speed: number, life: number, grav = 0): void {
    if (this.quality === "low" && this.fxRandom() < 0.45) return;
    const p = obtain(this.particles);
    if (!p) return;
    p.x = x; p.y = y;
    const a = this.fxRandom() * Math.PI * 2;
    p.vx = Math.cos(a) * speed * (0.3 + this.fxRandom() * 0.7);
    p.vy = Math.sin(a) * speed * (0.3 + this.fxRandom() * 0.7) - speed * 0.25;
    p.life = p.maxLife = life; p.size = size; p.color = color; p.grav = grav; p.shape = 0; p.rot = 0;
  }

  spawnParticleV(x: number, y: number, vx: number, vy: number, color: string, size: number, life: number): void {
    const p = obtain(this.particles);
    if (!p) return;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.maxLife = life; p.size = size; p.color = color; p.grav = 0; p.shape = 0; p.rot = 0;
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) { p.alive = false; continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.shape === 1) { p.rot += dt * 14; p.vx *= 0.98; }
      if (p.shape === 2) { p.size += dt * 14; p.vx *= 0.96; p.vy *= 0.96; }
    }
  }

  private updateBeams(dt: number): void {
    for (const b of this.beams) { if (!b.alive) continue; b.life -= dt; if (b.life <= 0) b.alive = false; }
  }

  addText(x: number, y: number, txt: string, color: string, size = 15): void {
    const t = obtain(this.texts);
    if (!t) return;
    t.x = x; t.y = y - 20; t.txt = txt; t.color = color; t.life = 1.1; t.size = size;
  }

  private updateTexts(dt: number): void {
    for (const t of this.texts) {
      if (!t.alive) continue;
      t.life -= dt; t.y -= 34 * dt;
      if (t.life <= 0) t.alive = false;
    }
  }

  shake(mag: number): void {
    const m = mag * this.settings.shake;
    if (m <= 0.2) return;
    this.shakeMag = Math.max(this.shakeMag * (this.shakeT > 0 ? 1 : 0), m);
    this.shakeT = 0.22;
  }

  private updateCamera(dt: number): void {
    const W = typeof window !== "undefined" ? window.innerWidth : 1000;
    const H = typeof window !== "undefined" ? window.innerHeight : 600;
    this.zoom = Math.max(0.55, Math.min(1.15, Math.min(W / 1000, H / 560)));
    this.viewW = W / this.zoom; this.viewH = H / this.zoom;
    const tx = this.px - this.viewW / 2, ty = this.py - this.viewH / 2;
    const k = 1 - Math.pow(0.0001, dt);
    this.camX += (tx - this.camX) * k; this.camY += (ty - this.camY) * k;
    this.camX = this.viewW >= this.aw ? (this.aw - this.viewW) / 2 : Math.max(0, Math.min(this.aw - this.viewW, this.camX));
    this.camY = this.viewH >= this.ah ? (this.ah - this.viewH) / 2 : Math.max(0, Math.min(this.ah - this.viewH, this.camY));
  }

  // ================================================================ UI plumbing

  handleTap(x: number, y: number): boolean {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h && (!b.clip || (y >= b.clip.y0 && y <= b.clip.y1))) {
        b.onTap();
        return true;
      }
    }
    return false;
  }

  uiHitTest(x: number, y: number): boolean {
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h && (!b.clip || (y >= b.clip.y0 && y <= b.clip.y1))) return true;
    }
    return false;
  }

  scrollBy(dy: number): void {
    this.scrollY = Math.max(0, Math.min(this.scrollMax, this.scrollY + dy));
  }

  arenaSize(): { w: number; h: number } { return { w: this.aw, h: this.ah }; }
}

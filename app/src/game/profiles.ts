/**
 * profiles.ts — local multi-user support. Each profile is an independent save
 * (wallet, unlocks, talents, level/XP, records) stored under its own key.
 * Switching users never mixes progress. All access is defensive: a blocked or
 * corrupt storage degrades to an empty default instead of throwing.
 */

import { storage } from "./storage";

export interface ProfileInfo {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface ProfileSave {
  coins: number;
  gems: number;
  unlocked: string[];
  selectedChar: string;
  selectedWeapon: string;
  highScore: number;
  totalKills: number;
  bestWave: number;
  level: number;
  xp: number;
  talentPoints: number;
  talents: Record<string, number>;
  runs: number;
}

/** Snapshot taken before the wave following a cleared boss. Local, profile-scoped. */
export interface RunCheckpoint {
  version: 1;
  wave: number;
  seed: number;
  charId: string;
  weaponId: string;
  secondaryId: string | null;
  secondaryAmmo: number;
  secondarySelected: boolean;
  hp: number;
  maxHp: number;
  score: number;
  kills: number;
  upgrades: Record<string, number>;
  perks: string[];
}

const CHECKPOINT_PREFIX = "blockz2.checkpoint.";
const PROFILES_KEY = "blockz2.profiles";
const CURRENT_KEY = "blockz2.currentProfile";

const PROFILE_COLORS = ["#35e0b0", "#3ec6ff", "#b46bff", "#ffb02e", "#ff6b6b", "#6ee7a0", "#ff2e88", "#c084ff"];

export function defaultSave(): ProfileSave {
  return {
    coins: 0, gems: 0, unlocked: ["pistol"], selectedChar: "ranger", selectedWeapon: "pistol",
    highScore: 0, totalKills: 0, bestWave: 0,
    level: 1, xp: 0, talentPoints: 0, talents: {}, runs: 0,
  };
}

export class Profiles {
  list: ProfileInfo[] = [];
  currentId: string | null = null;

  constructor() {
    this.load();
  }

  private load(): void {
    this.list = storage.get<ProfileInfo[]>(PROFILES_KEY, []);
    this.currentId = storage.get<string | null>(CURRENT_KEY, null);
    if (this.currentId && !this.list.some((p) => p.id === this.currentId)) this.currentId = null;
  }

  private persist(): void {
    storage.set(PROFILES_KEY, this.list);
    storage.set(CURRENT_KEY, this.currentId);
  }

  get current(): ProfileInfo | null {
    return this.list.find((p) => p.id === this.currentId) ?? null;
  }

  create(name: string): ProfileInfo {
    const id = "p" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    const color = PROFILE_COLORS[this.list.length % PROFILE_COLORS.length];
    const info: ProfileInfo = { id, name: name.trim() || "قهرمان", color, createdAt: Date.now() };
    this.list.push(info);
    this.currentId = id;
    this.persist();
    this.writeSave(id, defaultSave());
    return info;
  }

  remove(id: string): void {
    this.list = this.list.filter((p) => p.id !== id);
    storage.remove("blockz2.save." + id);
    storage.remove(CHECKPOINT_PREFIX + id);
    if (this.currentId === id) this.currentId = this.list[0]?.id ?? null;
    this.persist();
  }

  switchTo(id: string): void {
    if (this.list.some((p) => p.id === id)) {
      this.currentId = id;
      this.persist();
    }
  }

  rename(id: string, name: string): void {
    const p = this.list.find((x) => x.id === id);
    if (p && name.trim()) {
      p.name = name.trim();
      this.persist();
    }
  }

  readSave(id: string): ProfileSave {
    return { ...defaultSave(), ...storage.get<Partial<ProfileSave>>("blockz2.save." + id, {}) };
  }

  writeSave(id: string, save: ProfileSave): void {
    storage.set("blockz2.save." + id, save);
  }
  readCheckpoint(id: string): RunCheckpoint | null {
    const d = storage.get<RunCheckpoint | null>(CHECKPOINT_PREFIX + id, null);
    if (!d || d.version !== 1 || !Number.isInteger(d.wave) || d.wave < 6 || (d.wave - 1) % 5 !== 0 ||
        !Number.isInteger(d.seed) || !Number.isFinite(d.hp) || !Number.isFinite(d.maxHp) ||
        d.hp <= 0 || d.hp > d.maxHp || d.maxHp > 1000 ||
        !Number.isFinite(d.score) || !Number.isFinite(d.kills) ||
        typeof d.charId !== "string" || typeof d.weaponId !== "string" ||
        typeof d.upgrades !== "object" || !d.upgrades || !Array.isArray(d.perks)) return null;
    return d;
  }

  writeCheckpoint(id: string, value: RunCheckpoint | null): void {
    if (value) storage.set(CHECKPOINT_PREFIX + id, value);
    else storage.remove(CHECKPOINT_PREFIX + id);
  }

}

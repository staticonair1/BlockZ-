/**
 * profiles.ts — local multi-user support. Each profile is an independent save
 * (wallet, unlocks, talents, level/XP, missions, checkpoint, records) stored under its own key.
 * Settings are device-wide. All access is defensive: blocked/corrupt storage degrades
 * to defaults instead of throwing.
 */

import { intactCampaign, type CampaignSave } from "./campaign";
import { audioVolume } from "./audio";
import { storage } from "./storage";
import { LEGACY_CHARS, type MissionType } from "./data";

export interface ProfileInfo {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface MissionItem {
  type: MissionType; target: number; progress: number; claimed: boolean;
  coins: number; gems: number; xp: number; label: string;
}

export interface Checkpoint {
  wave: number; stage: number;
  charId: string; weaponId: string; secondaryId: string | null;
  upgrades: Record<string, number>; perks: string[];
  hp: number; maxHp: number; score: number; kills: number;
  difficulty: string; retries: number;
  reviveLeft: boolean; xpBoost: boolean; skillLvl: number;
  savedAt: number;
}

export interface ProfileSave {
  coins: number;
  gems: number;
  unlocked: string[];
  unlockedChars: string[];
  skinsOwned: string[];
  selectedSkin: Record<string, string>;
  weaponLevels: Record<string, number>;
  boosters: Record<string, number>;
  activeBoosters: string[];
  selectedChar: string;
  selectedWeapon: string;
  difficulty: string;
  highScore: number;
  totalKills: number;
  bestWave: number;
  bosses: number;
  level: number;
  xp: number;
  talentPoints: number;
  talents: Record<string, number>;
  runs: number;
  playTime: number;
  missions: { day: string; items: MissionItem[] };
  daily: { lastClaim: string; streak: number };
  achClaimed: string[];
  checkpoint: Checkpoint | null;
  campaign?: CampaignSave;
}

export interface Settings {
  sfx: boolean;
  music: boolean;
  sfxVolume: number; // 0..1, independent of music
  musicVolume: number; // 0..1, independent of effects
  autoAim: boolean;
  shake: number;        // 0..1
  quality: "auto" | "low" | "med" | "high";
  dmgNumbers: boolean;
  vibrate: boolean;
  leftHanded: boolean;
  hudScale: number;     // 0.8 / 1 / 1.2
  showFps: boolean;
}

export function defaultSettings(): Settings {
  const touch = typeof navigator !== "undefined" && (navigator.maxTouchPoints > 0);
  return { sfx: true, music: true, sfxVolume: 1, musicVolume: 1, autoAim: touch, shake: 1, quality: "auto", dmgNumbers: true, vibrate: true, leftHanded: false, hudScale: 1, showFps: false };
}

export function loadSettings(): Settings {
  const raw = storage.get<Partial<Settings> | null>("settings", {}) ?? {};
  return { ...defaultSettings(), ...raw, sfxVolume: audioVolume(raw.sfxVolume), musicVolume: audioVolume(raw.musicVolume) };
}
export function saveSettings(s: Settings): void {
  storage.set("settings", s);
}

const PROFILES_KEY = "blockz2.profiles";
const CURRENT_KEY = "blockz2.currentProfile";

export const PROFILE_COLORS = ["#35e0b0", "#3ec6ff", "#b46bff", "#ffb02e", "#ff6b6b", "#6ee7a0", "#ff2e88", "#c084ff"];

export function defaultSave(): ProfileSave {
  return {
    coins: 300, gems: 2, unlocked: ["pistol"], unlockedChars: ["ranger"], skinsOwned: [], selectedSkin: {},
    weaponLevels: {}, boosters: {}, activeBoosters: [],
    selectedChar: "ranger", selectedWeapon: "pistol", difficulty: "normal",
    highScore: 0, totalKills: 0, bestWave: 0, bosses: 0,
    level: 1, xp: 0, talentPoints: 0, talents: {}, runs: 0, playTime: 0,
    missions: { day: "", items: [] }, daily: { lastClaim: "", streak: 0 },
    achClaimed: [], checkpoint: null,
  };
}

export function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export class Profiles {
  list: ProfileInfo[] = [];
  currentId: string | null = null;
  saveWarning: "recovered" | "partial" | "blocked" | null = null;
  private readOnly = new Set<string>();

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

  create(name: string, color?: string): ProfileInfo {
    const id = "p" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
    const col = color ?? PROFILE_COLORS[this.list.length % PROFILE_COLORS.length];
    const info: ProfileInfo = { id, name: name.trim() || "قهرمان", color: col, createdAt: Date.now() };
    this.list.push(info);
    this.currentId = id;
    this.persist();
    this.writeSave(id, defaultSave());
    return info;
  }

  remove(id: string): void {
    this.list = this.list.filter((p) => p.id !== id);
    storage.remove("blockz2.save." + id);
    storage.remove("blockz2.backup." + id);
    this.readOnly.delete(id);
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

  recolor(id: string, color: string): void {
    const p = this.list.find((x) => x.id === id);
    if (p) { p.color = color; this.persist(); }
  }

  private safeShape(raw: unknown): raw is Partial<ProfileSave> {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    const o = raw as Partial<ProfileSave>;
    return (o.coins === undefined || Number.isFinite(o.coins)) &&
      (o.gems === undefined || Number.isFinite(o.gems)) &&
      [o.unlocked, o.unlockedChars, o.skinsOwned, o.activeBoosters, o.achClaimed]
        .every(a => a === undefined || Array.isArray(a) && a.every(x => typeof x === "string")) &&
      (o.missions === undefined || !!o.missions && typeof o.missions.day === "string" && Array.isArray(o.missions.items)) &&
      (o.daily === undefined || !!o.daily && typeof o.daily.lastClaim === "string");
  }

  readSave(id: string): ProfileSave {
    const current = storage.read<Partial<ProfileSave>>("blockz2.save." + id);
    const backup = storage.read<Partial<ProfileSave>>("blockz2.backup." + id);
    const base = defaultSave();
    this.saveWarning = null; this.readOnly.delete(id);
    let raw = current.state === "ok" && this.safeShape(current.value) ? current.value : null;
    const fallback = backup.state === "ok" && this.safeShape(backup.value) && intactCampaign(backup.value.campaign) ? backup.value : null;
    if (raw && !intactCampaign(raw.campaign)) {
      if (raw.campaign?.version === 1 && fallback?.campaign) { raw = {...raw, campaign:fallback.campaign}; this.saveWarning = "recovered"; }
      else { this.saveWarning = "partial"; this.readOnly.add(id); }
    } else if (!raw) {
      if (current.state === "blocked") { this.saveWarning = "blocked"; this.readOnly.add(id); }
      else if (fallback) { raw = fallback; this.saveWarning = "recovered"; }
      else if (current.state !== "missing") { this.saveWarning = "partial"; this.readOnly.add(id); }
    }
    if (!raw) return base;
    const merged: ProfileSave = { ...base, ...raw };
    if (!raw.unlockedChars) merged.unlockedChars = [...LEGACY_CHARS];
    else merged.unlockedChars = [...raw.unlockedChars];
    if (!merged.unlockedChars.includes(merged.selectedChar)) merged.unlockedChars.push(merged.selectedChar);
    return merged;
  }

  writeSave(id: string, save: ProfileSave): boolean {
    if (this.readOnly.has(id)) return false;
    const key = "blockz2.save." + id;
    const old = storage.read<ProfileSave>(key);
    if (old.state === "ok" && this.safeShape(old.value) && intactCampaign(old.value.campaign)) {
      const prior = JSON.stringify(old.value), next = JSON.stringify(save);
      if (prior === next) return true;
      storage.set("blockz2.backup." + id, old.value);
    }
    return storage.set(key, save);
  }
}

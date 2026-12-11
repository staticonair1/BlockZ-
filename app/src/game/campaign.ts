import { BOSSES, MAPS, PERKS, UPGRADES, WEAPONS, type BossDef, type MapDef, type PerkDef, type WaveKind } from "./data";
import type { Checkpoint } from "./profiles";

export const CAMPAIGN_WAVES = 100;
export const CAMPAIGN_INTERVAL = 10;
export const CAMPAIGN_MAPS = [
  { id: "city", name: "شهر خاموش", terrain: "city", radio: "ارتباط شهر قطع شده. گرهٔ اول را دوباره روشن کن.", boss: 3 },
  { id: "foundry", name: "ریخته‌گری قرمز", terrain: "volcano", radio: "خط کوره تنها مسیر رساندن برق به آزمایشگاه است.", boss: 5 },
  { id: "lab", name: "آزمایشگاه صفر", terrain: "lab", radio: "منشأ آلودگی همین‌جاست. شبکهٔ قرنطینه را پس بگیر.", boss: 9 },
] as const;
export type Sector = typeof CAMPAIGN_MAPS[number]["id"];
export const ROLES = [
  { id: "guard", name: "نگهبان", detail: "+۲۵ جان، ۸٪ آسیب کمتر" },
  { id: "scout", name: "پیشاهنگ", detail: "مهارت سریع‌تر، ۱۲ جان کمتر" },
  { id: "tech", name: "مهندس", detail: "خشاب بزرگ‌تر، ۸ جان کمتر" },
] as const;
export type Role = typeof ROLES[number]["id"];
export type Offer = { id: string; kind: "perk" | "weapon" | "stat" | "shield" | "heal"; label: string; desc: string; cost: number; icon: string; taken: boolean; ref: string };
export interface RunSave extends Checkpoint {
  seed: number; wave: number; role: Role; phase: "playing" | "perk" | "shop" | "circuitBrief";
  path?: CircuitPath; contract?: Contract; heat?: number; director?: number; replay?: boolean;
  x: number; y: number; usingSecondary: boolean; ammo: number; secondaryAmmo: number;
  secondaryTemp: boolean; revives: number[]; pendingShield: number; shield: number;
  dmgBoost: number; skillCd: number; dashCd: number;
  rerolls: number; heals: number; crates: number; offers: Offer[]; choices: PerkDef["id"][];
  runCoins: number; runBosses: number; runElites: number; runTime: number; bestCombo: number;
}
export interface SectorSave { best: number; resume?: RunSave; milestone?: RunSave; }
export interface CampaignSave { version: 1; last: Sector; sectors: Partial<Record<Sector, SectorSave>> }
export const newCampaign = (): CampaignSave => ({version: 1, last: "city", sectors: {}});
const knownRole = (r: Role) => ROLES.some(x => x.id === r);
export function validRun(r: RunSave | undefined): r is RunSave {
  return !!r && Number.isInteger(r.wave) && r.wave >= 1 && r.wave <= CAMPAIGN_WAVES &&
    ["seed","hp","maxHp","x","y","ammo","secondaryAmmo","score","kills","savedAt","skillCd","dashCd","rerolls"].every(k => Number.isFinite(r[k as keyof RunSave])) &&
    r.maxHp > 0 && r.hp > 0 && typeof r.charId === "string" && typeof r.weaponId === "string" &&
    ["playing", "shop", "perk", "circuitBrief"].includes(r.phase) && knownRole(r.role) &&
    [r.choices,r.perks].every(a => Array.isArray(a) && a.every(x => typeof x === "string")) &&
    Array.isArray(r.offers) && r.offers.every(o => o && ["perk","weapon","stat","shield","heal"].includes(o.kind) && typeof o.ref === "string" && Number.isFinite(o.cost) && o.cost >= 0 &&
      (o.kind === "perk" ? PERKS.some(p => p.id === o.ref) :
       o.kind === "weapon" ? WEAPONS.some(w => w.id === o.ref) :
       o.kind === "stat" ? UPGRADES.some(u => u.id === o.ref) : true)) &&
    Array.isArray(r.revives) && r.revives.every(Number.isFinite) &&
    !!r.upgrades && typeof r.upgrades === "object" && !Array.isArray(r.upgrades) &&
    Object.values(r.upgrades).every(Number.isFinite);
}

export function intactCampaign(value: CampaignSave | undefined): boolean {
  if (value === undefined) return true; // legacy profiles
  return !!value && value.version === 1 && !!value.sectors && typeof value.sectors === "object" &&
    CAMPAIGN_MAPS.some(m => m.id === value.last) &&
    Object.values(value.sectors).every(s => s && Number.isInteger(s.best) && s.best >= 0 && s.best <= CAMPAIGN_WAVES &&
    (!("resume" in s) || validRun(s.resume)) && (!("milestone" in s) || validRun(s.milestone)));
}
export function normalizeCampaign(value?: CampaignSave): CampaignSave {
  const out = newCampaign();
  if (value?.version !== 1 || !value.sectors) return out;
  for (const {id} of CAMPAIGN_MAPS) {
    const s = value.sectors[id]; if (!s) continue;
    const best = Number.isInteger(s.best) ? Math.min(CAMPAIGN_WAVES, Math.max(0, s.best)) : 0;
    out.sectors[id] = {best, resume: validRun(s.resume) ? s.resume : validRun(s.milestone) ? s.milestone : undefined,
      milestone: validRun(s.milestone) ? s.milestone : undefined};
  }
  if (isUnlocked(out, value.last)) out.last = value.last;
  return out;
}
export const sectorDef = (id: Sector) => CAMPAIGN_MAPS.find(x => x.id === id) ?? CAMPAIGN_MAPS[0];
export function isUnlocked(c: CampaignSave, id: Sector): boolean {
  const i = CAMPAIGN_MAPS.findIndex(x => x.id === id);
  return i === 0 || (i > 0 && (c.sectors[CAMPAIGN_MAPS[i - 1].id]?.best ?? 0) >= CAMPAIGN_WAVES);
}
export function campaignMap(id: Sector): MapDef {
  const s = sectorDef(id);
  const base = MAPS.find(m => m.id === s.terrain) ?? MAPS[0];
  return { ...base, faName: s.name };
}
export function plannedEvent(wave: number, sector: Sector): WaveKind | undefined {
  if (wave < 6 || wave >= 100 || wave % 5 === 0) return undefined;
  const i = CAMPAIGN_MAPS.findIndex(x => x.id === sector);
  if (wave % 10 === 7) return (["elite", "horde", "survive"] as const)[i];
  if (wave >= 41 && wave % 10 === 3) return (["survive", "elite", "horde"] as const)[i];
  return undefined;
}
export function finalBoss(id: Sector): BossDef {
  const base = BOSSES[sectorDef(id).boss];
  if (id === "city") return { ...base, id: "circuit-ghost", faName: "شبح شبکه", title: "فرماندهٔ شهر خاموش",
    attacks: [["volley", "charge", "mines"], ["shield", "sweep", "charge"], ["charge", "wall", "shield", "sweep"]], desc: "فشار جناحی، سپر و پرتو شبکه" };
  if (id === "foundry") return { ...base, id: "circuit-furnace", faName: "قلب کوره", title: "نگهبان ریخته‌گری",
    attacks: [["fireTrail", "meteor", "slam"], ["meteor", "leapslam", "fireTrail"], ["meteor", "fireTrail", "wall", "leapslam"]], desc: "زمین داغ و جهش میان مسیرهای امن" };
  return { ...base, id: "circuit-core", faName: "هستهٔ قرنطینه", title: "آخرین گره",
    attacks: [["summon", "beam", "mines"], ["vortex", "shield", "summon", "wall"], ["vortex", "wall", "sweep", "spikes", "summon"]], desc: "گرداب، قرنطینه و موج‌های احضار" };
}

export type CircuitPath = "shelter" | "grid";
export type Contract = "blackout" | "red" | "overheat" | "none";
export const DIRECTIVES: Record<Sector, { signal: string; shelter: string; grid: string; ending: Record<CircuitPath, string> }> = {
  city: { signal: "رادیو: یک خط برق مانده. درمانگاه یا خط تولید؟",
    shelter: "درمانگاه | مداوای بهتر، خروجی کم‌خطرتر", grid: "خط تولید | شلیک قوی‌تر، تهدید بیشتر",
    ending: {shelter:"جان بازمانده‌ها حفظ شد؛ تیم درمان راه خروج را باز کرد.",grid:"خط تولید برق گرفت؛ خاموشی ریخته‌گری قابل رفع است."} },
  foundry: { signal: "رادیو: انرژی را به خنک‌کن‌ها بدهیم یا دستگاه پرس؟",
    shelter: "خنک‌کن‌ها | درمان بهتر و فشار محیط کمتر", grid: "دستگاه پرس | شلیک قوی‌تر و فشار بیشتر",
    ending: {shelter:"کوره‌ها سرد شدند. گروه فنی مسیر آزمایشگاه را پاک کرد.",grid:"پرس آخرین مانع را برداشت؛ قرنطینه از راه دور فعال شد."} },
  lab: { signal: "رادیو: بازمانده‌ها را تخلیه کنیم یا شبکه را دوباره راه بیندازیم؟",
    shelter: "تخلیه | منابع درمانی و فرصت فرار بیشتر", grid: "راه‌اندازی شبکه | شلیک قوی‌تر و قرنطینهٔ شدیدتر",
    ending: {shelter:"با تخلیهٔ بازمانده‌ها موفق شدی آلودگی را جدا کنی.",grid:"شبکهٔ شهر روشن شد؛ قرنطینهٔ آزمایشگاه برقرار ماند."} },
};
export const CONTRACTS: { id: Contract; label: string; detail: string; reward: number }[] = [
  {id:"blackout", label:"خاموشی", detail:"محیط تاریک‌تر؛ هشدار خطر روشن می‌ماند · سکه +۲۵٪", reward:1.25},
  {id:"red", label:"قرنطینهٔ قرمز", detail:"راه‌بر و ایلیت بیشتر · سکه +۳۵٪", reward:1.35},
  {id:"overheat", label:"موتور داغ", detail:"آسیب +۲۲٪؛ پس از رگبار باید مکث کنی · سکه +۲۰٪", reward:1.2},
  {id:"none", label:"بدون قرارداد", detail:"ریتم استاندارد و سکهٔ معمولی", reward:1},
];

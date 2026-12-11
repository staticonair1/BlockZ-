import type { PerkDef } from "./data";

export type CombatPath = "circuit-mobility" | "circuit-control" | "circuit-precision";

export const COMBAT_PATHS = [
  { id: "circuit-mobility", faName: "تحرک | گام برق", icon: "↗", rarity: "epic",
    desc: "دَش ۲۲٪ زودتر آماده می‌شود و ۱۹٪ طولانی‌تر است. سقف جان ۱۲٪ کمتر می‌شود.", hpCost: 0.12 },
  { id: "circuit-control", faName: "کنترل | نبض مهار", icon: "◉", rarity: "epic",
    desc: "مهارت فعلی، دشمنان عادیِ نزدیک را ۳۲٪ کند می‌کند؛ ۱٫۶ ثانیه. آمادگی دوبارهٔ مهارت ۲۰٪ طولانی‌تر است." },
  { id: "circuit-precision", faName: "دقت | خط پاک", icon: "◎", rarity: "epic",
    desc: "پراکندگی تیر ۳۵٪ و سرعت شلیک ۱۴٪ کمتر. اصابت مستقیم از فاصلهٔ ۲۶۰ به بالا، ۲۸٪ آسیب بیشتر دارد." },
] as const satisfies readonly (PerkDef & { id: CombatPath })[];

const neutral = { dashCooldown: 1, dashDuration: 1, cooldown: 1, fireRate: 1, spread: 1,
  controlRadius: 0, controlSlow: 0, controlSeconds: 0 };
type Mods = typeof neutral;
const modifiers: Record<CombatPath, Mods> = {
  "circuit-mobility": { ...neutral, dashCooldown: 0.78, dashDuration: 1.1875 },
  "circuit-control": { ...neutral, cooldown: 1.2, controlRadius: 176, controlSlow: 0.32, controlSeconds: 1.6 },
  "circuit-precision": { ...neutral, fireRate: 0.86, spread: 0.65 },
};

export function combatPath(perks: ReadonlySet<string>): CombatPath | undefined {
  return COMBAT_PATHS.find(p => perks.has(p.id))?.id;
}

export function combatPathById(id: string): (typeof COMBAT_PATHS)[number] | undefined {
  return COMBAT_PATHS.find(p => p.id === id);
}

export function combatPathModifiers(perks: ReadonlySet<string>): Readonly<Mods> {
  const path = combatPath(perks);
  return path ? modifiers[path] : neutral;
}

/** One path opportunity at the first perk after each 5-wave encounter; passing is allowed.
 * Keep using the normal perks screen, and keep each selection exclusive. */
export function combatPathOffers(campaign: boolean, wave: number, perks: ReadonlySet<string>): PerkDef[] | undefined {
  if (!campaign || wave < 5 || wave % 5 !== 0 || combatPath(perks)) return undefined;
  return COMBAT_PATHS.map(p => ({ ...p }));
}

export function combatPathCanPick(id: string, offered: readonly PerkDef[], perks: ReadonlySet<string>): boolean {
  return !!combatPathById(id) && !combatPath(perks) && offered.some(p => p.id === id);
}

/** Source/impact distance, not player position at impact: moving after firing can't fake a long shot. */
export function precisionHitMultiplier(perks: ReadonlySet<string>, directDistance: number | undefined): number {
  return directDistance !== undefined && Number.isFinite(directDistance) && directDistance >= 260 &&
    combatPath(perks) === "circuit-precision" ? 1.28 : 1;
}

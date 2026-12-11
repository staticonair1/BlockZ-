/** Pure presentation parameters: no simulation writes, wall clocks or randomness. */
import type { MuzzleStyle } from "./sprites";
import type { SfxId } from "./audio";

export const LOW_HP_FRACTION = 0.25;
export function isLowHealth(hp: number, maxHp: number): boolean {
  return Number.isFinite(hp) && Number.isFinite(maxHp) && maxHp > 0 && hp / maxHp <= LOW_HP_FRACTION;
}
interface ShotFeedback { length: number; style: MuzzleStyle; signature: "spark" | "fan" | "line" | "coil" | "ring" | "disc" | "arc" | "none"; sound: SfxId }
const fallback: ShotFeedback = { length: 30, style: "star", signature: "spark", sound: "shoot_pistol" };
const shots: Record<string, ShotFeedback> = {
  pistol: { ...fallback, length: 26 },
  revolver: { length: 30, style: "long", signature: "line", sound: "shoot_revolver" },
  akimbo: { ...fallback, length: 26 },
  shotgun: { length: 38, style: "star", signature: "fan", sound: "shoot_shotgun" },
  smg: { ...fallback, sound: "shoot_smg" }, rifle: { ...fallback, length: 40, sound: "shoot_smg" },
  mini: { ...fallback, length: 38, sound: "shoot_minigun" },
  sniper: { length: 50, style: "long", signature: "line", sound: "shoot_railgun" },
  rail: { length: 42, style: "long", signature: "line", sound: "shoot_railgun" },
  plasma: { length: 34, style: "ring", signature: "coil", sound: "shoot_plasma" },
  flame: { length: 34, style: "flame", signature: "fan", sound: "shoot_flame" },
  xbow: { length: 34, style: "none", signature: "line", sound: "shoot_crossbow" },
  launcher: { length: 36, style: "ring", signature: "ring", sound: "shoot_grenade" },
  tesla: { length: 34, style: "ring", signature: "arc", sound: "shoot_tesla" },
  laser: { length: 34, style: "long", signature: "arc", sound: "shoot_laser" },
  sawl: { length: 30, style: "none", signature: "disc", sound: "shoot_saw" },
  cryo: { length: 32, style: "ring", signature: "disc", sound: "shoot_cryo" },
  toxin: { length: 32, style: "ring", signature: "coil", sound: "shoot_toxin" },
  void: { length: 32, style: "ring", signature: "coil", sound: "shoot_void" },
  mine: { length: 34, style: "none", signature: "none", sound: "shoot_grenade" },
};
export const shotFeedback = (model: string): ShotFeedback => shots[model] ?? fallback;
export function bossEntranceSound(id?: string): SfxId {
  if (id === "circuit-ghost") return "boss_grid";
  if (id === "circuit-furnace") return "boss_forge";
  if (id === "circuit-core") return "boss_lab";
  return "boss";
}
export const reducedMotion = (lowFx: boolean, shakeSetting: number): boolean => lowFx || shakeSetting <= 0;

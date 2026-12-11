/** Shared entity types (kept separate so enemies.ts / bosses.ts / render.ts avoid import cycles). */
import type { ZombieKind, ZombieDef, BossDef, BossAttack, EliteAffix, WeaponDef, BulletShape } from "./data";

export interface Zombie {
  alive: boolean;
  x: number; y: number;
  kind: ZombieKind;
  def: ZombieDef;
  boss: BossDef | null;
  elite: boolean;
  affix: EliteAffix | null;
  hp: number; maxHp: number;
  shieldHp: number;
  speed: number;
  dmgMul: number;
  hitCd: number;
  shootCd: number;
  flash: number;
  phase: number;
  spawnT: number;
  kbx: number; kby: number;
  mode: number;
  bs: number;
  angle: number;
  shieldUp: boolean;
  fuseT: number;
  // statuses
  stunT: number; slowT: number; slowMul: number; burnT: number; burnDps: number; buffT: number;
  revived: boolean; resurge: boolean;
  // generic AI
  aiState: number; aiT: number; aiA: number; tx: number; ty: number; strafe: number; alpha: number; trailT: number;
  facing: number;
  // boss
  bphase: number; atk: BossAttack | null; atkStage: number; atkT: number; atkDur: number; atkN: number;
  lastAtk: BossAttack | null; nextT: number; phaseT: number; vx: number; vy: number; hitFlag: number; auxT: number;
}

export interface Bullet {
  alive: boolean;
  x: number; y: number; vx: number; vy: number;
  dmg: number; pierce: number; aoe: number; kb: number;
  color: string; tracer: string; life: number; age: number;
  spec: "none" | "lob" | "gravity" | "mine" | "poisonlob";
  shape: BulletShape;
  bounce: number; slow: number; burn: number;
  crit: boolean; mark: boolean;
  hitIds: Int32Array; hitN: number;
  fromX: number; fromY: number;
}

export interface EBullet {
  alive: boolean;
  x: number; y: number; vx: number; vy: number;
  dmg: number; life: number;
  arc: boolean; sx: number; sy: number; tx: number; ty: number; dur: number; t: number;
  poison: boolean;
  color: string; r: number; fire: boolean; homing: number;
}

export interface Particle {
  alive: boolean;
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number; color: string; grav: number;
  shape: number; // 0 square, 1 casing(rect rot), 2 smoke circle
  rot: number;
}

export type PickupKind =
  | "coin" | "gem" | "medkit" | "crate" | "xp" | "nuke" | "vacuum" | "doubler" | "ammo" | "p_dmg" | "p_rate" | "p_shield" | "p_speed";

export interface Pickup { alive: boolean; x: number; y: number; kind: PickupKind; value: number; phase: number }

export interface FloatText { alive: boolean; x: number; y: number; txt: string; color: string; life: number; size: number }

export interface Zone {
  alive: boolean;
  x: number; y: number; r: number; dps: number; life: number; maxLife: number;
  friendly: boolean; color: string;
  kind: "fire" | "poison" | "well" | "smoke" | "shock" | "vortex";
  pull: number;
}

export interface BeamFx { alive: boolean; x1: number; y1: number; x2: number; y2: number; life: number; maxLife: number; color: string; width: number }

export type TeleFx = "warning" | "slam" | "meteor" | "spike" | "bolt" | "blast" | "lockshot" | "vortexEnd";
export interface Telegraph {
  alive: boolean;
  shape: "circle" | "line";
  x: number; y: number; r: number; x2: number; y2: number; w: number;
  t: number; dur: number; fx: TeleFx; dmg: number; color: string; ref: number; tx: number; ty: number;
}

export interface Mine { alive: boolean; x: number; y: number; t: number; arm: number; life: number; r: number; dmg: number; friendly: boolean; color: string; poison: boolean }

export interface Turret { alive: boolean; x: number; y: number; life: number; fireT: number; aim: number }

export interface WeaponSlot {
  def: WeaponDef;
  ammo: number; magMax: number;
  fireT: number; reloadT: number; reloadMax: number;
  temp: boolean;
  chargeT: number; burstLeft: number; burstT: number; alt: number; spin: number;
}

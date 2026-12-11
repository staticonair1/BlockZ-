/**
 * pacts.ts — Between-wave Risk vs. Reward tactical contracts that evolve
 * builds across subsequent waves with clear upside + counter-risk tradeoffs.
 */

import type { SeededRng } from "./rng";

export interface TacticalPact {
  id: string;
  faName: string;
  rewardFa: string;
  riskFa: string;
  color: string;
  dmgMul?: number;
  rateMul?: number;
  speedMul?: number;
  bossDmgMul?: number;
  extraPierce?: number;
  extraProj?: number;
  critBonus?: number;
  dashCdMul?: number;
  coinMul?: number;
  armorBonus?: number;
  maxHpFlat?: number;
  maxHpMul?: number;
  magMul?: number;
  healMul?: number;
  medkitDropMul?: number;
  enemyDmgMul?: number;
  enemySpeedMul?: number;
  enemyHpMul?: number;
  eliteBonus?: number;
  specialDmgMul?: number;
}

export const TACTICAL_PACTS: readonly TacticalPact[] = [
  {
    id: "blood_vault",
    faName: "پیمان خون و سکه",
    rewardFa: "+32% آسیب و +30% سکهٔ موج",
    riskFa: "-18% سقف جان و +15% آسیب دشمن",
    color: "#ff6b6b",
    dmgMul: 1.32,
    coinMul: 1.30,
    maxHpMul: 0.82,
    enemyDmgMul: 1.15,
  },
  {
    id: "glass_overdrive",
    faName: "اورکلاک ناپایدار",
    rewardFa: "+26% سرعت شلیک و +1 نفوذ تیر",
    riskFa: "+22% آسیب دریافتی و الیت بیشتر",
    color: "#ffb02e",
    rateMul: 1.26,
    extraPierce: 1,
    enemyDmgMul: 1.22,
    eliteBonus: 0.05,
  },
  {
    id: "hunter_bounty",
    faName: "قرارداد شکارچی",
    rewardFa: "-22% کول‌داون دَش و +14% کریت",
    riskFa: "+12% سرعت دشمن و هجوم بیشتر",
    color: "#3ec6ff",
    dashCdMul: 0.78,
    critBonus: 0.14,
    enemySpeedMul: 1.12,
  },
  {
    id: "scavenger_curse",
    faName: "نفرین غنیمت",
    rewardFa: "+1 پرتابهٔ اضافه و +18% سکه",
    riskFa: "افت بسته‌جان -70% و درمان -20%",
    color: "#c084ff",
    extraProj: 1,
    coinMul: 1.18,
    medkitDropMul: 0.30,
    healMul: 0.80,
  },
  {
    id: "arc_overload",
    faName: "پیمان ولتاژ",
    rewardFa: "+35% آسیب ویژه/تخریب و +15% سرعت",
    riskFa: "خشاب -20% و آسیب دشمن +12%",
    color: "#2ee6d6",
    specialDmgMul: 1.35,
    speedMul: 1.15,
    magMul: 0.80,
    enemyDmgMul: 1.12,
  },
  {
    id: "bastion_oath",
    faName: "سوگند سنگر",
    rewardFa: "+28 سقف جان، +10% زره و +35% آسیب به باس",
    riskFa: "-8% سرعت حرکت و +14% جان دشمن",
    color: "#6ee7a0",
    maxHpFlat: 28,
    armorBonus: 0.10,
    bossDmgMul: 1.35,
    speedMul: 0.92,
    enemyHpMul: 1.14,
  },
];

export function drawPactOffers(activeIds: Set<string>, wave: number, rng: SeededRng): TacticalPact[] {
  if (wave < 2) return [];
  const pool = TACTICAL_PACTS.filter(p => !activeIds.has(p.id));
  if (pool.length === 0) return [];
  const copy = [...pool];
  const out: TacticalPact[] = [];
  while (out.length < 2 && copy.length > 0) {
    const idx = rng.int(copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

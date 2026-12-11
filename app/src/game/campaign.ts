import { BOSSES, MAPS, ZOMBIES, type BossDef, type MapDef, type ZombieKind, waveComposition } from "./data";

export const CAMPAIGN_WAVES = 100;
export type CampaignEventKind = "normal" | "rush" | "flank" | "bounty" | "toxic";

type Event = {
  kind: CampaignEventKind;
  label: string;
  desc: string;
  density: number;
  tempo: number;
};

export type CampaignSector = {
  id: string;
  arena: MapDef;
  accent: string;
  caption: string;
  finalBoss: BossDef;
};

const final = (baseline: BossDef, edits: Partial<BossDef>): BossDef => ({ ...baseline, ...edits });
export const CAMPAIGN_MAPS: readonly CampaignSector[] = [
  {
    id: "city", arena: MAPS[0], accent: "#48e6d3",
    caption: "خیابان‌های خاموش، تعقیب از کوچه‌ها و هجوم از دو جبهه",
    finalBoss: final(BOSSES[1], {
      id: "city_final", faName: "سنگربان", title: "فرماندهٔ آخرین دروازه",
      hp: 1790, radius: 49, damage: 43, coins: 245, gems: 20, score: 6500,
      desc: "یورش‌های زنجیره‌ای و حلقه‌های کمین؛ پشت دیوار هم ثابت نمان",
      colors: { skin: "#b47457", skinDark: "#4b3341", cloth: "#26242f", eye: "#ffd097", glow: "#ff976b" },
    }),
  },
  {
    id: "foundry", arena: MAPS[4], accent: "#ff8c63",
    caption: "راهروهای داغ، خط آتش و موج‌های سرسام‌آور",
    finalBoss: final(BOSSES[3], {
      id: "foundry_final", faName: "کورهٔ زنده", title: "موتورِ بی‌مهار",
      hp: 1940, radius: 52, damage: 45, coins: 310, gems: 25, score: 9200,
      desc: "دالانِ پرتو دوگانه و کانون‌های مذاب؛ از لحظهٔ خنک‌شدن استفاده کن",
      colors: { skin: "#c47055", skinDark: "#5c3337", cloth: "#281f24", eye: "#fff0a1", glow: "#ff9c49" },
    }),
  },
  {
    id: "lab", arena: MAPS[3], accent: "#c99bff",
    caption: "سایه‌های جهش‌یافته، آزمایش‌های سمی و آخرین قرنطینه",
    finalBoss: final(BOSSES[4], {
      id: "lab_final", faName: "صفرِ زنده", title: "قلبِ کلونی",
      hp: 2070, radius: 53, damage: 47, coins: 420, gems: 35, score: 13000,
      desc: "پاسبانِ سپر را بزن؛ فازهای پایانی راه فرار را تکه‌تکه می‌کنند",
      colors: { skin: "#a17bd1", skinDark: "#473962", cloth: "#221c35", eye: "#f3ffd9", glow: "#d0a6ff" },
    }),
  },
];

const NORMAL: Event = { kind: "normal", label: "", desc: "", density: 1, tempo: 1 };
const BLACKOUT: Event = { kind: "flank", label: "خاموشی سراسری", desc: "کمین‌گرها از دو سمت راه حرکتت را می‌بندند.", density: 1.03, tempo: 0.92 };
const FRENZY: Event = { kind: "rush", label: "ردِ خون", desc: "گروه‌های تندرو از چند مسیر پشت سر هم می‌رسند.", density: 1.12, tempo: 0.86 };
const CARGO: Event = { kind: "bounty", label: "کاروان غنیمت", desc: "ناقل‌ها و سپردارها ستون بسته‌اند؛ پایان موج پاداش بیشتری دارد.", density: 1, tempo: 1.08 };
const HATCH: Event = { kind: "toxic", label: "شکوفایی سمی", desc: "محاصره با اسید و زامبی‌های انفجاری.", density: 0.95, tempo: 1.01 };
const FOUNDRY: Event = { kind: "rush", label: "کورهٔ سرریز", desc: "دسته‌های انفجاری پشت سپرها به میدان می‌آیند.", density: 1.11, tempo: 0.83 };
const FOG: Event = { kind: "flank", label: "مهِ شیشه‌ای", desc: "سراب‌روها و مهاجمان سریع زاویهٔ ورود را عوض می‌کنند.", density: 1.06, tempo: 0.94 };
const QUARANTINE: Event = { kind: "toxic", label: "نشت قرنطینه", desc: "مادرهای لارو فشار می‌آورند؛ از ماندن یک‌جا پرهیز کن.", density: 1.02, tempo: 0.91 };
const CULL: Event = { kind: "bounty", label: "کشتارِ جایزه‌دار", desc: "تعداد مهاجمان کمتر است، ولی زره و پاداش بیشتری دارند.", density: 0.90, tempo: 1.14 };
const NIGHT: Event = { kind: "flank", label: "شبِ شکارچیان", desc: "شکارچی‌ها با یورش زمان‌بندی‌شده مسیر فرار را قطع می‌کنند.", density: 1.06, tempo: 0.90 };
const PRE_FINAL: Event = { kind: "rush", label: "محاصرهٔ دروازه", desc: "آخرین دسته پیش از باس نهایی؛ برای نبرد بعد ذخیره کن.", density: 1.22, tempo: 0.85 };

const ROLES = {
  screecher: "warden", brood: "carrier", mirage: "ghost",
  glacier: "shielder", bloom: "exploder", hunter: "stalker",
} as const satisfies Partial<Record<ZombieKind, ZombieKind>>;

export function campaignRole(kind: ZombieKind): ZombieKind {
  return kind in ROLES ? ROLES[kind as keyof typeof ROLES] : kind;
}

export type CampaignInfected = keyof typeof ROLES;
export const CAMPAIGN_INFECTED = Object.keys(ROLES) as CampaignInfected[];

const ALL_EVENTS: readonly Event[][] = [
  [BLACKOUT, FRENZY, CARGO, HATCH, CULL, FOG, NIGHT],
  [FOUNDRY, CARGO, CULL, HATCH, FOG, NIGHT, BLACKOUT],
  [QUARANTINE, FOG, NIGHT, HATCH, CULL, FRENZY, CARGO],
];

const SIGNATURES: Record<string, readonly ZombieKind[]> = {
  [BLACKOUT.label]: ["lurker", "stalker", "ghost"],
  [FRENZY.label]: ["runner", "crawler", "hunter"],
  [CARGO.label]: ["carrier", "brood", "shielder"],
  [HATCH.label]: ["bloom", "spitter", "screecher"],
  [FOUNDRY.label]: ["bloom", "exploder", "shielder"],
  [FOG.label]: ["mirage", "ghost", "screecher"],
  [QUARANTINE.label]: ["brood", "carrier", "bloom"],
  [CULL.label]: ["tank", "glacier", "shielder"],
  [NIGHT.label]: ["hunter", "runner", "mirage"],
  [PRE_FINAL.label]: ["hunter", "glacier", "screecher"],
};

const CHAPTERS: readonly CampaignInfected[][] = [
  [], [], ["screecher"], ["brood", "screecher"], ["mirage", "brood"],
  ["glacier", "mirage"], ["bloom", "glacier"], ["bloom", "brood", "mirage"],
  ["hunter", "bloom"], ["hunter", "glacier", "screecher"],
];

const BASELINES: readonly ZombieKind[][] = [
  ["stalker", "lurker", "walker"],
  ["exploder", "shielder", "brute"],
  ["ghost", "summoner", "spitter"],
];

function mix(seed: number, sector: number, wave: number): number {
  let n = (seed | 0) ^ Math.imul(sector + 1, 0x85ebca6b) ^ Math.imul(wave, 0x9e3779b1);
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

type Plan = {
  map: MapDef;
  event: Event;
  composition: {kind: ZombieKind; weight: number}[];
  boss: BossDef | null;
  phase: number;
  threatWave: number;
};

const finiteInt = (value: number, lo: number, hi: number) =>
  Number.isFinite(value) ? Math.min(hi, Math.max(lo, Math.floor(value))) : lo;

export function campaignWave(mapIndex: number, localWave: number, seed: number): Plan {
  const index = finiteInt(mapIndex, 0, CAMPAIGN_MAPS.length - 1);
  const wave = finiteInt(localWave, 1, CAMPAIGN_WAVES);
  const sector = CAMPAIGN_MAPS[index];
  const phase = Math.floor((wave - 1) / 10);
  // Later sectors start at a meaningful challenge while preserving a local ramp.
  const threatWave = wave + index * 13;
  let event = NORMAL;
  if (wave % 5 !== 0 && wave > 1) {
    const pool = ALL_EVENTS[index];
    const n = mix(seed, index, wave);
    if (wave === 2) event = index === 0 ? FRENZY : pool[0];
    else if (wave === 99) event = PRE_FINAL;
    // 4 of every 5 waves are non-boss; give them alternating high/low pacing by chapter.
    else if (wave > 7 || n % 3 !== 0) event = pool[(n + phase + wave) % (wave < 48 ? 5 : pool.length)];
  }
  const boss = wave === CAMPAIGN_WAVES ? sector.finalBoss :
    wave % 5 === 0 ? BOSSES[(wave / 5 - 1 + index * 2) % BOSSES.length] : null;
  const signature = SIGNATURES[event.label] ?? [];
  const chapter = CHAPTERS[phase];

  // Baseline enemies keep their readable roles but don't crowd out mid/late mutations.
  const composition = waveComposition(Math.min(wave + index * 3, 43)).map(({kind, weight}) => ({
    kind,
    weight: weight * (BASELINES[index].includes(kind) ? 1.5 : 1) * (signature.includes(kind) ? 2.45 : 1),
  }));
  for (const kind of CAMPAIGN_INFECTED) {
    const def = ZOMBIES[kind];
    const appearsAt = Math.max(12, def.minWave - index * 9);
    if (wave < appearsAt) continue;
    const age = wave - appearsAt;
    const premium = chapter.includes(kind) ? 1.65 : 0.9;
    const baseline = 3.8 + Math.min(13.5, age * 0.17);
    composition.push({kind, weight: baseline * premium * (signature.includes(kind) ? 2.25 : 1)});
  }
  return { map: sector.arena, event, boss, phase, threatWave, composition };
}

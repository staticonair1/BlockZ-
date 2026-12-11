/**
 * data.ts — all game content definitions (BlockZ II · Extended).
 * characters + skills, 20 weapons, 22 zombie kinds, 10 phased bosses, 8 maps,
 * perks, talents, mutators, difficulties, missions, store items.
 */

export type Rarity = "common" | "rare" | "epic" | "legendary";

export const RARITY_META: Record<Rarity, { label: string; faLabel: string; color: string; glow: string }> = {
  common:    { label: "COMMON",    faLabel: "معمولی",  color: "#9aa4b2", glow: "rgba(154,164,178,0.35)" },
  rare:      { label: "RARE",      faLabel: "کمیاب",   color: "#3ec6ff", glow: "rgba(62,198,255,0.45)" },
  epic:      { label: "EPIC",      faLabel: "حیرت‌انگیز", color: "#b46bff", glow: "rgba(180,107,255,0.45)" },
  legendary: { label: "LEGENDARY", faLabel: "افسانه‌ای", color: "#ffb02e", glow: "rgba(255,176,46,0.5)" },
};

export interface Price { coins?: number; gems?: number }

// ================================================================ characters

export interface CharacterColors {
  skin: string; skinDark: string; suit: string; suitDark: string; accent: string; visor: string;
}

export type SkillId =
  | "overdrive" | "shockwave" | "blink" | "pulse" | "storm" | "smoke"
  | "inferno" | "turret" | "mark" | "freeze";

export interface CharacterDef {
  id: string;
  name: string;
  faName: string;
  serial: string;
  rarity: Rarity;
  hp: number;
  speed: number;
  dashCd: number;
  desc: string;
  hat: "cap" | "hood" | "helmet" | "band";
  passive: string;
  passiveFa: string;
  skill: SkillId;
  skillFa: string;
  skillDesc: string;
  skillCd: number;
  price: Price;
  colors: CharacterColors;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: "ranger", name: "BOLT", faName: "رنجِر بولت", serial: "#0417", rarity: "rare",
    hp: 110, speed: 215, dashCd: 2.4, desc: "تعادل کامل سرعت و جان.", hat: "cap",
    passive: "coin", passiveFa: "+۱۰٪ سکهٔ بیشتر",
    skill: "overdrive", skillFa: "اورردرایو", skillDesc: "۵ ثانیه سرعت شلیک ×۱.۶", skillCd: 22,
    price: {},
    colors: { skin: "#e8b98a", skinDark: "#c19063", suit: "#1f8a70", suitDark: "#14604e", accent: "#35e0b0", visor: "#0e2a24" },
  },
  {
    id: "bulwark", name: "BULWARK", faName: "تانک بولوارک", serial: "#1024", rarity: "epic",
    hp: 175, speed: 168, dashCd: 3.2, desc: "سپر زنده. خون زیاد، سرعت کم.", hat: "helmet",
    passive: "armor", passiveFa: "کاهش آسیب ورودی ۱۰٪",
    skill: "shockwave", skillFa: "موج ضربه", skillDesc: "پرتاب زامبی‌های اطراف + شوک", skillCd: 18,
    price: { coins: 800 },
    colors: { skin: "#d9a066", skinDark: "#b07c44", suit: "#b3541e", suitDark: "#7a3813", accent: "#ffb02e", visor: "#3a1c08" },
  },
  {
    id: "shade", name: "SHADE", faName: "نینجا شید", serial: "#2088", rarity: "legendary",
    hp: 80, speed: 258, dashCd: 1.7, desc: "سریع‌ترین کاراکتر. بازی خطرناک.", hat: "hood",
    passive: "crit", passiveFa: "+۱۰٪ شانس ضربهٔ بحرانی",
    skill: "blink", skillFa: "تیغ سایه", skillDesc: "۱ ثانیه نامرئی + برش دور تا دور", skillCd: 16,
    price: { gems: 25 },
    colors: { skin: "#caa27e", skinDark: "#a5815f", suit: "#5b2ea6", suitDark: "#3c1d70", accent: "#c084ff", visor: "#1c0f38" },
  },
  {
    id: "medic", name: "RIVA", faName: "مدیک ریوا", serial: "#3312", rarity: "rare",
    hp: 95, speed: 205, dashCd: 2.6, desc: "هر ۱۰ ثانیه ۲ جان بازسازی می‌کند.", hat: "band",
    passive: "regen", passiveFa: "بازسازی خودکار جان",
    skill: "pulse", skillFa: "پالس درمان", skillDesc: "۲۰٪ جان + سپر ۲ ثانیه‌ای", skillCd: 40,
    price: { coins: 1000 },
    colors: { skin: "#f0c8a0", skinDark: "#c99b72", suit: "#e8eef4", suitDark: "#b8c4d0", accent: "#ff6b6b", visor: "#22303c" },
  },
  {
    id: "storm", name: "STORM", faName: "استورم ولت", serial: "#4401", rarity: "epic",
    hp: 100, speed: 225, dashCd: 2.2, desc: "دش سریع‌تر و ضربهٔ بحرانی بیشتر.", hat: "cap",
    passive: "volt", passiveFa: "کول‌داون دش −۲۰٪",
    skill: "storm", skillFa: "طوفان برق", skillDesc: "صاعقه به ۸ زامبی نزدیک", skillCd: 20,
    price: { coins: 1800 },
    colors: { skin: "#d9b08c", skinDark: "#b28a64", suit: "#1d4e89", suitDark: "#123456", accent: "#3ec6ff", visor: "#0a1c2e" },
  },
  {
    id: "ghost", name: "WRAITH", faName: "رِیث گمشده", serial: "#5007", rarity: "legendary",
    hp: 88, speed: 240, dashCd: 1.9, desc: "قدم‌های بی‌صدا — زامبی‌ها کندتر دنبالش می‌آیند.", hat: "hood",
    passive: "evade", passiveFa: "سرعت دشمن −۶٪ در برابر او",
    skill: "smoke", skillFa: "بمب دودی", skillDesc: "۴ ثانیه زامبی‌های اطراف ۶۰٪ کند", skillCd: 24,
    price: { gems: 25 },
    colors: { skin: "#b8c4d0", skinDark: "#8a98a8", suit: "#2a3240", suitDark: "#1a212b", accent: "#35e0b0", visor: "#0e1420" },
  },
  {
    id: "pyro", name: "EMBER", faName: "آتش‌پاره امبر", serial: "#6120", rarity: "epic",
    hp: 105, speed: 212, dashCd: 2.5, desc: "گلوله‌هایش دشمن را می‌سوزاند.", hat: "helmet",
    passive: "ignite", passiveFa: "گلوله‌ها می‌سوزانند",
    skill: "inferno", skillFa: "جهنم", skillDesc: "حلقهٔ آتش با چند منطقهٔ سوزان", skillCd: 24,
    price: { coins: 2200 },
    colors: { skin: "#e0a77a", skinDark: "#b98156", suit: "#a02818", suitDark: "#6e1a0e", accent: "#ff9d2e", visor: "#2a0e08" },
  },
  {
    id: "engineer", name: "GEARS", faName: "مهندس گیرز", serial: "#7733", rarity: "epic",
    hp: 120, speed: 200, dashCd: 2.7, desc: "برج دفاعی خودکار مستقر می‌کند.", hat: "cap",
    passive: "gadget", passiveFa: "برج تا ۱۸ ثانیه دوام دارد",
    skill: "turret", skillFa: "برج خودکار", skillDesc: "یک برج تیرانداز ۱۲ ثانیه‌ای", skillCd: 26,
    price: { coins: 2000 },
    colors: { skin: "#d6b08a", skinDark: "#af8a64", suit: "#7a6a1e", suitDark: "#4f4412", accent: "#ffd24d", visor: "#2a2408" },
  },
  {
    id: "hawk", name: "HAWK", faName: "تک‌تیرانداز هاوک", serial: "#8890", rarity: "legendary",
    hp: 85, speed: 228, dashCd: 2.1, desc: "دشمن دورتر؟ آسیب بیشتر.", hat: "band",
    passive: "marksman", passiveFa: "+۲۵٪ آسیب از فاصلهٔ دور",
    skill: "mark", skillFa: "نشانهٔ شکارچی", skillDesc: "۶ شلیک بعدی بحرانی و نافذ", skillCd: 20,
    price: { coins: 3000 },
    colors: { skin: "#c8a37c", skinDark: "#a07f5a", suit: "#3d4a2a", suitDark: "#262f19", accent: "#ff4d6d", visor: "#10160a" },
  },
  {
    id: "cryo", name: "FROST", faName: "کرایو فراست", serial: "#9021", rarity: "epic",
    hp: 110, speed: 210, dashCd: 2.4, desc: "گلوله‌هایش دشمن را کند می‌کند.", hat: "hood",
    passive: "chill", passiveFa: "گلوله‌ها ۱۲٪ کندکننده",
    skill: "freeze", skillFa: "انجماد", skillDesc: "یخ‌زدن زامبی‌های اطراف ۲.۵ ثانیه", skillCd: 26,
    price: { coins: 3200 },
    colors: { skin: "#cfe4f0", skinDark: "#9fbccc", suit: "#2f7fa8", suitDark: "#1d5472", accent: "#9fe9ff", visor: "#0a2230" },
  },
];

export const LEGACY_CHARS = ["ranger", "bulwark", "shade", "medic", "storm", "ghost"];

// ---------------------------------------------------------------- skins (cosmetic)

export interface SkinDef {
  id: string; charId: string; faName: string; rarity: Rarity; price: Price;
  colors: Partial<CharacterColors>;
}

export const SKINS: SkinDef[] = [
  { id: "ranger_gold", charId: "ranger", faName: "طلایی", rarity: "epic", price: { gems: 8 }, colors: { suit: "#b8891e", suitDark: "#7c5a10", accent: "#ffe27a" } },
  { id: "ranger_crim", charId: "ranger", faName: "سرخ", rarity: "rare", price: { coins: 900 }, colors: { suit: "#a22b3a", suitDark: "#6a1823", accent: "#ff8a9a" } },
  { id: "bulwark_steel", charId: "bulwark", faName: "فولادی", rarity: "rare", price: { coins: 900 }, colors: { suit: "#6a7886", suitDark: "#444f5a", accent: "#cfe0f0" } },
  { id: "shade_ember", charId: "shade", faName: "شعله", rarity: "epic", price: { gems: 8 }, colors: { suit: "#8a2e12", suitDark: "#561a08", accent: "#ff9d2e" } },
  { id: "medic_neon", charId: "medic", faName: "نئون", rarity: "rare", price: { coins: 900 }, colors: { suit: "#1fd1a2", suitDark: "#0e8f70", accent: "#ffffff" } },
  { id: "storm_royal", charId: "storm", faName: "شاهی", rarity: "epic", price: { gems: 8 }, colors: { suit: "#4a2a9c", suitDark: "#2c1666", accent: "#ffd24d" } },
  { id: "ghost_void", charId: "ghost", faName: "خلأ", rarity: "legendary", price: { gems: 14 }, colors: { suit: "#120a22", suitDark: "#080412", accent: "#b46bff", visor: "#b46bff" } },
  { id: "pyro_toxic", charId: "pyro", faName: "سمی", rarity: "rare", price: { coins: 1100 }, colors: { suit: "#3a7a1e", suitDark: "#24500e", accent: "#b6ff4d" } },
  { id: "cryo_arctic", charId: "cryo", faName: "قطبی", rarity: "epic", price: { gems: 8 }, colors: { suit: "#d8ecf5", suitDark: "#9fbccc", accent: "#3ec6ff" } },
];

// ================================================================ weapons

export type WeaponSpecial =
  | "none" | "flame" | "chain" | "lob" | "beam" | "gravity" | "mine" | "poisonlob";
export type BulletShape = "tracer" | "orb" | "bolt" | "saw" | "blob" | "slug";
export type GunModel =
  | "pistol" | "shotgun" | "smg" | "rail" | "plasma" | "flame" | "mini" | "xbow" | "launcher"
  | "tesla" | "laser" | "revolver" | "rifle" | "sniper" | "akimbo" | "sawl" | "cryo" | "toxin" | "void" | "mine";

export interface WeaponDef {
  id: string; name: string; faName: string; rarity: Rarity;
  damage: number; fireRate: number; projectiles: number; spread: number;
  magSize: number; reloadTime: number; bulletSpeed: number;
  pierce: number; aoe: number; knockback: number; price: number;
  color: string; tracer: string; special: WeaponSpecial; desc: string;
  burst: number; burstGap: number; charge: number;
  recoil: number; shake: number; casing: boolean;
  shape: BulletShape; model: GunModel;
  slow: number; burn: number; bounce: number; range: number;
}

type WInit = Pick<WeaponDef, "id" | "name" | "faName" | "rarity" | "damage" | "fireRate" | "magSize" | "reloadTime" | "price" | "color" | "tracer" | "desc" | "model"> & Partial<WeaponDef>;

function W(o: WInit): WeaponDef {
  return {
    projectiles: 1, spread: 0.03, bulletSpeed: 720, pierce: 0, aoe: 0, knockback: 90, special: "none",
    burst: 1, burstGap: 0.07, charge: 0, recoil: 1, shake: 2, casing: false, shape: "tracer",
    slow: 0, burn: 0, bounce: 0, range: 0,
    ...o,
  };
}

export const WEAPONS: WeaponDef[] = [
  W({ id: "pistol", name: "P9 SIDEARM", faName: "پیستول P9", rarity: "common", damage: 13, fireRate: 3.6, magSize: 12, reloadTime: 0.9,
    price: 0, color: "#9aa4b2", tracer: "#e8f2ff", model: "pistol", spread: 0.045, bulletSpeed: 760, recoil: 1, casing: true,
    desc: "سلاح شروع — همیشه کنارت است." }),
  W({ id: "shotgun", name: "M4 SCATTER", faName: "شاتگان M4", rarity: "common", damage: 9, fireRate: 1.5, magSize: 6, reloadTime: 1.6,
    price: 450, color: "#c9d4e0", tracer: "#ffd9a0", model: "shotgun", projectiles: 6, spread: 0.38, bulletSpeed: 640, knockback: 220, recoil: 2.6, shake: 4, casing: true,
    desc: "۶ گلوله در یک شلیک. دشمن نزدیک؟ مشکل حل." }),
  W({ id: "revolver", name: "RV-44 MAGNUM", faName: "ریوالور مگنوم", rarity: "common", damage: 46, fireRate: 1.7, magSize: 6, reloadTime: 1.7,
    price: 600, color: "#d6b98a", tracer: "#fff1cf", model: "revolver", spread: 0.012, bulletSpeed: 980, pierce: 1, knockback: 260, recoil: 2.8, shake: 4, casing: true, shape: "slug",
    desc: "قدرت بالا، ۶ تیر، تیر اول تا آخر ارزش دارد." }),
  W({ id: "smg", name: "CROC SMG", faName: "مسلسل SMG", rarity: "rare", damage: 7, fireRate: 10, magSize: 32, reloadTime: 1.3,
    price: 900, color: "#3ec6ff", tracer: "#9fe6ff", model: "smg", spread: 0.13, bulletSpeed: 820, knockback: 60, recoil: 0.7, shake: 1.2, casing: true,
    desc: "باران سریع گلوله برای پاک‌سازی جمعیت." }),
  W({ id: "rifle", name: "AR-3 BURST", faName: "تفنگ رگباری AR", rarity: "rare", damage: 15, fireRate: 2.2, magSize: 30, reloadTime: 1.5,
    price: 1100, color: "#7fc4a0", tracer: "#d4ffe8", model: "rifle", spread: 0.03, bulletSpeed: 900, burst: 3, burstGap: 0.065, recoil: 1.2, shake: 2.2, casing: true,
    desc: "هر ماشه ۳ تیر دقیق پشت سر هم." }),
  W({ id: "akimbo", name: "TWIN-9", faName: "دوقلو TWIN", rarity: "rare", damage: 10, fireRate: 6.5, magSize: 36, reloadTime: 1.4,
    price: 1200, color: "#e8c46a", tracer: "#fff0b8", model: "akimbo", spread: 0.08, bulletSpeed: 800, recoil: 0.8, shake: 1.6, casing: true,
    desc: "دو پیستول، شلیک متناوب از چپ و راست." }),
  W({ id: "flame", name: "FLAM-7", faName: "آتش‌افکن FLAM", rarity: "rare", damage: 4.2, fireRate: 14, magSize: 60, reloadTime: 2.1,
    price: 1300, color: "#ff7a3d", tracer: "#ffb36b", model: "flame", spread: 0.55, bulletSpeed: 420, knockback: 12, special: "flame", burn: 6, recoil: 0.2, shake: 0.6, shape: "blob",
    desc: "مخروط شعله، برد کوتاه، دشمنان می‌سوزند." }),
  W({ id: "crossbow", name: "XB-9 BOLT", faName: "کمان زنبورکی XB", rarity: "rare", damage: 85, fireRate: 0.85, magSize: 4, reloadTime: 1.5,
    price: 1500, color: "#6ee7a0", tracer: "#d3ffe8", model: "xbow", spread: 0, bulletSpeed: 1150, pierce: 8, knockback: 320, recoil: 1.6, shake: 2.5, shape: "bolt",
    desc: "هر پیکان یک صف از زامبی‌ها را سوراخ می‌کند." }),
  W({ id: "cryo", name: "CRYO-5", faName: "یخ‌ساز CRYO", rarity: "rare", damage: 11, fireRate: 5, magSize: 28, reloadTime: 1.5,
    price: 1700, color: "#8fe3ff", tracer: "#e0f9ff", model: "cryo", spread: 0.07, bulletSpeed: 700, slow: 0.45, recoil: 0.8, shake: 1.2, shape: "orb",
    desc: "گلوله‌های یخی که دشمنان را کند می‌کنند." }),
  W({ id: "railgun", name: "RG-7 RAIL", faName: "ریل‌گان RG", rarity: "epic", damage: 52, fireRate: 0.95, magSize: 5, reloadTime: 1.7,
    price: 2400, color: "#b46bff", tracer: "#e3c8ff", model: "rail", spread: 0, bulletSpeed: 1500, pierce: 4, knockback: 160, charge: 0.22, recoil: 2.2, shake: 4, shape: "bolt",
    desc: "کمی شارژ → سوراخ‌کننده — یک گلوله، چند جسد." }),
  W({ id: "sniper", name: "AW-50 HAWKEYE", faName: "اسنایپر AW", rarity: "epic", damage: 160, fireRate: 0.6, magSize: 5, reloadTime: 2.0,
    price: 2800, color: "#9db4ff", tracer: "#e3ebff", model: "sniper", spread: 0, bulletSpeed: 2200, pierce: 5, knockback: 420, charge: 0.28, recoil: 3.4, shake: 6, casing: true, shape: "bolt",
    desc: "هدف‌گیری لیزری، یک شلیک مرگبار از دور." }),
  W({ id: "minigun", name: "MINI-66", faName: "مینی‌گان MINI", rarity: "epic", damage: 5, fireRate: 18, magSize: 90, reloadTime: 2.7,
    price: 3000, color: "#ffd24d", tracer: "#fff3c4", model: "mini", spread: 0.17, bulletSpeed: 880, knockback: 40, recoil: 0.5, shake: 1.4, casing: true,
    desc: "۹۰ گلوله بدون توقف — بشکه‌ها می‌چرخند." }),
  W({ id: "sawl", name: "BLADE-X", faName: "تیغ‌پرتاب BLADE", rarity: "epic", damage: 30, fireRate: 1.6, magSize: 8, reloadTime: 1.8,
    price: 3300, color: "#d8e0ea", tracer: "#ffffff", model: "sawl", spread: 0.02, bulletSpeed: 560, pierce: 6, bounce: 2, knockback: 140, recoil: 1.4, shake: 2.6, shape: "saw",
    desc: "تیغه‌ای که از دیوار برمی‌گردد و می‌برد." }),
  W({ id: "toxin", name: "VIPER-T", faName: "سمپاش VIPER", rarity: "epic", damage: 12, fireRate: 1.5, magSize: 10, reloadTime: 1.8,
    price: 3400, color: "#b6ff4d", tracer: "#eaffd0", model: "toxin", spread: 0.04, bulletSpeed: 480, aoe: 70, special: "poisonlob", recoil: 1, shake: 2, shape: "blob",
    desc: "حباب سمی که روی زمین چاله می‌سازد." }),
  W({ id: "grenade", name: "GL-12 LOB", faName: "نارنجک‌انداز GL", rarity: "epic", damage: 42, fireRate: 1.15, magSize: 5, reloadTime: 2.0,
    price: 3600, color: "#ff6b6b", tracer: "#ffc4c4", model: "launcher", spread: 0.02, bulletSpeed: 500, aoe: 96, knockback: 320, special: "lob", recoil: 2, shake: 4,
    desc: "نارنجک پرتاب می‌کند و محل فرود را آتش می‌زند." }),
  W({ id: "tesla", name: "ARC-9", faName: "تسلا ARC", rarity: "epic", damage: 34, fireRate: 1.6, magSize: 8, reloadTime: 1.7,
    price: 3800, color: "#7de3ff", tracer: "#d0f4ff", model: "tesla", spread: 0, bulletSpeed: 0, knockback: 80, special: "chain", recoil: 0.5, shake: 2,
    desc: "صاعقهٔ زنجیری بین زامبی‌ها می‌پرد." }),
  W({ id: "mine", name: "PROX-M", faName: "مین‌انداز PROX", rarity: "epic", damage: 75, fireRate: 1.0, magSize: 6, reloadTime: 1.8,
    price: 4000, color: "#ff9d2e", tracer: "#ffe0b0", model: "mine", spread: 0.02, bulletSpeed: 420, aoe: 100, special: "mine", knockback: 340, recoil: 1, shake: 2,
    desc: "مین مجاورتی؛ نزدیک شدن زامبی‌ها = انفجار." }),
  W({ id: "plasma", name: "PX NOVA", faName: "پلاسما PX", rarity: "legendary", damage: 24, fireRate: 2.8, magSize: 8, reloadTime: 1.8,
    price: 4800, color: "#ffb02e", tracer: "#ffe2a8", model: "plasma", spread: 0.03, bulletSpeed: 560, aoe: 78, knockback: 240, recoil: 1.2, shake: 3, shape: "orb",
    desc: "انفجار پلاسما — هر شلیک یک مهمانی." }),
  W({ id: "laser", name: "LSR-X", faName: "لیزر LSR-X", rarity: "legendary", damage: 44, fireRate: 1.25, magSize: 6, reloadTime: 1.9,
    price: 5400, color: "#ff2e88", tracer: "#ffb3d4", model: "laser", spread: 0, bulletSpeed: 0, knockback: 120, special: "beam", charge: 0.16, recoil: 0.6, shake: 3,
    desc: "پرتویی که همه‌چیز را در مسیرش می‌برد." }),
  W({ id: "void", name: "SINGULARITY", faName: "سیاه‌چاله VOID", rarity: "legendary", damage: 70, fireRate: 0.7, magSize: 4, reloadTime: 2.2,
    price: 7500, color: "#7a4dff", tracer: "#d4c4ff", model: "void", spread: 0, bulletSpeed: 380, aoe: 135, special: "gravity", charge: 0.3, knockback: 0, recoil: 2.4, shake: 5, shape: "orb",
    desc: "گوی گرانشی؛ دشمنان را می‌مکد و منفجر می‌کند." }),
];

export function weaponLevelMul(level: number): { dmg: number; mag: number; rate: number } {
  return { dmg: 1 + 0.08 * level, mag: 1 + 0.06 * level, rate: 1 + 0.04 * level };
}
export const WEAPON_MAX_LEVEL = 5;
export function weaponUpgradeCost(def: WeaponDef, level: number): number {
  return Math.round((150 + def.price * 0.25) * Math.pow(1.7, level));
}

// ================================================================ zombies

export type ZombieKind =
  | "walker" | "runner" | "crawler" | "spitter" | "brute" | "exploder" | "tank" | "summoner" | "ghost" | "boss"
  | "leaper" | "screamer" | "bloater" | "riot" | "stalker" | "shocker" | "burner" | "swarmer" | "sniper"
  | "medic" | "splitter" | "mini";

export type ZExtra =
  | "none" | "shield" | "horns" | "tank" | "antenna" | "fire" | "bolts" | "bloat" | "scope" | "cross" | "split" | "cloak" | "spikes" | "wings";

export interface ZombieDef {
  kind: ZombieKind; faName: string;
  hp: number; speed: number; damage: number; hitCooldown: number; radius: number;
  coins: [number, number]; gemChance: number; score: number;
  minWave: number; weight: (wave: number) => number;
  colors: { skin: string; skinDark: string; cloth: string; eye: string };
  extra: ZExtra; scale: number; resist: number;
}

const Z = (o: Omit<ZombieDef, "extra" | "scale" | "resist"> & Partial<ZombieDef>): ZombieDef =>
  ({ extra: "none", scale: 1, resist: 1, ...o });

export const ZOMBIES: Record<ZombieKind, ZombieDef> = {
  walker: Z({ kind: "walker", faName: "واکر", hp: 36, speed: 60, damage: 13, hitCooldown: 0.8, radius: 17,
    coins: [1, 3], gemChance: 0.02, score: 10, minWave: 1, weight: (w) => Math.max(4, 12 - w * 0.2),
    colors: { skin: "#6fae5c", skinDark: "#4a7a3c", cloth: "#4a3f5e", eye: "#ff4d4d" } }),
  runner: Z({ kind: "runner", faName: "رانر", hp: 22, speed: 138, damage: 10, hitCooldown: 0.7, radius: 14,
    coins: [1, 2], gemChance: 0.03, score: 15, minWave: 2, weight: (w) => 3 + w * 0.45,
    colors: { skin: "#8fce6a", skinDark: "#5e9a44", cloth: "#37474f", eye: "#ff4d4d" } }),
  crawler: Z({ kind: "crawler", faName: "خزنده", hp: 18, speed: 158, damage: 8, hitCooldown: 0.6, radius: 11,
    coins: [1, 2], gemChance: 0.02, score: 14, minWave: 3, weight: (w) => 2 + w * 0.35,
    colors: { skin: "#a8c66c", skinDark: "#77913f", cloth: "#3e4a3a", eye: "#ffe14d" } }),
  swarmer: Z({ kind: "swarmer", faName: "سوسک زامبی", hp: 9, speed: 150, damage: 5, hitCooldown: 0.5, radius: 8, scale: 0.55,
    coins: [0, 1], gemChance: 0.005, score: 6, minWave: 5, weight: (w) => 1.2 + w * 0.25,
    colors: { skin: "#c9a46a", skinDark: "#8f7242", cloth: "#4a3a22", eye: "#ffef7a" } }),
  spitter: Z({ kind: "spitter", faName: "اسپایتر", hp: 32, speed: 48, damage: 9, hitCooldown: 1.0, radius: 16,
    coins: [2, 4], gemChance: 0.06, score: 25, minWave: 4, weight: (w) => 1.5 + w * 0.3,
    colors: { skin: "#5fa88f", skinDark: "#3d7261", cloth: "#5d4a2f", eye: "#b6ff4d" } }),
  leaper: Z({ kind: "leaper", faName: "جهنده", hp: 38, speed: 95, damage: 20, hitCooldown: 1.0, radius: 15, extra: "wings",
    coins: [2, 4], gemChance: 0.05, score: 28, minWave: 5, weight: (w) => 1.2 + w * 0.2,
    colors: { skin: "#6aa6a0", skinDark: "#437570", cloth: "#2a3d44", eye: "#7dfff2" } }),
  brute: Z({ kind: "brute", faName: "بروت", hp: 165, speed: 42, damage: 26, hitCooldown: 1.1, radius: 27, resist: 0.25,
    coins: [5, 9], gemChance: 0.12, score: 40, minWave: 5, weight: (w) => 1 + w * 0.18,
    colors: { skin: "#4e7d46", skinDark: "#33522d", cloth: "#3d2f2f", eye: "#ff9d4d" } }),
  exploder: Z({ kind: "exploder", faName: "انفجاری", hp: 28, speed: 100, damage: 34, hitCooldown: 9, radius: 15,
    coins: [2, 4], gemChance: 0.05, score: 30, minWave: 6, weight: (w) => 1.2 + w * 0.15,
    colors: { skin: "#c9b458", skinDark: "#8f7f2f", cloth: "#7a2e2e", eye: "#ff2e2e" } }),
  screamer: Z({ kind: "screamer", faName: "جیغ‌زن", hp: 30, speed: 55, damage: 6, hitCooldown: 1.2, radius: 15, extra: "antenna",
    coins: [3, 5], gemChance: 0.08, score: 34, minWave: 6, weight: (w) => 0.9 + w * 0.12,
    colors: { skin: "#c58fa8", skinDark: "#8f5e78", cloth: "#42263a", eye: "#ff7ad9" } }),
  bloater: Z({ kind: "bloater", faName: "پف‌کرده", hp: 120, speed: 38, damage: 16, hitCooldown: 1.2, radius: 25, extra: "bloat", scale: 1.15, resist: 0.4,
    coins: [4, 7], gemChance: 0.1, score: 44, minWave: 6, weight: (w) => 0.8 + w * 0.12,
    colors: { skin: "#9cb85c", skinDark: "#6a8035", cloth: "#4d5a2a", eye: "#d6ff4d" } }),
  riot: Z({ kind: "riot", faName: "ضدشورش", hp: 120, speed: 62, damage: 22, hitCooldown: 1.0, radius: 22, extra: "shield", resist: 0.5,
    coins: [5, 8], gemChance: 0.1, score: 48, minWave: 7, weight: (w) => 0.8 + w * 0.12,
    colors: { skin: "#7a8aa0", skinDark: "#4f5c70", cloth: "#2a3342", eye: "#ffd24d" } }),
  splitter: Z({ kind: "splitter", faName: "شکافنده", hp: 70, speed: 58, damage: 14, hitCooldown: 0.9, radius: 20, extra: "split", scale: 1.1,
    coins: [3, 6], gemChance: 0.07, score: 36, minWave: 7, weight: (w) => 0.9 + w * 0.1,
    colors: { skin: "#a68fd0", skinDark: "#6f5a9c", cloth: "#33284a", eye: "#ff7ad9" } }),
  mini: Z({ kind: "mini", faName: "تکه", hp: 18, speed: 120, damage: 8, hitCooldown: 0.6, radius: 11, scale: 0.65,
    coins: [0, 1], gemChance: 0, score: 5, minWave: 99, weight: () => 0,
    colors: { skin: "#b9a6e0", skinDark: "#7d6aa8", cloth: "#3b2f55", eye: "#ff7ad9" } }),
  tank: Z({ kind: "tank", faName: "تانک زامبی", hp: 320, speed: 30, damage: 32, hitCooldown: 1.2, radius: 30, extra: "tank", resist: 0.15,
    coins: [8, 13], gemChance: 0.18, score: 70, minWave: 8, weight: (w) => 0.6 + w * 0.08,
    colors: { skin: "#5e7a8a", skinDark: "#3c5260", cloth: "#2f3a44", eye: "#4dd2ff" } }),
  stalker: Z({ kind: "stalker", faName: "کمین‌گر", hp: 52, speed: 150, damage: 24, hitCooldown: 0.9, radius: 14, extra: "cloak",
    coins: [3, 6], gemChance: 0.08, score: 40, minWave: 8, weight: (w) => 0.8 + w * 0.1,
    colors: { skin: "#4a5a66", skinDark: "#2f3a42", cloth: "#161c22", eye: "#ff2e2e" } }),
  medic: Z({ kind: "medic", faName: "پزشک مرده", hp: 55, speed: 60, damage: 8, hitCooldown: 1.0, radius: 16, extra: "cross",
    coins: [4, 7], gemChance: 0.12, score: 50, minWave: 8, weight: (w) => 0.7 + w * 0.09,
    colors: { skin: "#a8d6b0", skinDark: "#6f9a78", cloth: "#e8eef4", eye: "#6ee7a0" } }),
  summoner: Z({ kind: "summoner", faName: "احضارکننده", hp: 64, speed: 44, damage: 10, hitCooldown: 1.0, radius: 18,
    coins: [4, 7], gemChance: 0.15, score: 60, minWave: 9, weight: (w) => 0.5 + w * 0.06,
    colors: { skin: "#8a6fc9", skinDark: "#5e4a8f", cloth: "#2e2440", eye: "#e14dff" } }),
  burner: Z({ kind: "burner", faName: "شعله‌ور", hp: 80, speed: 72, damage: 14, hitCooldown: 0.9, radius: 18, extra: "fire",
    coins: [4, 8], gemChance: 0.1, score: 52, minWave: 9, weight: (w) => 0.7 + w * 0.09,
    colors: { skin: "#c86a3a", skinDark: "#8f3e1a", cloth: "#2a1410", eye: "#ffd24d" } }),
  shocker: Z({ kind: "shocker", faName: "برق‌زن", hp: 70, speed: 70, damage: 12, hitCooldown: 0.9, radius: 17, extra: "bolts",
    coins: [4, 8], gemChance: 0.1, score: 54, minWave: 10, weight: (w) => 0.7 + w * 0.09,
    colors: { skin: "#7fa8d6", skinDark: "#4f6f9a", cloth: "#1c2840", eye: "#7de3ff" } }),
  ghost: Z({ kind: "ghost", faName: "شبح", hp: 44, speed: 122, damage: 15, hitCooldown: 0.8, radius: 15, resist: 0.4,
    coins: [3, 6], gemChance: 0.1, score: 45, minWave: 11, weight: (w) => 0.8 + w * 0.1,
    colors: { skin: "#cfe8e0", skinDark: "#93b8ae", cloth: "#3a4a48", eye: "#7dfff2" } }),
  sniper: Z({ kind: "sniper", faName: "تک‌تیرانداز", hp: 50, speed: 52, damage: 30, hitCooldown: 1.0, radius: 15, extra: "scope",
    coins: [5, 9], gemChance: 0.14, score: 58, minWave: 11, weight: (w) => 0.6 + w * 0.08,
    colors: { skin: "#7a8a52", skinDark: "#505c32", cloth: "#2c3320", eye: "#ff4d4d" } }),
  boss: Z({ kind: "boss", faName: "باس", hp: 950, speed: 34, damage: 32, hitCooldown: 1.2, radius: 40, resist: 0.25,
    coins: [40, 60], gemChance: 1, score: 300, minWave: 99, weight: () => 0,
    colors: { skin: "#7a5fa8", skinDark: "#4e3a70", cloth: "#2a2136", eye: "#ff2e88" } }),
};

export const ZOMBIE_KINDS = Object.keys(ZOMBIES) as ZombieKind[];

// ---------------------------------------------------------------- wave themes (random per wave)

export type WaveTheme = "mixed" | "rush" | "armor" | "toxic" | "tech" | "fire" | "undead";

export const THEMES: Record<WaveTheme, { faName: string; kinds: ZombieKind[]; color: string }> = {
  mixed:  { faName: "ترکیبی", kinds: [], color: "#9aa4b2" },
  rush:   { faName: "هجوم سریع", kinds: ["runner", "crawler", "leaper", "swarmer", "stalker"], color: "#ffd24d" },
  armor:  { faName: "زره‌پوشان", kinds: ["brute", "riot", "tank", "medic", "screamer"], color: "#8aa0c0" },
  toxic:  { faName: "سمی", kinds: ["spitter", "bloater", "splitter", "exploder", "swarmer"], color: "#b6ff4d" },
  tech:   { faName: "تکنو", kinds: ["shocker", "sniper", "summoner", "ghost", "medic"], color: "#7de3ff" },
  fire:   { faName: "آتشین", kinds: ["burner", "exploder", "runner", "brute", "leaper"], color: "#ff7a3d" },
  undead: { faName: "مردگان", kinds: ["walker", "ghost", "stalker", "summoner", "crawler"], color: "#b46bff" },
};

export function waveComposition(wave: number, theme: WaveTheme): Array<{ kind: ZombieKind; weight: number }> {
  const comp: Array<{ kind: ZombieKind; weight: number }> = [];
  const boost = THEMES[theme].kinds;
  for (const kind of ZOMBIE_KINDS) {
    const def = ZOMBIES[kind];
    if (wave < def.minWave) continue;
    let wt = def.weight(wave);
    if (boost.includes(kind)) wt *= 2.4;
    else if (theme !== "mixed" && kind === "walker") wt *= 0.5;
    comp.push({ kind, weight: wt });
  }
  return comp;
}

// ---------------------------------------------------------------- wave mutators (random modifiers)

export type MutatorId = "bloodmoon" | "armored" | "swarm" | "volatile" | "toxicstorm" | "blackout" | "frenzy" | "resurge" | "fog";

export interface MutatorDef { id: MutatorId; faName: string; desc: string; color: string; reward: number }

export const MUTATORS: MutatorDef[] = [
  { id: "bloodmoon", faName: "ماه خونین", desc: "زامبی‌ها ۲۵٪ سریع‌تر", color: "#ff4d4d", reward: 1.25 },
  { id: "armored", faName: "زره‌دار", desc: "جان زامبی‌ها +۴۰٪", color: "#8aa0c0", reward: 1.3 },
  { id: "swarm", faName: "هجوم موج‌وار", desc: "۴۰٪ زامبی بیشتر، ضعیف‌تر", color: "#ffd24d", reward: 1.2 },
  { id: "volatile", faName: "ناپایدار", desc: "هر زامبی با مرگ منفجر می‌شود", color: "#ff7a3d", reward: 1.3 },
  { id: "toxicstorm", faName: "باران سمی", desc: "چاله‌های سم از آسمان", color: "#b6ff4d", reward: 1.3 },
  { id: "blackout", faName: "خاموشی", desc: "دید محدود، فقط دور خودت", color: "#7a4dff", reward: 1.35 },
  { id: "frenzy", faName: "جنون ایلیت", desc: "ایلیت‌ها بیشتر و خطرناک‌تر", color: "#ffb02e", reward: 1.4 },
  { id: "resurge", faName: "برخاستگان", desc: "هر زامبی یک‌بار دوباره برمی‌خیزد", color: "#b46bff", reward: 1.35 },
  { id: "fog", faName: "مه غلیظ", desc: "مه سنگین؛ زامبی‌ها ناگهان ظاهر می‌شوند", color: "#aab6c4", reward: 1.2 },
];

export type EliteAffix = "swift" | "thick" | "volatile" | "toxic" | "vampiric" | "shielded";
export const ELITE_AFFIXES: Record<EliteAffix, { faName: string; color: string }> = {
  swift:    { faName: "تیزپا", color: "#ffd24d" },
  thick:    { faName: "غول‌پیکر", color: "#ff6b6b" },
  volatile: { faName: "ناپایدار", color: "#ff7a3d" },
  toxic:    { faName: "سمی", color: "#b6ff4d" },
  vampiric: { faName: "خون‌خوار", color: "#ff2e88" },
  shielded: { faName: "سپردار", color: "#7de3ff" },
};

// ================================================================ bosses

export type BossAttack =
  | "burst" | "spiral" | "volley" | "charge" | "slam" | "leapslam" | "beam" | "sweep" | "venom"
  | "summon" | "shield" | "blink" | "meteor" | "mines" | "wall" | "vortex" | "spikes" | "fireTrail";

export interface BossDef {
  id: string; faName: string; title: string;
  hp: number; speed: number; damage: number; radius: number;
  coins: number; gems: number; score: number;
  attacks: [BossAttack[], BossAttack[], BossAttack[]];
  minion: ZombieKind;
  desc: string;
  colors: { skin: string; skinDark: string; cloth: string; eye: string; glow: string };
  extra: ZExtra;
}

export const BOSSES: BossDef[] = [
  { id: "gravos", faName: "گراوِس", title: "پادشاه گندیده", hp: 1500, speed: 36, damage: 34, radius: 40, coins: 60, gems: 4, score: 400,
    attacks: [["burst", "summon", "volley"], ["burst", "spiral", "summon", "volley"], ["spiral", "burst", "volley", "summon", "slam"]],
    minion: "walker", desc: "حلقهٔ گلوله، چرخش مارپیچ و احضار", extra: "horns",
    colors: { skin: "#7a5fa8", skinDark: "#4e3a70", cloth: "#2a2136", eye: "#ff2e88", glow: "#ff2e88" } },
  { id: "brutus", faName: "بروتوس", title: "گاو نر زنجیربسته", hp: 2000, speed: 42, damage: 42, radius: 44, coins: 70, gems: 5, score: 500,
    attacks: [["charge", "slam"], ["charge", "slam", "summon", "volley"], ["charge", "leapslam", "slam", "volley", "charge"]],
    minion: "runner", desc: "یورش خردکننده، کوبیدن زمین و پرش", extra: "horns",
    colors: { skin: "#a85f5f", skinDark: "#703a3a", cloth: "#36212a", eye: "#ffb02e", glow: "#ffb02e" } },
  { id: "venom", faName: "ولنوما", title: "ملکهٔ زهر", hp: 1800, speed: 40, damage: 28, radius: 42, coins: 80, gems: 5, score: 560,
    attacks: [["venom", "summon", "spikes"], ["venom", "mines", "summon", "spikes"], ["venom", "spiral", "mines", "summon", "vortex"]],
    minion: "spitter", desc: "چاله‌های سمی، مین سمی و سربازان", extra: "spikes",
    colors: { skin: "#5fa84e", skinDark: "#38702c", cloth: "#1f3620", eye: "#b6ff4d", glow: "#b6ff4d" } },
  { id: "titan", faName: "تایتان", title: "غول ماشین‌ساز", hp: 2600, speed: 34, damage: 38, radius: 46, coins: 90, gems: 6, score: 650,
    attacks: [["beam", "volley", "mines"], ["sweep", "volley", "mines", "beam"], ["sweep", "beam", "meteor", "volley", "mines"]],
    minion: "shocker", desc: "پرتو لیزری چرخان، موشک و مین", extra: "tank",
    colors: { skin: "#5f7a94", skinDark: "#3a4e66", cloth: "#1c2630", eye: "#4dd2ff", glow: "#4dd2ff" } },
  { id: "necro", faName: "نکرو", title: "کاهن مرگ", hp: 2300, speed: 38, damage: 32, radius: 42, coins: 100, gems: 8, score: 750,
    attacks: [["shield", "volley", "summon"], ["shield", "summon", "spikes", "blink"], ["shield", "summon", "meteor", "blink", "vortex"]],
    minion: "ghost", desc: "سپر جادویی، احضار ارواح و انتقال آنی", extra: "cross",
    colors: { skin: "#4e6e8a", skinDark: "#2c4a66", cloth: "#141e2e", eye: "#7de3ff", glow: "#7de3ff" } },
  { id: "ignis", faName: "ایگنیس", title: "اژدهای خاکستر", hp: 2800, speed: 44, damage: 36, radius: 44, coins: 110, gems: 8, score: 850,
    attacks: [["fireTrail", "meteor", "volley"], ["fireTrail", "meteor", "burst", "slam"], ["fireTrail", "meteor", "spiral", "leapslam", "sweep"]],
    minion: "burner", desc: "باران شهاب، ردّ آتش و جهش", extra: "fire",
    colors: { skin: "#d2552a", skinDark: "#8a2e12", cloth: "#2a0e08", eye: "#ffd24d", glow: "#ff7a3d" } },
  { id: "phantom", faName: "فانتوم", title: "پادشاه سایه‌ها", hp: 2500, speed: 48, damage: 34, radius: 40, coins: 120, gems: 9, score: 950,
    attacks: [["blink", "volley", "mines"], ["blink", "spiral", "mines", "wall"], ["blink", "wall", "vortex", "spiral", "volley"]],
    minion: "stalker", desc: "انتقال آنی، مین نامرئی و دیوار گلوله", extra: "cloak",
    colors: { skin: "#3a3f5a", skinDark: "#22253a", cloth: "#0e1020", eye: "#b46bff", glow: "#b46bff" } },
  { id: "hive", faName: "هایو", title: "ملکهٔ کندو", hp: 3000, speed: 36, damage: 30, radius: 48, coins: 130, gems: 9, score: 1000,
    attacks: [["summon", "venom", "spikes"], ["summon", "venom", "vortex", "slam"], ["summon", "summon", "venom", "meteor", "vortex"]],
    minion: "swarmer", desc: "لشکر سوسک‌ها، سم و گرداب", extra: "wings",
    colors: { skin: "#c9a46a", skinDark: "#8f7242", cloth: "#2e2210", eye: "#ffef7a", glow: "#ffd24d" } },
  { id: "warden", faName: "واردن", title: "نگهبان جهنم", hp: 3400, speed: 38, damage: 40, radius: 46, coins: 140, gems: 10, score: 1100,
    attacks: [["wall", "spiral", "volley"], ["wall", "sweep", "spiral", "slam"], ["wall", "spiral", "sweep", "vortex", "meteor", "charge"]],
    minion: "riot", desc: "رگبار گلوله از همه سو، دیوارهای مرگ", extra: "shield",
    colors: { skin: "#7a7a8a", skinDark: "#4a4a58", cloth: "#1a1a22", eye: "#ff4d4d", glow: "#ff4d4d" } },
  { id: "abyss", faName: "آبیس", title: "ابر شیطان", hp: 4600, speed: 42, damage: 46, radius: 52, coins: 220, gems: 15, score: 1800,
    attacks: [["burst", "charge", "meteor", "wall"], ["spiral", "blink", "sweep", "mines", "slam"], ["spiral", "wall", "vortex", "meteor", "leapslam", "sweep", "summon", "blink"]],
    minion: "splitter", desc: "همهٔ توانایی‌های باس‌های قبلی", extra: "spikes",
    colors: { skin: "#5a1a3a", skinDark: "#34102a", cloth: "#10040c", eye: "#ff2e88", glow: "#ff2e88" } },
];

// ================================================================ maps

export type Weather = "none" | "snow" | "embers" | "fog" | "rain" | "spores" | "dust";
export type ObsKind = "building" | "tree" | "rock" | "crate" | "pillar" | "tomb" | "ice" | "machine";
export type TerrainKind = "lava" | "mud" | "ice" | "toxic" | "spikes" | "electric";
export type FloorPattern = "tiles" | "grass" | "sand" | "snow" | "rock" | "mud" | "grave" | "lab";

export interface MapDef {
  id: string; faName: string; faSub: string;
  aw: number; ah: number;
  floor: string; floor2: string; grid: string; wall: string; wallGlow: string;
  decoColors: string[]; obstacleColor: string; obstacleTop: string; lightColor: string;
  pattern: FloorPattern; weather: Weather; obstacleKind: ObsKind;
  obsCount: [number, number]; obsSize: [number, number, number, number];
  terrain: Array<{ kind: TerrainKind; count: [number, number]; size: [number, number] }>;
  tint: string; darkness: number;
}

export const MAPS: MapDef[] = [
  { id: "city", faName: "شهر بلوکی", faSub: "Block City", aw: 2600, ah: 1800,
    floor: "#0e1420", floor2: "#111a29", grid: "rgba(62,198,255,0.07)", wall: "#2b3a4d", wallGlow: "rgba(62,198,255,0.35)",
    decoColors: ["#1a2434", "#203048", "#182335", "#253550", "#151e2c"], obstacleColor: "#24303e", obstacleTop: "#35485c", lightColor: "rgba(120,200,255,0.10)",
    pattern: "tiles", weather: "rain", obstacleKind: "building", obsCount: [7, 10], obsSize: [140, 300, 70, 160],
    terrain: [{ kind: "electric", count: [2, 3], size: [90, 150] }, { kind: "toxic", count: [1, 2], size: [110, 170] }], tint: "rgba(40,80,140,0.08)", darkness: 0 },
  { id: "forest", faName: "جنگل مرده", faSub: "Dead Forest", aw: 3000, ah: 2000,
    floor: "#0d1611", floor2: "#101c15", grid: "rgba(110,231,160,0.04)", wall: "#274a33", wallGlow: "rgba(110,231,160,0.3)",
    decoColors: ["#16281c", "#1d3626", "#122017", "#22402c", "#0f1c14"], obstacleColor: "#2e4632", obstacleTop: "#3f6244", lightColor: "rgba(140,255,180,0.09)",
    pattern: "grass", weather: "spores", obstacleKind: "tree", obsCount: [14, 20], obsSize: [56, 90, 56, 90],
    terrain: [{ kind: "mud", count: [3, 5], size: [160, 260] }], tint: "rgba(20,70,40,0.1)", darkness: 0.08 },
  { id: "desert", faName: "بیابان سایه", faSub: "Shadow Desert", aw: 2800, ah: 1800,
    floor: "#181208", floor2: "#1d160a", grid: "rgba(255,176,46,0.04)", wall: "#4d3a1e", wallGlow: "rgba(255,176,46,0.32)",
    decoColors: ["#241a0c", "#2e2210", "#1d1509", "#382a12", "#151005"], obstacleColor: "#4a3a1e", obstacleTop: "#6b5326", lightColor: "rgba(255,200,120,0.09)",
    pattern: "sand", weather: "dust", obstacleKind: "rock", obsCount: [8, 12], obsSize: [90, 190, 80, 150],
    terrain: [{ kind: "spikes", count: [3, 4], size: [90, 130] }, { kind: "mud", count: [2, 3], size: [150, 220] }], tint: "rgba(120,80,20,0.08)", darkness: 0 },
  { id: "lab", faName: "آزمایشگاه صفر", faSub: "Lab Zero", aw: 2200, ah: 1600,
    floor: "#0a0e16", floor2: "#0e1220", grid: "rgba(180,107,255,0.08)", wall: "#3a2c52", wallGlow: "rgba(180,107,255,0.35)",
    decoColors: ["#141824", "#1a1c2e", "#101420", "#221a38", "#0c0f18"], obstacleColor: "#241d38", obstacleTop: "#3a2e5c", lightColor: "rgba(200,160,255,0.10)",
    pattern: "lab", weather: "none", obstacleKind: "machine", obsCount: [8, 11], obsSize: [90, 220, 60, 130],
    terrain: [{ kind: "electric", count: [3, 4], size: [90, 140] }, { kind: "toxic", count: [2, 3], size: [100, 150] }], tint: "rgba(100,40,160,0.08)", darkness: 0.05 },
  { id: "snow", faName: "قلهٔ یخ‌زده", faSub: "Frozen Peak", aw: 2900, ah: 1900,
    floor: "#101a24", floor2: "#142130", grid: "rgba(160,220,255,0.06)", wall: "#3a5568", wallGlow: "rgba(160,220,255,0.35)",
    decoColors: ["#1a2a38", "#22364a", "#182533", "#2a4258", "#14202c"], obstacleColor: "#4a6880", obstacleTop: "#8fc4e8", lightColor: "rgba(180,230,255,0.11)",
    pattern: "snow", weather: "snow", obstacleKind: "ice", obsCount: [9, 13], obsSize: [80, 180, 70, 150],
    terrain: [{ kind: "ice", count: [4, 6], size: [170, 280] }, { kind: "spikes", count: [2, 3], size: [80, 110] }], tint: "rgba(80,140,200,0.1)", darkness: 0 },
  { id: "volcano", faName: "دهانهٔ آتشفشان", faSub: "Magma Crater", aw: 2800, ah: 1900,
    floor: "#160c0a", floor2: "#1d100c", grid: "rgba(255,110,50,0.06)", wall: "#5a2418", wallGlow: "rgba(255,110,50,0.4)",
    decoColors: ["#241210", "#2e1814", "#1c0e0b", "#38201a", "#140908"], obstacleColor: "#3a2018", obstacleTop: "#6a3a28", lightColor: "rgba(255,140,80,0.12)",
    pattern: "rock", weather: "embers", obstacleKind: "rock", obsCount: [9, 13], obsSize: [90, 190, 80, 150],
    terrain: [{ kind: "lava", count: [4, 6], size: [150, 250] }], tint: "rgba(160,50,10,0.1)", darkness: 0.05 },
  { id: "swamp", faName: "مرداب گندیده", faSub: "Rotten Swamp", aw: 3000, ah: 2000,
    floor: "#0c1410", floor2: "#101a12", grid: "rgba(150,230,90,0.04)", wall: "#2a4a22", wallGlow: "rgba(150,230,90,0.3)",
    decoColors: ["#14241a", "#1a2e1c", "#101c14", "#223a22", "#0c1610"], obstacleColor: "#2a3e24", obstacleTop: "#41582f", lightColor: "rgba(170,255,120,0.09)",
    pattern: "mud", weather: "fog", obstacleKind: "tree", obsCount: [12, 17], obsSize: [60, 100, 60, 100],
    terrain: [{ kind: "mud", count: [5, 7], size: [170, 280] }, { kind: "toxic", count: [3, 4], size: [110, 180] }], tint: "rgba(60,100,30,0.12)", darkness: 0.1 },
  { id: "grave", faName: "گورستان نیمه‌شب", faSub: "Midnight Graveyard", aw: 2600, ah: 1800,
    floor: "#0e0e18", floor2: "#12121e", grid: "rgba(150,150,220,0.05)", wall: "#34345a", wallGlow: "rgba(150,150,255,0.3)",
    decoColors: ["#181826", "#1e1e32", "#14141f", "#26263c", "#10101a"], obstacleColor: "#3a3a52", obstacleTop: "#5a5a7a", lightColor: "rgba(170,170,255,0.1)",
    pattern: "grave", weather: "fog", obstacleKind: "tomb", obsCount: [14, 20], obsSize: [44, 80, 54, 100],
    terrain: [{ kind: "spikes", count: [3, 4], size: [80, 120] }, { kind: "toxic", count: [2, 2], size: [110, 160] }], tint: "rgba(50,50,120,0.14)", darkness: 0.18 },
];

export function mapForStage(stage: number): MapDef {
  return MAPS[(stage - 1) % MAPS.length];
}
export function stageForWave(wave: number): number { return Math.ceil(wave / 5); }

// ================================================================ in-run upgrades (shop)

export interface UpgradeDef {
  id: string; faName: string; icon: string; desc: string; max: number; baseCost: number; costMul: number;
}

export const UPGRADES: UpgradeDef[] = [
  { id: "dmg",     faName: "آسیب ×",      icon: "DMG", desc: "آسیب همه سلاح‌ها +۱۵٪",        max: 10, baseCost: 70,  costMul: 1.5 },
  { id: "rate",    faName: "سرعت شلیک",   icon: "RPM", desc: "سرعت شلیک +۱۲٪",               max: 8,  baseCost: 80,  costMul: 1.5 },
  { id: "speed",   faName: "چابکی",       icon: "SPD", desc: "سرعت حرکت +۸٪",                max: 5,  baseCost: 60,  costMul: 1.6 },
  { id: "hp",      faName: "جان سخت",     icon: "HP",  desc: "حداکثر جان +۲۵ (و ۲۵ التیام)",  max: 6,  baseCost: 100, costMul: 1.65 },
  { id: "magnet",  faName: "مغناطیس",     icon: "MAG", desc: "شعاع جذب غنائم +۴۰٪",          max: 4,  baseCost: 60,  costMul: 1.7 },
  { id: "multi",   faName: "چندتیر",      icon: "+1",  desc: "یک گلوله اضافه به هر شلیک",    max: 3,  baseCost: 300, costMul: 2.1 },
  { id: "crit",    faName: "ضربهٔ بحرانی", icon: "CRT", desc: "+۷٪ شانس ضربه دولبر (۲.۲×)",   max: 5,  baseCost: 140, costMul: 1.75 },
  { id: "pierce",  faName: "نفوذ",        icon: "PRC", desc: "گلوله‌ها +۱ نفوذ",             max: 3,  baseCost: 180, costMul: 1.9 },
  { id: "regen",   faName: "ترمیم",       icon: "RGN", desc: "بازسازی +۰.۳ جان/ثانیه (بعد ۴ث بی‌آسیبی)", max: 4, baseCost: 160, costMul: 1.8 },
  { id: "dash",    faName: "دش سریع",     icon: "DSH", desc: "کول‌داون دش −۱۰٪",             max: 4,  baseCost: 110, costMul: 1.7 },
  { id: "ammo",    faName: "خشاب بزرگ",   icon: "MAG+", desc: "ظرفیت خشاب +۲۰٪",             max: 4,  baseCost: 90,  costMul: 1.6 },
  { id: "reload",  faName: "تعویض سریع",  icon: "RLD", desc: "سرعت تعویض خشاب +۱۸٪",         max: 4,  baseCost: 90,  costMul: 1.6 },
  { id: "skill",   faName: "شارژ مهارت",  icon: "SKL", desc: "کول‌داون مهارت ویژه −۱۲٪",     max: 4,  baseCost: 130, costMul: 1.7 },
  { id: "armor",   faName: "جلیقه",       icon: "ARM", desc: "آسیب ورودی −۴٪",              max: 5,  baseCost: 140, costMul: 1.7 },
];

export function upgradeCost(def: UpgradeDef, owned: number): number {
  return Math.round(def.baseCost * Math.pow(def.costMul, owned));
}

// ================================================================ perks (pick 1 of 3 after each wave)

export interface PerkDef {
  id: string; faName: string; icon: string; desc: string; rarity: Rarity; hpCost?: number;
}

export const PERKS: PerkDef[] = [
  { id: "vampire",  faName: "خون‌آشام",   icon: "🩸", desc: "هر ۴ کشتار ۱ جان برمی‌گرداند", rarity: "rare" },
  { id: "merchant", faName: "تاجر",      icon: "🪙", desc: "سکهٔ زامبی‌ها +۲۵٪", rarity: "common" },
  { id: "feet",     faName: "پاهای سبک", icon: "👟", desc: "سرعت حرکت +۱۰٪", rarity: "common" },
  { id: "thorns",   faName: "خارها",     icon: "🌵", desc: "مهاجمان ۱۸ آسیب می‌گیرند", rarity: "common" },
  { id: "doubler",  faName: "دست چپ",    icon: "✌️", desc: "۱۸٪ شانس شلیک دوبل رایگان", rarity: "rare" },
  { id: "greed",    faName: "چشم عقاب",  icon: "🧲", desc: "شعاع جذب غنائم +۶۰٪", rarity: "common" },
  { id: "hunter",   faName: "شکارچی",    icon: "🎯", desc: "آسیب به باس‌ها +۱۵٪", rarity: "common" },
  { id: "tough",    faName: "پوست سنگی", icon: "🛡️", desc: "آسیب ورودی −۱۰٪", rarity: "rare" },
  { id: "lucky",    faName: "اقبال",     icon: "🍀", desc: "شانس افتادن جم و کیت ×۲", rarity: "rare" },
  { id: "ricochet", faName: "ریکوشه",    icon: "↩️", desc: "گلوله‌ها یک‌بار از دیوار برمی‌گردند", rarity: "rare" },
  { id: "explosive",faName: "گلولهٔ انفجاری", icon: "💥", desc: "۱۲٪ شانس انفجار کوچک روی ضربه", rarity: "epic" },
  { id: "berserk",  faName: "برسرکر",    icon: "😡", desc: "زیر ۴۰٪ جان: آسیب +۳۵٪ و سرعت شلیک +۲۰٪", rarity: "epic" },
  { id: "second",   faName: "نفس دوباره", icon: "⛑️", desc: "یک‌بار با ۴۰٪ جان زنده می‌شوی", rarity: "legendary" },
  { id: "orbit",    faName: "تیغه‌های مدار", icon: "🌀", desc: "دو تیغه دور تو می‌چرخند و می‌برند", rarity: "epic" },
  { id: "frost",    faName: "نفس یخ",    icon: "❄️", desc: "گلوله‌ها ۲۵٪ کندکننده", rarity: "rare" },
  { id: "ignite",   faName: "شعله‌ور",   icon: "🔥", desc: "گلوله‌ها دشمن را می‌سوزانند", rarity: "rare" },
  { id: "gunsmith", faName: "اسلحه‌ساز", icon: "🔧", desc: "خشاب +۲۵٪ و تعویض ۳۵٪ سریع‌تر", rarity: "common" },
  { id: "scavenger",faName: "لاشخور",    icon: "🦅", desc: "کیت درمان +۵۰٪ قوی‌تر و ۲× بیشتر", rarity: "rare" },
  { id: "dashtrail",faName: "رد برقی",   icon: "⚡", desc: "دش یک موج شوک پشت‌سرت می‌گذارد", rarity: "rare" },
  { id: "executor", faName: "اعدام‌چی",  icon: "☠️", desc: "زامبی زیر ۱۵٪ جان بلافاصله می‌میرد", rarity: "epic" },
  { id: "adrenaline",faName: "آدرنالین", icon: "💉", desc: "هر کشتار ۱.۵ ثانیه سرعت +۲۰٪ (تا ۵ بار)", rarity: "rare" },
  { id: "laststand",faName: "ایستادگی",  icon: "🏰", desc: "زیر ۲۵٪ جان: ۳ ثانیه نابود‌ناپذیر (هر موج یک‌بار)", rarity: "epic" },
  { id: "glass",    faName: "توپ شیشه‌ای", icon: "💎", desc: "آسیب +۴۰٪ ولی ۲۵٪ جان کمتر", rarity: "epic", hpCost: 0.25 },
  { id: "bloodpact",faName: "قرارداد خون", icon: "📜", desc: "سکه +۶۰٪ ولی ۲۰٪ جان کمتر", rarity: "epic", hpCost: 0.2 },
];

// ================================================================ talents (meta, per profile)

export type TalentBranch = "offense" | "defense" | "utility";

export interface TalentDef {
  id: string; branch: TalentBranch; faName: string; icon: string; desc: string;
  max: number; per: number; /** points needed in the branch to unlock */ req: number; keystone?: boolean;
}

export const TALENTS: TalentDef[] = [
  { id: "t_dmg",    branch: "offense", faName: "خشم",        icon: "🔥", desc: "آسیب همه سلاح‌ها +۴٪ هر سطح",  max: 5, per: 4, req: 0 },
  { id: "t_crit",   branch: "offense", faName: "دقت مرگبار", icon: "🎯", desc: "شانس بحرانی +۲٪ هر سطح", max: 5, per: 2, req: 0 },
  { id: "t_rate",   branch: "offense", faName: "ماشهٔ سریع", icon: "⚡", desc: "سرعت شلیک +۳٪ هر سطح",       max: 5, per: 3, req: 0 },
  { id: "t_critdmg",branch: "offense", faName: "ضربهٔ سنگین", icon: "💢", desc: "آسیب بحرانی +۱۰٪ هر سطح", max: 4, per: 10, req: 5 },
  { id: "t_reload", branch: "offense", faName: "دست چابک",   icon: "🔄", desc: "تعویض خشاب +۵٪ سریع‌تر هر سطح", max: 5, per: 5, req: 5 },
  { id: "k_exec",   branch: "offense", faName: "★ جلاد",     icon: "☠️", desc: "زامبی‌های زیر ۱۲٪ جان فوراً می‌میرند", max: 1, per: 12, req: 10, keystone: true },
  { id: "t_hp",     branch: "defense", faName: "بدن آهنی",   icon: "❤️", desc: "حداکثر جان +۶ هر سطح",        max: 5, per: 6, req: 0 },
  { id: "t_armor",  branch: "defense", faName: "زره",        icon: "🛡️", desc: "آسیب ورودی −۲٪ هر سطح",  max: 5, per: 2, req: 0 },
  { id: "t_regen",  branch: "defense", faName: "جان‌بخش",    icon: "💚", desc: "بازسازی +۰.۱ جان/ثانیه هر سطح", max: 4, per: 0.1, req: 0 },
  { id: "t_medkit", branch: "defense", faName: "پزشک جنگی",  icon: "🩹", desc: "کیت درمان +۱۲٪ قوی‌تر هر سطح", max: 4, per: 12, req: 5 },
  { id: "t_dodge",  branch: "defense", faName: "ریفلکس",     icon: "🌀", desc: "ایمنی پس از ضربه +۰.۰۵ث هر سطح", max: 4, per: 5, req: 5 },
  { id: "k_second", branch: "defense", faName: "★ جان دوباره", icon: "⛑️", desc: "هر بازی یک‌بار با ۳۰٪ جان زنده می‌شوی", max: 1, per: 30, req: 10, keystone: true },
  { id: "t_coin",   branch: "utility", faName: "دست طلایی",  icon: "🪙", desc: "سکهٔ بیشتر +۸٪ هر سطح",       max: 5, per: 8, req: 0 },
  { id: "t_xp",     branch: "utility", faName: "ذهن تیز",    icon: "🧠", desc: "تجربهٔ بیشتر +۱۰٪ هر سطح",    max: 5, per: 10, req: 0 },
  { id: "t_dash",   branch: "utility", faName: "باد",        icon: "💨", desc: "کول‌داون دش −۴٪ هر سطح",      max: 4, per: 4, req: 0 },
  { id: "t_magnet", branch: "utility", faName: "گرانش",      icon: "🧲", desc: "شعاع جذب +۱۰٪ هر سطح", max: 4, per: 10, req: 5 },
  { id: "t_luck",   branch: "utility", faName: "شانس",       icon: "🍀", desc: "شانس جم و غنیمت +۸٪ هر سطح", max: 4, per: 8, req: 5 },
  { id: "k_gold",   branch: "utility", faName: "★ تب طلا",   icon: "👑", desc: "پاداش پایان موج ×۱.۵", max: 1, per: 50, req: 10, keystone: true },
];

export const TALENT_BRANCH_META: Record<TalentBranch, { faName: string; color: string }> = {
  offense: { faName: "حمله", color: "#ff6b6b" },
  defense: { faName: "دفاع", color: "#6ee7a0" },
  utility: { faName: "کاربردی", color: "#3ec6ff" },
};

export function xpNeed(level: number): number {
  return Math.round(48 * Math.pow(level, 1.32));
}

// ================================================================ difficulty

export interface DifficultyDef {
  id: string; faName: string; color: string; hp: number; dmg: number; spawn: number; reward: number;
  noRegen: boolean; unlockWave: number; desc: string;
}

export const DIFFICULTIES: DifficultyDef[] = [
  { id: "normal", faName: "عادی", color: "#6ee7a0", hp: 1, dmg: 1, spawn: 1, reward: 1, noRegen: false, unlockWave: 0, desc: "تجربهٔ استاندارد" },
  { id: "hard", faName: "سخت", color: "#ffb02e", hp: 1.35, dmg: 1.35, spawn: 1.2, reward: 1.5, noRegen: false, unlockWave: 10, desc: "با رسیدن به موج ۱۰ باز می‌شود · پاداش ×۱.۵" },
  { id: "nightmare", faName: "کابوس", color: "#ff4d6d", hp: 1.8, dmg: 1.8, spawn: 1.45, reward: 2.3, noRegen: true, unlockWave: 20, desc: "موج ۲۰ · بدون بازسازی · پاداش ×۲.۳" },
];

// ================================================================ waves

export function waveScale(wave: number): { hpMul: number; speedMul: number; dmgMul: number } {
  return {
    hpMul: 1 + (wave - 1) * 0.17 + Math.pow(Math.max(0, wave - 6), 1.35) * 0.06,
    speedMul: Math.min(1.55, 1 + (wave - 1) * 0.024),
    dmgMul: 1 + (wave - 1) * 0.035,
  };
}

export function isBossWave(wave: number): boolean { return wave % 5 === 0; }

export function bossForWave(wave: number): BossDef {
  const tier = wave / 5 - 1;
  return BOSSES[tier % BOSSES.length];
}

export function waveSize(wave: number): number {
  return Math.min(130, Math.round(8 + wave * 5.6));
}

export type WaveKind = "normal" | "survive" | "horde" | "elite" | "boss";
export const WAVE_KIND_META: Record<WaveKind, { faName: string; color: string }> = {
  normal: { faName: "", color: "#35e0b0" },
  survive: { faName: "بقا", color: "#7de3ff" },
  horde: { faName: "هجوم", color: "#ffd24d" },
  elite: { faName: "شکار ایلیت", color: "#ff9d2e" },
  boss: { faName: "باس", color: "#ff2e88" },
};

// ================================================================ missions & rewards

export type MissionType = "kills" | "wave" | "boss" | "coins" | "skill" | "elite" | "crit";

export interface MissionTemplate { type: MissionType; faName: (t: number) => string; targets: number[]; coins: number; gems: number; xp: number }

export const MISSION_POOL: MissionTemplate[] = [
  { type: "kills", faName: (t) => `${t} زامبی بکش`, targets: [80, 150, 250], coins: 160, gems: 1, xp: 60 },
  { type: "wave", faName: (t) => `به موج ${t} برس`, targets: [8, 12, 18], coins: 200, gems: 2, xp: 80 },
  { type: "boss", faName: (t) => `${t} باس را شکست بده`, targets: [1, 2], coins: 260, gems: 3, xp: 120 },
  { type: "coins", faName: (t) => `${t} سکه جمع کن`, targets: [400, 800, 1400], coins: 180, gems: 1, xp: 60 },
  { type: "skill", faName: (t) => `${t} بار مهارت ویژه بزن`, targets: [5, 10], coins: 140, gems: 1, xp: 50 },
  { type: "elite", faName: (t) => `${t} ایلیت بکش`, targets: [4, 8], coins: 220, gems: 2, xp: 90 },
  { type: "crit", faName: (t) => `${t} ضربهٔ بحرانی بزن`, targets: [40, 90], coins: 150, gems: 1, xp: 55 },
];

export const DAILY_REWARDS: Array<{ coins: number; gems: number; label: string }> = [
  { coins: 150, gems: 0, label: "روز ۱" },
  { coins: 250, gems: 1, label: "روز ۲" },
  { coins: 350, gems: 0, label: "روز ۳" },
  { coins: 500, gems: 2, label: "روز ۴" },
  { coins: 700, gems: 0, label: "روز ۵" },
  { coins: 900, gems: 3, label: "روز ۶" },
  { coins: 1500, gems: 8, label: "روز ۷" },
];

export interface AchievementDef { id: string; faName: string; stat: "kills" | "bestWave" | "bosses" | "runs"; target: number; coins: number; gems: number }
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "a_k1", faName: "۱۰۰ کشتار", stat: "kills", target: 100, coins: 200, gems: 1 },
  { id: "a_k2", faName: "۱۰۰۰ کشتار", stat: "kills", target: 1000, coins: 700, gems: 3 },
  { id: "a_k3", faName: "۵۰۰۰ کشتار", stat: "kills", target: 5000, coins: 2500, gems: 10 },
  { id: "a_w1", faName: "رسیدن به موج ۱۰", stat: "bestWave", target: 10, coins: 400, gems: 2 },
  { id: "a_w2", faName: "رسیدن به موج ۲۵", stat: "bestWave", target: 25, coins: 1200, gems: 5 },
  { id: "a_w3", faName: "رسیدن به موج ۵۰", stat: "bestWave", target: 50, coins: 4000, gems: 15 },
  { id: "a_b1", faName: "اولین باس", stat: "bosses", target: 1, coins: 300, gems: 2 },
  { id: "a_b2", faName: "۱۰ باس", stat: "bosses", target: 10, coins: 1500, gems: 6 },
  { id: "a_r1", faName: "۲۵ بازی", stat: "runs", target: 25, coins: 500, gems: 2 },
];

// ================================================================ store

export type BoosterId = "b_shield" | "b_revive" | "b_xp" | "b_cash";
export interface BoosterDef { id: BoosterId; faName: string; icon: string; desc: string; price: Price }
export const BOOSTERS: BoosterDef[] = [
  { id: "b_shield", faName: "سپر شروع", icon: "🛡️", desc: "۱۵ ثانیه سپر در شروع بازی", price: { coins: 300 } },
  { id: "b_revive", faName: "جان اضافه", icon: "💗", desc: "یک‌بار با ۴۰٪ جان زنده می‌شوی", price: { gems: 4 } },
  { id: "b_xp", faName: "XP دوبرابر", icon: "📘", desc: "کل بازی ۲× تجربه", price: { coins: 450 } },
  { id: "b_cash", faName: "کمک هزینه", icon: "💰", desc: "شروع با ۳۰۰ سکهٔ بیشتر در بازی", price: { gems: 2 } },
];

export interface CrateDef { id: string; faName: string; icon: string; desc: string; price: Price; minRarity: Rarity }
export const CRATES: CrateDef[] = [
  { id: "c_basic", faName: "صندوق معمولی", icon: "📦", desc: "سلاح، اسکین یا غنیمت تصادفی", price: { coins: 800 }, minRarity: "common" },
  { id: "c_gold", faName: "صندوق طلایی", icon: "🎁", desc: "تضمین کمیاب یا بالاتر", price: { gems: 15 }, minRarity: "rare" },
];

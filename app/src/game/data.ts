/**
 * data.ts — all game content definitions: characters, weapons, zombies, bosses,
 * maps, upgrades, perks, talents, stages.
 * Art direction: "NFT voxel" — minimal blocky figures, limited neon-on-dark palettes,
 * rarity-tier framing (common → legendary) everywhere.
 */

export type Rarity = "common" | "rare" | "epic" | "legendary";

export const RARITY_META: Record<Rarity, { label: string; faLabel: string; color: string; glow: string }> = {
  common:    { label: "COMMON",    faLabel: "معمولی",  color: "#9aa4b2", glow: "rgba(154,164,178,0.35)" },
  rare:      { label: "RARE",      faLabel: "کمیاب",   color: "#3ec6ff", glow: "rgba(62,198,255,0.45)" },
  epic:      { label: "EPIC",      faLabel: "حیرت‌انگیز", color: "#b46bff", glow: "rgba(180,107,255,0.45)" },
  legendary: { label: "LEGENDARY", faLabel: "افسانه‌ای", color: "#ffb02e", glow: "rgba(255,176,46,0.5)" },
};

export interface CharacterColors {
  skin: string;
  skinDark: string;
  suit: string;
  suitDark: string;
  accent: string;
  visor: string;
}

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
  /** passive perk, applied in run */
  passive: string;
  passiveFa: string;
  colors: CharacterColors;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: "ranger",
    name: "BOLT",
    faName: "رنجِر بولت",
    serial: "#0417",
    rarity: "rare",
    hp: 110, speed: 215, dashCd: 2.4,
    desc: "تعادل کامل سرعت و جان.",
    hat: "cap",
    passive: "coin",
    passiveFa: "+۱۰٪ سکهٔ بیشتر",
    colors: { skin: "#e8b98a", skinDark: "#c19063", suit: "#1f8a70", suitDark: "#14604e", accent: "#35e0b0", visor: "#0e2a24" },
  },
  {
    id: "bulwark",
    name: "BULWARK",
    faName: "تانک بولوارک",
    serial: "#1024",
    rarity: "epic",
    hp: 175, speed: 168, dashCd: 3.2,
    desc: "سپر زنده. خون زیاد، سرعت کم.",
    hat: "helmet",
    passive: "armor",
    passiveFa: "کاهش آسیب ورودی ۱۰٪",
    colors: { skin: "#d9a066", skinDark: "#b07c44", suit: "#b3541e", suitDark: "#7a3813", accent: "#ffb02e", visor: "#3a1c08" },
  },
  {
    id: "shade",
    name: "SHADE",
    faName: "نینجا شید",
    serial: "#2088",
    rarity: "legendary",
    hp: 80, speed: 258, dashCd: 1.7,
    desc: "سریع‌ترین کاراکتر. بازی خطرناک.",
    hat: "hood",
    passive: "crit",
    passiveFa: "+۱۰٪ شانس ضربهٔ بحرانی",
    colors: { skin: "#caa27e", skinDark: "#a5815f", suit: "#5b2ea6", suitDark: "#3c1d70", accent: "#c084ff", visor: "#1c0f38" },
  },
  {
    id: "medic",
    name: "RIVA",
    faName: "مدیک ریوا",
    serial: "#3312",
    rarity: "rare",
    hp: 95, speed: 205, dashCd: 2.6,
    desc: "هر ۱۰ ثانیه ۲ جان بازسازی می‌کند.",
    hat: "band",
    passive: "regen",
    passiveFa: "بازسازی خودکار جان",
    colors: { skin: "#f0c8a0", skinDark: "#c99b72", suit: "#e8eef4", suitDark: "#b8c4d0", accent: "#ff6b6b", visor: "#22303c" },
  },
  {
    id: "storm",
    name: "STORM",
    faName: "استورم ولت",
    serial: "#4401",
    rarity: "epic",
    hp: 100, speed: 225, dashCd: 2.2,
    desc: "دش سریع‌تر و ضربهٔ بحرانی بیشتر.",
    hat: "cap",
    passive: "volt",
    passiveFa: "کول‌داون دش −۲۰٪",
    colors: { skin: "#d9b08c", skinDark: "#b28a64", suit: "#1d4e89", suitDark: "#123456", accent: "#3ec6ff", visor: "#0a1c2e" },
  },
  {
    id: "ghost",
    name: "WRAITH",
    faName: "رِیث گمشده",
    serial: "#5007",
    rarity: "legendary",
    hp: 88, speed: 240, dashCd: 1.9,
    desc: "قدم‌های بی‌صدا — زامبی‌ها کندتر دنبالش می‌آیند.",
    hat: "hood",
    passive: "evade",
    passiveFa: "سرعت دشمن −۶٪ در برابر او",
    colors: { skin: "#b8c4d0", skinDark: "#8a98a8", suit: "#2a3240", suitDark: "#1a212b", accent: "#35e0b0", visor: "#0e1420" },
  },
];

// ---------------------------------------------------------------- weapons

export type WeaponSpecial = "none" | "flame" | "chain" | "lob" | "beam" | "curve" | "frost" | "shock" | "ricochet" | "vortex";

export interface WeaponDef {
  id: string;
  name: string;
  faName: string;
  rarity: Rarity;
  damage: number;
  fireRate: number;
  projectiles: number;
  spread: number;
  magSize: number;
  reloadTime: number;
  bulletSpeed: number;
  pierce: number;
  aoe: number;
  knockback: number;
  price: number;
  color: string;
  tracer: string;
  special: WeaponSpecial;
  desc: string;
}

export const WEAPONS: WeaponDef[] = [
  {
    id: "pistol", name: "P9 SIDEARM", faName: "پیستول P9", rarity: "common",
    damage: 13, fireRate: 3.6, projectiles: 1, spread: 0.045, magSize: 12, reloadTime: 0.85,
    bulletSpeed: 760, pierce: 0, aoe: 0, knockback: 90, price: 0,
    color: "#9aa4b2", tracer: "#e8f2ff", special: "none",
    desc: "سلاح شروع — همیشه کنارت است.",
  },
  {
    id: "shotgun", name: "M4 SCATTER", faName: "شاتگان M4", rarity: "common",
    damage: 9, fireRate: 1.5, projectiles: 6, spread: 0.38, magSize: 6, reloadTime: 1.5,
    bulletSpeed: 640, pierce: 0, aoe: 0, knockback: 220, price: 350,
    color: "#c9d4e0", tracer: "#ffd9a0", special: "none",
    desc: "شش ساچمه با بادبزن منظم و ضربهٔ سنگین؛ برای نبرد نزدیک.",
  },
  {
    id: "smg", name: "CROC SMG", faName: "مسلسل SMG", rarity: "rare",
    damage: 7, fireRate: 10, projectiles: 1, spread: 0.13, magSize: 32, reloadTime: 1.25,
    bulletSpeed: 820, pierce: 0, aoe: 0, knockback: 60, price: 700,
    color: "#3ec6ff", tracer: "#9fe6ff", special: "none",
    desc: "آتش سریع؛ تیرها حین حرکت کمی بازتر می‌شوند.",
  },
  {
    id: "railgun", name: "RG-7 RAIL", faName: "ریل‌گان RG", rarity: "epic",
    damage: 52, fireRate: 0.95, projectiles: 1, spread: 0.0, magSize: 5, reloadTime: 1.6,
    bulletSpeed: 1500, pierce: 4, aoe: 0, knockback: 160, price: 1400,
    color: "#b46bff", tracer: "#e3c8ff", special: "none",
    desc: "سوراخ‌کننده — یک گلوله، چند جسد.",
  },
  {
    id: "plasma", name: "PX NOVA", faName: "پلاسما PX", rarity: "legendary",
    damage: 24, fireRate: 2.8, projectiles: 1, spread: 0.03, magSize: 8, reloadTime: 1.7,
    bulletSpeed: 560, pierce: 0, aoe: 78, knockback: 240, price: 2600,
    color: "#ffb02e", tracer: "#ffe2a8", special: "none",
    desc: "انفجار پلاسما — هر شلیک یک مهمانی.",
  },
  {
    id: "flame", name: "FLAM-7", faName: "آتش‌افکن FLAM", rarity: "rare",
    damage: 4.2, fireRate: 14, projectiles: 1, spread: 0.55, magSize: 60, reloadTime: 2.0,
    bulletSpeed: 420, pierce: 0, aoe: 0, knockback: 12, price: 950,
    color: "#ff7a3d", tracer: "#ffb36b", special: "flame",
    desc: "دست‌گاه آتش — مخروط شعله، برد کوتاه، کشتار نزدیک.",
  },
  {
    id: "minigun", name: "MINI-66", faName: "مینی‌گان MINI", rarity: "epic",
    damage: 5, fireRate: 18, projectiles: 1, spread: 0.17, magSize: 90, reloadTime: 2.6,
    bulletSpeed: 880, pierce: 0, aoe: 0, knockback: 40, price: 1900,
    color: "#ffd24d", tracer: "#fff3c4", special: "none",
    desc: "۹۰ گلوله بدون توقف — بهشت صرف‌جویی‌نکردن.",
  },
  {
    id: "crossbow", name: "XB-9 BOLT", faName: "کمان زنبورکی XB", rarity: "rare",
    damage: 85, fireRate: 0.85, projectiles: 1, spread: 0.0, magSize: 4, reloadTime: 1.4,
    bulletSpeed: 1150, pierce: 8, aoe: 0, knockback: 320, price: 1200,
    color: "#6ee7a0", tracer: "#d3ffe8", special: "none",
    desc: "هر پیکان یک صف از زامبی‌ها را سوراخ می‌کند.",
  },
  {
    id: "grenade", name: "GL-12 LOB", faName: "نارنجک‌انداز GL", rarity: "epic",
    damage: 42, fireRate: 1.15, projectiles: 1, spread: 0.02, magSize: 5, reloadTime: 1.9,
    bulletSpeed: 500, pierce: 0, aoe: 96, knockback: 320, price: 2100,
    color: "#ff6b6b", tracer: "#ffc4c4", special: "lob",
    desc: "نارنجک پرتاب می‌کند و محل فرود را آتش می‌زند.",
  },
  {
    id: "tesla", name: "ARC-9", faName: "تسلا ARC", rarity: "epic",
    damage: 34, fireRate: 1.6, projectiles: 1, spread: 0, magSize: 8, reloadTime: 1.6,
    bulletSpeed: 0, pierce: 0, aoe: 0, knockback: 80, price: 2300,
    color: "#7de3ff", tracer: "#d0f4ff", special: "chain",
    desc: "صاعقهٔ زنجیری بین زامبی‌ها می‌پرد.",
  },
  {
    id: "laser", name: "LSR-X", faName: "لیزر LSR-X", rarity: "legendary",
    damage: 44, fireRate: 1.25, projectiles: 1, spread: 0, magSize: 6, reloadTime: 1.8,
    bulletSpeed: 0, pierce: 0, aoe: 0, knockback: 120, price: 3400,
    color: "#ff2e88", tracer: "#ffb3d4", special: "beam",
    desc: "پرتویی که همه‌چیز را در مسیرش می‌برد.",
  },
  {
    id: "crescent", name: "CRESCENT", faName: "هلال بُرنده", rarity: "rare",
    damage: 16, fireRate: 2.2, projectiles: 2, spread: 0.035, magSize: 10, reloadTime: 1.3,
    bulletSpeed: 650, pierce: 2, aoe: 0, knockback: 100, price: 520,
    color: "#b58cff", tracer: "#f0b5ff", special: "curve",
    desc: "دو تیغهٔ خمیده در دو مسیر متفاوت حرکت می‌کنند و از دشمن‌ها می‌گذرند.",
  },
  {
    id: "frost", name: "FROST PULSE", faName: "پالس یخی", rarity: "epic",
    damage: 18, fireRate: 2.5, projectiles: 1, spread: 0.06, magSize: 11, reloadTime: 1.45,
    bulletSpeed: 720, pierce: 1, aoe: 0, knockback: 75, price: 880,
    color: "#67efff", tracer: "#b7fbff", special: "frost",
    desc: "هر برخورد حرکت دشمن را موقتاً کند می‌کند؛ برای باز کردن راه فرار.",
  },
  {
    id: "pulse_ram", name: "PULSE RAM", faName: "کوبندهٔ پالس", rarity: "epic",
    damage: 49, fireRate: 1.65, projectiles: 1, spread: 0, magSize: 5, reloadTime: 1.65,
    bulletSpeed: 0, pierce: 0, aoe: 0, knockback: 365, price: 1800,
    color: "#d788ff", tracer: "#ffc4fe", special: "shock",
    desc: "موج ضربهٔ مخروطی، برای باز کردن راه در فاصلهٔ نزدیک؛ از دیوار رد نمی‌شود.",
  },
  {
    id: "ricochet_saw", name: "SAW-8 RICOCHET", faName: "دیسک بُرنده", rarity: "epic",
    damage: 25, fireRate: 2.35, projectiles: 1, spread: 0.02, magSize: 9, reloadTime: 1.5,
    bulletSpeed: 740, pierce: 2, aoe: 0, knockback: 115, price: 1650,
    color: "#ff9f43", tracer: "#ffd98c", special: "ricochet",
    desc: "تیغهٔ دوّار تا ۳ بار از دیوارها و موانع کمانه می‌کند و صف دشمنان را می‌بُرد.",
  },
  {
    id: "grav_orb", name: "VOID VORTEX", faName: "توپ گرانشی", rarity: "legendary",
    damage: 29, fireRate: 1.45, projectiles: 1, spread: 0.01, magSize: 6, reloadTime: 1.75,
    bulletSpeed: 390, pierce: 4, aoe: 0, knockback: 45, price: 2950,
    color: "#9d6bff", tracer: "#e2c8ff", special: "vortex",
    desc: "گوی سیاه‌چاله با سرعت آهسته؛ دشمنان اطراف را به مرکز خود می‌کشد و عبور می‌کند.",
  },

];

// ---------------------------------------------------------------- zombies

export type ZombieKind =
  | "walker" | "runner" | "crawler" | "spitter"
  | "brute" | "exploder" | "tank" | "summoner" | "ghost" | "stalker" | "warden" | "lurker" | "carrier" | "shielder" | "screecher" | "brood" | "mirage" | "glacier" | "bloom" | "hunter" | "boss";

export interface ZombieDef {
  kind: ZombieKind;
  faName: string;
  hp: number;
  speed: number;
  damage: number;
  hitCooldown: number;
  radius: number;
  coins: [number, number];
  gemChance: number;
  score: number;
  minWave: number;
  weight: (wave: number) => number;
  colors: { skin: string; skinDark: string; cloth: string; eye: string };
}

export const ZOMBIES: Record<ZombieKind, ZombieDef> = {
  walker: {
    kind: "walker", faName: "واکر",
    hp: 34, speed: 58, damage: 12, hitCooldown: 0.8, radius: 17,
    coins: [1, 3], gemChance: 0.02, score: 10, minWave: 1, weight: () => 10,
    colors: { skin: "#6fae5c", skinDark: "#4a7a3c", cloth: "#4a3f5e", eye: "#ff4d4d" },
  },
  runner: {
    kind: "runner", faName: "رانر",
    hp: 20, speed: 132, damage: 9, hitCooldown: 0.7, radius: 14,
    coins: [1, 2], gemChance: 0.03, score: 15, minWave: 2, weight: (w) => 3 + w * 0.4,
    colors: { skin: "#8fce6a", skinDark: "#5e9a44", cloth: "#37474f", eye: "#ff4d4d" },
  },
  crawler: {
    kind: "crawler", faName: "خزنده",
    hp: 16, speed: 152, damage: 7, hitCooldown: 0.6, radius: 11,
    coins: [1, 2], gemChance: 0.02, score: 14, minWave: 3, weight: (w) => 2 + w * 0.35,
    colors: { skin: "#a8c66c", skinDark: "#77913f", cloth: "#3e4a3a", eye: "#ffe14d" },
  },
  spitter: {
    kind: "spitter", faName: "اسپایتر",
    hp: 28, speed: 46, damage: 8, hitCooldown: 1.0, radius: 16,
    coins: [2, 4], gemChance: 0.06, score: 25, minWave: 2, weight: (w) => 1.5 + w * 0.3,
    colors: { skin: "#5fa88f", skinDark: "#3d7261", cloth: "#5d4a2f", eye: "#b6ff4d" },
  },
  brute: {
    kind: "brute", faName: "بروت",
    hp: 150, speed: 40, damage: 24, hitCooldown: 1.1, radius: 27,
    coins: [5, 9], gemChance: 0.12, score: 40, minWave: 5, weight: (w) => 1 + w * 0.18,
    colors: { skin: "#4e7d46", skinDark: "#33522d", cloth: "#3d2f2f", eye: "#ff9d4d" },
  },
  exploder: {
    kind: "exploder", faName: "انفجاری",
    hp: 26, speed: 96, damage: 30, hitCooldown: 9, radius: 15,
    coins: [2, 4], gemChance: 0.05, score: 30, minWave: 6, weight: (w) => 1.2 + w * 0.15,
    colors: { skin: "#c9b458", skinDark: "#8f7f2f", cloth: "#7a2e2e", eye: "#ff2e2e" },
  },
  tank: {
    kind: "tank", faName: "تانک زامبی",
    hp: 300, speed: 30, damage: 30, hitCooldown: 1.2, radius: 30,
    coins: [8, 13], gemChance: 0.18, score: 70, minWave: 8, weight: (w) => 0.6 + w * 0.08,
    colors: { skin: "#5e7a8a", skinDark: "#3c5260", cloth: "#2f3a44", eye: "#4dd2ff" },
  },
  summoner: {
    kind: "summoner", faName: "احضارکننده",
    hp: 60, speed: 42, damage: 10, hitCooldown: 1.0, radius: 18,
    coins: [4, 7], gemChance: 0.15, score: 60, minWave: 9, weight: (w) => 0.5 + w * 0.06,
    colors: { skin: "#8a6fc9", skinDark: "#5e4a8f", cloth: "#2e2440", eye: "#e14dff" },
  },
  ghost: {
    kind: "ghost", faName: "شبح",
    hp: 40, speed: 118, damage: 14, hitCooldown: 0.8, radius: 15,
    coins: [3, 6], gemChance: 0.1, score: 45, minWave: 11, weight: (w) => 0.8 + w * 0.1,
    colors: { skin: "#cfe8e0", skinDark: "#93b8ae", cloth: "#3a4a48", eye: "#7dfff2" },
  },
  stalker: {
    kind: "stalker", faName: "کمین‌گر",
    hp: 30, speed: 104, damage: 14, hitCooldown: 1.05, radius: 15,
    coins: [3, 5], gemChance: 0.06, score: 26, minWave: 3, weight: (w) => 1.7 + w * 0.23,
    colors: { skin: "#af658a", skinDark: "#6d335d", cloth: "#4b254e", eye: "#ffd4ee" },
  },
  warden: {
    kind: "warden", faName: "پاسبان سرد",
    hp: 86, speed: 51, damage: 13, hitCooldown: 1.05, radius: 22,
    coins: [5, 8], gemChance: 0.12, score: 43, minWave: 7, weight: (w) => 1 + w * 0.13,
    colors: { skin: "#82a4b9", skinDark: "#405b8a", cloth: "#293854", eye: "#94efff" },
  },
  lurker: {
    kind: "lurker", faName: "خزندهٔ سایه",
    hp: 32, speed: 117, damage: 15, hitCooldown: 0.94, radius: 15,
    coins: [3, 5], gemChance: 0.065, score: 24, minWave: 2, weight: (w) => 2.5 + w * 0.145,
    colors: { skin: "#4f5968", skinDark: "#2b323d", cloth: "#1a2029", eye: "#ff3b4e" },
  },
  carrier: {
    kind: "carrier", faName: "ناقل بار",
    hp: 74, speed: 49, damage: 10, hitCooldown: 1.18, radius: 20,
    coins: [6, 9], gemChance: 0.14, score: 44, minWave: 4, weight: (w) => 1.45 + w * 0.13,
    colors: { skin: "#5e747c", skinDark: "#324249", cloth: "#1f2a30", eye: "#ff9f43" },
  },
  shielder: {
    kind: "shielder", faName: "سپردار",
    hp: 72, speed: 54, damage: 14, hitCooldown: 0.95, radius: 20,
    coins: [4, 7], gemChance: 0.1, score: 34, minWave: 3, weight: (w) => 1.6 + w * 0.17,
    colors: { skin: "#5c6d7e", skinDark: "#394857", cloth: "#283340", eye: "#ff9f43" },
  },
  screecher: {
    kind: "screecher", faName: "جیغ‌کش", hp: 39, speed: 59, damage: 14, hitCooldown: 1.15,
    radius: 16, coins: [4, 7], gemChance: 0.07, score: 44, minWave: 21, weight: () => 0,
    colors: { skin: "#e5aa6f", skinDark: "#895237", cloth: "#412e42", eye: "#fff2c2" },
  },
  brood: {
    kind: "brood", faName: "مادرِ لارو", hp: 86, speed: 53, damage: 16, hitCooldown: 1.10,
    radius: 23, coins: [6, 9], gemChance: 0.10, score: 58, minWave: 33, weight: () => 0,
    colors: { skin: "#bf8857", skinDark: "#744728", cloth: "#512942", eye: "#fcb1d5" },
  },
  mirage: {
    kind: "mirage", faName: "سراب‌رو", hp: 34, speed: 129, damage: 16, hitCooldown: 1.00,
    radius: 14, coins: [4, 7], gemChance: 0.09, score: 51, minWave: 47, weight: () => 0,
    colors: { skin: "#7ed3ff", skinDark: "#437393", cloth: "#272e5f", eye: "#c5efff" },
  },
  glacier: {
    kind: "glacier", faName: "یخ‌زره", hp: 99, speed: 66, damage: 18, hitCooldown: 0.98,
    radius: 23, coins: [5, 9], gemChance: 0.12, score: 64, minWave: 54, weight: () => 0,
    colors: { skin: "#7bc9d4", skinDark: "#316477", cloth: "#243847", eye: "#fcffff" },
  },
  bloom: {
    kind: "bloom", faName: "شکوفهٔ سمی", hp: 38, speed: 111, damage: 26, hitCooldown: 9,
    radius: 16, coins: [4, 7], gemChance: 0.08, score: 49, minWave: 65, weight: () => 0,
    colors: { skin: "#d197e8", skinDark: "#663c78", cloth: "#48375d", eye: "#eeff90" },
  },
  hunter: {
    kind: "hunter", faName: "شکارچیِ سپیده", hp: 52, speed: 145, damage: 19, hitCooldown: 0.84,
    radius: 16, coins: [6, 8], gemChance: 0.14, score: 68, minWave: 82, weight: () => 0,
    colors: { skin: "#bd5a71", skinDark: "#622c48", cloth: "#482039", eye: "#ffe291" },
  },
  boss: {
    kind: "boss", faName: "باس",
    hp: 950, speed: 34, damage: 32, hitCooldown: 1.2, radius: 40,
    coins: [40, 60], gemChance: 1, score: 300, minWave: 99, weight: () => 0,
    colors: { skin: "#4b5b73", skinDark: "#253042", cloth: "#151a24", eye: "#ff3b4e" },
  },
};

export const ZOMBIE_KINDS = Object.keys(ZOMBIES) as ZombieKind[];

// ---------------------------------------------------------------- bosses

export type BossAttack = "burst" | "charge" | "venom" | "beam" | "necro";

export interface BossDef {
  id: string;
  faName: string;
  title: string;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  coins: number;
  gems: number;
  score: number;
  attack: BossAttack;
  desc: string;
  colors: { skin: string; skinDark: string; cloth: string; eye: string; glow: string };
}

export const BOSSES: BossDef[] = [
  {
    id: "gravos", faName: "شبح شبکه", title: "فرماندهٔ خاموشی",
    hp: 950, speed: 34, damage: 32, radius: 40, coins: 45, gems: 3, score: 300, attack: "burst",
    desc: "وابسته به مسیر برق؛ در فاز ۲ فریب و حلقهٔ دوتایی دارد",
    colors: { skin: "#4b5b73", skinDark: "#253042", cloth: "#151a24", eye: "#ff3b4e", glow: "#ff3b4e" },
  },
  {
    id: "brutus", faName: "بروتوس", title: "گاو نر زنجیربسته",
    hp: 1250, speed: 40, damage: 40, radius: 44, coins: 55, gems: 4, score: 380, attack: "charge",
    desc: "یورش قفل‌شده، هجوم دوم در فاز خشم، فرصت ضربه پس از توقف",
    colors: { skin: "#a85f5f", skinDark: "#703a3a", cloth: "#36212a", eye: "#ffb02e", glow: "#ffb02e" },
  },
  {
    id: "venom", faName: "ولنوما", title: "ملکهٔ زهر",
    hp: 1100, speed: 38, damage: 26, radius: 42, coins: 60, gems: 5, score: 420, attack: "venom",
    desc: "گوی‌های سمی با دو زمان فرود و مسیرهای باز میان آن‌ها",
    colors: { skin: "#5fa84e", skinDark: "#38702c", cloth: "#1f3620", eye: "#b6ff4d", glow: "#b6ff4d" },
  },
  {
    id: "titan", faName: "تایتان", title: "غول ماشین‌ساز",
    hp: 1500, speed: 32, damage: 36, radius: 46, coins: 70, gems: 6, score: 500, attack: "beam",
    desc: "پرتوی ثابت یا دوشاخه؛ موانع جلوی پرتو را می‌گیرند",
    colors: { skin: "#5f7a94", skinDark: "#3a4e66", cloth: "#1c2630", eye: "#4dd2ff", glow: "#4dd2ff" },
  },
  {
    id: "necro", faName: "نکرو", title: "کاهن مرگ",
    hp: 1350, speed: 36, damage: 30, radius: 42, coins: 80, gems: 8, score: 600, attack: "necro",
    desc: "سپر پیوندی با پاسبان شکننده؛ کشتن پاسبان سپر را می‌شکند",
    colors: { skin: "#4e6e8a", skinDark: "#2c4a66", cloth: "#141e2e", eye: "#7de3ff", glow: "#7de3ff" },
  },
];

// ---------------------------------------------------------------- maps

export interface MapObstacle { x: number; y: number; w: number; h: number }

export interface MapDef {
  id: string;
  faName: string;
  faSub: string;
  floor: string;
  grid: string;
  wall: string;
  wallGlow: string;
  decoColors: string[];
  obstacleColor: string;
  obstacleTop: string;
  lightColor: string;
  /** deterministic obstacle layouts, one per stage visit (cycles) */
  obstacles: MapObstacle[];
}

const OBS_SETS: MapObstacle[][] = [
  [
    { x: 500, y: 380, w: 220, h: 70 }, { x: 1850, y: 380, w: 220, h: 70 },
    { x: 500, y: 1350, w: 220, h: 70 }, { x: 1850, y: 1350, w: 220, h: 70 },
    { x: 1200, y: 830, w: 200, h: 140 },
  ],
  [
    { x: 380, y: 500, w: 90, h: 320 }, { x: 2130, y: 500, w: 90, h: 320 },
    { x: 760, y: 200, w: 340, h: 80 }, { x: 1500, y: 1520, w: 340, h: 80 },
    { x: 1180, y: 540, w: 240, h: 90 }, { x: 1180, y: 1170, w: 240, h: 90 },
  ],
  [
    { x: 640, y: 640, w: 130, h: 130 }, { x: 1830, y: 640, w: 130, h: 130 },
    { x: 640, y: 1030, w: 130, h: 130 }, { x: 1830, y: 1030, w: 130, h: 130 },
    { x: 1235, y: 300, w: 130, h: 200 }, { x: 1235, y: 1300, w: 130, h: 200 },
  ],
  [
    { x: 300, y: 900, w: 420, h: 80 }, { x: 1880, y: 900, w: 420, h: 80 },
    { x: 900, y: 250, w: 80, h: 380 }, { x: 1620, y: 1170, w: 80, h: 380 },
    { x: 1200, y: 760, w: 200, h: 80 }, { x: 1200, y: 980, w: 200, h: 80 },
  ],
];

export const MAPS: MapDef[] = [
  {
    id: "city", faName: "شهر خاموش", faSub: "Blackout City",
    floor: "#10151d", grid: "rgba(46,230,214,0.07)", wall: "#232e3c", wallGlow: "rgba(46,230,214,0.32)",
    decoColors: ["#171f2b", "#1e2736", "#141b25", "#242f40", "#111720"],
    obstacleColor: "#1d2430", obstacleTop: "#2c3647",
    lightColor: "rgba(46,230,214,0.10)",
    obstacles: OBS_SETS[0],
  },
  {
    id: "forest", faName: "جنگل مرده", faSub: "Dead Forest",
    floor: "#0d1611", grid: "rgba(110,231,160,0.05)", wall: "#274a33", wallGlow: "rgba(110,231,160,0.3)",
    decoColors: ["#16281c", "#1d3626", "#122017", "#22402c", "#0f1c14"],
    obstacleColor: "#2e4632", obstacleTop: "#3f6244",
    lightColor: "rgba(140,255,180,0.09)",
    obstacles: OBS_SETS[1],
  },
  {
    id: "desert", faName: "بیابان سایه", faSub: "Shadow Desert",
    floor: "#181208", grid: "rgba(255,176,46,0.05)", wall: "#4d3a1e", wallGlow: "rgba(255,176,46,0.32)",
    decoColors: ["#241a0c", "#2e2210", "#1d1509", "#382a12", "#151005"],
    obstacleColor: "#4a3a1e", obstacleTop: "#6b5326",
    lightColor: "rgba(255,200,120,0.09)",
    obstacles: OBS_SETS[2],
  },
  {
    id: "lab", faName: "آزمایشگاه صفر", faSub: "Lab Zero",
    floor: "#0a0e16", grid: "rgba(180,107,255,0.07)", wall: "#3a2c52", wallGlow: "rgba(180,107,255,0.35)",
    decoColors: ["#141824", "#1a1c2e", "#101420", "#221a38", "#0c0f18"],
    obstacleColor: "#241d38", obstacleTop: "#3a2e5c",
    lightColor: "rgba(200,160,255,0.10)",
    obstacles: OBS_SETS[3],
  },
  {
    id: "foundry", faName: "ریخته‌گری قرمز", faSub: "Red Foundry",
    floor: "#1d1011", grid: "rgba(255,123,78,0.07)", wall: "#643228", wallGlow: "rgba(255,102,63,0.37)",
    decoColors: ["#48251d", "#32181d", "#2f2023", "#5a3024"],
    obstacleColor: "#432520", obstacleTop: "#724035", lightColor: "rgba(255,123,78,0.11)",
    obstacles: [
      { x: 420, y: 460, w: 730, h: 115 }, { x: 1460, y: 1240, w: 730, h: 115 },
      { x: 1820, y: 310, w: 135, h: 585 }, { x: 640, y: 905, w: 135, h: 555 },
      { x: 1215, y: 870, w: 110, h: 110 }, { x: 250, y: 1220, w: 135, h: 110 },
    ],
  },
  {
    id: "harbor", faName: "بندر مه‌آلود", faSub: "Fog Harbor",
    floor: "#10191f", grid: "rgba(133,222,215,0.09)", wall: "#2b4952", wallGlow: "rgba(141,214,209,0.3)",
    decoColors: ["#20353a", "#324147", "#223942", "#2b4d46"],
    obstacleColor: "#324049", obstacleTop: "#546269", lightColor: "rgba(141,219,207,0.11)",
    obstacles: [
      { x: 410, y: 320, w: 620, h: 110 }, { x: 1080, y: 635, w: 540, h: 100 },
      { x: 1450, y: 1150, w: 680, h: 110 }, { x: 2250, y: 590, w: 100, h: 540 },
      { x: 440, y: 925, w: 105, h: 590 }, { x: 1010, y: 1375, w: 230, h: 90 },
    ],
  },

];

// ---------------------------------------------------------------- in-run upgrades

export type SynergyPath = "chain" | "crowd" | "precision";

export const SYNERGY_META: Record<SynergyPath, { faName: string; color: string; desc: string }> = {
  chain: { faName: "مسیر زنجیره‌ای", color: "#2ee6d6", desc: "نشانه‌گذاری و قوس برق محدود" },
  crowd: { faName: "مسیر کنترل جمعیت", color: "#6ee7a0", desc: "یخ‌زدگی، شکست و عقب‌راندن" },
  precision: { faName: "مسیر دقت و زمان‌بندی", color: "#ffd24d", desc: "بحرانی پس از دَش و بازگشت تیر" },
};

export interface UpgradeDef {
  id: string;
  faName: string;
  icon: string;
  desc: string;
  max: number;
  baseCost: number;
  costMul: number;
  category?: "mod" | "stat";
  tagFa?: string;
  synergyPath?: SynergyPath;
  synergyRequires?: string[];
}

export const UPGRADES: UpgradeDef[] = [
  { id: "dash_nova",      faName: "موجِ دَش",      icon: "NVA", category: "mod",  tagFa: "مسیر کنترل",     synergyPath: "crowd",     synergyRequires: ["frost_nova"],                   desc: "دَش موج انفجار می‌زند و ۲ تیر پر می‌کند",        max: 3, baseCost: 95,  costMul: 1.75 },
  { id: "close_quarters", faName: "جنگ نزدیک",    icon: "CQC", category: "mod",  tagFa: "مسیر کنترل",     synergyPath: "crowd",     synergyRequires: ["shatter_crowd"],                desc: "زیر ۱۸۰px آسیب+۳۵٪ و ضربهٔ عقب‌ران (برد−۱۵٪)",    max: 3, baseCost: 90,  costMul: 1.75 },
  { id: "shrapnel",       faName: "ترکش انفجاری", icon: "SHP", category: "mod",  tagFa: "مسیر زنجیره‌ای",  synergyPath: "chain",     synergyRequires: ["chain_arc"],                    desc: "هر کشتار ۳ ترکش برّنده به اطراف می‌پاشد",        max: 3, baseCost: 110, costMul: 1.8 },
  { id: "overclock",      faName: "خشابِ آخر",    icon: "OVC", category: "mod",  tagFa: "مسیر دقت",       synergyPath: "precision", synergyRequires: ["tempo_shot", "crit_echo"],      desc: "۲۵٪ آخر خشاب: شلیک+۳۰٪، بحرانی+۲۰٪، ریلود سریع",  max: 3, baseCost: 100, costMul: 1.75 },
  { id: "tesla_coil",     faName: "حلقهٔ دفاعی",  icon: "COIL", category: "mod", tagFa: "مسیر زنجیره‌ای",  synergyPath: "chain",     synergyRequires: ["chain_arc"],                    desc: "هر ۱.۸ث صاعقهٔ خودکار به دشمن نزدیک می‌زند",      max: 3, baseCost: 115, costMul: 1.8 },
  { id: "chain_mark",     faName: "نشان زنجیره",  icon: "MRK", category: "mod",  tagFa: "ترکیب زنجیره‌ای", synergyPath: "chain",     synergyRequires: ["chain_arc"],                    desc: "شلیک هدف را ۴ث نشان‌دار می‌کند؛ مرگش موج محدود می‌زند", max: 3, baseCost: 105, costMul: 1.78 },
  { id: "chain_arc",      faName: "قوس زنجیره‌ای", icon: "ARC", category: "mod",  tagFa: "ترکیب زنجیره‌ای", synergyPath: "chain",     synergyRequires: ["chain_mark", "shrapnel", "tesla_coil"], desc: "کشتار هدف نشان‌دار قوس محدود به حداکثر ۵ دشمن می‌پراند", max: 3, baseCost: 120, costMul: 1.82 },
  { id: "frost_nova",     faName: "موج یخی",      icon: "FRZ", category: "mod",  tagFa: "ترکیب کنترل",    synergyPath: "crowd",     synergyRequires: ["shatter_crowd", "dash_nova"],   desc: "دَش و برخورد نزدیک دشمنان را ۱.۸ث یخ‌زده و کند می‌کند", max: 3, baseCost: 100, costMul: 1.75 },
  { id: "shatter_crowd",  faName: "شکست یخی",     icon: "SHT", category: "mod",  tagFa: "ترکیب کنترل",    synergyPath: "crowd",     synergyRequires: ["frost_nova", "close_quarters"], desc: "دشمن یخ‌زده +۲۸٪ آسیب می‌خورد و مرگش جمع را عقب می‌راند", max: 3, baseCost: 115, costMul: 1.8 },
  { id: "tempo_shot",     faName: "ریتم دقیق",    icon: "TMP", category: "mod",  tagFa: "ترکیب دقت",      synergyPath: "precision", synergyRequires: ["crit_echo", "overclock"],       desc: "پس از دَش و در تیرهای آخر، شانس و آسیب بحرانی بیشتر می‌شود", max: 3, baseCost: 105, costMul: 1.75 },
  { id: "crit_echo",      faName: "پژواک بحرانی", icon: "ECH", category: "mod",  tagFa: "ترکیب دقت",      synergyPath: "precision", synergyRequires: ["tempo_shot", "overclock"],      desc: "ضربهٔ بحرانی ۱ تیر برمی‌گرداند (هر ۰.۶۵ث) و ترکیب را می‌افزاید", max: 3, baseCost: 125, costMul: 1.82 },
  { id: "dmg",            faName: "آسیب ×",        icon: "DMG", category: "stat", tagFa: "قدرت پایه",   desc: "آسیب همه سلاح‌ها +۱۵٪",                           max: 8, baseCost: 60,  costMul: 1.55 },
  { id: "rate",           faName: "سرعت شلیک",     icon: "RPM", category: "stat", tagFa: "آتش مداوم",   desc: "سرعت شلیک +۱۲٪",                                  max: 8, baseCost: 70,  costMul: 1.55 },
  { id: "speed",          faName: "چابکی",         icon: "SPD", category: "stat", tagFa: "تحرک",        desc: "سرعت حرکت +۸٪",                                   max: 5, baseCost: 50,  costMul: 1.6 },
  { id: "hp",             faName: "جان سخت",       icon: "HP",  category: "stat", tagFa: "بقا",         desc: "حداکثر جان +۲۵ و ۱۵ جان فعلی",                    max: 5, baseCost: 80,  costMul: 1.7 },
  { id: "magnet",         faName: "مغناطیس",       icon: "MAG", category: "stat", tagFa: "اقتصاد",      desc: "جذابیت غنائم +۴۰٪",                               max: 4, baseCost: 55,  costMul: 1.7 },
  { id: "multi",          faName: "چندتیر",        icon: "+1",  category: "mod",  tagFa: "پوشش میدان",  desc: "یک گلوله اضافه به هر شلیک",                       max: 3, baseCost: 220, costMul: 2.0 },
  { id: "crit",           faName: "ضربهٔ بحرانی",  icon: "CRT", category: "stat", tagFa: "بحرانی",      desc: "+۷٪ شانس ضربه دولبر (۲.۲×)",                      max: 5, baseCost: 120, costMul: 1.75 },
  { id: "pierce",         faName: "نفوذ",          icon: "PRC", category: "mod",  tagFa: "عبور از صف",  desc: "گلوله‌ها +۱ نفوذ",                                max: 3, baseCost: 145, costMul: 1.9 },
  { id: "regen",          faName: "ترمیم",         icon: "RGN", category: "stat", tagFa: "بقا",         desc: "پس از ۶ ثانیه بدون آسیب، +۰.۳۵ جان/ثانیه",         max: 4, baseCost: 130, costMul: 1.8 },
  { id: "dash",           faName: "دش سریع",       icon: "DSH", category: "stat", tagFa: "تحرک",        desc: "کول‌داون دش −۱۰٪",                                max: 4, baseCost: 100, costMul: 1.7 },
];

/** Cost of upgrade level `level` (0-based next purchase). */
export function upgradeCost(def: UpgradeDef, owned: number): number {
  return Math.round(def.baseCost * Math.pow(def.costMul, owned));
}

// ---------------------------------------------------------------- perks (choose 1 of 3 after each wave)

export interface PerkDef {
  id: string;
  faName: string;
  icon: string;
  desc: string;
}

export const PERKS: PerkDef[] = [
  { id: "vampire",  faName: "خون‌آشام",   icon: "🩸", desc: "هر کشتار ۰.۳ جان برمی‌گرداند" },
  { id: "merchant", faName: "تاجر",      icon: "🪙", desc: "سکهٔ زامبی‌ها +۲۵٪" },
  { id: "feet",     faName: "پاهای سبک", icon: "👟", desc: "سرعت حرکت +۱۰٪" },
  { id: "thorns",   faName: "خارها",     icon: "🌵", desc: "مهاجمان ۱۲ آسیب می‌گیرند" },
  { id: "doubler",  faName: "دست چپ",    icon: "✌️", desc: "۱۸٪ شانس شلیک دوبل رایگان" },
  { id: "greed",    faName: "چشم عقاب",  icon: "🧲", desc: "شعاع جذب غنائم +۶۰٪" },
  { id: "hunter",   faName: "شکارچی",    icon: "🎯", desc: "آسیب به باس‌ها +۱۵٪" },
  { id: "tough",    faName: "پوست سنگی", icon: "🛡️", desc: "آسیب ورودی −۱۰٪" },
  { id: "lucky",    faName: "اقبال",     icon: "🍀", desc: "شانس افتادن جم و کیت +دوبرابر" },
];

// ---------------------------------------------------------------- talents (meta progression, per profile)

export type TalentBranch = "offense" | "defense" | "utility";

export interface TalentDef {
  id: string;
  branch: TalentBranch;
  faName: string;
  icon: string;
  desc: string;
  max: number;
  /** effect per level, % unless noted */
  per: number;
}

export const TALENTS: TalentDef[] = [
  { id: "t_dmg",    branch: "offense", faName: "خشم",        icon: "🔥", desc: "آسیب همه سلاح‌ها +۴٪ در هر سطح",  max: 5, per: 4 },
  { id: "t_crit",   branch: "offense", faName: "دقت مرگبار", icon: "🎯", desc: "شانس ضربهٔ بحرانی +۲٪ در هر سطح", max: 5, per: 2 },
  { id: "t_rate",   branch: "offense", faName: "ماشهٔ سریع", icon: "⚡", desc: "سرعت شلیک +۳٪ در هر سطح",       max: 5, per: 3 },
  { id: "t_hp",     branch: "defense", faName: "بدن آهنی",   icon: "❤️", desc: "حداکثر جان +۶ در هر سطح",        max: 5, per: 6 },
  { id: "t_armor",  branch: "defense", faName: "زره",        icon: "🛡️", desc: "کاهش آسیب ورودی +۲٪ در هر سطح",  max: 5, per: 2 },
  { id: "t_regen",  branch: "defense", faName: "جان‌بخش",    icon: "💚", desc: "پس از ۶ ثانیه بدون آسیب، +۰.۱۲ جان/ثانیه", max: 4, per: 0.12 },
  { id: "t_coin",   branch: "utility", faName: "دست طلایی",  icon: "🪙", desc: "سکهٔ بیشتر +۸٪ در هر سطح",       max: 5, per: 8 },
  { id: "t_xp",     branch: "utility", faName: "ذهن تیز",    icon: "🧠", desc: "تجربهٔ بیشتر +۱۰٪ در هر سطح",    max: 5, per: 10 },
  { id: "t_dashcast", branch: "offense", faName: "هجوم دقیق", icon: "↗", desc: "آسیب شلیک نخست بعد از دش +۱۰٪ در هر سطح", max: 4, per: 10 },
  { id: "t_triage", branch: "utility", faName: "امدادگر", icon: "✚", desc: "کیت سلامت و درمان فروشگاه +۳ جان در هر سطح", max: 4, per: 3 },
  { id: "t_dash",   branch: "utility", faName: "باد",        icon: "💨", desc: "کول‌داون دش −۴٪ در هر سطح",      max: 4, per: 4 },
];

export const TALENT_BRANCH_META: Record<TalentBranch, { faName: string; color: string }> = {
  offense: { faName: "حمله", color: "#ff6b6b" },
  defense: { faName: "دفاع", color: "#6ee7a0" },
  utility: { faName: "کاربردی", color: "#3ec6ff" },
};

/** XP needed to go from `level` to the next. */
export function xpNeed(level: number): number {
  return Math.round(45 * Math.pow(level, 1.32));
}

// ---------------------------------------------------------------- waves / stages

/** HP/speed scaling per wave for zombies. */
export function waveScale(wave: number): { hpMul: number; speedMul: number } {
  return {
    hpMul: 1 + (Math.min(wave, 20) - 1) * 0.15 + Math.pow(Math.max(0, Math.min(wave, 20) - 6), 1.35) * 0.05 + 3.9 * (1 - Math.exp(-Math.max(0, wave - 20) / 26)),
    speedMul: Math.min(1.54, 1 + (wave - 1) * 0.027),
  };
}

/** Which zombie kinds appear from which wave, with weights. */
export function waveComposition(wave: number): Array<{ kind: ZombieKind; weight: number }> {
  const comp: Array<{ kind: ZombieKind; weight: number }> = [];
  for (const kind of ZOMBIE_KINDS) {
    const def = ZOMBIES[kind];
    const weight = def.weight(wave);
    if (wave >= def.minWave && weight > 0) comp.push({ kind, weight });
  }
  return comp;
}

export function isBossWave(wave: number): boolean {
  return wave % 5 === 0;
}

export function bossForWave(wave: number): BossDef {
  const tier = wave / 5 - 1;
  return BOSSES[tier % BOSSES.length];
}

/** Total zombies in a wave (boss waves add the boss on top). */
export function waveSize(wave: number): number {
  return Math.min(146, 12 + wave * 9);
}

/** Stage = block of 5 waves; map cycles per stage. */
export function stageForWave(wave: number): number {
  return Math.ceil(wave / 5);
}

export function mapForStage(stage: number): MapDef {
  const order = [0, 4, 1, 5, 2, 3];
  return MAPS[order[(stage - 1) % order.length]];
}

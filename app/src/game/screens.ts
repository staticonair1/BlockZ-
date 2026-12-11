import { radioCaption } from "./circuitRadioCaptions";
import { combatPathById } from "./combatBuilds";
import { SECTOR_INTRO } from "./sectorIntro";
/**
 * screens.ts — all menu / overlay screens, drawn through the responsive Ui toolkit.
 * Long screens use a scroll region (drag or wheel); fixed header + footer never overlap content.
 */
import type { Game } from "./game";
import { Ui, gridCols } from "./ui";
import {
  CHARACTERS, WEAPONS, UPGRADES, TALENTS, TALENT_BRANCH_META, SKINS, DIFFICULTIES, BOOSTERS, CRATES, MUTATORS,
  DAILY_REWARDS, ACHIEVEMENTS, PERKS, RARITY_META, WEAPON_MAX_LEVEL, weaponLevelMul, weaponUpgradeCost, upgradeCost, xpNeed,
  type Price, type CharacterDef,
} from "./data";
import { CAMPAIGN_MAPS, CAMPAIGN_WAVES, CONTRACTS, DIRECTIVES, ROLES, isUnlocked, sectorDef } from "./campaign";
import { PROFILE_COLORS } from "./profiles";
import { drawHumanoid, drawGunIcon } from "./sprites";

const MENU_STATES = new Set(["campaign", "campaignWon", "circuitBrief", "sectorIntro", "profile", "profileNew", "profileEdit", "title", "select", "arsenal", "talents", "store", "missions", "settings"]);

export function renderScreens(ui: Ui, g: Game): void {
  const c = ui.ctx;
  const s = g.state;
  if (MENU_STATES.has(s)) { c.fillStyle = "rgba(5,8,14,0.80)"; c.fillRect(0, 0, ui.VW, ui.VH); }
  else if (s === "paused" || s === "perk" || s === "shop" || s === "gameover") { c.fillStyle = s === "gameover" ? "rgba(20,0,4,0.7)" : "rgba(4,7,12,0.72)"; c.fillRect(0, 0, ui.VW, ui.VH); }
  switch (s) {
    case "sectorIntro": screenSectorIntro(ui,g); break;
    case "profile": screenProfile(ui, g); break;
    case "profileNew": case "profileEdit": screenProfileEdit(ui, g); break;
    case "title": screenTitle(ui, g); break;
    case "campaign": case "campaignWon": screenCampaign(ui, g); break;
    case "circuitBrief": screenCircuitBrief(ui, g); break;
    case "select": screenSelect(ui, g); break;
    case "arsenal": screenArsenal(ui, g); break;
    case "talents": screenTalents(ui, g); break;
    case "store": screenStore(ui, g); break;
    case "missions": screenMissions(ui, g); break;
    case "settings": screenSettings(ui, g); break;
    case "perk": screenPerk(ui, g); break;
    case "shop": screenShop(ui, g); break;
    case "paused": screenPaused(ui, g); break;
    case "gameover": screenGameover(ui, g); break;
    default: break;
  }
  if (s !== "playing") drawToasts(ui, g);
  drawReveal(ui, g);
}

// ================================================================ shared pieces

function priceLabel(p: Price): string {
  const parts: string[] = [];
  if (p.coins) parts.push(`${p.coins.toLocaleString("en-US")} 🪙`);
  if (p.gems) parts.push(`${p.gems} 💎`);
  return parts.join("  ") || "رایگان";
}

/** Header with back button, title, currency chips. Returns the y where content may start. */
function header(ui: Ui, g: Game, title: string, back: (() => void) | null, showMoney = true): number {
  const { VW, safe } = ui;
  const narrow = VW < 600;
  let y = safe.t;
  if (back) ui.button(safe.l, y, 74, 34, "‹ بازگشت", back, { color: "#3b4658", textColor: "#fff", size: 13 });
  const tx = back ? VW / 2 : VW / 2;
  ui.text(title, tx, y + 17, { size: narrow ? 16 : 20, color: "#fff", align: "center", maxW: VW - 2 * (safe.l + 90) });
  if (showMoney && !narrow) {
    const gw = ui.measure(String(g.wallet.gems), 14) + 40;
    const cw = ui.measure(Math.floor(g.wallet.coins).toLocaleString("en-US"), 14) + 40;
    ui.chip(VW - safe.r - gw, y + 3, "◆", String(g.wallet.gems), "#c084ff", 28);
    ui.chip(VW - safe.r - gw - 8 - cw, y + 3, "$", Math.floor(g.wallet.coins).toLocaleString("en-US"), "#ffd24d", 28);
    return y + 44;
  }
  if (showMoney) {
    const gw = ui.measure(String(g.wallet.gems), 13) + 38;
    const cw = ui.measure(Math.floor(g.wallet.coins).toLocaleString("en-US"), 13) + 38;
    ui.chip(VW / 2 - (gw + cw + 8) / 2, y + 40, "$", Math.floor(g.wallet.coins).toLocaleString("en-US"), "#ffd24d", 24);
    ui.chip(VW / 2 - (gw + cw + 8) / 2 + cw + 8, y + 40, "◆", String(g.wallet.gems), "#c084ff", 24);
    return y + 72;
  }
  return y + 44;
}

function difficultyLabel(id: string): string {
  return DIFFICULTIES.find(d => d.id === id)?.faName ?? DIFFICULTIES[0].faName;
}

function contentBox(ui: Ui): { x: number; w: number } {
  const pad = Math.max(ui.safe.l, ui.safe.r, 14);
  const w = Math.min(ui.VW - pad * 2, 1000);
  return { x: (ui.VW - w) / 2, w };
}

function sectionTitle(ui: Ui, x: number, y: number, s: string, sub?: string): void {
  ui.text(s, x, y + 9, { size: 15, color: "#9fe9ff" });
  if (sub) ui.text(sub, x + ui.measure(s, 15) + 10, y + 10, { size: 11, color: "#7a8799", bold: false });
}

function tabs(ui: Ui, g: Game, x: number, y: number, w: number, labels: string[]): void {
  const n = labels.length, gap = 6, tw = (w - gap * (n - 1)) / n;
  labels.forEach((l, i) => {
    const on = g.tab === i;
    ui.button(x + i * (tw + gap), y, tw, 32, l, () => { g.tab = i; g.scrollY = 0; g.audio.sfx("ui"); }, { color: on ? "#35e0b0" : "#2a3444", textColor: on ? "#06130f" : "#cbd5e1", size: 12 });
  });
}

function drawPortrait(ui: Ui, g: Game, def: CharacterDef, cx: number, baseY: number, scale: number, weaponId?: string): void {
  const c = ui.ctx;
  const w = WEAPONS.find((x) => x.id === (weaponId ?? g.selectedWeapon)) ?? WEAPONS[0];
  c.save();
  c.translate(cx, baseY);
  c.globalAlpha = 0.35; c.fillStyle = "#000"; c.beginPath(); c.ellipse(0, 2, 16 * scale, 6 * scale, 0, 0, 7); c.fill(); c.globalAlpha = 1;
  drawHumanoid(c, { colors: g.charColorsFor(def), hat: def.hat, aim: 0.25 + Math.sin(g.time * 0.8) * 0.25, walkPhase: 0, moving: false, hurt: 0, scale, gun: w.model, gunColor: w.color, time: g.time, spin: g.time * 6 });
  c.restore();
}

function statLine(ui: Ui, x: number, y: number, w: number, label: string, frac: number, color: string): void {
  ui.text(label, x, y, { size: 10, color: "#9aa4b2", bold: false });
  ui.bar(x + 44, y - 3, w - 44, 6, frac, color);
}

// ================================================================ profile screens

function screenProfile(ui: Ui, g: Game): void {
  const top = header(ui, g, "انتخاب کاربر", g.profiles.current ? () => g.go("title") : null, false);
  const { x, w } = contentBox(ui);
  const bottom = ui.VH - ui.safe.b - 56;
  ui.beginScroll(top, bottom);
  const { cols, w: cw } = gridCols(w, 260, 12, 3);
  let y = top + 4, col = 0;
  g.profiles.list.forEach((p) => {
    const d = g.profiles.readSave(p.id);
    const cx = x + col * (cw + 12);
    const cur = p.id === g.profiles.currentId;
    ui.panel(cx, y, cw, 92, { border: cur ? p.color : undefined, glow: cur ? p.color : undefined, fill: "#101826" });
    const c = ui.ctx;
    c.fillStyle = p.color; c.beginPath(); c.arc(cx + 30, y + 32, 20, 0, 7); c.fill();
    ui.text(p.name.slice(0, 1).toUpperCase(), cx + 30, y + 33, { size: 20, color: "#081018", align: "center" });
    ui.text(p.name, cx + 60, y + 20, { size: 15, maxW: cw - 70 });
    ui.text(`سطح ${d.level} · بهترین موج ${d.bestWave}`, cx + 60, y + 40, { size: 11, color: "#9aa4b2", bold: false, maxW: cw - 70 });
    ui.text(`🪙 ${d.coins.toLocaleString("en-US")}   💎 ${d.gems}`, cx + 60, y + 58, { size: 11, color: "#ffd24d", bold: false });
    ui.hit(cx, y, cw, 62, () => g.switchProfile(p.id));
    const bw = (cw - 24 - 8) / 2;
    if (g.confirmDelete === p.id) {
      ui.button(cx + 12, y + 66, bw, 20, "حذف قطعی", () => g.deleteProfile(p.id), { color: "#c23a3a", textColor: "#fff", size: 11 });
      ui.button(cx + 20 + bw, y + 66, bw, 20, "انصراف", () => { g.confirmDelete = ""; }, { color: "#3b4658", textColor: "#fff", size: 11 });
    } else {
      ui.button(cx + 12, y + 66, bw, 20, "ویرایش", () => { g.editId = p.id; g.newName = p.name; g.newColor = p.color; g.go("profileEdit"); }, { color: "#3b4658", textColor: "#fff", size: 11 });
      ui.button(cx + 20 + bw, y + 66, bw, 20, "حذف", () => { g.confirmDelete = p.id; }, { color: "#5a2a30", textColor: "#fff", size: 11 });
    }
    col++;
    if (col >= cols) { col = 0; y += 102; }
  });
  if (col !== 0) y += 102;
  ui.endScroll(y);
  ui.footer(56);
  ui.button(ui.VW / 2 - 130, ui.VH - ui.safe.b - 48, 260, 44, "＋ کاربر جدید", () => { g.newName = "قهرمان"; g.newColor = PROFILE_COLORS[g.profiles.list.length % PROFILE_COLORS.length]; g.go("profileNew"); g.audio.sfx("ui"); }, { size: 16 });
}

function screenProfileEdit(ui: Ui, g: Game): void {
  const editing = g.state === "profileEdit";
  const top = header(ui, g, editing ? "ویرایش کاربر" : "کاربر جدید", () => g.go("profile"), false);
  const bw = Math.min(460, ui.VW - 28), bx = ui.VW / 2 - bw / 2;
  let y = top + 14;
  ui.text("نام قهرمان", bx, y + 8, { size: 13, color: "#9fe9ff" });
  y += 24;
  ui.panel(bx, y, bw, 52, { fill: "#0c121b", border: g.newColor });
  const blink = Math.floor(g.time * 2) % 2 === 0 ? "|" : "";
  ui.text(g.newName + blink, bx + 16, y + 27, { size: 20, color: "#fff", maxW: bw - 32 });
  ui.hit(bx, y, bw, 52, () => { g.audio.sfx("ui"); g.requestText?.(g.newName, (s) => { g.newName = s.slice(0, 14); }); });
  y += 66;
  ui.text("برای تایپ، روی کادر بزن (کیبورد گوشی باز می‌شود)", bx, y, { size: 11, color: "#7a8799", bold: false, maxW: bw });
  y += 26;
  ui.text("رنگ پروفایل", bx, y + 8, { size: 13, color: "#9fe9ff" });
  y += 26;
  const sw = 34, gap = 10, per = Math.max(1, Math.floor((bw + gap) / (sw + gap)));
  PROFILE_COLORS.forEach((col, i) => {
    const cx = bx + (i % per) * (sw + gap), cy = y + Math.floor(i / per) * (sw + gap);
    ui.ctx.fillStyle = col; ui.rrect(cx, cy, sw, sw, 8); ui.ctx.fill();
    if (g.newColor === col) { ui.ctx.strokeStyle = "#fff"; ui.ctx.lineWidth = 3; ui.rrect(cx - 2, cy - 2, sw + 4, sw + 4, 10); ui.ctx.stroke(); }
    ui.hit(cx, cy, sw, sw, () => { g.newColor = col; g.audio.sfx("ui"); });
  });
  y += Math.ceil(PROFILE_COLORS.length / per) * (sw + gap) + 14;
  ui.button(bx, y, bw, 48, editing ? "ذخیره" : "ساخت و شروع", () => (editing ? g.finishEdit() : g.createProfile()), { size: 17 });
}

// ================================================================ title

function screenTitle(ui: Ui, g: Game): void {
  const { VW, VH, safe } = ui;
  const c = ui.ctx;
  // logo
  const ly = safe.t + (VH < 420 ? 34 : 56);
  c.save();
  const lg = c.createLinearGradient(0, ly - 30, 0, ly + 30);
  lg.addColorStop(0, "#9fffe0"); lg.addColorStop(1, "#35b0e0");
  c.font = `bold ${VH < 420 ? 40 : 58}px "Segoe UI",sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
  c.shadowColor = "#35e0b0"; c.shadowBlur = g.lowFx() ? 0 : 24; c.fillStyle = lg;
  c.fillText("BLOCKZ II", VW / 2, ly);
  c.restore();
  ui.text("شهر سقوط‌کرده — بقا تا آخرین موج", VW / 2, ly + (VH < 420 ? 28 : 40), { size: 13, color: "#9fe9ff", align: "center", bold: false });

  // profile chip (tap to switch)
  const p = g.profiles.current;
  if (p) {
    const label = `${g.profileName} · سطح ${g.level}`;
    const w = ui.measure(label, 13) + 54;
    ui.panel(safe.l, safe.t, w, 34, { fill: "#101826", r: 17, border: p.color });
    c.fillStyle = p.color; c.beginPath(); c.arc(safe.l + 17, safe.t + 17, 11, 0, 7); c.fill();
    ui.text(label, safe.l + 36, safe.t + 18, { size: 13 });
    ui.hit(safe.l, safe.t, w, 34, () => { g.go("profile"); g.audio.sfx("ui"); });
  }
  const gw = ui.measure(String(g.wallet.gems), 13) + 38, cw = ui.measure(Math.floor(g.wallet.coins).toLocaleString("en-US"), 13) + 38;
  ui.chip(VW - safe.r - gw, safe.t + 4, "◆", String(g.wallet.gems), "#c084ff", 26);
  ui.chip(VW - safe.r - gw - 8 - cw, safe.t + 4, "$", Math.floor(g.wallet.coins).toLocaleString("en-US"), "#ffd24d", 26);

  const top = ly + (VH < 420 ? 48 : 66);
  const bottom = VH - safe.b - 4;
  const bw = Math.min(380, VW - 36), bx = VW / 2 - bw / 2;
  ui.beginScroll(top, bottom);
  let y = top + 4;
  const last = g.campaignResume;
  if (last) {
    const resumeHeight = Math.max(50, Math.ceil(44 / ui.u));
    ui.button(bx, y, bw, resumeHeight, "ادامهٔ کمپین", () => g.continueCampaign(),
      { color: "#6ee7a0", sub: `${sectorDef(g.campaign.last).name} · موج ${last.wave}/۱۰۰ · ${difficultyLabel(last.difficulty)}`, size: 17 });
    y += resumeHeight + 8;
  }
  const hwMode = (bw - 8) / 2;
  ui.button(bx + hwMode + 8, y, hwMode, 43, "کمپین آخرین مدار", () => { g.campaignChoice = g.campaign.last; g.go("campaign"); }, { color: "#7de3ff", size: 15 });
  ui.button(bx, y, hwMode, 43, "بقای آزاد", () => { g.audio.sfx("ui"); g.go("select"); }, { size: 15 });
  y += 51;
  const cp = g.checkpoint;
  if (cp && cp.retries > 0) {
    ui.button(bx, y, bw, 50, `⟳ ادامه از چک‌پوینت`, () => g.continueFromCheckpoint(), { color: "#ffb02e", sub: `موج ${cp.wave + 1} · ${difficultyLabel(cp.difficulty)} · ${cp.retries} تلاش`, size: 16 });
    y += 60;
  }
  const items: Array<[string, () => void, string, string?]> = [
    ["زرادخانه", () => g.go("arsenal"), "#3ec6ff"],
    [`تلنت‌ها${g.talentPoints > 0 ? ` (${g.talentPoints})` : ""}`, () => g.go("talents"), "#b46bff"],
    ["فروشگاه", () => g.go("store"), "#ffd24d"],
    [`مأموریت‌ها${g.claimableCount() > 0 ? ` (${g.claimableCount()}!)` : ""}`, () => g.go("missions"), "#6ee7a0"],
    ["تنظیمات", () => { g.prevState = "title"; g.go("settings"); }, "#9aa4b2"],
    ["تغییر کاربر", () => g.go("profile"), "#7a8799"],
  ];
  const hw = (bw - 10) / 2;
  items.forEach((it, i) => {
    const bxx = bx + (i % 2) * (hw + 10), byy = y + Math.floor(i / 2) * 50;
    ui.button(bxx, byy, hw, 42, it[0], () => { g.audio.sfx("ui"); it[1](); }, { color: it[2], size: 14 });
  });
  y += Math.ceil(items.length / 2) * 50 + 8;
  ui.text(`بهترین موج ${g.bestWave}   ·   رکورد ${g.highScore.toLocaleString("en-US")}   ·   کشتار ${g.totalKills.toLocaleString("en-US")}`, VW / 2, y + 8, { size: 12, color: "#7a8799", align: "center", bold: false, maxW: VW - 20 });
  y += 22;
  ui.endScroll(y);
}

function screenCampaign(ui: Ui, g: Game): void {
  const won = g.state === "campaignWon";
  const top = header(ui, g, won ? "پاک‌سازی موج ۱۰۰" : "کمپین آخرین مدار", () => { g.campaignSector = null; g.go("title"); });
  const { x, w } = contentBox(ui);
  ui.beginScroll(top, ui.VH - ui.safe.b - 4);
  let y = top + 8;
  if (won) {
    const done = g.campaign.sectors.lab?.best === CAMPAIGN_WAVES;
    ui.text(done ? "شبکهٔ شهر دوباره روشن شد. کمپین کامل شد." : "باس شکست خورد؛ نقشهٔ بعد باز شد.", ui.VW / 2, y + 16,
      { align: "center", size: 16, color: "#6ee7a0", maxW: w });
    y += 41;
    if (g.campaignSector && g.campaignPath) {
      ui.wrap(DIRECTIVES[g.campaignSector].ending[g.campaignPath], ui.VW / 2, y + 3, w - 24, 13, "#a9bbcc", "center", 1.3);
      y += 35;
    }
  }
  const selected = sectorDef(g.campaignChoice);
  for (const [i, map] of CAMPAIGN_MAPS.entries()) {
    const data = g.campaign.sectors[map.id];
    const open = isUnlocked(g.campaign, map.id);
    const detail = open ? data?.resume ? `ادامه از موج ${data.resume.wave} · پاک‌سازی ${data.best}/۱۰۰` :
      `پاک‌سازی ${data?.best ?? 0}/۱۰۰` : `قفل: موج ۱۰۰ِ ${CAMPAIGN_MAPS[i - 1].name} را تمام کن`;
    ui.button(x, y, w, 44, map.name, () => {
      if (!open) { g.toast(detail, "#ffb02e"); return; }
      g.campaignChoice = map.id;
    }, { color: open ? map.id === selected.id ? "#7de3ff" : "#6ee7a0" : "#566475", sub: detail, size: 15 });
    y += 51;
  }
  ui.text(selected.radio, ui.VW / 2, y + 11, { size: 12, color: "#a9bbcc", align: "center", maxW: w - 10 });
  y += 26;
  const run = g.campaign.sectors[selected.id]?.resume;
  if (run) {
    ui.button(x, y, w, 44, `ادامه از موج ${run.wave}`, () => g.continueCampaign(selected.id),
      { color: "#6ee7a0", sub: `${ROLES.find(r => r.id === run.role)?.name ?? "نقش ذخیره‌شده"} · ${difficultyLabel(run.difficulty)}`, size: 16 });
    y += 51;
  } else {
    ui.text("نقش را برای این نقشه انتخاب کن", ui.VW / 2, y + 11, { size: 13, align: "center" });
    y += 26;
    for (const role of ROLES) {
      ui.button(x, y, w, 44, role.name, () => g.prepareSectorIntro(selected.id, role.id), { color: "#7de3ff", sub: role.detail, size: 15 });
      y += 51;
    }
  }
  if (isUnlocked(g.campaign, selected.id)) {
    const row = Math.max(50, Math.ceil(44 / ui.u));
    ui.text("تمرین آزاد · بدون ذخیرهٔ پیشرفت", ui.VW / 2, y + 9,
      { size: 13, color: "#b2c1d0", align: "center", maxW: w });
    y += 24;
    const half = (w - 10) / 2;
    ui.button(x + half + 10, y, half, row, "تمرین موج ۲۱",
      () => g.startCircuitPractice(selected.id, 21), { color: "#7de3ff", size: 15 });
    ui.button(x, y, half, row, "تمرین باس موج ۱۰۰",
      () => g.startCircuitPractice(selected.id, 100), { color: "#ffd095", size: 15 });
    y += row + 9;
  }
  ui.endScroll(y + 8);
}

function screenSectorIntro(ui:Ui,g:Game):void {
  const d=g.pendingSectorIntro;
  if(!d)return;
  const card=SECTOR_INTRO[d.id], {VW,VH,safe}=ui;
  const row=Math.max(50,Math.ceil(44/ui.u));
  const top=header(ui,g,card.stamp,()=>g.cancelSectorIntro(),false);
  const {x,w}=contentBox(ui);
  ui.beginScroll(top,VH-safe.b-row-12);
  let y=top+20;
  ui.text("◈ فرکانس شبکه · پیام عملیات",VW/2,y,{align:"center",size:16,color:card.accent});
  y+=28+ui.wrap(radioCaption(d.id,"intro"),VW/2,y+26,w-28,16,"#edf2fb","center",1.58);
  y+=ui.wrap(card.lead,VW/2,y+14,w-28,14,"#d1dae9","center",1.45)+19;
  for(const order of card.orders){y+=ui.wrap(order,VW/2,y+16,w-28,14,"#b8c5d6","center",1.45)+19;}
  ui.endScroll(y+18);
  ui.footer(row+12);
  ui.button(x,VH-safe.b-row-6,w,row,"رد افتتاحیه و شروع",()=>g.acceptSectorIntro(),{color:card.accent,size:17});
}

function screenCircuitBrief(ui: Ui, g: Game): void {
  const sector = g.campaignSector;
  if (!sector) return;
  const decidingStory = !g.campaignPath;
  const top = header(ui, g, decidingStory ? "پیام رادیویی · آخرین مدار" : "Hell Generation · انتخاب اختیاری", () => g.quitToMenu(), false);
  const {x,w} = contentBox(ui);
  // 44 CSS-pixel minimum for primary actions on a small horizontal phone.
  const row = Math.max(50, Math.ceil(44 / ui.u));
  const footer = decidingStory ? 4 : row + 12;
  ui.beginScroll(top, ui.VH - ui.safe.b - footer);
  let y = top + 8;
  const brief = decidingStory ? radioCaption(sector,"brief") : "قرارداد تا پایان این نقشه فعال می‌ماند. برای اتمام داستان اجباری نیست.";
  y += ui.wrap(brief, ui.VW / 2, y + 8, w - 24, 15, "#c7d6e5", "center", 1.4) + 24;
  if (decidingStory) {
    for (const id of ["shelter","grid"] as const) {
      const [label,detail] = DIRECTIVES[sector][id].split(" | ");
      ui.button(x,y,w,row,label,()=>g.choosePath(id),{color:id==="shelter"?"#6ee7a0":"#ffb02e",sub:detail,size:16});
      y += row + 9;
    }
  } else {
    for (const c of CONTRACTS) {
      if (c.id === "none") continue;
      ui.button(x,y,w,row,c.label,()=>g.chooseContract(c.id),{color:"#ff9461",sub:c.detail,size:16});
      y += row + 9;
    }
  }
  ui.endScroll(y+6);
  if (!decidingStory) {
    // Declining the optional challenge always stays visible and outside the scroll clip.
    ui.footer(footer);
    ui.button(x, ui.VH - ui.safe.b - row - 5, w, row, "ادامه بدون قرارداد",
      () => g.chooseContract("none"), { color: "#7de3ff", sub: "ریتم استاندارد و سکهٔ معمولی", size: 16 });
  }
}

// ================================================================ select (character + difficulty + weapon + boosters)

function screenSelect(ui: Ui, g: Game): void {
  const top = header(ui, g, "آماده‌سازی نبرد", () => g.go("title"));
  const { x, w } = contentBox(ui);
  const footerH = 62;
  const bottom = ui.VH - ui.safe.b - footerH;
  ui.beginScroll(top, bottom);
  let y = top + 2;

  sectionTitle(ui, x, y, "کاراکتر");
  y += 28;
  const { cols, w: cw } = gridCols(w, 200, 10, 5);
  const ch = 214;
  CHARACTERS.forEach((def, i) => {
    const cx = x + (i % cols) * (cw + 10), cy = y + Math.floor(i / cols) * (ch + 10);
    const owned = g.unlockedChars.has(def.id), sel = g.selectedChar === def.id;
    ui.rarityFrame(cx, cy, cw, ch, def.rarity, sel);
    ui.text(def.faName, cx + cw / 2, cy + 14, { size: 13, align: "center", maxW: cw - 12 });
    drawPortrait(ui, g, def, cx + cw / 2 - 6, cy + 90, 1.3);
    statLine(ui, cx + 10, cy + 102, cw - 20, "جان", def.hp / 180, "#ff6b6b");
    statLine(ui, cx + 10, cy + 116, cw - 20, "سرعت", def.speed / 260, "#6ee7a0");
    ui.text("✦ " + def.passiveFa, cx + 10, cy + 134, { size: 10, color: "#ffd24d", bold: false, maxW: cw - 20 });
    ui.wrap("⚡ " + def.skillFa + ": " + def.skillDesc, cx + 10, cy + 150, cw - 20, 9.5, "#9fe9ff", "left", 1.2);
    if (owned) ui.button(cx + 8, cy + ch - 34, cw - 16, 28, sel ? "✔ انتخاب شده" : "انتخاب", () => { g.selectedChar = def.id; g.save(); g.audio.sfx("ui"); }, { color: sel ? "#35e0b0" : "#3b4658", textColor: sel ? "#06130f" : "#fff", size: 12 });
    else ui.button(cx + 8, cy + ch - 34, cw - 16, 28, priceLabel(def.price), () => g.buyCharacter(def), { color: "#ffd24d", enabled: g.canAfford(def.price), size: 12 });
  });
  y += Math.ceil(CHARACTERS.length / cols) * (ch + 10) + 4;

  // skins for selected character
  const skins = SKINS.filter((s) => s.charId === g.selectedChar && g.skinsOwned.has(s.id));
  if (skins.length) {
    sectionTitle(ui, x, y, "اسکین");
    y += 26;
    let sx = x;
    const cur = g.selectedSkin[g.selectedChar];
    ui.button(sx, y, 84, 28, "پیش‌فرض", () => { g.selectedSkin[g.selectedChar] = ""; g.save(); }, { color: !cur ? "#35e0b0" : "#3b4658", textColor: !cur ? "#06130f" : "#fff", size: 12 });
    sx += 92;
    for (const sk of skins) {
      ui.button(sx, y, 84, 28, sk.faName, () => { g.selectedSkin[g.selectedChar] = sk.id; g.save(); }, { color: cur === sk.id ? "#35e0b0" : "#3b4658", textColor: cur === sk.id ? "#06130f" : "#fff", size: 12 });
      sx += 92;
    }
    y += 40;
  }

  sectionTitle(ui, x, y, "سختی بازی");
  y += 28;
  const dw = (w - 20) / 3;
  DIFFICULTIES.forEach((d, i) => {
    const dx = x + i * (dw + 10);
    const locked = g.bestWave < d.unlockWave, sel = g.difficultyId === d.id;
    ui.panel(dx, y, dw, 74, { border: sel ? d.color : undefined, fill: sel ? "#14202e" : "#0f1620", glow: sel ? d.color : undefined });
    ui.text(d.faName + (locked ? " 🔒" : ""), dx + dw / 2, y + 17, { size: 14, color: d.color, align: "center" });
    ui.wrap(locked ? `باز شدن: موج ${d.unlockWave}` : d.desc, dx + dw / 2, y + 38, dw - 14, 10, "#9aa4b2", "center", 1.25);
    ui.hit(dx, y, dw, 74, () => g.setDifficulty(d));
  });
  y += 86;

  sectionTitle(ui, x, y, "سلاح شروع", "از زرادخانه بیشتر باز کن");
  y += 28;
  const owned = WEAPONS.filter((wp) => g.unlocked.has(wp.id));
  const { cols: wcols, w: ww } = gridCols(w, 118, 8, 8);
  owned.forEach((wp, i) => {
    const wx = x + (i % wcols) * (ww + 8), wy = y + Math.floor(i / wcols) * 64;
    const sel = g.selectedWeapon === wp.id;
    ui.rarityFrame(wx, wy, ww, 56, wp.rarity, sel, 10);
    ui.ctx.save(); ui.ctx.translate(wx + ww / 2, wy + 20); drawGunIcon(ui.ctx, wp.model, wp.color, "#fff", g.time, 1.1); ui.ctx.restore();
    ui.text(wp.faName, wx + ww / 2, wy + 44, { size: 10.5, align: "center", maxW: ww - 8 });
    ui.hit(wx, wy, ww, 56, () => { g.selectedWeapon = wp.id; g.save(); g.audio.sfx("ui"); });
  });
  y += Math.ceil(owned.length / wcols) * 64 + 6;

  sectionTitle(ui, x, y, "تقویت‌کننده‌های شروع", "هر کدام یک‌بار مصرف");
  y += 28;
  const { cols: bcols, w: bw2 } = gridCols(w, 200, 8, 4);
  BOOSTERS.forEach((b, i) => {
    const bx = x + (i % bcols) * (bw2 + 8), by = y + Math.floor(i / bcols) * 58;
    const have = g.boosters[b.id] ?? 0, on = g.activeBoosters.has(b.id);
    ui.panel(bx, by, bw2, 50, { border: on ? "#35e0b0" : undefined, fill: on ? "#102a24" : "#0f1620" });
    ui.text(`${b.icon} ${b.faName}`, bx + 10, by + 15, { size: 12, maxW: bw2 - 70 });
    ui.text(b.desc, bx + 10, by + 33, { size: 9.5, color: "#9aa4b2", bold: false, maxW: bw2 - 76 });
    if (have > 0) ui.button(bx + bw2 - 62, by + 11, 54, 28, on ? "✔" : `×${have}`, () => g.toggleBooster(b.id), { color: on ? "#35e0b0" : "#3b4658", textColor: on ? "#06130f" : "#fff", size: 12 });
    else ui.button(bx + bw2 - 62, by + 11, 54, 28, priceLabel(b.price), () => g.buyBooster(b.id), { color: "#ffd24d", size: 9.5, enabled: g.canAfford(b.price) });
  });
  y += Math.ceil(BOOSTERS.length / bcols) * 58 + 6;
  ui.endScroll(y);

  // footer
  ui.footer(footerH);
  const fx = ui.VW / 2;
  const cp = g.checkpoint;
  if (cp && cp.retries > 0 && ui.VW > 520) {
    ui.button(fx - 300 > 10 ? fx - 310 : 10, ui.VH - ui.safe.b - 54, 290, 48, "⟳ ادامه از چک‌پوینت", () => g.continueFromCheckpoint(), { color: "#ffb02e", sub: `موج ${cp.wave + 1} · ${cp.retries} تلاش`, size: 14 });
    ui.button(fx + 20, ui.VH - ui.safe.b - 54, 290, 48, "▶ شروع بازی جدید", () => g.startRun(), { size: 17 });
  } else {
    ui.button(fx - Math.min(300, ui.VW / 2 - 14), ui.VH - ui.safe.b - 54, Math.min(600, ui.VW - 28), 48, "▶ شروع بازی", () => g.startRun(), { size: 18 });
  }
}

// ================================================================ arsenal

function screenArsenal(ui: Ui, g: Game): void {
  const top = header(ui, g, "زرادخانه", () => g.go("title"));
  const { x, w } = contentBox(ui);
  const bottom = ui.VH - ui.safe.b;
  ui.beginScroll(top, bottom);
  const { cols, w: cw } = gridCols(w, 230, 10, 4);
  const ch = 214;
  WEAPONS.forEach((wp, i) => {
    const cx = x + (i % cols) * (cw + 10), cy = top + 2 + Math.floor(i / cols) * (ch + 10);
    const owned = g.unlocked.has(wp.id), sel = g.selectedWeapon === wp.id;
    const lvl = g.weaponLevel(wp.id), mul = weaponLevelMul(lvl);
    ui.rarityFrame(cx, cy, cw, ch, wp.rarity, sel);
    ui.text(wp.faName, cx + 10, cy + 14, { size: 13, maxW: cw - 80 });
    ui.text(RARITY_META[wp.rarity].faLabel, cx + cw - 10, cy + 14, { size: 10, color: RARITY_META[wp.rarity].color, align: "right" });
    ui.ctx.save(); ui.ctx.translate(cx + cw / 2, cy + 52); drawGunIcon(ui.ctx, wp.model, wp.color, "#fff", g.time, 2.1); ui.ctx.restore();
    const dmg = wp.damage * wp.projectiles * (wp.burst || 1) * mul.dmg;
    statLine(ui, cx + 10, cy + 92, cw - 20, "آسیب", Math.min(1, dmg / 170), "#ff6b6b");
    statLine(ui, cx + 10, cy + 106, cw - 20, "سرعت", Math.min(1, wp.fireRate * mul.rate / 18), "#3ec6ff");
    statLine(ui, cx + 10, cy + 120, cw - 20, "خشاب", Math.min(1, wp.magSize * mul.mag / 90), "#ffd24d");
    ui.wrap(wp.desc, cx + 10, cy + 138, cw - 20, 10, "#b6c2d0", "left", 1.25);
    if (owned) {
      ui.text(`سطح ${lvl}/${WEAPON_MAX_LEVEL}`, cx + 10, cy + ch - 46, { size: 11, color: "#ffd24d" });
      const bw = (cw - 26) / 2;
      ui.button(cx + 8, cy + ch - 34, bw, 28, sel ? "✔ انتخاب" : "انتخاب", () => g.buyWeapon(wp), { color: sel ? "#35e0b0" : "#3b4658", textColor: sel ? "#06130f" : "#fff", size: 11 });
      if (lvl < WEAPON_MAX_LEVEL) { const cost = weaponUpgradeCost(wp, lvl); ui.button(cx + 18 + bw, cy + ch - 34, bw, 28, `ارتقا ${cost}`, () => g.upgradeWeaponMeta(wp), { color: "#ffd24d", size: 11, enabled: g.wallet.coins >= cost }); }
      else ui.text("حداکثر", cx + 18 + bw + bw / 2, cy + ch - 20, { size: 12, color: "#ffd24d", align: "center" });
    } else {
      ui.button(cx + 8, cy + ch - 34, cw - 16, 28, `خرید — ${wp.price.toLocaleString("en-US")} 🪙`, () => g.buyWeapon(wp), { color: "#ffd24d", size: 12, enabled: g.wallet.coins >= wp.price });
    }
  });
  ui.endScroll(top + Math.ceil(WEAPONS.length / cols) * (ch + 10) + 8);
}

// ================================================================ talents

function screenTalents(ui: Ui, g: Game): void {
  const top = header(ui, g, `تلنت‌ها — امتیاز آزاد: ${g.talentPoints}`, () => { g.go(g.prevState === "paused" ? "paused" : "title"); });
  const { x, w } = contentBox(ui);
  const bottom = ui.VH - ui.safe.b - 52;
  ui.beginScroll(top, bottom);
  const branches = ["offense", "defense", "utility"] as const;
  const wide = w >= 720;
  const colW = wide ? (w - 20) / 3 : w;
  let yEnd = top;
  branches.forEach((br, bi) => {
    const meta = TALENT_BRANCH_META[br];
    const bx = wide ? x + bi * (colW + 10) : x;
    let y = wide ? top + 2 : yEnd + 2;
    ui.text(`${meta.faName}  (${g.branchPoints(br)} امتیاز)`, bx, y + 10, { size: 15, color: meta.color });
    y += 28;
    for (const t of TALENTS.filter((tt) => tt.branch === br)) {
      const lvl = g.talentLevel(t.id), locked = g.branchPoints(br) < t.req, maxed = lvl >= t.max;
      const ch = 68;
      ui.panel(bx, y, colW, ch, { border: t.keystone ? "#ffb02e" : locked ? "#2a3444" : meta.color, fill: locked ? "#0c1119" : "#101826", alpha: locked ? 0.7 : 0.95 });
      ui.text(t.icon, bx + 22, y + 24, { size: 22, align: "center" });
      ui.text(t.faName, bx + 44, y + 16, { size: 13, color: locked ? "#667085" : "#fff", maxW: colW - 130 });
      ui.text(`${lvl}/${t.max}`, bx + colW - 12, y + 16, { size: 12, color: maxed ? "#ffd24d" : "#9aa4b2", align: "right" });
      ui.wrap(locked ? `🔒 ${t.req} امتیاز در این شاخه لازم است` : t.desc, bx + 44, y + 33, colW - 108, 10, "#9aa4b2", "left", 1.2);
      for (let k = 0; k < t.max; k++) { ui.ctx.fillStyle = k < lvl ? meta.color : "rgba(255,255,255,0.12)"; ui.ctx.fillRect(bx + 44 + k * 12, y + ch - 9, 9, 4); }
      if (!maxed && !locked) ui.button(bx + colW - 56, y + 30, 48, 28, "+", () => g.buyTalent(t), { color: meta.color, textColor: "#06130f", size: 18, enabled: g.talentPoints > 0 });
      y += ch + 8;
    }
    yEnd = wide ? Math.max(yEnd, y) : y;
  });
  ui.endScroll(yEnd + 4);
  ui.footer(52);
  const rc = g.respecCost();
  ui.button(ui.VW / 2 - 150, ui.VH - ui.safe.b - 46, 300, 40, `بازنشانی تلنت‌ها — ${rc} 🪙`, () => g.respecTalents(), { color: "#5a2a30", textColor: "#fff", size: 13, enabled: g.wallet.coins >= rc && Object.keys(g.talents).length > 0 });
}

// ================================================================ store

function screenStore(ui: Ui, g: Game): void {
  const top = header(ui, g, "فروشگاه", () => g.go("title"));
  const { x, w } = contentBox(ui);
  tabs(ui, g, x, top, w, ["شخصیت‌ها", "اسکین‌ها", "تقویت‌کننده", "صندوق‌ها"]);
  const sTop = top + 42, bottom = ui.VH - ui.safe.b;
  ui.beginScroll(sTop, bottom);
  let y = sTop + 4;
  const card = (cx: number, cy: number, cw: number, ch: number, o: { icon: string; title: string; sub: string; rarity?: keyof typeof RARITY_META; btn: string; btnColor?: string; enabled?: boolean; on: () => void }) => {
    if (o.rarity) ui.rarityFrame(cx, cy, cw, ch, o.rarity); else ui.panel(cx, cy, cw, ch, { fill: "#101826" });
    ui.text(o.icon, cx + 26, cy + 30, { size: 26, align: "center" });
    ui.text(o.title, cx + 54, cy + 22, { size: 14, maxW: cw - 64 });
    ui.wrap(o.sub, cx + 54, cy + 42, cw - 64, 10.5, "#9aa4b2", "left", 1.25);
    ui.button(cx + 8, cy + ch - 36, cw - 16, 30, o.btn, o.on, { color: o.btnColor ?? "#ffd24d", size: 12, enabled: o.enabled ?? true });
  };
  if (g.tab === 0) {
    const { cols, w: cw } = gridCols(w, 230, 10, 4);
    CHARACTERS.forEach((d, i) => {
      const owned = g.unlockedChars.has(d.id);
      card(x + (i % cols) * (cw + 10), y + Math.floor(i / cols) * 128, cw, 118, { icon: "🧑‍🚀", title: d.faName, sub: `${d.passiveFa} · مهارت: ${d.skillFa}`, rarity: d.rarity, btn: owned ? "✔ در اختیار" : priceLabel(d.price), btnColor: owned ? "#35e0b0" : "#ffd24d", enabled: !owned && g.canAfford(d.price), on: () => g.buyCharacter(d) });
    });
    y += Math.ceil(CHARACTERS.length / cols) * 128;
  } else if (g.tab === 1) {
    const { cols, w: cw } = gridCols(w, 230, 10, 4);
    SKINS.forEach((s, i) => {
      const owned = g.skinsOwned.has(s.id), ch = CHARACTERS.find((cc) => cc.id === s.charId)!;
      card(x + (i % cols) * (cw + 10), y + Math.floor(i / cols) * 118, cw, 108, { icon: "🎨", title: `${ch.faName.split(" ")[0]} · ${s.faName}`, sub: g.unlockedChars.has(s.charId) ? "ظاهر اختصاصی کاراکتر" : "ابتدا کاراکتر را باز کن", rarity: s.rarity, btn: owned ? (g.selectedSkin[s.charId] === s.id ? "✔ فعال" : "فعال‌سازی") : priceLabel(s.price), btnColor: owned ? "#35e0b0" : "#ffd24d", enabled: owned || g.canAfford(s.price), on: () => g.buySkin(s) });
    });
    y += Math.ceil(SKINS.length / cols) * 118;
  } else if (g.tab === 2) {
    const { cols, w: cw } = gridCols(w, 260, 10, 3);
    BOOSTERS.forEach((b, i) => {
      card(x + (i % cols) * (cw + 10), y + Math.floor(i / cols) * 118, cw, 108, { icon: b.icon, title: `${b.faName}  (دارایی: ${g.boosters[b.id] ?? 0})`, sub: b.desc, btn: priceLabel(b.price), enabled: g.canAfford(b.price), on: () => g.buyBooster(b.id) });
    });
    y += Math.ceil(BOOSTERS.length / cols) * 118 + 6;
    ui.text("در صفحهٔ «آماده‌سازی نبرد» فعالشان کن.", x, y + 8, { size: 12, color: "#7a8799", bold: false });
    y += 24;
  } else {
    const { cols, w: cw } = gridCols(w, 300, 10, 2);
    CRATES.forEach((cr, i) => {
      card(x + (i % cols) * (cw + 10), y + Math.floor(i / cols) * 130, cw, 120, { icon: cr.icon, title: cr.faName, sub: cr.desc, btn: "باز کردن — " + priceLabel(cr.price), enabled: g.canAfford(cr.price), on: () => g.openCrate(cr.id) });
    });
    y += Math.ceil(CRATES.length / cols) * 130 + 6;
    ui.wrap("هر صندوق یک سلاح، اسکین یا کاراکتر جدید می‌دهد؛ اگر همه را داشته باشی، سکه و جم هدیه می‌گیری.", x, y + 6, w, 11, "#7a8799");
    y += 40;
  }
  ui.endScroll(y);
}

// ================================================================ missions & rewards

function screenMissions(ui: Ui, g: Game): void {
  const top = header(ui, g, "مأموریت‌ها و جوایز", () => g.go("title"));
  const { x, w } = contentBox(ui);
  ui.beginScroll(top, ui.VH - ui.safe.b);
  let y = top + 2;
  sectionTitle(ui, x, y, "جایزهٔ ورود روزانه", `${g.daily.streak} روز پیاپی`);
  y += 28;
  const dn = DAILY_REWARDS.length, dw = (w - (dn - 1) * 6) / dn;
  const dayIdx = g.daily.streak % dn;
  DAILY_REWARDS.forEach((r, i) => {
    const dx = x + i * (dw + 6);
    const done = i < dayIdx || (i === dayIdx && !g.dailyAvailable());
    const next = i === dayIdx && g.dailyAvailable();
    ui.panel(dx, y, dw, 74, { border: next ? "#ffd24d" : done ? "#35e0b0" : undefined, fill: next ? "#2a2410" : "#0f1620", glow: next ? "#ffd24d" : undefined });
    ui.text(r.label, dx + dw / 2, y + 12, { size: Math.min(11, dw / 5), color: "#9aa4b2", align: "center", maxW: dw - 4 });
    ui.text(`🪙${r.coins}`, dx + dw / 2, y + 34, { size: Math.min(12, dw / 5), color: "#ffd24d", align: "center", maxW: dw - 4 });
    ui.text(r.gems ? `💎${r.gems}` : "—", dx + dw / 2, y + 52, { size: Math.min(12, dw / 5), color: "#c084ff", align: "center" });
    if (done) ui.text("✔", dx + dw / 2, y + 66, { size: 10, color: "#35e0b0", align: "center" });
  });
  y += 82;
  ui.button(x, y, w, 40, g.dailyAvailable() ? "دریافت جایزهٔ امروز" : "امروز دریافت شد ✔", () => g.claimDaily(), { color: "#ffd24d", enabled: g.dailyAvailable(), size: 15 });
  y += 54;

  sectionTitle(ui, x, y, "مأموریت‌های امروز");
  y += 28;
  g.missions.items.forEach((m, i) => {
    ui.panel(x, y, w, 62, { fill: "#101826", border: m.claimed ? "#35e0b0" : undefined });
    ui.text(m.label, x + 12, y + 16, { size: 13, maxW: w - 150 });
    ui.bar(x + 12, y + 32, w - 160, 8, m.progress / m.target, "#35e0b0");
    ui.text(`${Math.min(m.progress, m.target)}/${m.target}   🪙${m.coins}${m.gems ? `  💎${m.gems}` : ""}  ✦${m.xp}xp`, x + 12, y + 50, { size: 10.5, color: "#9aa4b2", bold: false });
    ui.button(x + w - 118, y + 14, 106, 34, m.claimed ? "✔" : m.progress >= m.target ? "دریافت" : "در جریان", () => g.claimMission(i), { color: "#35e0b0", enabled: !m.claimed && m.progress >= m.target, size: 13 });
    y += 70;
  });

  sectionTitle(ui, x, y, "دستاوردها");
  y += 28;
  const { cols, w: cw } = gridCols(w, 280, 8, 3);
  ACHIEVEMENTS.forEach((a, i) => {
    const cx = x + (i % cols) * (cw + 8), cy = y + Math.floor(i / cols) * 70;
    const prog = g.achProgress(a.stat), done = g.achClaimed.has(a.id), ready = prog >= a.target && !done;
    ui.panel(cx, cy, cw, 62, { fill: "#101826", border: done ? "#35e0b0" : ready ? "#ffd24d" : undefined });
    ui.text(a.faName, cx + 10, cy + 15, { size: 12, maxW: cw - 100 });
    ui.bar(cx + 10, cy + 29, cw - 110, 7, prog / a.target, ready ? "#ffd24d" : "#3ec6ff");
    ui.text(`${Math.min(prog, a.target)}/${a.target}  ·  🪙${a.coins} 💎${a.gems}`, cx + 10, cy + 48, { size: 10, color: "#9aa4b2", bold: false });
    ui.button(cx + cw - 82, cy + 16, 74, 30, done ? "✔" : "دریافت", () => g.claimAch(a.id), { color: "#ffd24d", enabled: ready, size: 12 });
  });
  y += Math.ceil(ACHIEVEMENTS.length / cols) * 70 + 8;
  ui.endScroll(y);
}

// ================================================================ settings

function screenSettings(ui: Ui, g: Game): void {
  const back = () => g.go(g.prevState === "paused" ? "paused" : "title");
  const top = header(ui, g, "تنظیمات", back, false);
  const bw = Math.min(560, ui.VW - 24), bx = ui.VW / 2 - bw / 2;
  ui.beginScroll(top, ui.VH - ui.safe.b);
  let y = top + 4;
  const S = g.settings;
  const targetH = Math.max(44, Math.ceil(44 / ui.u));
  const toggle = (label: string, sub: string, val: boolean, on: (v: boolean) => void) => {
    const row = targetH + 10;
    ui.panel(bx, y, bw, row, { fill: "#101826" });
    ui.text(label, bx + bw - 14, y + row / 2 - 9, { size: 15, maxW: bw - 112, align: "right" });
    ui.text(sub, bx + bw - 14, y + row / 2 + 11, { size: 12, color: "#acbac9", bold: false, maxW: bw - 112, align: "right" });
    ui.button(bx + 8, y + 5, Math.max(72, targetH), targetH, val ? "روشن" : "خاموش", () => { on(!val); g.audio.sfx("ui"); }, { color: val ? "#35e0b0" : "#3b4658", textColor: val ? "#06130f" : "#fff", size: 14 });
    y += row + 8;
  };
  const choice = (label: string, opts: Array<[string, unknown]>, cur: unknown, on: (v: unknown) => void) => {
    const row = targetH + 38;
    ui.panel(bx, y, bw, row, { fill: "#101826" });
    ui.text(label, bx + bw - 14, y + 17, { size: 15, align: "right" });
    const n = opts.length, ow = (bw - 28 - (n - 1) * 6) / n;
    opts.forEach((o, i) => ui.button(bx + 14 + (n - 1 - i) * (ow + 6), y + 30, ow, targetH, o[0], () => { on(o[1]); g.audio.sfx("ui"); }, { color: cur === o[1] ? "#35e0b0" : "#3b4658", textColor: cur === o[1] ? "#06130f" : "#fff", size: 13 }));
    y += row + 8;
  };
  toggle("افکت صوتی", "شلیک، انفجار و رابط", S.sfx, (v) => g.changeSettings({ sfx: v }));
  toggle("موسیقی", "موسیقی تطبیقی نبرد", S.music, (v) => g.changeSettings({ music: v }));
  const volumeLevels: Array<[string, number]> = [["۰٪", 0], ["۲۵٪", .25], ["۵۰٪", .5], ["۷۵٪", .75], ["۱۰۰٪", 1]];
  choice("حجم افکت صوتی", volumeLevels, S.sfxVolume, (v) => g.changeSettings({ sfxVolume: v as number }));
  choice("حجم موسیقی", volumeLevels, S.musicVolume, (v) => g.changeSettings({ musicVolume: v as number }));
  toggle("هدف‌گیری کمکی", "روی موبایل پیشنهاد می‌شود — شلیک به نزدیک‌ترین زامبی", S.autoAim, (v) => g.changeSettings({ autoAim: v }));
  toggle("لرزش دستگاه", "هنگام آسیب و شکست باس (فقط اندروید)", S.vibrate, (v) => g.changeSettings({ vibrate: v }));
  toggle("اعداد آسیب", "نمایش عدد آسیب روی دشمنان", S.dmgNumbers, (v) => g.changeSettings({ dmgNumbers: v }));
  toggle("حالت چپ‌دست", "جابه‌جایی نیمهٔ حرکت و شلیک + دکمه‌ها", S.leftHanded, (v) => g.changeSettings({ leftHanded: v }));
  toggle("نمایش FPS", "برای بررسی کارایی", S.showFps, (v) => g.changeSettings({ showFps: v }));
  choice("حرکت و لرزش تصویر", [["کاهش حرکت", 0], ["لرزش کم", 0.5], ["عادی", 1]], S.shake, (v) => g.changeSettings({ shake: v as number }));
  choice("کیفیت گرافیک", [["خودکار", "auto"], ["کم", "low"], ["متوسط", "med"], ["بالا", "high"]], S.quality, (v) => { g.changeSettings({ quality: v as "auto" }); g.setupMap(g.stage); });
  choice("اندازهٔ رابط", [["کوچک", 0.85], ["عادی", 1], ["بزرگ", 1.2]], S.hudScale, (v) => g.changeSettings({ hudScale: v as number }));
  ui.endScroll(y);
}

// ================================================================ perk pick

function screenPerk(ui: Ui, g: Game): void {
  const { VW, VH, safe } = ui;
  ui.text(`موج ${g.wave} پاک شد!`, VW / 2, safe.t + 20, { size: 24, color: "#35e0b0", align: "center" });
  const pathOffer=g.perkChoices.some(p=>combatPathById(p.id));
  ui.text(pathOffer ? "یک مسیر انتخاب کن یا رد کن؛ بعداً قابل تعویض نیست" : "یک پرک برای ادامه انتخاب کن", VW / 2, safe.t + 46, { size: 14, color: "#9fe9ff", align: "center", bold: false });
  const top = safe.t + 66, bottom = VH - safe.b - 54;
  ui.beginScroll(top, bottom);
  const w = Math.min(980, VW - 24), x = VW / 2 - w / 2;
  const { cols, w: cw } = gridCols(w, 220, 12, 3);
  const ch = 150;
  g.perkChoices.forEach((p, i) => {
    const cx = x + (i % cols) * (cw + 12), cy = top + 6 + Math.floor(i / cols) * (ch + 12);
    ui.rarityFrame(cx, cy, cw, ch, p.rarity);
    ui.text(p.icon, cx + cw / 2, cy + 34, { size: 34, align: "center" });
    ui.text(p.faName, cx + cw / 2, cy + 68, { size: 16, align: "center", maxW: cw - 16 });
    ui.text(RARITY_META[p.rarity].faLabel, cx + cw / 2, cy + 86, { size: 10, color: RARITY_META[p.rarity].color, align: "center" });
    ui.wrap(p.desc, cx + cw / 2, cy + 106, cw - 24, 11, "#cbd5e1", "center", 1.25);
    ui.hit(cx, cy, cw, ch, () => g.pickPerk(p));
  });
  ui.endScroll(top + Math.ceil(g.perkChoices.length / cols) * (ch + 12) + 6);
  ui.footer(54);
  const bw = Math.min(290, (VW - 30) / 2);
  if (!pathOffer) ui.button(VW / 2 - bw - 6, VH - safe.b - 48, bw, 42, `🎲 بازآوری — ${g.rerollCost()} 🪙`, () => g.rerollPerks(), { color: "#3ec6ff", size: 13, enabled: g.wallet.coins >= g.rerollCost() });
  ui.button(VW / 2 + 6, VH - safe.b - 48, bw, 42, pathOffer ? "فعلاً بدون مسیر" : g.campaignSector ? "رد کردن پرک" : "رد کردن (+۱۵۰ 🪙)", () => g.skipPerk(), { color: "#3b4658", textColor: "#fff", size: 13 });
  if (g.campaignSector) ui.button(ui.safe.l + 6, ui.safe.t + 4, 82, 28, "ذخیره/خروج",
    () => g.quitToMenu(), { color: "#3b4658", textColor: "#fff", size: 11 });

}

// ================================================================ in-run shop

function screenShop(ui: Ui, g: Game): void {
  const top = header(ui, g, `فروشگاه — بعد از موج ${g.wave}`, null);
  const { x, w } = contentBox(ui);
  tabs(ui, g, x, top, w, ["ارتقاها", "بازار سیاه", "تدارکات"]);
  const sTop = top + 42, bottom = ui.VH - ui.safe.b - 58;
  // hp strip
  ui.beginScroll(sTop, bottom);
  let y = sTop + 4;
  ui.panel(x, y, w, 30, { fill: "#101826" });
  ui.bar(x + 10, y + 11, Math.min(220, w * 0.4), 8, g.hp / g.maxHp, g.hp / g.maxHp > 0.4 ? "#35e0b0" : "#ff4d4d");
  ui.text(`جان ${Math.ceil(g.hp)}/${g.maxHp}   ·   پرک‌ها: ${[...g.perks].map((id) => (combatPathById(id) ?? PERKS.find((p) => p.id === id))?.icon ?? "").join(" ") || "—"}`, x + Math.min(220, w * 0.4) + 20, y + 16, { size: 11, color: "#cbd5e1", bold: false, maxW: w - Math.min(220, w * 0.4) - 30 });
  y += 38;
  if (g.tab === 0) {
    const { cols, w: cw } = gridCols(w, 230, 8, 4);
    UPGRADES.forEach((u, i) => {
      const lvl = g.upgrades[u.id] ?? 0, maxed = lvl >= u.max;
      const cost = upgradeCost(u, lvl);
      const cx = x + (i % cols) * (cw + 8), cy = y + Math.floor(i / cols) * 92;
      ui.panel(cx, cy, cw, 84, { fill: "#101826" });
      ui.text(u.faName, cx + 10, cy + 14, { size: 13, maxW: cw - 70 });
      ui.text(`${lvl}/${u.max}`, cx + cw - 10, cy + 14, { size: 11, color: maxed ? "#ffd24d" : "#9aa4b2", align: "right" });
      ui.text(u.desc, cx + 10, cy + 32, { size: 9.5, color: "#9aa4b2", bold: false, maxW: cw - 20 });
      for (let k = 0; k < u.max; k++) { ui.ctx.fillStyle = k < lvl ? "#35e0b0" : "rgba(255,255,255,0.12)"; ui.ctx.fillRect(cx + 10 + k * 11, cy + 44, 8, 4); }
      ui.button(cx + 8, cy + 54, cw - 16, 24, maxed ? "حداکثر" : `${cost} 🪙`, () => g.buyUpgrade(u), { color: "#ffd24d", size: 12, enabled: !maxed && g.wallet.coins >= cost });
    });
    y += Math.ceil(UPGRADES.length / cols) * 92;
  } else if (g.tab === 1) {
    ui.text("پیشنهادهای ویژهٔ این موج — فقط یک‌بار", x, y + 8, { size: 12, color: "#ffb02e" });
    y += 24;
    const { cols, w: cw } = gridCols(w, 250, 10, 3);
    g.offers.forEach((o, i) => {
      const cx = x + (i % cols) * (cw + 10), cy = y + Math.floor(i / cols) * 122;
      ui.panel(cx, cy, cw, 112, { fill: "#16121e", border: o.taken ? "#35e0b0" : "#ffb02e" });
      ui.text(o.icon, cx + 24, cy + 28, { size: 28, align: "center" });
      ui.text(o.label, cx + 50, cy + 20, { size: 14, maxW: cw - 60 });
      ui.wrap(o.desc, cx + 50, cy + 40, cw - 60, 10.5, "#b6c2d0", "left", 1.25);
      ui.button(cx + 8, cy + 76, cw - 16, 30, o.taken ? "✔ خریداری شد" : `${o.cost} 🪙`, () => g.buyOffer(i), { color: o.taken ? "#35e0b0" : "#ffb02e", enabled: !o.taken && g.wallet.coins >= o.cost, size: 13 });
    });
    y += Math.ceil(g.offers.length / cols) * 122;
  } else {
    const { cols, w: cw } = gridCols(w, 260, 10, 3);
    const items: Array<{ icon: string; t: string; d: string; b: string; en: boolean; on: () => void }> = [
      { icon: "💚", t: "درمان", d: `+۳۰٪ جان (حداکثر ۲ بار در موج — ${g.healsThisWave}/2)`, b: `${g.healCost()} 🪙`, en: g.hp < g.maxHp && g.healsThisWave < 2 && g.wallet.coins >= g.healCost(), on: () => g.buyHeal() },
      { icon: "🎁", t: "صندوق شانسی", d: "سکه، جم، سلاح موقت یا تقویت", b: `${g.crateCost()} 🪙`, en: g.wallet.coins >= g.crateCost(), on: () => g.buyMysteryCrate() },
      { icon: "🔄", t: "پر کردن خشاب", d: "همهٔ سلاح‌ها کامل پر می‌شوند", b: "رایگان", en: true, on: () => { for (const s of [g.primary, g.secondary]) if (s) { s.ammo = s.magMax; s.reloadT = 0; } g.audio.sfx("reload"); } },
    ];
    items.forEach((it, i) => {
      const cx = x + (i % cols) * (cw + 10), cy = y + Math.floor(i / cols) * 122;
      ui.panel(cx, cy, cw, 112, { fill: "#101826" });
      ui.text(it.icon, cx + 24, cy + 28, { size: 28, align: "center" });
      ui.text(it.t, cx + 50, cy + 20, { size: 14 });
      ui.wrap(it.d, cx + 50, cy + 40, cw - 60, 10.5, "#b6c2d0", "left", 1.25);
      ui.button(cx + 8, cy + 76, cw - 16, 30, it.b, it.on, { color: "#ffd24d", enabled: it.en, size: 13 });
    });
    y += Math.ceil(items.length / cols) * 122;
  }
  ui.endScroll(y);
  ui.footer(58);
  ui.button(ui.VW / 2 - Math.min(300, ui.VW / 2 - 14), ui.VH - ui.safe.b - 52, Math.min(600, ui.VW - 28), 46, `▶ شروع موج ${g.wave + 1}${(g.wave + 1) % 5 === 0 ? "  (باس!)" : ""}`, () => g.closeShop(), { size: 17, color: (g.wave + 1) % 5 === 0 ? "#ff4d6d" : "#35e0b0" });
  if (g.campaignSector) ui.button(ui.safe.l + 6, ui.safe.t + 4, 82, 28, "ذخیره/خروج",
    () => g.quitToMenu(), { color: "#3b4658", textColor: "#fff", size: 11 });

}

// ================================================================ pause / gameover

function screenPaused(ui: Ui, g: Game): void {
  const { VW, VH } = ui;
  const pw = Math.min(380, VW - 24), ph = Math.min(430, VH - 20);
  const px = VW / 2 - pw / 2, py = VH / 2 - ph / 2;
  ui.panel(px, py, pw, ph, { fill: "#0e1520", alpha: 0.96 });
  ui.text("توقف", VW / 2, py + 26, { size: 22, align: "center" });
  ui.text(`موج ${g.wave} · کشتار ${g.kills} · امتیاز ${g.score.toLocaleString("en-US")}`, VW / 2, py + 52, { size: 12, color: "#9aa4b2", align: "center", bold: false, maxW: pw - 20 });
  let y = py + 72;
  const bh = ph < 360 ? 36 : 44, gap = 8;
  const bx = px + 18, bw = pw - 36;
  ui.button(bx, y, bw, bh, "▶ ادامه", () => g.togglePause(), { size: 16 }); y += bh + gap;
  if (!g.campaignSector) { ui.button(bx, y, bw, bh, "تلنت‌ها", () => { g.prevState = "paused"; g.go("talents"); }, { color: "#b46bff", size: 14 }); y += bh + gap; }
  ui.button(bx, y, bw, bh, "تنظیمات", () => { g.prevState = "paused"; g.go("settings"); }, { color: "#3b4658", textColor: "#fff", size: 14 }); y += bh + gap;
  ui.button(bx, y, bw, bh, "خروج به منو", () => g.quitToMenu(), { color: "#5a2a30", textColor: "#fff", size: 14, sub: g.campaignSector ? "ادامه از ابتدای همین موج" : g.checkpoint ? "از چک‌پوینت می‌توانی ادامه دهی" : undefined }); y += bh + gap;
}

function failureHint(cause: string): string {
  if (cause === "شبح شبکه") return "کنار سپر نایست؛ از پهلو شلیک کن یا رله‌ها را خاموش کن.";
  if (cause === "قلب کوره") return "با هشدار از دایرهٔ دریچه بیرون برو؛ موقع خنک شدن حمله کن.";
  if (cause === "هستهٔ قرنطینه") return "داخل دایرهٔ تثبیت‌کننده بمان تا خاموش شود؛ با شروع گرداب خارج شو.";
  if (cause === "ضربهٔ دشمن نزدیک") return "قبل از بسته شدن مسیر، جهت را عوض کن؛ دش را برای عبور از شکاف نگه دار.";
  if (cause === "منطقهٔ خطر") return "از مرز خط‌چین بیرون برو و صبر کن تا خطر فروکش کند.";
  if (cause === "پرتابه یا حملهٔ دوربرد") return "عمود بر مسیر پرتابه جابه‌جا شو؛ مستقیم عقب نرو.";
  return "منتظر علامت حمله بمان؛ جاخالی بده و بعد از پایان حمله ضدحمله کن.";
}

function screenGameover(ui: Ui, g: Game): void {
  const { VW, VH, safe } = ui;
  const pw = Math.min(570, VW - safe.l - safe.r - 12);
  const x = VW / 2 - pw / 2, pad = 12, bw = pw - pad * 2;
  const bh = Math.max(52, Math.ceil(44 / ui.u));
  const top = safe.t + 46, footerH = bh + 12, bottom = VH - safe.b - footerH;
  ui.panel(x, safe.t, pw, VH - safe.t - safe.b, { fill: "#140a10", alpha: 0.96, border: "#ff4d6d" });
  ui.text("نبرد تمام شد", VW / 2, safe.t + 25, { size: 25, color: "#ff637c", align: "center", maxW: bw });
  ui.beginScroll(top, bottom);
  let y = top + 8;
  const rows: Array<[string, string]> = [
    ["موج", String(g.wave)], ["امتیاز", g.score.toLocaleString("fa-IR")], ["کشتار", String(g.kills)],
    ["باس شکست‌خورده", String(g.runBosses)], ["بیشترین کمبو", String(g.bestCombo)], ["سکهٔ این بازی", g.runCoins.toLocaleString("fa-IR")],
  ];
  const cols = bw >= 335 ? 2 : 1, colW = bw / cols;
  rows.forEach((r, i) => {
    const rx = x + pad + colW * (cols - 1 - i % cols);
    const ry = y + 10 + Math.floor(i / cols) * 24;
    ui.text(r[0], rx + colW - 8, ry, { size: 14, color: "#c5cfdb", bold: false, align: "right", maxW: colW - 62 });
    ui.text(r[1], rx + 7, ry, { size: 15, color: "#fff", maxW: 60 });
  });
  y += Math.ceil(rows.length / cols) * 24 + 6;
  if (g.score >= g.highScore && g.score > 0) {
    ui.text("رکورد جدید", VW / 2, y + 8, { size: 15, color: "#ffd24d", align: "center" }); y += 23;
  }
  if (g.deathCause) {
    ui.text(`عامل شکست: ${g.deathCause}`, VW / 2, y + 9,
      { size: 15, align: "center", color: "#ffba76", maxW: bw - 8 });
    y += 23;
    y += ui.wrap(failureHint(g.deathCause), VW / 2, y + 8, bw - 16, 13, "#e8eef4", "center", 1.4) + 10;
  }
  let label = "بازی دوباره", sub: string | undefined, retry = () => g.startRun();
  if (g.campaignSector) {
    const run = g.campaign.sectors[g.campaignSector]?.resume;
    if (run) {
      label = `تلاش از موج ${run.wave}`; sub = "آخرین چک‌پوینت";
      retry = () => g.continueCampaign();
    } else {
      label = "برگشت به کمپین";
      retry = () => { g.campaignSector = null; g.go("campaign"); };
    }
  } else if (g.checkpoint && g.checkpoint.retries > 0) {
    const cp = g.checkpoint;
    label = `ادامه از موج ${cp.wave + 1}`; sub = `${cp.retries} تلاش باقی‌مانده`;
    retry = () => g.continueFromCheckpoint();
    ui.button(x + pad, y + 3, bw, bh, "شروع نبرد تازه", () => g.startRun(), { color: "#3b4658", textColor: "#fff", size: 15 });
    y += bh + 10;
  }
  ui.endScroll(y + 8);
  const gap = 8, half = (bw - gap) / 2, fy = bottom + 5;
  ui.button(x + pad + half + gap, fy, half, bh, label, retry, { color: "#ffb02e", sub, size: 15 });
  ui.button(x + pad, fy, half, bh, "منوی اصلی", () => {
    if (g.campaignSector) { g.campaignSector = null; g.go("title"); } else g.quitToMenu();
  }, { color: "#3b4658", textColor: "#fff", size: 15 });
}

// ================================================================ overlays

function drawToasts(ui: Ui, g: Game): void {
  let y = ui.VH - ui.safe.b - 70;
  for (let i = g.toasts.length - 1; i >= 0; i--) {
    const t = g.toasts[i];
    const w = Math.min(ui.VW - 20, ui.measure(t.txt, 13) + 26);
    ui.ctx.globalAlpha = Math.min(1, t.t);
    ui.panel(ui.VW / 2 - w / 2, y, w, 28, { fill: "#0b1119", border: t.color, alpha: 0.95, r: 14 });
    ui.text(t.txt, ui.VW / 2, y + 14.5, { size: 13, color: t.color, align: "center", maxW: w - 16 });
    ui.ctx.globalAlpha = 1;
    y -= 34;
  }
}

function drawReveal(ui: Ui, g: Game): void {
  const r = g.reveal;
  if (!r) return;
  const c = ui.ctx;
  const a = Math.min(1, r.t * 2, (3.2 - r.t) * 4);
  c.fillStyle = `rgba(0,0,0,${0.6 * Math.min(1, a)})`; c.fillRect(0, 0, ui.VW, ui.VH);
  const w = Math.min(340, ui.VW - 30), h = 190, x = ui.VW / 2 - w / 2, y = ui.VH / 2 - h / 2;
  c.globalAlpha = Math.min(1, a);
  ui.panel(x, y, w, h, { fill: "#0e1520", border: r.color, glow: r.color, alpha: 0.98 });
  ui.text(r.icon, ui.VW / 2, y + 56, { size: 52, align: "center" });
  ui.text(r.title, ui.VW / 2, y + 112, { size: 20, color: r.color, align: "center", maxW: w - 20 });
  ui.text(r.sub, ui.VW / 2, y + 140, { size: 13, color: "#cbd5e1", align: "center", bold: false });
  ui.text("برای ادامه لمس کن", ui.VW / 2, y + 168, { size: 10, color: "#7a8799", align: "center", bold: false });
  c.globalAlpha = 1;
  ui.hit(0, 0, ui.VW, ui.VH, () => { g.reveal = null; });
}

void MUTATORS; void xpNeed;

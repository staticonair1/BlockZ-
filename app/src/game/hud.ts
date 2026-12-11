/**
 * hud.ts — responsive in-run HUD. Everything is positioned from the viewport edges (with safe-area insets)
 * in virtual units, so nothing overlaps on phones: HP card top-left, wave badge top-center, currencies
 * + pause top-right, weapon panel bottom-center, action buttons on the thumb side.
 */
import type { Game } from "./game";
import { Ui } from "./ui";
import { isLowHealth, reducedMotion } from "./feedback";
import { MUTATORS, THEMES, WAVE_KIND_META, ZOMBIES } from "./data";

export function renderHud(ui: Ui, g: Game): void {
  const c = ui.ctx;
  const { VW, VH, safe } = ui;
  const narrow = VW < 640;
  const touch = g.input.isTouchDevice;
  const left = g.settings.leftHanded;
  const reduced = reducedMotion(g.lowFx(), g.settings.shake);

  // ------------------------------------------------ HP card (top-left)
  const lw = Math.max(150, Math.min(250, VW * 0.3));
  const hx = safe.l, hy = safe.t;
  const lowHp = isLowHealth(g.hp, g.maxHp);
  const cardHeight = lowHp ? 62 : 46;
  ui.panel(hx, hy, lw, cardHeight, { fill: "#0b1119", alpha: 0.88, r: 12, border: lowHp ? "#ff6075" : undefined });
  const hpFrac = g.hp / g.maxHp;
  const hpCol = hpFrac > 0.5 ? "#35e0b0" : hpFrac > 0.25 ? "#ffb02e" : "#ff4d4d";
  ui.text("♥", hx + 12, hy + 15, { size: 14, color: hpCol, align: "center" });
  ui.bar(hx + 24, hy + 8, lw - 34, 15, hpFrac, hpCol);
  ui.text(`${Math.ceil(Math.max(0, g.hp))} / ${g.maxHp}`, hx + 24 + (lw - 34) / 2, hy + 16, { size: 11, color: "#fff", align: "center" });
  ui.bar(hx + 24, hy + 31, lw - 34, 6, g.xp / Math.max(1, xpNeedOf(g)), "#3ec6ff");
  ui.text(`Lv ${g.level}`, hx + 12, hy + 34, { size: 9, color: "#9fe9ff", align: "center" });
  if (lowHp) ui.text("!  جان بحرانی", hx + lw / 2, hy + 51, { size: 12, color: "#ffc4cc", align: "center" });
  let sx = hx + 2;
  const sy = hy + cardHeight + 6;
  const status: Array<[string, string]> = [];
  if (g.shieldT > 0) status.push([`🛡 ${Math.ceil(g.shieldT)}`, "#6ee7a0"]);
  if (g.powerDmgT > 0) status.push([`💥 ${Math.ceil(g.powerDmgT)}`, "#ff6b6b"]);
  if (g.powerRateT > 0) status.push([`⚡ ${Math.ceil(g.powerRateT)}`, "#3ec6ff"]);
  if (g.powerSpeedT > 0) status.push([`👟 ${Math.ceil(g.powerSpeedT)}`, "#6ee7a0"]);
  if (g.doublerT > 0) status.push([`🪙×2 ${Math.ceil(g.doublerT)}`, "#ffd24d"]);
  if (g.burnPlayerT > 0) status.push(["🔥", "#ff7a3d"]);
  if (g.slowPlayerT > 0) status.push(["🐌", "#9fe9ff"]);
  if (g.markShots > 0) status.push([`🎯 ${g.markShots}`, "#ff4d6d"]);
  for (const [s, col] of status) {
    const w = ui.measure(s, 11) + 14;
    ui.panel(sx, sy, w, 20, { fill: "#0b1119", r: 10, alpha: 0.8, border: col });
    ui.text(s, sx + 7, sy + 10.5, { size: 11, color: col });
    sx += w + 4;
    if (sx > hx + lw + 40) break;
  }

  // ------------------------------------------------ wave badge (top-center)
  const bw = narrow ? 112 : 150;
  const bx = VW / 2 - bw / 2, by = safe.t;
  ui.panel(bx, by, bw, 40, { fill: "#0b1119", alpha: 0.85, r: 12, border: WAVE_KIND_META[g.waveKind].color });
  const kindLbl = WAVE_KIND_META[g.waveKind].faName;
  ui.text(`موج ${g.wave}${g.campaignSector ? "/۱۰۰" : ""}${kindLbl ? " · " + kindLbl : ""}`, VW / 2, by + 14, { size: narrow ? 13 : 15, color: "#fff", align: "center", maxW: bw - 10 });
  const left_ = g.circuitPractice ? "تمرین · بدون ذخیره" : g.waveKind === "survive" ? `⏱ ${Math.max(0, Math.ceil(g.surviveT))}ث` : `باقی: ${aliveCount(g) + Math.max(0, g.zombiesLeft < 9000 ? g.zombiesLeft : 0)}`;
  ui.text(left_, VW / 2, by + 30, { size: 11, color: "#9fe9ff", align: "center", bold: false });
  if (g.mutator) {
    const m = MUTATORS.find((x) => x.id === g.mutator)!;
    const mw = Math.max(bw, ui.measure(m.faName, 11) + 40);
    ui.panel(VW / 2 - mw / 2, by + 44, mw, 20, { fill: "#0b1119", alpha: 0.8, r: 10, border: m.color });
    ui.text("⚠ " + m.faName, VW / 2, by + 54.5, { size: 11, color: m.color, align: "center" });
  }

  if (g.campaignContract === "overheat") ui.bar(VW / 2 - 35, by + (g.mutator ? 69 : 45), 70, 5, g.circuitHeat, "#ff9d67");

  // ------------------------------------------------ currencies + pause (top-right)
  const pr = 17;
  const px = VW - safe.r - pr, py = safe.t + pr + 2;
  ui.circleBtn(px, py, pr, "II", "", "#9aa4b2", 1, () => g.togglePause());
  const coinsTxt = Math.floor(g.wallet.coins).toLocaleString("en-US");
  if (narrow) {
    const cw = ui.measure(coinsTxt, 13) + 38;
    ui.chip(VW - safe.r - cw, safe.t + pr * 2 + 10, "$", coinsTxt, "#ffd24d", 24);
    ui.chip(VW - safe.r - (ui.measure(String(g.wallet.gems), 13) + 38), safe.t + pr * 2 + 38, "◆", String(g.wallet.gems), "#c084ff", 24);
  } else {
    const gw = ui.measure(String(g.wallet.gems), 14) + 40;
    const cw = ui.measure(coinsTxt, 14) + 40;
    ui.chip(px - pr - 8 - gw, safe.t + 5, "◆", String(g.wallet.gems), "#c084ff", 28);
    ui.chip(px - pr - 8 - gw - 8 - cw, safe.t + 5, "$", coinsTxt, "#ffd24d", 28);
  }
  if (g.settings.showFps) ui.text(`${g.fps} FPS`, VW - safe.r, VH - safe.b - 6, { size: 10, color: "#9aa4b2", align: "right" });

  // ------------------------------------------------ boss bar
  const boss = g.bossRef;
  let bossPanelEnd = safe.t + 52;
  if (boss && boss.alive && boss.boss) {
    const bwid = Math.min(520, VW - (narrow ? 40 : 120));
    const bby = safe.t + (narrow ? 100 : g.mutator ? 72 : 52);
    bossPanelEnd = bby + 36;
    ui.panel(VW / 2 - bwid / 2, bby, bwid, 36, { fill: "#140a12", alpha: 0.88, r: 10, border: boss.boss.colors.glow });
    ui.text(`${boss.boss.faName} · فاز ${Math.max(1, boss.bphase)} از ۳`, VW / 2, bby + 11, { size: 12, color: boss.boss.colors.glow, align: "center", maxW: bwid - 20 });
    ui.bar(VW / 2 - bwid / 2 + 10, bby + 21, bwid - 20, 9, boss.hp / boss.maxHp, boss.boss.colors.glow);
    for (const m of [0.6, 0.3]) { c.fillStyle = "rgba(255,255,255,0.7)"; c.fillRect(VW / 2 - bwid / 2 + 10 + (bwid - 20) * m - 1, bby + 20, 2, 11); }
    // off-screen arrow
    const sxp = (boss.x - g.camX) * g.zoom / ui.u, syp = (boss.y - g.camY) * g.zoom / ui.u;
    if (sxp < 0 || sxp > VW || syp < 0 || syp > VH) {
      const a = Math.atan2(syp - VH / 2, sxp - VW / 2);
      const ax = Math.max(30, Math.min(VW - 30, VW / 2 + Math.cos(a) * VW)), ay = Math.max(70, Math.min(VH - 30, VH / 2 + Math.sin(a) * VH));
      c.save(); c.translate(ax, ay); c.rotate(a); c.fillStyle = boss.boss.colors.glow; c.globalAlpha = 0.85;
      c.beginPath(); c.moveTo(14, 0); c.lineTo(-8, -10); c.lineTo(-8, 10); c.closePath(); c.fill(); c.restore();
    }
  }

  // ------------------------------------------------ combo
  if (g.combo >= 3 && g.comboT > 0 && g.bossIntroT <= 0 && (boss?.phaseT ?? 0) <= 0) {
    const cy = (narrow ? safe.t + 100 : safe.t + (g.mutator ? 76 : 56)) + (g.bossRef ? 50 : 0);
    ui.text(`×${g.combo} کمبو`, VW / 2, cy, { size: 16 + Math.min(10, g.combo / 6), color: "#ffd24d", align: "center", alpha: Math.min(1, g.comboT) });
  }

  // ------------------------------------------------ weapon panel (bottom-center)
  const slot = g.activeSlot();
  const ww = Math.min(210, VW - 330 > 150 ? 210 : 170);
  const wx = VW / 2 - ww / 2, wy = VH - safe.b - 54;
  if (slot) {
    ui.panel(wx, wy, ww, 50, { fill: "#0b1119", alpha: 0.85, r: 12, border: slot.def.color });
    ui.text(slot.def.faName, wx + 10, wy + 14, { size: 12, color: slot.def.color, maxW: ww - 70 });
    const reloading = slot.reloadT > 0;
    ui.text(reloading ? "..." : `${slot.ammo}/${slot.magMax}`, wx + ww - 10, wy + 14, { size: 13, color: slot.ammo <= Math.max(1, slot.magMax * 0.2) ? "#ff6b6b" : "#fff", align: "right" });
    ui.bar(wx + 10, wy + 26, ww - 20, 8, reloading ? 1 - slot.reloadT / Math.max(0.01, slot.reloadMax) : slot.ammo / slot.magMax, reloading ? "#ffb02e" : slot.def.color);
    ui.text(reloading ? "در حال پر کردن" : g.secondary ? (slot.temp ? "موقت" : "Q: تعویض سلاح") : slot.def.name, wx + 10, wy + 42, { size: 9, color: "#9aa4b2", bold: false, maxW: ww - 20 });
  }

  // ------------------------------------------------ action buttons
  const skillFrac = g.skillCd <= 0 ? 1 : 1 - g.skillCd / g.skillCdMax();
  const dashFrac = g.dashCd <= 0 ? 1 : 1 - g.dashCd / g.dashCdMax();
  if (touch) {
    const sideX = left ? safe.l + 42 : VW - safe.r - 42;
    const dir = left ? 1 : -1;
    const cy = VH - safe.b - 160;
    ui.circleBtn(sideX, cy - 40, 33, g.char.skillFa.slice(0, 7), g.skillCd > 0 ? String(Math.ceil(g.skillCd)) : "آماده", g.char.colors.accent, skillFrac, () => g.useSkill(), g.skillCd <= 0);
    ui.circleBtn(sideX, cy + 38, 29, "دش", g.dashCd > 0 ? String(Math.ceil(g.dashCd)) : "", "#c084ff", dashFrac, () => g.dash(), g.dashCd <= 0);
    ui.circleBtn(sideX + dir * 70, cy - 4, 24, "↻", "", "#ffb02e", 1, () => { const s = g.activeSlot(); if (s && s.reloadT <= 0 && s.ammo < s.magMax) g.startReload(s); });
    if (g.secondary) ui.circleBtn(sideX + dir * 70, cy + 52, 24, "⇄", "", "#3ec6ff", 1, () => g.swapWeapon());
  } else {
    // desktop: compact ability bar bottom-right
    const bx2 = VW - safe.r - 150, by2 = VH - safe.b - 54;
    ui.panel(bx2, by2, 150, 50, { fill: "#0b1119", alpha: 0.85, r: 12 });
    ui.circleBtn(bx2 + 34, by2 + 25, 20, "E", "", g.char.colors.accent, skillFrac, () => g.useSkill(), g.skillCd <= 0);
    ui.circleBtn(bx2 + 82, by2 + 25, 20, "⇧", "", "#c084ff", dashFrac, () => g.dash(), g.dashCd <= 0);
    ui.circleBtn(bx2 + 124, by2 + 25, 16, "R", "", "#ffb02e", 1, () => { const s = g.activeSlot(); if (s && s.reloadT <= 0 && s.ammo < s.magMax) g.startReload(s); });
    if (g.skillCd > 0) ui.text(g.char.skillFa, bx2 + 34, by2 - 8, { size: 10, color: "#9aa4b2", align: "center" });
  }

  // ------------------------------------------------ toasts
  let ty = hy + cardHeight + 4 + (status.length ? 26 : 0);
  for (const t of g.toasts) {
    const w = Math.min(VW * 0.6, ui.measure(t.txt, 12) + 22);
    ui.panel(safe.l, ty, w, 24, { fill: "#0b1119", alpha: Math.min(0.85, t.t), r: 10, border: t.color });
    ui.text(t.txt, safe.l + 11, ty + 12.5, { size: 12, color: t.color, alpha: Math.min(1, t.t), maxW: w - 16 });
    ty += 28;
  }

  // ------------------------------------------------ banners
  if (g.stageBannerT > 0) {
    const a = Math.min(1, g.stageBannerT, (3.4 - g.stageBannerT) * 2);
    c.globalAlpha = a;
    ui.panel(VW / 2 - 170, VH * 0.3, 340, 62, { fill: "#06090e", alpha: 0.85, border: "#3ec6ff" });
    ui.text(`مرحلهٔ ${g.stage} — ${g.map.faName}`, VW / 2, VH * 0.3 + 24, { size: 20, color: "#fff", align: "center", maxW: 320 });
    ui.text(g.map.faSub, VW / 2, VH * 0.3 + 46, { size: 12, color: "#9fe9ff", align: "center", bold: false });
    c.globalAlpha = 1;
  } else if (g.waveBannerT > 0 && g.bossIntroT <= 0) {
    const a = Math.min(1, g.waveBannerT, (3 - g.waveBannerT) * 3);
    c.globalAlpha = a;
    const y = VH * 0.24 + (narrow && g.bossRef ? 40 : 0);
    ui.text(`موج ${g.wave}`, VW / 2, y, { size: 34, color: "#fff", align: "center" });
    const tags: string[] = [];
    if (WAVE_KIND_META[g.waveKind].faName) tags.push(WAVE_KIND_META[g.waveKind].faName);
    if (g.theme !== "mixed") tags.push(THEMES[g.theme].faName);
    if (tags.length) ui.text(tags.join(" · "), VW / 2, y + 30, { size: 15, color: THEMES[g.theme].color, align: "center" });
    if (g.mutator) { const m = MUTATORS.find((x) => x.id === g.mutator)!; ui.text(`⚠ ${m.faName}: ${m.desc}`, VW / 2, y + 52, { size: 13, color: m.color, align: "center", maxW: VW - 40 }); }
    c.globalAlpha = 1;
  }
  if (boss?.boss && boss.alive && (g.bossIntroT > 0 || boss.phaseT > 0)) {
    const b = boss.boss;
    const incoming = g.bossIntroT > 0;
    const heading = incoming ? `ورود باس: ${b.faName}` : `تغییر فاز: ${Math.max(1, boss.bphase)} از ۳`;
    const detail = incoming ? `${b.title} · ${b.desc}` : "از محدودهٔ هشدار فاصله بگیر";
    const w = Math.min(390, VW - safe.l - safe.r - 22);
    const y = bossPanelEnd + 5;
    c.save();
    if (!reduced && incoming) c.globalAlpha = Math.min(1, 0.5 + g.bossIntroT, 0.55 + (3 - g.bossIntroT) * 2);
    ui.panel(VW / 2 - w / 2, y, w, 46, { fill: "#080b13", alpha: 0.92, r: 10, border: b.colors.glow });
    ui.text(heading, VW / 2, y + 13, { size: 15, color: b.colors.glow, align: "center", maxW: w - 20 });
    ui.text(detail, VW / 2, y + 32, { size: 11, color: "#e8eef4", align: "center", maxW: w - 20, bold: false });
    c.restore();
  }
  if (g.warnT > 0) {
    c.globalAlpha = Math.min(1, g.warnT);
    ui.text(g.warnText, VW / 2, VH * 0.34, { size: 26, color: "#ff4d4d", align: "center", maxW: VW - 30 });
    c.globalAlpha = 1;
  }

  // ------------------------------------------------ first-wave hint
  if (g.wave === 1 && g.runTime < 14 && g.waveBannerT <= 0 && g.kills < 6) {
    const hint = touch ? "چپ صفحه: حرکت  ·  راست صفحه: هدف و شلیک خودکار  ·  دکمه‌ها: دش و مهارت" : "WASD حرکت · ماوس هدف و شلیک · Space دش · E مهارت · R خشاب · Q تعویض سلاح";
    ui.text(hint, VW / 2, VH * 0.42, { size: 13, color: "#cbd5e1", align: "center", maxW: VW - 30, alpha: 0.85, bold: false });
  }

  // ------------------------------------------------ sticks (touch)
  if (touch) {
    const u = ui.u;
    for (const st of [g.input.stick, g.input.aim]) {
      if (!st.active) continue;
      c.save();
      c.globalAlpha = 0.35;
      c.strokeStyle = "#fff"; c.lineWidth = 3;
      c.beginPath(); c.arc(st.ox / u, st.oy / u, g.input.stickRadius / u, 0, 7); c.stroke();
      c.globalAlpha = 0.55; c.fillStyle = st === g.input.aim ? "#ff6b6b" : "#35e0b0";
      const dx = st.x - st.ox, dy = st.y - st.oy, d = Math.hypot(dx, dy), k = d > g.input.stickRadius ? g.input.stickRadius / d : 1;
      c.beginPath(); c.arc((st.ox + dx * k) / u, (st.oy + dy * k) / u, 22 / u * 1.0, 0, 7); c.fill();
      c.restore();
    }
  }
  void ZOMBIES;
}

function aliveCount(g: Game): number {
  let n = 0;
  for (const z of g.zombies) if (z.alive) n++;
  return n;
}

import { xpNeed } from "./data";
function xpNeedOf(g: Game): number { return xpNeed(g.level); }

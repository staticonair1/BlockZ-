/**
 * ui.ts — resolution-independent canvas UI toolkit.
 * All screens lay out in a "virtual" coordinate space (VW×VH) that is scaled to the real viewport,
 * so the same layout code works on a 390px phone, a landscape tablet and a 4K desktop.
 * Buttons register their *real* pixel rectangles (with optional scroll clip) for hit-testing.
 */
import type { Game } from "./game";
import { RARITY_META, type Rarity } from "./data";

const RTL = /[\u0600-\u06FF]/;
export const FONT = '"Vazirmatn","Segoe UI",Tahoma,system-ui,-apple-system,sans-serif';

export function shadeHex(hex: string, amt: number): string {
  if (hex[0] !== "#") return hex;
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 0xff) + amt));
  const b = Math.max(0, Math.min(255, (n & 0xff) + amt));
  return `rgb(${r},${g},${b})`;
}

export interface TextOpts { size?: number; color?: string; align?: CanvasTextAlign; bold?: boolean; maxW?: number; alpha?: number; baseline?: CanvasTextBaseline }

export class Ui {
  ctx!: CanvasRenderingContext2D;
  g!: Game;
  W = 0; H = 0; u = 1; VW = 0; VH = 0;
  safe = { l: 8, r: 8, t: 8, b: 8 };
  scroll = 0;
  scrolling = false;
  clipTop = 0; clipBottom = 0;
  hudScale = 1;

  /** Compute scale + virtual size and reset the button registry. */
  begin(ctx: CanvasRenderingContext2D, g: Game, W: number, H: number, hudScale = 1): void {
    this.ctx = ctx; this.g = g; this.W = W; this.H = H; this.hudScale = hudScale;
    const base = W >= H ? Math.min(W / 880, H / 500) : W / 460;
    this.u = Math.max(0.5, Math.min(1.5, base)) * hudScale;
    this.VW = W / this.u; this.VH = H / this.u;
    const ins = g.safeInsets;
    this.safe = { l: 8 + ins.l / this.u, r: 8 + ins.r / this.u, t: 8 + ins.t / this.u, b: 8 + ins.b / this.u };
    this.scroll = 0; this.scrolling = false;
    g.buttons.length = 0;
    ctx.save();
    ctx.scale(this.u, this.u);
    ctx.textBaseline = "middle";
  }
  end(): void { this.ctx.restore(); }

  // ---------------------------------------------------------------- scroll regions
  beginScroll(top: number, bottom: number): void {
    const c = this.ctx;
    this.scrolling = true; this.clipTop = top; this.clipBottom = bottom;
    this.scroll = this.g.scrollY;
    c.save();
    c.beginPath(); c.rect(0, top, this.VW, bottom - top); c.clip();
    c.translate(0, -this.scroll);
  }
  endScroll(contentBottom: number): void {
    const c = this.ctx;
    const viewH = this.clipBottom - this.clipTop;
    const contentH = contentBottom - this.clipTop;
    this.g.scrollMax = Math.max(0, contentH - viewH + 14);
    if (this.g.scrollY > this.g.scrollMax) this.g.scrollY = this.g.scrollMax;
    c.restore();
    if (this.g.scrollMax > 0) {
      const th = Math.max(30, viewH * viewH / contentH);
      const ty = this.clipTop + (viewH - th) * (this.g.scrollY / this.g.scrollMax);
      c.fillStyle = "rgba(255,255,255,0.22)";
      this.rrect(this.VW - 7, ty, 4, th, 2); c.fill();
    }
    this.scrolling = false; this.scroll = 0;
  }

  // ---------------------------------------------------------------- hit areas
  hit(x: number, y: number, w: number, h: number, onTap: () => void): void {
    const u = this.u;
    const sy = this.scrolling ? this.scroll : 0;
    this.g.buttons.push({
      x: x * u, y: (y - sy) * u, w: w * u, h: h * u, onTap,
      clip: this.scrolling ? { y0: this.clipTop * u, y1: this.clipBottom * u } : undefined,
    });
  }

  // ---------------------------------------------------------------- primitives
  rrect(x: number, y: number, w: number, h: number, r: number): void {
    const c = this.ctx;
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  panel(x: number, y: number, w: number, h: number, o: { fill?: string; border?: string; r?: number; alpha?: number; glow?: string } = {}): void {
    const c = this.ctx;
    c.save();
    c.globalAlpha = o.alpha ?? 0.9;
    if (o.glow && !this.g.lowFx()) { c.shadowColor = o.glow; c.shadowBlur = 14; }
    c.fillStyle = o.fill ?? "#121a26";
    this.rrect(x, y, w, h, o.r ?? 12); c.fill();
    c.shadowBlur = 0;
    c.globalAlpha = 1;
    c.lineWidth = 1.5;
    c.strokeStyle = o.border ?? "rgba(120,160,200,0.28)";
    this.rrect(x, y, w, h, o.r ?? 12); c.stroke();
    c.restore();
  }

  text(s: string, x: number, y: number, o: TextOpts = {}): number {
    const c = this.ctx;
    let size = o.size ?? 14;
    c.font = `${o.bold === false ? "" : "bold "}${size}px ${FONT}`;
    if (o.maxW) {
      let w = c.measureText(s).width;
      while (w > o.maxW && size > 8) { size -= 1; c.font = `${o.bold === false ? "" : "bold "}${size}px ${FONT}`; w = c.measureText(s).width; }
    }
    c.textAlign = o.align ?? "left";
    c.textBaseline = o.baseline ?? "middle";
    c.direction = RTL.test(s) ? "rtl" : "ltr";
    if (o.alpha !== undefined) c.globalAlpha = o.alpha;
    c.fillStyle = o.color ?? "#e8eef4";
    c.fillText(s, x, y);
    if (o.alpha !== undefined) c.globalAlpha = 1;
    return c.measureText(s).width;
  }

  measure(s: string, size: number, bold = true): number {
    this.ctx.font = `${bold ? "bold " : ""}${size}px ${FONT}`;
    return this.ctx.measureText(s).width;
  }

  /** Word-wrap centered/left text, returns height used. */
  wrap(s: string, x: number, y: number, maxW: number, size: number, color: string, align: CanvasTextAlign = "left", lineH = 1.35): number {
    const c = this.ctx;
    c.font = `${size}px ${FONT}`;
    const words = s.split(" ");
    let line = "", yy = y, lines = 0;
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (c.measureText(test).width > maxW && line) {
        this.text(line, x, yy, { size, color, align, bold: false });
        line = w; yy += size * lineH; lines++;
      } else line = test;
    }
    if (line) { this.text(line, x, yy, { size, color, align, bold: false }); lines++; }
    return lines * size * lineH;
  }

  bar(x: number, y: number, w: number, h: number, frac: number, color: string, bg = "rgba(255,255,255,0.1)"): void {
    const c = this.ctx;
    c.fillStyle = bg;
    this.rrect(x, y, w, h, h / 2); c.fill();
    const f = Math.max(0, Math.min(1, frac));
    if (f > 0.001) {
      c.fillStyle = color;
      this.rrect(x, y, Math.max(h, w * f), h, h / 2); c.fill();
      c.fillStyle = "rgba(255,255,255,0.22)";
      this.rrect(x + 2, y + 1.5, Math.max(h - 4, w * f - 4), h * 0.34, h / 4); c.fill();
    }
  }

  /** Standard button. Returns nothing; registers a hit-area. */
  /** Opaque bar behind fixed footer buttons so scrolled content never shows through. */
  footer(h: number): void {
    const c = this.ctx;
    const y = this.VH - this.safe.b - h;
    c.fillStyle = "rgba(6,10,16,0.96)";
    c.fillRect(0, y, this.VW, h + this.safe.b + 8);
    c.fillStyle = "rgba(120,160,200,0.18)";
    c.fillRect(0, y, this.VW, 1);
  }

  button(x: number, y: number, w: number, h: number, label: string, onTap: () => void,
    o: { color?: string; textColor?: string; size?: number; enabled?: boolean; sub?: string; r?: number } = {}): void {
    const c = this.ctx;
    const en = o.enabled !== false;
    const col = o.color ?? "#35e0b0";
    c.save();
    c.globalAlpha = en ? 1 : 0.4;
    const gr = c.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, shadeHex(col, 22)); gr.addColorStop(1, shadeHex(col, -36));
    c.fillStyle = gr;
    this.rrect(x, y, w, h, o.r ?? Math.min(14, h / 2.4)); c.fill();
    c.strokeStyle = "rgba(255,255,255,0.28)"; c.lineWidth = 1.5;
    this.rrect(x, y, w, h, o.r ?? Math.min(14, h / 2.4)); c.stroke();
    c.restore();
    const sz = o.size ?? Math.min(16, h * 0.4);
    if (o.sub) {
      this.text(label, x + w / 2, y + h * 0.4, { size: sz, color: o.textColor ?? "#06130f", align: "center", maxW: w - 12 });
      this.text(o.sub, x + w / 2, y + h * 0.74, { size: sz * 0.72, color: o.textColor ?? "#06130f", align: "center", maxW: w - 12, bold: false });
    } else {
      this.text(label, x + w / 2, y + h / 2 + 1, { size: sz, color: o.textColor ?? "#06130f", align: "center", maxW: w - 12 });
    }
    if (en) this.hit(x, y, w, h, onTap);
    else this.hit(x, y, w, h, () => this.g.audio.sfx("empty"));
  }

  rarityFrame(x: number, y: number, w: number, h: number, rarity: Rarity, selected = false, r = 12): void {
    const m = RARITY_META[rarity];
    const c = this.ctx;
    c.save();
    c.fillStyle = "#0f1722";
    this.rrect(x, y, w, h, r); c.fill();
    const gr = c.createLinearGradient(x, y, x, y + h);
    gr.addColorStop(0, m.glow); gr.addColorStop(0.5, "rgba(0,0,0,0)");
    c.fillStyle = gr; this.rrect(x, y, w, h, r); c.fill();
    c.lineWidth = selected ? 3 : 1.6;
    c.strokeStyle = selected ? "#fff" : m.color;
    if (selected && !this.g.lowFx()) { c.shadowColor = m.color; c.shadowBlur = 14; }
    this.rrect(x, y, w, h, r); c.stroke();
    c.restore();
  }

  chip(x: number, y: number, icon: string, label: string, color: string, h = 26): number {
    const c = this.ctx;
    c.font = `bold ${Math.round(h * 0.54)}px ${FONT}`;
    const tw = c.measureText(label).width;
    const w = tw + h + 14;
    this.panel(x, y, w, h, { fill: "#0c121b", r: h / 2, alpha: 0.88, border: "rgba(255,255,255,0.14)" });
    c.fillStyle = color;
    c.beginPath(); c.arc(x + h / 2, y + h / 2, h * 0.28, 0, 7); c.fill();
    this.text(icon, x + h / 2, y + h / 2 + 0.5, { size: h * 0.36, color: "#10141c", align: "center" });
    this.text(label, x + h + 4, y + h / 2 + 1, { size: Math.round(h * 0.54), color: "#f1f5f9" });
    return w;
  }

  circleBtn(cx: number, cy: number, r: number, label: string, sub: string, color: string, frac: number, onTap: () => void, enabled = true): void {
    const c = this.ctx;
    c.save();
    c.globalAlpha = enabled ? 0.95 : 0.55;
    c.fillStyle = "rgba(10,14,22,0.78)";
    c.beginPath(); c.arc(cx, cy, r, 0, 7); c.fill();
    c.lineWidth = 3;
    c.strokeStyle = "rgba(255,255,255,0.18)";
    c.beginPath(); c.arc(cx, cy, r - 1.5, 0, 7); c.stroke();
    c.strokeStyle = enabled ? color : "#667085";
    c.beginPath(); c.arc(cx, cy, r - 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, Math.min(1, frac))); c.stroke();
    c.restore();
    this.text(label, cx, cy - (sub ? 4 : 0), { size: r * 0.5, color: enabled ? "#fff" : "#9aa4b2", align: "center", maxW: r * 1.6 });
    if (sub) this.text(sub, cx, cy + r * 0.42, { size: r * 0.32, color: "#cbd5e1", align: "center", bold: false, maxW: r * 1.6 });
    this.hit(cx - r, cy - r, r * 2, r * 2, onTap);
  }
}

/** Fluid column layout: picks a column count from the available width. */
export function gridCols(avail: number, minW: number, gap: number, maxCols = 6): { cols: number; w: number } {
  const cols = Math.max(1, Math.min(maxCols, Math.floor((avail + gap) / (minW + gap))));
  return { cols, w: (avail - gap * (cols - 1)) / cols };
}

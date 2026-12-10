/**
 * uiTokens.ts — Shared Blackout City design system tokens, button state geometry,
 * typography helpers, and lightweight canvas vector icons.
 */

export const DS = {
  color: {
    bg: "#0b0f16",
    panel: "#121822",
    panelElevated: "#17202d",
    panelEdge: "#35465c",
    panelFocus: "#2ee6d6",
    panelLine: "#566e8a",
    ink: "#edf2f7",
    inkDim: "#9fb0c4",
    inkMuted: "#6a7d93",
    cyan: "#2ee6d6",     // interactables, safe relay, stabilized grid
    amber: "#ff9f43",    // rewards, risky overdrive, primary CTA
    alert: "#ff3b4e",    // real danger, shock hazards, boss tells
    violet: "#8c9eff",   // XP, dash mobility
    good: "#6ee7a0",
    disabledBg: "#131922",
    disabledEdge: "#263140",
    disabledInk: "#6d7c8e",
  },
  font: {
    sans: "'Vazirmatn', system-ui, -apple-system, 'Segoe UI', sans-serif",
    mono: "ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  space: { xs: 4, sm: 7, md: 12, lg: 18, xl: 26 },
  radius: { sm: 6, md: 9, lg: 13 },
  minTouchPx: 48,
  motion: {
    screenIn: 0.18,
    pressPulse: 0.11,
  },
} as const;

export type UiIconKind =
  | "play"
  | "resume"
  | "arsenal"
  | "talents"
  | "profile"
  | "soundOn"
  | "soundOff"
  | "settings"
  | "pause"
  | "exit"
  | "lock"
  | "check"
  | "radio"
  | "bolt"
  | "shield"
  | "crosshair"
  | "fx";

/** Draw crisp, low-overhead vector icon centered at (x, y) within `s` px. */
export function drawUiIcon(
  ctx: CanvasRenderingContext2D,
  kind: UiIconKind,
  x: number,
  y: number,
  s: number,
  color: string,
): void {
  const r = s * 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.4, s * 0.11);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (kind) {
    case "play": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, -r * 0.65);
      ctx.lineTo(r * 0.72, 0);
      ctx.lineTo(-r * 0.45, r * 0.65);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "resume": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.7, -r * 0.55);
      ctx.lineTo(0, 0);
      ctx.lineTo(-r * 0.7, r * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(r * 0.1, -r * 0.55);
      ctx.lineTo(r * 0.78, 0);
      ctx.lineTo(r * 0.1, r * 0.55);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "pause": {
      const w = r * 0.34, h = r * 1.1;
      ctx.fillRect(-r * 0.52, -h * 0.5, w, h);
      ctx.fillRect(r * 0.18, -h * 0.5, w, h);
      break;
    }
    case "arsenal": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.72, -r * 0.18);
      ctx.lineTo(r * 0.65, -r * 0.18);
      ctx.lineTo(r * 0.65, r * 0.14);
      ctx.lineTo(-r * 0.25, r * 0.14);
      ctx.lineTo(-r * 0.48, r * 0.62);
      ctx.lineTo(-r * 0.74, r * 0.54);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(r * 0.35, -r * 0.38, r * 0.2, r * 0.2);
      break;
    }
    case "talents": {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.72);
      ctx.lineTo(-r * 0.56, r * 0.44);
      ctx.moveTo(0, -r * 0.72);
      ctx.lineTo(r * 0.56, r * 0.44);
      ctx.moveTo(-r * 0.56, r * 0.44);
      ctx.lineTo(r * 0.56, r * 0.44);
      ctx.stroke();
      for (const [nx, ny] of [[0, -r * 0.65], [-r * 0.56, r * 0.44], [r * 0.56, r * 0.44]]) {
        ctx.beginPath(); ctx.arc(nx, ny, r * 0.22, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case "profile": {
      ctx.beginPath();
      ctx.arc(0, -r * 0.34, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, r * 0.72, r * 0.62, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      break;
    }
    case "soundOn":
    case "soundOff": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, -r * 0.26);
      ctx.lineTo(-r * 0.26, -r * 0.26);
      ctx.lineTo(r * 0.18, -r * 0.64);
      ctx.lineTo(r * 0.18, r * 0.64);
      ctx.lineTo(-r * 0.26, r * 0.26);
      ctx.lineTo(-r * 0.65, r * 0.26);
      ctx.closePath();
      ctx.fill();
      if (kind === "soundOn") {
        ctx.beginPath(); ctx.arc(r * 0.24, 0, r * 0.38, -0.75, 0.75); ctx.stroke();
        ctx.beginPath(); ctx.arc(r * 0.24, 0, r * 0.66, -0.75, 0.75); ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(r * 0.36, -r * 0.34); ctx.lineTo(r * 0.82, r * 0.34);
        ctx.moveTo(r * 0.82, -r * 0.34); ctx.lineTo(r * 0.36, r * 0.34);
        ctx.stroke();
      }
      break;
    }
    case "settings": {
      for (const [yy, knobX] of [[-r * 0.42, -r * 0.22], [0, r * 0.28], [r * 0.42, -r * 0.08]] as const) {
        ctx.beginPath(); ctx.moveTo(-r * 0.72, yy); ctx.lineTo(r * 0.72, yy); ctx.stroke();
        ctx.beginPath(); ctx.arc(knobX, yy, r * 0.2, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case "exit": {
      ctx.beginPath();
      ctx.moveTo(r * 0.1, -r * 0.68);
      ctx.lineTo(-r * 0.62, -r * 0.68);
      ctx.lineTo(-r * 0.62, r * 0.68);
      ctx.lineTo(r * 0.1, r * 0.68);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.15, 0); ctx.lineTo(r * 0.72, 0);
      ctx.moveTo(r * 0.42, -r * 0.32); ctx.lineTo(r * 0.74, 0); ctx.lineTo(r * 0.42, r * 0.32);
      ctx.stroke();
      break;
    }
    case "lock": {
      ctx.strokeRect(-r * 0.46, -r * 0.08, r * 0.92, r * 0.74);
      ctx.beginPath();
      ctx.arc(0, -r * 0.18, r * 0.32, Math.PI, 0);
      ctx.stroke();
      break;
    }
    case "check": {
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, 0);
      ctx.lineTo(-r * 0.12, r * 0.48);
      ctx.lineTo(r * 0.64, -r * 0.44);
      ctx.stroke();
      break;
    }
    case "radio": {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.78); ctx.lineTo(0, r * 0.56);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -r * 0.45, r * 0.36, -0.75, 0.75); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -r * 0.45, r * 0.36, Math.PI - 0.75, Math.PI + 0.75); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -r * 0.45, r * 0.15, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case "bolt": {
      ctx.beginPath();
      ctx.moveTo(r * 0.16, -r * 0.76);
      ctx.lineTo(-r * 0.42, r * 0.04);
      ctx.lineTo(r * 0.04, r * 0.04);
      ctx.lineTo(-r * 0.18, r * 0.76);
      ctx.lineTo(r * 0.46, -r * 0.06);
      ctx.lineTo(-r * 0.02, -r * 0.06);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "shield": {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.74);
      ctx.lineTo(r * 0.58, -r * 0.44);
      ctx.lineTo(r * 0.46, r * 0.25);
      ctx.lineTo(0, r * 0.74);
      ctx.lineTo(-r * 0.46, r * 0.25);
      ctx.lineTo(-r * 0.58, -r * 0.44);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case "crosshair": {
      ctx.beginPath(); ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.78); ctx.lineTo(0, -r * 0.3);
      ctx.moveTo(0, r * 0.3); ctx.lineTo(0, r * 0.78);
      ctx.moveTo(-r * 0.78, 0); ctx.lineTo(-r * 0.3, 0);
      ctx.moveTo(r * 0.3, 0); ctx.lineTo(r * 0.78, 0);
      ctx.stroke();
      break;
    }
    case "fx": {
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.72); ctx.lineTo(r * 0.18, -r * 0.18);
      ctx.lineTo(r * 0.72, 0); ctx.lineTo(r * 0.18, r * 0.18);
      ctx.lineTo(0, r * 0.72); ctx.lineTo(-r * 0.18, r * 0.18);
      ctx.lineTo(-r * 0.72, 0); ctx.lineTo(-r * 0.18, -r * 0.18);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

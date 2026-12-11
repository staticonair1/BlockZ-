/**
 * boot.ts — BlockZ bootstrap: 2D canvas renderer + fixed-timestep loop wiring.
 *
 * Contract with the React shell (src/pages/Home.tsx):
 *   startGame(canvas)  mounts the game onto an existing <canvas>
 *   stopGame()         tears everything down (loop, listeners)
 */

import { GameLoop } from "./engine";
import { Input2D } from "./input2d";
import { AudioSystem } from "./audio";
import { Game } from "./game";
import { render } from "./render";
import { WEAPONS, UPGRADES } from "./data";

declare global {
  interface Window {
    /** Player-coordinate probe — scripts/verify-game.mjs asserts direction mapping through it. */
    __gameProbe?: () => { x: number; y: number; z: number };
    /** Readiness signal — the self-check waits for it before screenshotting/asserting. */
    __GAME_READY__?: boolean;
  }
}

let session: { dispose: () => void } | null = null;

function readInsets(probe: HTMLElement): { l: number; r: number; t: number; b: number } {
  const cs = getComputedStyle(probe);
  const n = (v: string) => parseFloat(v) || 0;
  return { l: n(cs.paddingLeft), r: n(cs.paddingRight), t: n(cs.paddingTop), b: n(cs.paddingBottom) };
}

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();

  const ctx = canvas.getContext("2d", { alpha: false })!;
  const probe = document.createElement("div");
  probe.id = "safe-probe";
  document.body.appendChild(probe);
  const textEl = document.createElement("input");
  textEl.id = "text-capture";
  textEl.type = "text";
  textEl.maxLength = 14;
  textEl.setAttribute("autocomplete", "off");
  document.body.appendChild(textEl);

  const audio = new AudioSystem();
  const input = new Input2D(canvas);
  const game = new Game(input, audio);

  let dpr = 1;
  const resize = () => {
    // phones get a lower pixel ratio: big fill-rate savings, barely visible on a voxel-style game
    const cap = game.quality === "low" ? 1.5 : game.quality === "med" ? 2 : 2.5;
    dpr = Math.min(window.devicePixelRatio || 1, cap);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    game.safeInsets = readInsets(probe);
  };
  resize();
  audio.startMusic(0);

  // UI buttons consume taps before they become move/aim sticks
  input.uiHitTest = (x, y) => game.uiHitTest(x, y);
  input.onPointerDown = (x, y) => { game.handleTap(x, y); };
  input.onTapUp = (x, y) => { game.handleTap(x, y); };
  input.onScroll = (dy) => game.scrollBy(dy);

  game.vibrate = (ms) => { if (game.settings.vibrate && "vibrate" in navigator) { try { navigator.vibrate(ms); } catch { /* ignore */ } } };

  // On-screen keyboard bridge for the profile-name field (canvas has no native text input).
  game.requestText = (initial, cb) => {
    textEl.value = initial;
    const onInput = () => cb(textEl.value);
    const done = () => { textEl.removeEventListener("input", onInput); textEl.removeEventListener("blur", done); textEl.blur(); };
    textEl.addEventListener("input", onInput);
    textEl.addEventListener("blur", done);
    input.captureText = false;
    textEl.focus();
    textEl.select();
  };

  let lastQuality = game.quality;
  const loop = new GameLoop({
    update: (dt) => {
      game.update(dt);
      if (game.quality !== lastQuality) { lastQuality = game.quality; resize(); }
    },
    render: () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      render(ctx, game, 1 / 60);
      window.__GAME_READY__ = true;
    },
  });
  loop.start();

  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", resize);
  // block iOS double-tap zoom / scroll on the game surface
  const preventDefault = (e: TouchEvent) => e.preventDefault();
  canvas.addEventListener("touchstart", preventDefault, { passive: false });
  canvas.addEventListener("touchmove", preventDefault, { passive: false });

  // Multiple lifecycle paths are possible in WebView and Windows. All are idempotent.
  const suspend = () => { game.save(); if (game.state === "playing") game.togglePause(); };
  const onHide = () => { if (document.hidden) suspend(); };
  document.addEventListener("visibilitychange", onHide);
  window.addEventListener("pagehide", suspend);
  window.addEventListener("blur", suspend);

  window.__gameProbe = () => ({ x: game.px, y: game.py, z: game.py });
  (window as unknown as { __game?: Game }).__game = game;
  (window as unknown as { __gameData?: unknown }).__gameData = { weapons: WEAPONS, upgrades: UPGRADES };

  session = {
    dispose: () => {
      loop.stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", suspend);
      window.removeEventListener("blur", suspend);
      canvas.removeEventListener("touchstart", preventDefault);
      canvas.removeEventListener("touchmove", preventDefault);
      input.dispose();
      audio.dispose();
      probe.remove();
      textEl.remove();
      delete window.__gameProbe;
      window.__GAME_READY__ = false;
    },
  };
}

export function stopGame(): void {
  session?.dispose();
  session = null;
}

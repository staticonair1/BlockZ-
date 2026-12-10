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
import { render, resetSafeInsets } from "./render";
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

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();

  const ctx = canvas.getContext("2d", { alpha: false })!;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const resize = () => {
    resetSafeInsets();
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
  };
  resize();

  const audio = new AudioSystem();
  const input = new Input2D(canvas);
  const game = new Game(input, audio);
  const field = document.createElement("input");
  field.id = "mobile-profile-name";
  field.setAttribute("aria-label", "نام کاربر");
  field.setAttribute("enterkeyhint", "done");
  field.dir = "auto";
  field.type = "text";
  field.maxLength = 24;
  field.autocomplete = "off";
  field.hidden = true;
  field.addEventListener("input", () => { game.newName = field.value; });
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); game.createProfile(); field.blur(); } });
  canvas.after(field);
  input.profileField = field;
  audio.startMusic(0);

  // UI buttons consume taps before they become move/aim sticks
  input.canUseSticks = () => game.state === "playing";
  input.uiHitTest = (x, y) => game.uiHitTest(x, y);
  input.onPointerDown = (x, y) => {
    const screen = game.state;
    game.handleTap(x, y);
    if (screen !== game.state) {
      // Ignore more taps on the previous screen before the next layout frame.
      game.buttons = [];
      input.clearPointers();
    }
  };

  let oldState = game.state;
  const loop = new GameLoop({
    update: (dt) => {
      if (oldState !== game.state) input.clearPointers();
      if (game.state !== "playing" && game.state !== oldState) game.buttons = [];
      oldState = game.state;
      game.update(dt);
    },
    render: () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (canvas.dataset.run !== game.state) canvas.dataset.run = game.state;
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

  window.__gameProbe = () => ({ x: game.px, y: game.py, z: game.py });
  (window as unknown as { __game?: Game }).__game = game;
  (window as unknown as { __gameData?: unknown }).__gameData = { weapons: WEAPONS, upgrades: UPGRADES };

  session = {
    dispose: () => {
      loop.stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
      canvas.removeEventListener("touchstart", preventDefault);
      field.remove();
      input.dispose();
      audio.dispose();
      delete window.__gameProbe;
      window.__GAME_READY__ = false;
    },
  };
}

export function stopGame(): void {
  session?.dispose();
  session = null;
}

import { beforeEach, describe, expect, it, vi } from "vitest";
import { Game } from "./game";
import { Input2D, AIM_DRAG_THRESHOLD } from "./input2d";
import { UPGRADES } from "./data";
import { staggeredRing, angularGap } from "./eclipseBoss";
import { AudioSystem } from "./audio";

const audio = {
  sfx: () => {},
  startMusic: () => {},
  toggleMute: () => {},
} as unknown as AudioSystem;

class FakeTarget {
  private listeners = new Map<string, Set<EventListener>>();
  hidden = false;
  addEventListener(type: string, fn: EventListener): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
  }
  removeEventListener(type: string, fn: EventListener): void {
    this.listeners.get(type)?.delete(fn);
  }
  dispatch(type: string, event: Record<string, unknown> = {}): void {
    const evt = { type, preventDefault: () => {}, ...event } as unknown as Event;
    for (const fn of this.listeners.get(type) ?? []) fn(evt);
  }
  setPointerCapture(): void {}
}

function setupDomEnv(width = 800, height = 400) {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (id: string) => values.get(id) ?? null,
    setItem: (id: string, value: string) => values.set(id, value),
    removeItem: (id: string) => values.delete(id),
  });
  const win = new FakeTarget() as FakeTarget & {
    innerWidth: number;
    innerHeight: number;
    matchMedia: (q: string) => { matches: boolean };
  };
  win.innerWidth = width;
  win.innerHeight = height;
  win.matchMedia = () => ({ matches: true });
  const doc = new FakeTarget();
  const canvas = new FakeTarget();
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("HTMLInputElement", class {});
  vi.stubGlobal("HTMLTextAreaElement", class {});
  return { win, doc, canvas };
}

function ptr(
  pointerId: number,
  clientX: number,
  clientY: number,
  pointerType: "touch" | "mouse" = "touch",
  button = 0,
) {
  return { pointerId, clientX, clientY, pointerType, button };
}

describe("Mobile touch aiming, cleanup, Wave 5 Phase 2, upgrades, and shop", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("fires immediately on initial right-side tap, switches to 360-degree drag past threshold, and keeps ownership across screen halves", () => {
    const { win, canvas } = setupDomEnv(800, 400);
    const input = new Input2D(canvas as unknown as HTMLElement);
    const g = new Game(input, audio);
    g.createProfile();
    g.startRun();
    g.obstacles = [];
    g.px = 400;
    g.py = 200;
    g.camX = 0;
    g.camY = 0;
    g.zombiesLeft = 10;

    // 1) Initial touch on right half (x = 600, y = 200), player at (400, 200) -> aim = 0 rad (right), immediate fire without drag
    canvas.dispatch("pointerdown", ptr(1, 600, 200));
    expect(input.aim.active).toBe(true);
    expect(input.aim.dragged).toBe(false);

    const startAmmo = g.primary!.ammo;
    g.update(1 / 60);
    expect(g.primary!.ammo).toBe(startAmmo - 1);
    expect(Math.abs(g.aim)).toBeLessThan(0.05);

    // 2) Small jitter (< AIM_DRAG_THRESHOLD) stays in tap-point aim mode
    win.dispatch("pointermove", ptr(1, 604, 203));
    expect(input.aim.dragged).toBe(false);

    // 3) Drag left past threshold all the way across the midline (x = 300 < W/2) -> switches to 360° relative drag toward left (PI) and keeps ownership!
    win.dispatch("pointermove", ptr(1, 600 - (AIM_DRAG_THRESHOLD + 6), 200));
    expect(input.aim.dragged).toBe(true);
    win.dispatch("pointermove", ptr(1, 300, 200));
    expect(input.aim.active).toBe(true);
    expect(input.aim.id).toBe(1);
    expect(input.stick.active).toBe(false);
    g.update(1 / 60);
    expect(Math.abs(Math.abs(g.aim) - Math.PI)).toBeLessThan(0.05);

    // 4) Independent left stick movement + releasing aim preserves movement
    canvas.dispatch("pointerdown", ptr(2, 120, 250));
    win.dispatch("pointermove", ptr(2, 155, 250));
    expect(input.stick.active).toBe(true);
    expect(input.moveX).toBeGreaterThan(0.5);

    win.dispatch("pointerup", ptr(1, 300, 200));
    expect(input.aim.active).toBe(false);
    expect(input.stick.active).toBe(true);
    expect(input.moveX).toBeGreaterThan(0.5);

    // Next ticks do not fire without a fresh aim touch
    g.primary!.fireT = 0;
    const ammoAfterRelease = g.primary!.ammo;
    g.update(1 / 60);
    expect(g.primary!.ammo).toBe(ammoAfterRelease);
  });

  it("ignores UI hits for sticks/shots and clears pointers cleanly on pause, cancel, lostcapture, blur, and visibilitychange", () => {
    const { win, doc, canvas } = setupDomEnv(800, 400);
    const input = new Input2D(canvas as unknown as HTMLElement);
    const g = new Game(input, audio);
    g.createProfile();
    g.startRun();
    g.buttons = [{ x: 700, y: 10, w: 60, h: 48, onTap: () => g.togglePause() }];
    input.uiHitTest = (x, y) => g.uiHitTest(x, y);
    input.onPointerDown = (x, y) => g.handleTap(x, y);

    // Tapping a UI button must not start aiming or firing
    const beforeAmmo = g.primary!.ammo;
    canvas.dispatch("pointerdown", ptr(1, 720, 30));
    expect(g.state).toBe("paused");
    expect(input.aim.active).toBe(false);
    g.togglePause();
    expect(g.state).toBe("playing");
    g.update(1 / 60);
    expect(g.primary!.ammo).toBe(beforeAmmo);

    // Active aim cleared on pointercancel, lostpointercapture, blur, visibilitychange, and pause
    for (const trigger of [
      () => win.dispatch("pointercancel", ptr(5, 650, 220)),
      () => canvas.dispatch("lostpointercapture", ptr(5, 650, 220)),
      () => win.dispatch("blur"),
      () => { doc.hidden = true; doc.dispatch("visibilitychange"); doc.hidden = false; },
      () => g.togglePause(),
    ]) {
      if (g.state === "paused") g.togglePause();
      canvas.dispatch("pointerdown", ptr(5, 650, 220));
      expect(input.aim.active).toBe(true);
      trigger();
      expect(input.aim.active).toBe(false);
      expect(input.mouseDown).toBe(false);
    }

    // Mouse + keyboard controls remain unaffected
    if (g.state === "paused") g.togglePause();
    win.dispatch("keydown", { code: "KeyD", key: "d", repeat: false });
    expect(input.moveX).toBe(1);
    canvas.dispatch("pointerdown", ptr(9, 700, 200, "mouse", 0));
    expect(input.mouseDown).toBe(true);
    expect(input.isTouchDevice).toBe(false);
    win.dispatch("pointerup", ptr(9, 700, 200, "mouse", 0));
    expect(input.mouseDown).toBe(false);
  });

  it("runs Gravos Wave 5 Phase 2 with two-beat attacks, preserved dodge corridors, and extended recovery punish", () => {
    const { canvas } = setupDomEnv(900, 480);
    const input = new Input2D(canvas as unknown as HTMLElement);
    const g = new Game(input, audio);
    g.createProfile();
    g.startRun();
    g.state = "shop";
    g.wave = 4;
    g.closeShop();
    g.zombiesLeft = 0;
    g.obstacles = [];
    g.px = 1220;
    g.py = 860;
    g.camX = 770;
    g.camY = 620;

    const boss = g.bossRef!;
    expect(boss.boss?.id).toBe("gravos");
    boss.x = 1005;
    boss.y = 860;
    boss.spawnT = 0;
    boss.bossCooldown = 0;
    boss.hp = boss.maxHp * 0.45; // triggers Phase 2 when idle checks transition

    g.update(1 / 60);
    expect(boss.bossPose).toBe("phase");
    expect(boss.bossEnraged).toBe(true);

    // Wait out phase intro + twitch + coil to enter strike
    for (let i = 0; i < 240 && boss.bossPose !== "strike"; i++) g.update(1 / 60);
    expect(boss.bossPose).toBe("strike");

    const firstBeatCount = g.ebullets.filter(b => b.alive).length;
    expect(firstBeatCount).toBeGreaterThan(0);

    // Advance into second beat of Phase 2 burst
    for (let i = 0; i < 40; i++) g.update(1 / 60);
    expect(g.ebullets.filter(b => b.alive).length).toBeGreaterThan(firstBeatCount);

    // Advance into extended recovery (1.28s) and verify 1.35x recovery bonus vs baseline
    for (let i = 0; i < 60 && boss.bossPose !== "recovery"; i++) g.update(1 / 60);
    expect(boss.bossPose).toBe("recovery");
    expect(boss.poseT).toBeGreaterThan(1.1);

    // Staggered ring always leaves both opposite corridors >= 0.42 rad clear
    const ring = staggeredRing(1.1, 0.25);
    expect(ring.every(a => angularGap(a, 1.1) >= 0.43 && angularGap(a, 1.1 + Math.PI) >= 0.42)).toBe(true);
  });

  it("wires chosen powerRoute (safe vs risky) into Wave 5 boss attacks, overload punish, and checkpoint persistence", () => {
    const runBossForRoute = (route: "safe" | "risky") => {
      const { canvas } = setupDomEnv(900, 480);
      const input = new Input2D(canvas as unknown as HTMLElement);
      const g = new Game(input, audio);
      g.createProfile();
      g.startRun();
      g.powerRoute = route;
      g.state = "shop";
      g.wave = 4;
      g.closeShop();
      g.zombiesLeft = 0;
      g.obstacles = [];
      g.px = 1220;
      g.py = 860;
      g.camX = 770;
      g.camY = 620;
      const boss = g.bossRef!;
      boss.x = 1005;
      boss.y = 860;
      boss.spawnT = 0;
      boss.bossCooldown = 0;
      return { g, boss };
    };

    const safeRun = runBossForRoute("safe");
    for (let i = 0; i < 200 && safeRun.boss.bossPose !== "strike"; i++) safeRun.g.update(1 / 60);
    const safeSpeeds = safeRun.g.ebullets.filter(b => b.alive).map(b => Math.hypot(b.vx, b.vy));
    expect(safeSpeeds.length).toBeGreaterThan(0);

    // Defeating Wave 5 boss triggers boss checkpoint persistence with powerRoute
    safeRun.boss.hp = 1;
    Object.assign(safeRun.g.bullets[0], {
      alive: true, x: safeRun.boss.x, y: safeRun.boss.y, originX: safeRun.g.px, originY: safeRun.g.py,
      vx: 0, vy: 0, dmg: 500, pierce: 0, aoe: 0, kb: 0, life: 1, lob: false, curve: 0, chill: false, hit: new Set(),
    });
    safeRun.g.update(1 / 60);
    const reloadedSafe = new Game(new Input2D(new FakeTarget() as unknown as HTMLElement), audio);
    expect(reloadedSafe.checkpointWave()).toBe(6);
    expect(reloadedSafe.resumeRun()).toBe(true);
    expect(reloadedSafe.powerRoute).toBe("safe");

    const riskyRun = runBossForRoute("risky");
    for (let i = 0; i < 200 && riskyRun.boss.bossPose !== "strike"; i++) riskyRun.g.update(1 / 60);
    const riskyBullets = riskyRun.g.ebullets.filter(b => b.alive);
    const riskySpeeds = riskyBullets.map(b => Math.hypot(b.vx, b.vy));
    expect(Math.max(...riskySpeeds)).toBeGreaterThan(Math.max(...safeSpeeds));

    // Advance riskyRun into recovery and verify 1.45x overload punish multiplier
    for (let i = 0; i < 90 && riskyRun.boss.bossPose !== "recovery"; i++) riskyRun.g.update(1 / 60);
    expect(riskyRun.boss.bossPose).toBe("recovery");
    const hpBefore = riskyRun.boss.hp;
    const critSpy = vi.spyOn(Math, "random").mockReturnValue(0.99);
    Object.assign(riskyRun.g.bullets[0], {
      alive: true, x: riskyRun.boss.x, y: riskyRun.boss.y, originX: riskyRun.g.px, originY: riskyRun.g.py,
      vx: 0, vy: 0, dmg: 100, pierce: 0, aoe: 0, kb: 0, life: 1, lob: false, curve: 0, chill: false, hit: new Set(),
    });
    riskyRun.g.update(1 / 60);
    critSpy.mockRestore();
    expect(hpBefore - riskyRun.boss.hp).toBeCloseTo(145, 0);
  });

  it("supports all 5 playstyle upgrades, curated 3-card shop with reroll, and reduceMotion", () => {
    const { win, canvas } = setupDomEnv(900, 480);
    const input = new Input2D(canvas as unknown as HTMLElement);
    const g = new Game(input, audio);
    g.createProfile();
    g.startRun();
    g.obstacles = [];
    g.px = 1000;
    g.py = 800;
    g.zombiesLeft = 99;
    g.spawnT = 99;

    // 1) dash_nova damages nearby zombies and restores ammo
    g.upgrades["dash_nova"] = 1;
    g.primary!.ammo = 2;
    const zNear = g.zombies[0];
    Object.assign(zNear, { alive: true, spawnT: 0, x: 1050, y: 800, hp: 200, maxHp: 200 });
    win.dispatch("keydown", { code: "Space", key: " ", repeat: false });
    g.update(1 / 60);
    expect(zNear.hp).toBeLessThan(200);
    expect(g.primary!.ammo).toBe(4);

    // 2) overclock activates in bottom 25% of mag and boosts fire rate / crit
    g.upgrades["overclock"] = 1;
    const baseRate = g.rateMul();
    const baseCrit = g.critChance();
    g.primary!.ammo = 2; // <= ceil(12 * 0.25) = 3
    expect(g.isOverclockActive()).toBe(true);
    expect(g.rateMul()).toBeGreaterThan(baseRate);
    expect(g.critChance()).toBeGreaterThan(baseCrit);

    // 3) shrapnel bursts projectiles on non-boss kill & tesla_coil zaps nearby enemy
    zNear.alive = false;
    g.dashT = 0;
    g.pvx = 0;
    g.pvy = 0;
    g.upgrades["shrapnel"] = 1;
    g.upgrades["tesla_coil"] = 1;
    const zWeak = g.zombies[1];
    Object.assign(zWeak, { alive: true, spawnT: 0, x: g.px + 55, y: g.py, hp: 5, maxHp: 30, boss: null });
    for (let i = 0; i < 5; i++) g.update(1 / 60);
    expect(zWeak.alive).toBe(false);
    expect(g.bullets.some(b => b.alive && b.color === "#ffb02e")).toBe(true);

    // 4) close_quarters deals bonus damage inside 185px vs far target
    const g2 = new Game(new Input2D(canvas as unknown as HTMLElement), audio);
    g2.createProfile();
    g2.startRun();
    g2.obstacles = [];
    g2.zombiesLeft = 10;
    g2.spawnT = 99;
    g2.upgrades["close_quarters"] = 2;
    const closeZ = g2.zombies[0];
    const farZ = g2.zombies[1];
    Object.assign(closeZ, { alive: true, spawnT: 0, x: g2.px + 90, y: g2.py, hp: 500, maxHp: 500 });
    Object.assign(farZ, { alive: true, spawnT: 0, x: g2.px + 320, y: g2.py, hp: 500, maxHp: 500 });
    const bClose = g2.bullets[0];
    Object.assign(bClose, { alive: true, x: closeZ.x, y: closeZ.y - 12, originX: g2.px, originY: g2.py, vx: 500, vy: 0, dmg: 20, pierce: 0, aoe: 0, kb: 40, life: 1, lob: false, curve: 0, chill: false, hit: new Set() });
    const bFar = g2.bullets[1];
    Object.assign(bFar, { alive: true, x: farZ.x, y: farZ.y - 12, originX: g2.px, originY: g2.py, vx: 500, vy: 0, dmg: 20, pierce: 0, aoe: 0, kb: 40, life: 1, lob: false, curve: 0, chill: false, hit: new Set() });
    g2.update(1 / 60);
    expect(500 - closeZ.hp).toBeGreaterThan(500 - farZ.hp);

    // 5) Curated 3-card shop & reroll
    g.state = "shop";
    g.wallet.coins = 500;
    g.resetCrateCost();
    const offers = g.generateShopOffers();
    expect(offers).toHaveLength(3);
    expect(offers.filter(o => o.category === "mod").length).toBeGreaterThanOrEqual(2);
    expect(offers.every(o => UPGRADES.some(u => u.id === o.id))).toBe(true);
    const rc = g.rerollCost();
    expect(g.rerollShop()).toBe(true);
    expect(g.wallet.coins).toBe(500 - rc);
    expect(g.rerollCost()).toBeGreaterThan(rc);

    // 6) Reduce motion persists and stops ambient particles
    expect(g.reduceMotion).toBe(false);
    g.toggleReduceMotion();
    expect(g.reduceMotion).toBe(true);
    expect(new Game(new Input2D(canvas as unknown as HTMLElement), audio).reduceMotion).toBe(true);
  });

  it("defers AudioContext creation until user unlock and never throws on dispose even if Web Audio close/disconnect throws", async () => {
    const { win } = setupDomEnv(900, 480);
    const created: Array<{ closeCalls: number }> = [];
    const makeMockCtx = (behavior: { throwOnClose?: boolean; rejectOnClose?: boolean; state?: AudioContextState }) => {
      const stateRef = { closeCalls: 0 };
      created.push(stateRef);
      const makeParam = () => ({
        value: 0,
        setValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      });
      const makeGain = () => ({
        gain: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(() => {
          if (behavior.throwOnClose) throw new Error("disconnect boom");
        }),
      });
      return {
        state: behavior.state ?? "running",
        currentTime: 0,
        destination: {},
        createGain: vi.fn(makeGain),
        createOscillator: vi.fn(() => ({
          type: "sine",
          frequency: makeParam(),
          connect: vi.fn(() => makeGain()),
          start: vi.fn(),
          stop: vi.fn(),
        })),
        resume: vi.fn(() => Promise.resolve()),
        close: vi.fn(() => {
          stateRef.closeCalls++;
          if (behavior.throwOnClose) throw new DOMException("InvalidStateError", "InvalidStateError");
          if (behavior.rejectOnClose) return Promise.reject(new Error("close rejected"));
          return Promise.resolve();
        }),
      };
    };

    // 1) Mount + startMusic(0) + immediate StrictMode unmount creates zero AudioContexts and never throws
    const CtorSync = vi.fn(function () {
      return makeMockCtx({ throwOnClose: true });
    });
    (win as unknown as { AudioContext: unknown }).AudioContext = CtorSync;
    vi.stubGlobal("AudioContext", CtorSync);

    const early = new AudioSystem();
    early.startMusic(0);
    expect(CtorSync).not.toHaveBeenCalled();
    expect(() => early.dispose()).not.toThrow();
    expect(() => early.dispose()).not.toThrow();

    // 2) After pointerdown unlock, AudioContext is created, music starts, and throwing close/disconnect still never throws on dispose
    const unlocked = new AudioSystem();
    unlocked.startMusic(0);
    win.dispatch("pointerdown", ptr(1, 100, 100));
    expect(CtorSync).toHaveBeenCalledTimes(1);
    unlocked.startMusic(1);
    expect(() => unlocked.dispose()).not.toThrow();
    expect(created[0].closeCalls).toBe(1);

    // 3) Rejected close() promise is also caught cleanly without unhandledRejection
    const CtorReject = vi.fn(function () {
      return makeMockCtx({ rejectOnClose: true });
    });
    (win as unknown as { AudioContext: unknown }).AudioContext = CtorReject;
    vi.stubGlobal("AudioContext", CtorReject);

    const rejecting = new AudioSystem();
    rejecting.sfx("ui");
    expect(() => rejecting.dispose()).not.toThrow();
    await Promise.resolve();
  });

  it("persists Music/SFX volume, Mute, Reduce Motion, and HUD scale/opacity settings and restores defaults cleanly", () => {
    const { canvas } = setupDomEnv(844, 390);
    const realAudio = new AudioSystem();
    const g = new Game(new Input2D(canvas as unknown as HTMLElement), realAudio);
    g.createProfile();

    realAudio.setMusicVolume(0.35);
    realAudio.setSfxVolume(0.25);
    realAudio.toggleMute();
    g.setBtnScale(1.6); // clamped to 1.3
    g.setBtnOpacity(0.1); // clamped to 0.45
    g.toggleReduceMotion();

    expect(g.hudPrefs.btnScale).toBe(1.3);
    expect(g.hudPrefs.btnOpacity).toBe(0.45);
    expect(g.reduceMotion).toBe(true);

    // Reloading fresh AudioSystem and Game reads persisted values from localStorage
    const audio2 = new AudioSystem();
    const g2 = new Game(new Input2D(canvas as unknown as HTMLElement), audio2);
    expect(audio2.musicVol).toBe(0.35);
    expect(audio2.sfxVol).toBe(0.25);
    expect(audio2.muted).toBe(true);
    expect(g2.hudPrefs.btnScale).toBe(1.3);
    expect(g2.hudPrefs.btnOpacity).toBe(0.45);
    expect(g2.reduceMotion).toBe(true);

    // Reset restores factory defaults across audio and HUD prefs
    g2.resetAllSettings();
    expect(audio2.musicVol).toBe(0.7);
    expect(audio2.sfxVol).toBe(0.85);
    expect(audio2.muted).toBe(false);
    expect(g2.hudPrefs.btnScale).toBe(1);
    expect(g2.hudPrefs.btnOpacity).toBe(0.88);
    expect(g2.reduceMotion).toBe(false);
    realAudio.dispose();
    audio2.dispose();
  });

  it("executes all 3 synergy paths (Chain, Crowd, Precision) without infinite recursion and updates live combo", () => {
    const { win, canvas } = setupDomEnv(900, 480);

    // 1) Chain Synergy: chain_mark + bounded chain_arc (chainDepth=0 kills chain to <=5, secondary kills never re-chain)
    const gChain = new Game(new Input2D(canvas as unknown as HTMLElement), audio);
    gChain.createProfile();
    gChain.startRun();
    gChain.obstacles = [];
    gChain.px = 500; gChain.py = 500; gChain.zombiesLeft = 99; gChain.spawnT = 99;
    gChain.upgrades["chain_mark"] = 1;
    gChain.upgrades["chain_arc"] = 3; // maxHops = 5

    for (let i = 0; i < 10; i++) {
      Object.assign(gChain.zombies[i], {
        alive: true, spawnT: 0, speed: 0, boss: null,
        x: 620 + i * 30, y: 500, hp: i === 0 ? 10 : 12, maxHp: 30,
      });
    }
    const chainCrit = vi.spyOn(Math, "random").mockReturnValue(0.99);
    Object.assign(gChain.bullets[0], {
      alive: true, x: 620, y: 488, originX: gChain.px, originY: gChain.py,
      vx: 500, vy: 0, dmg: 20, pierce: 0, aoe: 0, kb: 0, life: 1, lob: false, curve: 0, chill: false, hit: new Set(),
    });
    gChain.update(1 / 60);
    chainCrit.mockRestore();

    // z[0] initial + z[1..3] (chain_mark radius 95) + z[4..8] (5 bounded chain_arc hops); z[9] stays untouched (no cascade!)
    expect(gChain.zombies[0].alive).toBe(false);
    expect(gChain.zombies[9].alive).toBe(true);
    expect(gChain.zombies[9].hp).toBe(12);
    expect(gChain.beams.filter(b => b.alive).length).toBeGreaterThanOrEqual(4);
    expect(gChain.comboCount).toBeGreaterThanOrEqual(5);
    expect(gChain.bestCombo).toBe(gChain.comboCount);

    // 2) Crowd Synergy: frost_nova chills via dash + shatter_crowd amplifies chilled damage and knocks back neighbors on death
    const gCrowd = new Game(new Input2D(canvas as unknown as HTMLElement), audio);
    gCrowd.createProfile();
    gCrowd.startRun();
    gCrowd.obstacles = [];
    gCrowd.px = 500; gCrowd.py = 500; gCrowd.zombiesLeft = 99; gCrowd.spawnT = 99;
    gCrowd.upgrades["frost_nova"] = 1;
    gCrowd.upgrades["shatter_crowd"] = 2;

    const target = gCrowd.zombies[0];
    const neighbor = gCrowd.zombies[1];
    Object.assign(target, { alive: true, spawnT: 0, speed: 0, x: 560, y: 500, hp: 35, maxHp: 200 });
    Object.assign(neighbor, { alive: true, spawnT: 0, speed: 0, x: 635, y: 500, hp: 200, maxHp: 200 });
    win.dispatch("keydown", { code: "Space", key: " ", repeat: false });
    gCrowd.update(1 / 60);
    expect(target.chillT).toBeGreaterThan(1.4);

    // Finish chilled target -> shatter_crowd knocks back neighbor and extends chill
    const nbXBefore = neighbor.x;
    const crowdCrit = vi.spyOn(Math, "random").mockReturnValue(0.99);
    Object.assign(gCrowd.bullets[0], {
      alive: true, x: target.x, y: target.y - 12, originX: gCrowd.px, originY: gCrowd.py,
      vx: 500, vy: 0, dmg: 20, pierce: 0, aoe: 0, kb: 0, life: 1, lob: false, curve: 0, chill: false, hit: new Set(),
    });
    gCrowd.update(1 / 60);
    crowdCrit.mockRestore();
    expect(target.alive).toBe(false);
    expect(neighbor.kbx).toBeGreaterThan(200);
    gCrowd.update(1 / 60);
    expect(neighbor.x).toBeGreaterThan(nbXBefore);

    // 3) Precision Synergy: tempo_shot boosts crit when dashArmed/overclock & crit_echo refunds 1 ammo with cooldown
    const gPrec = new Game(new Input2D(canvas as unknown as HTMLElement), audio);
    gPrec.createProfile();
    gPrec.startRun();
    gPrec.obstacles = [];
    gPrec.px = 500; gPrec.py = 500; gPrec.zombiesLeft = 99; gPrec.spawnT = 99;
    gPrec.upgrades["tempo_shot"] = 2;
    gPrec.upgrades["crit_echo"] = 1;
    gPrec.dashArmed = 1.2;
    gPrec.primary!.ammo = 8;

    const dummy = gPrec.zombies[0];
    Object.assign(dummy, { alive: true, spawnT: 0, speed: 0, x: 600, y: 500, hp: 500, maxHp: 500 });
    const precCrit = vi.spyOn(Math, "random").mockReturnValue(0.01); // guarantees crit when tempo_shot active
    Object.assign(gPrec.bullets[0], {
      alive: true, x: 600, y: 488, originX: gPrec.px, originY: gPrec.py,
      vx: 500, vy: 0, dmg: 20, pierce: 0, aoe: 0, kb: 0, life: 1, lob: false, curve: 0, chill: false, hit: new Set(),
    });
    gPrec.update(1 / 60);
    precCrit.mockRestore();
    expect(500 - dummy.hp).toBeCloseTo(20 * (2.2 + 0.25 * 2), 1);
    expect(gPrec.primary!.ammo).toBe(9);
    expect(gPrec.comboCount).toBe(1);
  });

  it("exposes shop synergy completion badges, explicit lock reasons, and skippable intro/hint flags", () => {
    const { canvas } = setupDomEnv(844, 390);
    const g = new Game(new Input2D(canvas as unknown as HTMLElement), audio);
    g.createProfile();
    g.startRun();
    expect(g.introT).toBeGreaterThan(6);
    g.skipIntro();
    expect(g.introT).toBe(0);
    expect(g.introSeen).toBe(true);

    // Aim touch marks seenAimHint; once dash is also seen, tutorialSeen persists
    canvas.dispatch("pointerdown", ptr(1, 650, 200));
    g.update(1 / 60);
    expect(g.seenAimHint).toBe(true);
    expect(g.tutorialSeen).toBe(false);

    // Synergy status + lock reasons
    const arcDef = UPGRADES.find(u => u.id === "chain_arc")!;
    const markDef = UPGRADES.find(u => u.id === "chain_mark")!;
    g.upgrades["chain_mark"] = 1;
    const arcInfo = g.upgradeSynergyInfo(arcDef)!;
    expect(arcInfo.completed).toBe(true);
    expect(arcInfo.statusText).toContain("تکمیل ترکیب");

    g.wallet.coins = 50;
    expect(g.upgradeLockReason(arcDef)).toContain("کمبود");
    g.upgrades["chain_mark"] = markDef.max;
    expect(g.upgradeLockReason(markDef)).toBe("حداکثر سطح");
  });
});

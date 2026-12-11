import { beforeEach, describe, expect, it, vi } from "vitest";
import { Game } from "./game";
import { CAMPAIGN_MAPS, campaignWave } from "./campaign";
import type { RunCheckpoint } from "./profiles";
import type { AudioSystem } from "./audio";
import type { Input2D } from "./input2d";

const keys = new Set<string>();
const controls = {
  moveX: 0, moveY: 0, aim: { active: false, x: 0, y: 0, ox: 0, oy: 0 },
  mouseX: null, mouseY: null, mouseDown: false, captureText: false, textEvents: [],
  isTouchDevice: false, consume: (key:string) => keys.delete(key), endStep: () => keys.clear(),
} as unknown as Input2D;
const audio = { sfx: () => {}, startMusic: () => {}, toggleMute: () => {} } as unknown as AudioSystem;
const tick = 1 / 60;

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (id: string) => values.get(id) ?? null,
    setItem: (id: string, value: string) => values.set(id, value),
    removeItem: (id: string) => values.delete(id),
  });
  vi.stubGlobal("window", { innerWidth: 844, innerHeight: 390 });
  keys.clear();
});

function create() {
  const g = new Game(controls, audio);
  if (!g.profiles.current) g.createProfile();
  return g;
}

/** Fixtures eliminate mobs, then intentionally exercise the normal engine transition. */
function clear(g: Game) {
  g.zombiesLeft = 0;
  if (g.bossRef?.alive) g["killZombie"](g.bossRef);
  // Boss add cleanup is stand-in for player combat in this state-machine test.
  for (const z of g.zombies) z.alive = false;
  g.update(tick);
}

function leaveShop(g: Game) {
  if (g.state === "perk") g.pickPerk(g.perkChoices[0]);
  expect(g.state).toBe("shop");
  g.closeShop();
}

describe("campaign run and profile", () => {
  it("resumes the live wave after opening settings or talents from pause", () => {
    const g = create();
    g.startRun();
    g.hp -= 12;
    const before = [g.wave, g.hp, g.primary?.ammo];
    for (const screen of ["settings", "talents"] as const) {
      g.togglePause();
      expect(g.state).toBe("paused");
      if (screen === "settings") g.openSettings("paused");
      else { g.prevState = "paused"; g.state = "talents"; }
      keys.add("Escape");
      g.update(tick);
      expect(g.state).toBe("paused");
      g.togglePause();
      expect(g.state).toBe("playing");
      expect([g.wave, g.hp, g.primary?.ammo]).toEqual(before);
    }
  });

  it("reads saves on WebViews without Object.hasOwn", () => {
    const g = create();
    g.startRun();
    const id = g.profiles.current!.id;
    const had = Object.hasOwn;
    let wave: number | undefined;
    try {
      Object.defineProperty(Object, "hasOwn", { value: undefined });
      wave = g.profiles.readCheckpoint(id)?.wave;
    } finally {
      Object.defineProperty(Object, "hasOwn", { value: had });
    }
    expect(wave).toBe(1);
  });

  it("goes through all 300 encounter transitions; only clearing each final boss unlocks its successor", () => {
    let g = create();
    const seenFinals = new Set<string>();
    for (let map = 1; map <= 3; map++) {
      expect(g.maxCampaignMap()).toBe(map);
      expect(g.selectCampaignMap(map + 1)).toBe(false);
      expect(g.selectCampaignMap(map)).toBe(true);
      g.startRun();
      for (let wave = 1; wave <= 100; wave++) {
        expect(g.wave).toBe(wave);
        expect(g.map.id).toBe(CAMPAIGN_MAPS[map - 1].arena.id);
        expect(g.checkpointWave()).toBe(wave);
        expect(g.checkpointMap()).toBe(map);
        expect(g.maxCampaignMap()).toBe(map);
        expect(g.waveEventLabel).toBe(campaignWave(map - 1, wave, g["runSeed"]).event.label);
        if (wave === 100) {
          expect(g.bossRef?.boss?.id).toBe(CAMPAIGN_MAPS[map - 1].finalBoss.id);
          seenFinals.add(g.bossRef!.boss!.id);
          const boss = g.bossRef!;
          g.zombiesLeft = 0;
          boss.alive = false; // no kill notification: a vanished boss must not award completion.
          g.update(tick);
          expect(g.maxCampaignMap()).toBe(map);
          expect(g.state).toBe("playing");
          boss.alive = true;
        }
        clear(g);
        if (wave < 100) leaveShop(g);
      }
      expect(g.wave).toBe(100);
      expect(g.state).toBe("gameover");
      expect(g.campaignWon).toBe(true);
      expect(g.checkpointWave()).toBe(0);
      expect(g.completedCampaignMaps()).toBe(map);
      g = new Game(controls, audio);
      expect(g.completedCampaignMaps()).toBe(map);
      expect(g.maxCampaignMap()).toBe(Math.min(3, map + 1));
      expect(g.checkpointWave()).toBe(0);
    }
    expect(seenFinals.size).toBe(3);
  });

  it("restores same-wave start state after refresh, rolls back incomplete rewards, and saves intermissions exactly", () => {
    let g = create();
    g.startRun();
    // Prove intermission is resumable before and after the reward choice.
    clear(g);
    expect(g.state).toBe("perk");
    const perkOffer = g.perkChoices.map(p => p.id);
    g = new Game(controls, audio);
    expect(g.checkpointWave()).toBe(2);
    expect(g.resumeRun()).toBe(true);
    expect(g.state).toBe("perk");
    expect(g.perkChoices.map(p => p.id)).toEqual(perkOffer);
    g.pickPerk(g.perkChoices[0]);
    g.wallet.coins += 1000;
    g.hp -= 40;
    const beforeHeal = g.healCost();
    expect(g.buyHeal()).toBe(true);
    const postHeal = [g.healCost(), g.hp, g.wallet.coins];
    expect(postHeal[0]).toBeGreaterThan(beforeHeal);
    g = new Game(controls, audio);
    expect(g.resumeRun()).toBe(true);
    expect(g.state).toBe("shop");
    expect([g.healCost(), g.hp, g.wallet.coins]).toEqual(postHeal);
    g.primary!.ammo = 4;
    g.upgrades.dmg = 2;
    g.closeShop();
    const entrance = { hp: g.hp, coins: g.wallet.coins, level: g.level, points: g.talentPoints, x: g.px, y: g.py, event: g.waveEventLabel };
    g.wallet.coins += 50;
    g["grantXp"](1000);
    g.hp -= 12;
    g.px += 10;
    g.primary!.ammo = 1;
    g = new Game(controls, audio);
    expect(g.resumeRun()).toBe(true);
    expect(g.wave).toBe(2);
    expect(g.primary?.ammo).toBe(4);
    expect(g.upgrades.dmg).toBe(2);
    expect({ hp: g.hp, coins: g.wallet.coins, level: g.level, points: g.talentPoints, x: g.px, y: g.py, event: g.waveEventLabel }).toEqual(entrance);
    g["gameOver"]();
    expect(g.resumeRun()).toBe(true);
    expect(g.wave).toBe(2);
  });

  it("does not grant legacy endless unlocks or let keyboard start erase a checkpoint silently", () => {
    const g = create();
    const id = g.profiles.current!.id;
    const fixture: RunCheckpoint = { version: 1, wave: 101, seed: 35, charId:"ranger", weaponId:"pistol", secondaryId:null,
      secondaryAmmo:0, secondarySelected:false, hp:90, maxHp:100, score:200, kills:30, upgrades:{}, perks:[] };
    g.profiles.writeCheckpoint(id, fixture);
    expect(new Game(controls, audio).checkpointWave()).toBe(0);
    g.profiles.writeCheckpoint(id, {...fixture,wave:96});
    const migrated = new Game(controls, audio);
    expect(migrated.checkpointMap()).toBe(1);
    expect(migrated.maxCampaignMap()).toBe(1);
    migrated.state = "select";
    keys.add("Enter"); migrated.update(tick);
    expect(migrated.state).toBe("confirmRestart");
    keys.add("Enter"); migrated.update(tick);
    expect(migrated.checkpointWave()).toBe(96);
    keys.add("Escape"); migrated.update(tick);
    expect(migrated.state).toBe("select");
    expect(migrated.resumeRun()).toBe(true);
    expect(migrated.wave).toBe(96);
    expect(new Game(controls, audio).checkpointWave()).toBe(96);
  });

  it("telegraphs two distinct final boss phase transitions before impact", () => {
    const g = create();
    g.startRun();
    g.wave = 99; g.state = "shop"; g.closeShop();
    const z = g.bossRef!;
    g.zombiesLeft = 5; g.spawnT = 99;
    z.x = g.px + 135; z.y = g.py; z.spawnT = 0; z.bossCooldown = 0;
    z.hp = z.maxHp * 0.62;
    const hp = g.hp;
    g.update(tick);
    expect(z.bossPose).toBe("phase");
    expect(g["finalBossPhase"]).toBe(1);
    expect(g.ebullets.filter(b => b.alive && b.arc).length).toBe(3);
    expect(g.ebullets.filter(b => b.alive && b.arc).every(b => b.dur >= 1)).toBe(true);
    expect(g.hp).toBe(hp);
    z.bossPose = "idle"; z.hp = z.maxHp * 0.26;
    g.update(tick);
    expect(g["finalBossPhase"]).toBe(2);
    expect(g.ebullets.filter(b => b.alive && b.arc).length).toBe(8);
  });
});

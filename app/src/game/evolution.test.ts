import { beforeEach, describe, expect, it, vi } from "vitest";
import { Game } from "./game";
import { WEAPONS, ZOMBIES } from "./data";
import { TACTICAL_PACTS } from "./pacts";
import { bossPath } from "./escalation";
import type { AudioSystem } from "./audio";
import type { Input2D } from "./input2d";

function makeEnv() {
  const keys = new Set<string>();
  const input = {
    moveX: 0,
    moveY: 0,
    aim: { active: false, x: 0, y: 0, ox: 0, oy: 0 },
    mouseX: null as number | null,
    mouseY: null as number | null,
    mouseDown: false,
    captureText: false,
    textEvents: [],
    isTouchDevice: false,
    consume: (k: string) => keys.delete(k),
    endStep: () => keys.clear(),
  } as unknown as Input2D;
  const audio = { sfx: () => {}, startMusic: () => {}, toggleMute: () => {} } as unknown as AudioSystem;
  return { input, audio, keys };
}

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
    removeItem: (k: string) => values.delete(k),
  });
  vi.stubGlobal("window", { innerWidth: 1280, innerHeight: 720 });
});

describe("BlockZ Campaign Evolution systems", () => {
  it("persists deterministic shop, pact offers, and wave RNG across checkpoint reload", () => {
    const env1 = makeEnv();
    const g1 = new Game(env1.input, env1.audio);
    g1.newName = "tester";
    g1.createProfile();
    g1.startRun();
    // Advance to Wave 1 intermission deterministically (no pacts on Wave 1 yet)
    g1.zombiesLeft = 0;
    for (const z of g1.zombies) z.alive = false;
    g1.update(0.05);
    expect(g1.state).toBe("perk");
    const perkIds = g1.perkChoices.map(p => p.id);
    g1.pickPerk(g1.perkChoices[0]);
    expect(g1.state).toBe("shop");
    const offerIdsW1 = g1.shopOffers.map(u => u.id);
    expect(perkIds.length).toBe(3);
    expect(offerIdsW1.length).toBeGreaterThanOrEqual(3);
    expect(g1.pactOffers.length).toBe(0);

    // Advance to Wave 2 intermission where tactical pacts become available
    g1.closeShop();
    expect(g1.wave).toBe(2);
    g1.zombiesLeft = 0;
    for (const z of g1.zombies) z.alive = false;
    g1.update(0.05);
    if (g1.state === "perk") g1.pickPerk(g1.perkChoices[0]);
    expect(g1.state).toBe("shop");
    const offerIds = g1.shopOffers.map(u => u.id);
    const pactIds = g1.pactOffers.map(p => p.id);
    expect(offerIds.length).toBeGreaterThanOrEqual(3);
    expect(pactIds.length).toBe(2);

    // Simulate closing and reloading into a fresh Game instance
    const env2 = makeEnv();
    const g2 = new Game(env2.input, env2.audio);
    expect(g2.resumeRun()).toBe(true);
    expect(g2.state).toBe("shop");
    expect(g2.shopOffers.map(u => u.id)).toEqual(offerIds);
    expect(g2.pactOffers.map(p => p.id)).toEqual(pactIds);

    // Accept a pact and verify checkpoint stores it across reload
    const chosenPact = g2.pactOffers[0];
    expect(g2.acceptPact(chosenPact)).toBe(true);
    expect(g2.activePacts.has(chosenPact.id)).toBe(true);

    const env3 = makeEnv();
    const g3 = new Game(env3.input, env3.audio);
    expect(g3.resumeRun()).toBe(true);
    expect(g3.activePacts.has(chosenPact.id)).toBe(true);
    expect(g3.pactTaken).toBe(true);
  });

  it("scales wavePressure upward with buildPower and applies low-HP relief", () => {
    const env = makeEnv();
    const g = new Game(env.input, env.audio);
    g.newName = "scaler";
    g.createProfile();
    g.startRun();
    g.wave = 24;
    g.state = "shop";
    g.closeShop();
    const basePressure = { ...g["pressure"] };
    const basePower = g["computeBuildPower"]();

    // Strong upgraded loadout with plasma, mods, perks, and pact
    g.primary = { def: WEAPONS.find(w => w.id === "plasma")!, ammo: 8, fireT: 0, reloadT: 0, temp: false };
    g.upgrades = { dmg: 5, rate: 4, multi: 1, pierce: 2, chain_mark: 2, chain_arc: 2 };
    g.perks = new Set(["doubler", "hunter", "tough"]);
    g.activePacts.add(TACTICAL_PACTS[0].id);
    g.wave = 24;
    g.state = "shop";
    g.closeShop();
    const strongPower = g["computeBuildPower"]();
    const strongPressure = g["pressure"];

    expect(strongPower).toBeGreaterThan(basePower + 0.5);
    expect(strongPressure.intensity).toBeGreaterThan(basePressure.intensity);
    expect(strongPressure.reserves).toBeGreaterThan(basePressure.reserves);

    // Low-HP relief reduces buildPower slightly
    g.hp = Math.round(g.maxHp * 0.25);
    expect(g["computeBuildPower"]()).toBeLessThan(strongPower);
  });

  it("screecher completes war-cry if uninterrupted, and interrupts under heavy hit", () => {
    const env = makeEnv();
    const g = new Game(env.input, env.audio);
    g.newName = "screecher-test";
    g.createProfile();
    g.startRun();
    g.obstacles = [];

    const sc = g.zombies[0];
    sc.alive = true;
    sc.kind = "screecher";
    sc.def = ZOMBIES.screecher;
    sc.boss = null;
    sc.x = g.px + 290;
    sc.y = g.py;
    sc.hp = sc.maxHp = 120;
    sc.speed = 60;
    sc.spawnT = 0;
    sc.shootCd = 0.05;
    sc.mode = 0;
    sc.bs = 0;
    sc.chillT = 0;

    // Tick into channeling mode and allow uninterrupted completion
    for (let i = 0; i < 140; i++) g.update(1 / 60);
    expect(g.nextWaveScreechBuff).toBeGreaterThanOrEqual(1);

    // Now test interruption via heavy burst hit (>= 25% maxHp)
    sc.mode = 2;
    sc.bs = 1.4;
    sc.chillT = 0;
    g["damageZombie"](sc, sc.maxHp * 0.35, 0, 0, 0);
    expect(sc.mode).toBe(0);
    expect(sc.bs).toBe(0);

    // Closing shop into next wave consumes nextWaveScreechBuff
    const prevStacks = g.nextWaveScreechBuff;
    g.state = "shop";
    g.closeShop();
    expect(prevStacks).toBeGreaterThanOrEqual(1);
    expect(g.nextWaveScreechBuff).toBe(0);
  });

  it("initializes Foundry blast gates/vents and Lab quarantine fields, and routes bossPath around closed gates", () => {
    const env = makeEnv();
    const g = new Game(env.input, env.audio);
    g.newName = "sector-test";
    g.createProfile();
    g["clearedCampaignMaps"] = 2;

    // Map 2 = Foundry
    expect(g.selectCampaignMap(2)).toBe(true);
    g.startRun();
    expect(g.map.id).toBe("foundry");
    expect(g.foundryGates.length).toBe(2);
    expect(g.foundryVents.length).toBe(2);
    expect(g.labQuarantines.length).toBe(0);

    // Force first gate closed and verify activeObstacles + bossPath route around it
    const gate = g.foundryGates[0];
    gate.state = "closed";
    const obs = g["activeObstacles"]();
    expect(obs.some(o => o.x === gate.x && o.y === gate.y && o.w === gate.w)).toBe(true);
    const route = bossPath(
      { x: gate.x + gate.w / 2, y: gate.y - 120 },
      { x: gate.x + gate.w / 2, y: gate.y + gate.h + 120 },
      obs,
      44,
      g.arenaSize().w,
      g.arenaSize().h,
    );
    expect(route.length).toBeGreaterThanOrEqual(2);

    // Map 3 = Lab
    expect(g.selectCampaignMap(3)).toBe(true);
    g.startRun();
    expect(g.map.id).toBe("lab");
    expect(g.labQuarantines.length).toBe(2);
    expect(g.foundryGates.length).toBe(0);
  });

  it("applies Wave 100 boss mechanics: city frontal shield, foundry slag zones, and lab containment stabilizers", () => {
    const env = makeEnv();
    const g = new Game(env.input, env.audio);
    g.newName = "boss100";
    g.createProfile();
    g["clearedCampaignMaps"] = 2;

    // City Final Boss directional frontal shield during active posture
    expect(g.selectCampaignMap(1)).toBe(true);
    g.startRun();
    g.wave = 99;
    g.state = "shop";
    g.closeShop();
    const cityBoss = g.bossRef!;
    expect(cityBoss.boss?.id).toBe("city_final");
    cityBoss.angle = 0; // facing +X
    cityBoss.bossPose = "coil";
    cityBoss.shieldUp = false;
    const hpBeforeFront = cityBoss.hp;
    // Bullet moving along -X hits boss's +X front face (frontal)
    g["damageZombie"](cityBoss, 100, 0, 0, Math.PI);
    const frontLoss = hpBeforeFront - cityBoss.hp;
    const hpBeforeFlank = cityBoss.hp;
    // Bullet moving along +X hits boss's back (flank)
    g["damageZombie"](cityBoss, 100, 0, 0, 0);
    const flankLoss = hpBeforeFlank - cityBoss.hp;
    expect(flankLoss).toBeGreaterThan(frontLoss * 2);

    // Foundry Final Boss perpendicular slag zones on beam attack
    expect(g.selectCampaignMap(2)).toBe(true);
    g.startRun();
    g.wave = 99;
    g.state = "shop";
    g.closeShop();
    const foundryBoss = g.bossRef!;
    expect(foundryBoss.boss?.id).toBe("foundry_final");
    for (const z of g.zones) z.alive = false;
    foundryBoss.angle = 0;
    foundryBoss.bossTargetDist = 240;
    g["releaseBossStrike"](foundryBoss);
    expect(g.zones.filter(z => z.alive && !z.friendly).length).toBeGreaterThanOrEqual(2);

    // Lab Final Boss containment spawns screecher anchor + glacier
    expect(g.selectCampaignMap(3)).toBe(true);
    g.startRun();
    g.wave = 99;
    g.state = "shop";
    g.closeShop();
    const labBoss = g.bossRef!;
    expect(labBoss.boss?.id).toBe("lab_final");
    labBoss.nextPattern = 1;
    g["releaseBossStrike"](labBoss);
    expect(g.zombies.some(z => z.alive && z.kind === "screecher" && z.anchorOwner === labBoss)).toBe(true);
    expect(g.zombies.some(z => z.alive && z.kind === "glacier")).toBe(true);
  });

  it("supports ricochet_saw wall bounces and grav_orb zombie vortex pull", () => {
    const env = makeEnv();
    const g = new Game(env.input, env.audio);
    g.newName = "arsenal-new";
    g.createProfile();
    g.startRun();

    // Test ricochet_saw bouncing off obstacle instead of expiring
    g.primary = { def: WEAPONS.find(w => w.id === "ricochet_saw")!, ammo: 9, fireT: 0, reloadT: 0, temp: false };
    g.obstacles = [{ x: g.px + 60, y: g.py - 120, w: 60, h: 240 }];
    g.aim = 0;
    g["fire"](g.primary);
    const saw = g.bullets.find(b => b.alive)!;
    expect(saw.ricochet).toBe(3);
    for (let i = 0; i < 20; i++) g["updateBullets"](1 / 60);
    expect(saw.alive).toBe(true);
    expect(saw.ricochet).toBeLessThan(3);
    expect(saw.vx).toBeLessThan(0);

    // Test grav_orb pulling nearby non-boss zombies inward
    g.obstacles = [];
    for (const b of g.bullets) b.alive = false;
    g.primary = { def: WEAPONS.find(w => w.id === "grav_orb")!, ammo: 6, fireT: 0, reloadT: 0, temp: false };
    const z = g.zombies[0];
    z.alive = true;
    z.kind = "walker";
    z.def = ZOMBIES.walker;
    z.boss = null;
    z.spawnT = 0;
    z.x = g.px + 120;
    z.y = g.py + 55;
    const initialDist = Math.hypot(z.x - (g.px + 90), z.y - (g.py - 14));
    g.aim = 0;
    g["fire"](g.primary);
    const orb = g.bullets.find(b => b.alive)!;
    expect(orb.vortex).toBe(true);
    for (let i = 0; i < 12; i++) g["updateBullets"](1 / 60);
    const afterDist = Math.hypot(z.x - orb.x, z.y - 12 - orb.y);
    expect(afterDist).toBeLessThan(initialDist);
  });
});

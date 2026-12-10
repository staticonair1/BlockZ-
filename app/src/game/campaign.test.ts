import { describe, expect, it } from "vitest";
import { campaignWave, CAMPAIGN_WAVES, CAMPAIGN_MAPS, CAMPAIGN_INFECTED, campaignRole } from "./campaign";
import { ZOMBIES } from "./data";

describe("Blackout campaign content across 300 waves", () => {
  it("defines three distinct arenas and bespoke finales; every fifth wave otherwise has a readable mini-boss", () => {
    expect(CAMPAIGN_WAVES).toBe(100);
    expect(new Set(CAMPAIGN_MAPS.map(s => s.id)).size).toBe(3);
    const finals = CAMPAIGN_MAPS.map((s, i) => {
      for (let wave = 1; wave <= 99; wave++) {
        const plan = campaignWave(i, wave, 1024);
        expect(plan.map).toBe(s.arena);
        expect(Boolean(plan.boss)).toBe(wave % 5 === 0);
        expect(plan.boss?.id.endsWith("_final") ?? false).toBe(false);
      }
      expect(campaignWave(i, 99, 123).event.label).toBe("محاصرهٔ دروازه");
      const plan = campaignWave(i, 100, 1024);
      expect(plan.boss).toBe(s.finalBoss);
      return s.finalBoss;
    });
    expect(new Set(finals.map(b => b.attack)).size).toBe(3);
    expect(finals.map(b => b.hp)).toEqual([...finals].map(b => b.hp).sort((a,b) => a-b));
  });

  it("keeps normal waves seeded and rich in bounded pacing, event and composition variety", () => {
    for (let map = 0; map < CAMPAIGN_MAPS.length; map++) {
      const rows = Array.from({length: 100}, (_, i) => campaignWave(map, i + 1, 761));
      expect(rows).toEqual(Array.from({length: 100}, (_, i) => campaignWave(map, i + 1, 761)));
      expect(rows.some((p,i) => campaignWave(map, i + 1, 93).event.label !== p.event.label)).toBe(true);
      expect(new Set(rows.map(p => p.event.label)).size).toBeGreaterThanOrEqual(8);
      for (const row of rows) {
        expect(row.event.density).toBeGreaterThanOrEqual(0.9);
        expect(row.event.tempo).toBeGreaterThanOrEqual(0.83);
        expect(row.composition.every(x => x.weight > 0 && x.kind !== "boss")).toBe(true);
      }
      expect(rows[98].threatWave).toBeGreaterThan(rows[0].threatWave);
    }
    expect(campaignWave(2, 1, 761).threatWave).toBeGreaterThan(campaignWave(0, 1, 761).threatWave);
  });

  it("introduces six campaign mutants progressively, including a new one in the last fifth", () => {
    expect(CAMPAIGN_INFECTED).toHaveLength(6);
    for (const kind of CAMPAIGN_INFECTED) {
      for (let map = 0; map < CAMPAIGN_MAPS.length; map++) {
        const first = Math.max(12, ZOMBIES[kind].minWave - map * 9);
        expect(campaignWave(map, first - 1, 12).composition.some(p => p.kind === kind)).toBe(false);
        expect(campaignWave(map, first, 12).composition.some(p => p.kind === kind && p.weight > 0)).toBe(true);
        expect(campaignRole(kind)).not.toBe(kind);
      }
    }
    expect(ZOMBIES.hunter.minWave).toBeGreaterThan(80);
  });
});

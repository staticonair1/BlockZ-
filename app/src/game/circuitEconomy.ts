/** Economy helpers are pure: identical snapshots never redraw pickup amounts. */
export function compactCoinStacks(total: number, pickupCap: number): number[] {
  const valid = Number.isFinite(total) ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(total))) : 0;
  if (!valid) return [];
  const count = Math.min(valid, Math.max(1, Math.min(24, Math.floor(pickupCap) || 1)));
  const base = Math.floor(valid / count), remainder = valid % count;
  return Array.from({length:count}, (_, i) => base + (i < remainder ? 1 : 0));
}

/** Soft cap only the economy synergy, not difficulty or contract rewards.
 * Going over the knee still pays, but adding a doubler is not a permanent economy reset. */
export function campaignCoinSynergy(raw: number): number {
  const v = Number.isFinite(raw) ? Math.max(0, raw) : 1;
  const knee = 1.65;
  return v <= knee ? v : knee + Math.min(0.55, (v - knee) * 0.26);
}

/** Keeps a small set of rolls from trivially clearing another mass-reward loop. */
export function purgeDropChance(campaign: boolean, wave: number, spent: boolean): number {
  if (!campaign) return 0.12;
  if (wave < 8 || spent) return 0;
  return 0.045;
}

/** Dedicated sustain resource ought to compete with offense, without nerfing early recovery. */
export function medkitDropChance(campaign: boolean, wave: number, maxLuck: number, scavenger: boolean): number {
  const luck = Number.isFinite(maxLuck) ? Math.max(0, maxLuck) : 1;
  const original = 0.022 * luck * (scavenger ? 2 : 1);
  if (!campaign || wave < 18) return original;
  return Math.min(0.07, original * (scavenger ? 0.73 : 0.88));
}

/** Saturating armament estimate: observing one gun should not overwhelm earned progression.
 * Secondary contributes only if it outperforms the primary; having both doesn't double DPS. */
export function arsenalPressure(primary: number, secondary: number, speed: number, extra: number): number {
  const sane = (x: number) => Number.isFinite(x) ? Math.max(0, x) : 0;
  const dps = Math.max(sane(primary), sane(secondary)) * Math.min(2.4, sane(speed));
  const output = Math.log2(Math.max(1, dps / 50));
  return Math.min(0.10, output * 0.022 + Math.min(3, sane(extra)) * 0.007);
}

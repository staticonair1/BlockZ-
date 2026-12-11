import assert from "node:assert/strict";
import { COMBAT_PATHS, combatPath, combatPathById, combatPathCanPick, combatPathModifiers, combatPathOffers, precisionHitMultiplier } from "../src/game/combatBuilds";
const old = new Set(["hunter", "feet"]);
assert.equal(combatPathOffers(false,5,old),undefined);
assert.equal(combatPathOffers(true,4,old),undefined);
assert.equal(combatPathOffers(true,6,old),undefined);
const choices=combatPathOffers(true,5,old)!;
assert.equal(new Set(choices.map(c=>c.id)).size,3);
assert.ok(choices.every(c=>c.desc.length>=25&&c.desc.length<120));
for(const choice of choices){
  assert.deepEqual(combatPathById(choice.id), choice);
  assert.equal(combatPathCanPick(choice.id,choices,old),true);
  assert.equal(combatPathCanPick(choice.id,[choices.find(p=>p.id!==choice.id)!],old),false);
  const resumed=new Set([...old, choice.id]); // same persisted string list as campaign checkpoint perks
  assert.equal(combatPath(resumed),choice.id);
  assert.equal(combatPathOffers(true,20,resumed),undefined);
  assert.ok(COMBAT_PATHS.every(p=>!combatPathCanPick(p.id,choices,resumed)));
}
const mobility=new Set(["circuit-mobility"]), control=new Set(["circuit-control"]), precision=new Set(["circuit-precision"]);
assert.ok(combatPathModifiers(mobility).dashCooldown<1);
assert.ok(combatPathModifiers(mobility).dashDuration>1);
assert.equal(combatPathById("circuit-mobility")?.hpCost,0.12);
assert.ok(combatPathModifiers(control).controlRadius>0);
assert.ok(combatPathModifiers(control).cooldown>1);
assert.ok(combatPathModifiers(precision).spread<1);
assert.ok(combatPathModifiers(precision).fireRate<1);
for(const value of [undefined,0,259.999,Infinity,NaN])assert.equal(precisionHitMultiplier(precision,value),1);
assert.equal(precisionHitMultiplier(precision,260),1.28);
assert.equal(precisionHitMultiplier(control,900),1);
assert.equal(combatPathModifiers(new Set([...precision,...mobility])).fireRate,1);
console.log("PASS exclusive campaign path offers, save identifiers, active strengths/tradeoffs, direct precision threshold");

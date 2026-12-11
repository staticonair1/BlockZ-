import assert from "node:assert/strict";
import { clearBossLane, planBossRoute } from "../src/game/bossRoute";
const start={x:100,y:150}, goal={x:530,y:150};
const obstacles=[
  {x:195,y:55,w:90,h:200},
  {x:315,y:160,w:105,h:95},
];
const route = planBossRoute(start,goal,obstacles,25,640,420);
assert.ok(route.length>1);
assert.deepEqual(route.at(-1),goal);
let previous=start;
for(const p of route){
  assert.ok(clearBossLane(previous,p,obstacles,25),"all waypoints must be joined by an obstacle-free segment");
  previous=p;
}
assert.ok(!clearBossLane(start,goal,obstacles,25));
assert.ok(clearBossLane({x:187,y:135},{x:185,y:135},obstacles,25),"collision margin permits outward progress");
assert.ok(!clearBossLane({x:187,y:135},{x:189,y:135},obstacles,25),"collision margin blocks inward movement");
const enclosed=planBossRoute(start,{x:235,y:155},obstacles,25,640,420);
assert.notDeepEqual(enclosed.at(-1),{x:235,y:155});
console.log("PASS missing direct path, clear detour around multiple obstacles, outward margin recovery, unreachable targets");

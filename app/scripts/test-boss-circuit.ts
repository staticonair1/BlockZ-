import assert from "node:assert/strict";
import { bossCircuitDamage, circuitAttacks, circuitVentBusy, forgetBossCircuit, prepareCircuitWall, tickBossCircuit, wallGeometry } from "../src/game/bossCircuit";
import type { Game } from "../src/game/game";
import type { Zombie } from "../src/game/types";
import { finalBoss } from "../src/game/campaign";

const center = { x: 1200, y: 900 };
const spots = [0, Math.PI].map(a=>({ x:center.x+Math.cos(a+0.36)*345, y:center.y+Math.sin(a+0.36)*345 }));
const create = (kind: "city" | "foundry" | "lab" | "ordinary") => {
  const toast: string[] = [], zones: number[][] = [];
  const g = {
    px: center.x + 150, py: center.y, aw: center.x*2, ah: center.y*2,
    waveRandom:()=>0.5, hitObstacle:()=>false, toast: (s: string)=>toast.push(s), audio: {sfx(){}},
    addZone: (...args: number[])=>zones.push(args),
  } as unknown as Game;
  const z = {
    x:center.x, y:center.y, boss:kind==="ordinary" ? {id:"normal",colors:{glow:"#000"}} : finalBoss(kind), alive:true,
    bphase:1, atk:null, atkStage:0, phaseT:0,
  } as unknown as Zombie;
  const step = (duration: number) => {
    for(let i=0;i<Math.round(duration*60);i++)tickBossCircuit(g,z,1/60);
  };
  const go = (i: number)=>{g.px=spots[i].x;g.py=spots[i].y;step(1.2);};
  return {g,z,step,go,toast,zones};
};
{
  const {g,z,step,go} = create("city");
  step(0.1);
  assert.equal(bossCircuitDamage(g,z,-10,0),0.32);
  assert.equal(bossCircuitDamage(g,z,10,0),1);
  go(0);
  assert.equal(bossCircuitDamage(g,z,-10,0),0.55);
  go(1);
  assert.equal(bossCircuitDamage(g,z,-10,0),1.12);
  forgetBossCircuit(z);
  assert.equal(bossCircuitDamage(g,z,-10,0),1);
  step(0.1);
  assert.ok(bossCircuitDamage(g,z,10,0)<1,"pooled boss must respawn with both relays");
}
{
  const {g,z,step,zones,toast}=create("foundry");
  z.atk="meteor";step(4.6);assert.equal(circuitVentBusy(z),false,"a vent waits for an existing attack to finish");
  z.atk=null;step(0.1);assert.equal(circuitVentBusy(z),true,"vent warning blocks starting a new boss attack");
  assert.match(toast.at(-1)!,/هشدار/);
  assert.equal(zones.length,0,"cannot deal vent damage during the telegraph");
  step(1.54);
  assert.equal(zones.length,1);assert.equal(circuitVentBusy(z),true);
  step(2.4);
  assert.equal(bossCircuitDamage(g,z,0,0),1.55);assert.equal(circuitVentBusy(z),false);
  step(4.2);
  assert.equal(bossCircuitDamage(g,z,0,0),0.86);
  z.bphase=3;step(6.1);
  assert.equal(zones.length,3,"phase 3 gains two separated hazard zones");
}
{
  const a=create("lab");a.z.bphase=3;a.step(0.1);a.go(0);a.go(1);
  const b=create("lab");b.z.bphase=3;b.step(0.1);b.go(1);b.go(0);
  const pool=["vortex","wall","spikes","sweep"] as const;
  assert.deepEqual(circuitAttacks(a.z,[...pool]),["sweep","beam"]);
  assert.deepEqual(circuitAttacks(b.z,[...pool]),["sweep","summon"]);
}
{
  const {g,z,step,zones}=create("ordinary");step(10);
  assert.equal(bossCircuitDamage(g,z,3,1),1);
  assert.deepEqual(circuitAttacks(z,["charge","wall"]),["charge","wall"]);
  assert.equal(zones.length,0);
}
{
  const {g,z,step}=create("city");step(0.1);
  g.campaignPath="shelter";prepareCircuitWall(g,z,0);
  const a=wallGeometry(z)!;assert.equal(a.half,118);assert.equal(a.gap,90);
  g.py+=220;assert.deepEqual(wallGeometry(z),a,"wall gap stays fixed during countdown");
  g.campaignPath="grid";prepareCircuitWall(g,z,0);
  const b=wallGeometry(z)!;assert.equal(b.half,92);assert.equal(b.gap,370);
}
console.log("PASS city directional shield and relays; foundry warnings, vents and vulnerability; lab order; ordinary boss fallback");

import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { circuitAttacks, circuitVentBusy, tickBossCircuit, wallGeometry, prepareCircuitWall } from "../src/game/bossCircuit";
import { periodicBossDamage, periodicBossFamily, tickPeriodicBoss, resetPeriodicBoss } from "../src/game/periodicBoss";
import { updateBoss } from "../src/game/bosses";
import { planBossRoute, clearBossLane } from "../src/game/bossRoute";
const cache=new Map<string,string>();
Object.assign(globalThis,{
 window:{innerWidth:844,innerHeight:390,devicePixelRatio:1},
 document:{createElement:()=>createCanvas(8,8)},
 localStorage:{getItem:(k:string)=>cache.get(k)??null,setItem:(k:string,v:string)=>cache.set(k,v),removeItem:(k:string)=>cache.delete(k)},
});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const newGame=(sector:"city"|"foundry"|"lab",wave:number)=>{
 cache.clear();
 const g=new Game({setMenuMode(){}} as any,new Proxy({}, {get:()=>()=>{}}) as any);
 g.profiles.create("QA");g.loadProfile();
 g.campaign.sectors.city={best:100};g.campaign.sectors.foundry={best:100};
 g.startCampaign(sector,"guard");g.runSeed=55;g.wave=wave-1;g.nextWave();
 const z=g.bossRef!;
 assert.ok(z?.alive);z.spawnT=0;z.phaseT=0;
 // Remove random map interference for mechanical assertions. This is not a playthrough.
 g.obstacles=[];g.zombiesLeft=0;
 z.x=g.aw/2;z.y=g.ah/2;g.px=z.x+180;g.py=z.y;
 const family=(seconds:number)=>{
   let locked=false;for(let i=0;i<Math.round(seconds*60);i++)locked=tickPeriodicBoss(g,z,1/60);
   return locked;
 };
 const finale=(seconds:number)=>{
   for(let i=0;i<Math.round(seconds*60);i++)tickBossCircuit(g,z,1/60);
 };
 return {g,z,family,finale};
};
{
 const {g,z,family}=newGame("city",20);
 assert.equal(periodicBossFamily(g,z),"guardian");assert.equal(family(5.35),true);
 assert.equal(periodicBossDamage(g,z,-10,0),1,"guard is readable before armor activates");
 family(0.98);
 const before=z.hp;g.damageZombie(z,100,-10,0);const front=before-z.hp;
 const beforeSide=z.hp;g.damageZombie(z,100,10,0);const side=beforeSide-z.hp;assert.ok(side>front*2);
 family(1.95);
 const beforePunish=z.hp;g.damageZombie(z,100,-10,0);
 assert.ok(beforePunish-z.hp>side,"guard exposes a guaranteed counterattack");
}
{
 const a=newGame("city",25);assert.equal(periodicBossFamily(a.g,a.z),"commander");
 a.family(5.35);a.g.damageZombie(a.z,a.z.maxHp*0.06,0,0);a.family(1.8);
 assert.equal(a.g.zombies.filter(e=>e.alive).length,1,"damage interrupts reinforcements");
 const b=newGame("city",75);assert.equal(periodicBossFamily(b.g,b.z),"commander");
 b.family(5.35);b.family(1.8);
 assert.equal(b.g.zombies.filter(e=>e.alive&&!e.boss).length,4,"late uninterrupted call produces four allies");
 for(const e of b.g.zombies.filter(e=>e.alive&&!e.boss)){
    assert.ok(e.spawnT>0);assert.ok(Math.hypot(e.x-b.g.px,e.y-b.g.py)>=140);
 }
}
{
 const a=newGame("city",30);assert.equal(periodicBossFamily(a.g,a.z),"hunter");
 const b=newGame("city",80);assert.equal(periodicBossFamily(b.g,b.z),"hunter");
 for(const f of [a,b]){ f.g.pvx=260;f.g.pvy=0;assert.equal(f.family(5.35),true); }
 assert.equal(a.g.teles.filter(e=>e.alive).length,1);
 const marks=b.g.teles.filter(e=>e.alive);
 assert.equal(marks.length,2);
 assert.ok(marks.every(e=>e.dur>1));
 assert.ok(Math.hypot(marks[0].x-marks[1].x,marks[0].y-marks[1].y)>marks[0].r+marks[1].r);
 const mx=marks[0].x;b.g.px+=300;b.family(0.4);assert.equal(marks[0].x,mx,"hunter's announced target is locked");
 const protectedHp=b.g.hp;
 b.g.px=marks[0].x;b.g.py=marks[0].y;
 (b.g as any).updateTelegraphs(marks[0].dur-0.05);
 assert.equal(b.g.hp,protectedHp,"marked hunter impact never damages during warning");
 b.g.px=marks[0].x-460;b.g.py=marks[0].y-250;
 (b.g as any).updateTelegraphs(0.07);
 assert.equal(b.g.hp,protectedHp,"movement out of the marker avoids the impact");
 (b.g as any).updateTelegraphs(0.8);
 resetPeriodicBoss(b.z);assert.equal(b.family(0.2),false,"a reused pooled boss starts with a fresh timer");
}
{
 const {g,z,finale}=newGame("city",100);
 assert.equal(periodicBossFamily(g,z),undefined);finale(0.1);
 const hp=z.hp;g.damageZombie(z,100,-10,0);const frontal=hp-z.hp;
 const damaged=z.hp;g.damageZombie(z,100,10,0);assert.ok(damaged-z.hp>frontal*2);
 prepareCircuitWall(g,z,0);const cue=wallGeometry(z)!;assert.ok(cue.half>0);
 g.py+=150;assert.deepEqual(wallGeometry(z),cue);
}
{
 const {g,z,finale}=newGame("foundry",100);
 finale(4.6);assert.ok(circuitVentBusy(z));assert.equal(g.zones.filter(q=>q.alive).length,0);
 finale(1.6);assert.ok(g.zones.some(q=>q.alive&&q.kind==="fire"));
 const hp=z.hp;g.damageZombie(z,100,0,0);const before=hp-z.hp;
 finale(2.4);assert.equal(circuitVentBusy(z),false);
 const opened=z.hp;g.damageZombie(z,100,0,0);assert.ok(opened-z.hp>before*1.5);
}
{
 const lab=newGame("lab",100);lab.z.bphase=3;lab.finale(0.1);
 const stop=(i:number)=>{const a=Math.PI*i+0.36;lab.g.px=lab.z.x+Math.cos(a)*345;lab.g.py=lab.z.y+Math.sin(a)*345;lab.finale(1.2);};
 stop(0);assert.deepEqual(circuitAttacks(lab.z,["vortex","sweep"]),["sweep","beam"]);
 stop(1);assert.deepEqual(circuitAttacks(lab.z,["wall","spikes","sweep"]),["sweep","beam"]);
}
for(const sector of ["city","foundry","lab"] as const){
 const {g,z}=newGame(sector,100);
 for(const [damage,phase] of [[0.41,2],[0.39,3]]){
   const hp=z.maxHp;g.damageZombie(z,hp*damage,10,0);
   updateBoss(g,z,1/60,180,1,0);assert.equal(z.bphase,phase);
   const transitionHp=z.hp;g.damageZombie(z,100,10,0);
   assert.equal(z.hp,transitionHp,"phase entrance is temporarily invulnerable");
   for(let i=0;i<93;i++)updateBoss(g,z,1/60,180,1,0);
   assert.ok(z.phaseT<=0,"phase-lock reliably ends");
 }
 const rect={x:300,y:150,w:100,h:180}, origin={x:220,y:280},goal={x:520,y:280};
 const points=planBossRoute(origin,goal,[rect],45,900,740);
 assert.ok(points.length>1&&points.every((p,i)=>clearBossLane(points[i-1]??origin,p,[rect],45)));
}
console.log("PASS real engine boss damage hooks, periodic 20/30/75/80 variants, actual minion and fire allocation, three final phase transitions, and obstacle detours (controlled source fixture; no full human battle)");

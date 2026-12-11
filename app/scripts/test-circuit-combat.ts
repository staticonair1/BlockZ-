import assert from "node:assert/strict";
import { sweepCircle, sweepWall } from "../src/game/sweep";
import { createCanvas } from "@napi-rs/canvas";
const cache=new Map<string,string>();
Object.assign(globalThis,{window:{innerWidth:844,innerHeight:390,devicePixelRatio:1},document:{createElement:()=>createCanvas(8,8)},localStorage:{getItem:(k:string)=>cache.get(k)??null,setItem:(k:string,v:string)=>cache.set(k,v),removeItem:(k:string)=>cache.delete(k)}});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const {spawnMinion}=await import("../src/game/enemies");
assert.equal(sweepCircle(0,0,50,0,10,0,14),0);
assert.ok(sweepCircle(0,0,50,0,24,0,8)<sweepWall(0,0,50,0,[{x:20,y:-5,w:1,h:10}]).t);
assert.equal(sweepWall(0,0,50,0,[{x:20,y:-5,w:1,h:10}]).t,0.4);
function run(q:"low"|"high",wall:boolean){
 cache.clear();
 const g=new Game({setMenuMode(){}} as any,new Proxy({}, {get:()=>()=>{}}) as any);
 g.profiles.create("QA");g.loadProfile();g.startCampaign("city","guard");g.runSeed=1234;g.wave=6;g.nextWave();
 g.quality=q;g.aim=0;g.upgrades.crit=4;
 const z=spawnMinion(g,"tank",g.px+(wall?65:10),g.py,1)!;
 z.spawnT=0;
 const hp=z.hp;
 g.obstacles=wall?[{x:g.px+26,y:g.py-45,w:2,h:70}] as any:[];
 g.buildGrid();
 const ctl=g as any;
 for(let i=0;i<5;i++){ctl.shoot(g.primary);ctl.updateBullets(.045);for(const b of g.bullets)b.alive=false}
 return {damage:hp-z.hp,ammo:g.primary.ammo};
}
assert.ok(run("high",false).damage>0);
assert.equal(run("high",true).damage,0);
assert.deepEqual(run("low",false),run("high",false));
console.log("PASS point-blank fire, thin wall blocking, and identical crit/damage with reduced FX");

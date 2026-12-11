import assert from "node:assert/strict";
import {arsenalPressure,campaignCoinSynergy,compactCoinStacks,medkitDropChance,purgeDropChance} from "../src/game/circuitEconomy";
for(const cap of [1,3,6,14,24,200])for(let n=0;n<2000;n++){
  const result=compactCoinStacks(n,cap);
  assert.equal(result.reduce((a,b)=>a+b,0),n);
  assert.ok(result.length<=Math.min(24,cap));
  assert.ok(result.every(v=>Number.isSafeInteger(v)&&v>0));
}
assert.deepEqual(compactCoinStacks(15,6),[3,3,3,2,2,2]);
assert.deepEqual(compactCoinStacks(Infinity,6),[]);
assert.equal(campaignCoinSynergy(1.25),1.25);
assert.equal(campaignCoinSynergy(1.6),1.6);
assert.ok(campaignCoinSynergy(2)>campaignCoinSynergy(1.6));
assert.ok(campaignCoinSynergy(5.2)<=2.2);
assert.equal(purgeDropChance(false,1,true),0.12);
assert.equal(purgeDropChance(true,7,false),0);
assert.equal(purgeDropChance(true,8,true),0);
assert.ok(purgeDropChance(true,100,false)>0&&purgeDropChance(true,100,false)<purgeDropChance(false,100,false));
assert.equal(medkitDropChance(true,17,1,true),medkitDropChance(false,17,1,true));
assert.ok(medkitDropChance(true,25,100,true)<0.075);
assert.ok(medkitDropChance(true,25,1,true)>medkitDropChance(true,25,1,false));
assert.equal(arsenalPressure(40,0,1,0),0);
assert.equal(arsenalPressure(70,50,1,0),arsenalPressure(70,0,1,0));
assert.ok(arsenalPressure(100,0,1,1)>arsenalPressure(70,0,1,0));
assert.ok(arsenalPressure(10000,5000,10,50)<=0.1);
console.log("PASS exact coin stacks, economy soft cap, sustain and purge constraints, bounded arsenal pressure");

const {createCanvas}=await import("@napi-rs/canvas");
const storage = new Map<string,string>();
Object.assign(globalThis,{
  window:{innerWidth:844,innerHeight:390,devicePixelRatio:1},
  document:{createElement:()=>createCanvas(10,10)},
  localStorage:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v),removeItem:(k:string)=>storage.delete(k)},
});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const {updateSpawning}=await import("../src/game/enemies");
let reachedCap=false;
for (const seed of [11,33,57,77,121]){
  storage.clear();
  const g=new Game({setMenuMode(){}} as any,new Proxy({}, {get:()=>()=>{}}) as any);
  g.profiles.create("QA");g.loadProfile();g.startCampaign("city","guard");g.runSeed=seed;g.wave=39;g.nextWave();
  g.theme="tech";g.waveKind="horde";g.zombiesLeft=280;
  for(let i=0;i<60;i++){
    updateSpawning(g,5);
    for(const kind of ["sniper","summoner","medic","screamer"]){
      const count=g.zombies.filter(z=>z.alive&&z.kind===kind).length;
      assert.ok(count<=3,`seed ${seed}, ${kind} count ${count} bypasses cap`);
      if(count===3)reachedCap=true;
    }
  }
}
assert.ok(reachedCap,"fixture did not actually reach a capped enemy type");
console.log("PASS swarm spawning caps each member of preselected specialist herds");

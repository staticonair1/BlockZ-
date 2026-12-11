import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
const kv = new Map<string,string>();
const win = {innerWidth:844, innerHeight:390, devicePixelRatio:1};
Object.assign(globalThis, {
  window:win, document:{createElement:()=>createCanvas(10,10)},
  localStorage:{getItem:(k:string)=>kv.get(k)??null,setItem:(k:string,v:string)=>kv.set(k,v),removeItem:(k:string)=>kv.delete(k)},
});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const {render}=await import("../src/game/render");
const {WEAPONS}=await import("../src/game/data");
const {shotFeedback,bossEntranceSound,isLowHealth,reducedMotion}=await import("../src/game/feedback");
assert.equal(isLowHealth(26,100),false);
assert.equal(isLowHealth(25,100),true);
assert.equal(isLowHealth(25,0),false);
assert.equal(reducedMotion(false,0),true);
assert.equal(reducedMotion(true,1),true);
assert.equal(reducedMotion(false,0.5),false);
assert.equal(shotFeedback("shotgun").signature,"fan");
assert.equal(shotFeedback("rail").signature,"line");
assert.equal(shotFeedback("void").sound,"shoot_void");
assert.equal(new Set(["circuit-ghost","circuit-furnace","circuit-core"].map(bossEntranceSound)).size,3);
const g=new Game({setMenuMode(){},isTouchDevice:true,stick:{active:false},aim:{active:false}} as any,
  new Proxy({}, {get:()=>()=>{}}) as any);
g.profiles.create("QA FX");g.loadProfile();g.startCampaign("city","guard");g.wave=99;g.nextWave();
assert.equal(g.bossRef?.boss?.id,"circuit-ghost");
g.hp=g.maxHp*0.2;g.muzzleT=0.07;g.shakeT=0.2;g.shakeMag=10;g.nukeFlash=1;
const state=()=>[g.hp,g.maxHp,g.wave,g.score,g.runSeed,g.bossRef?.hp,g.bossIntroT,g.shakeT,g.nukeFlash];
for(const [w,h] of [[640,360],[844,390],[1024,432]]){
  win.innerWidth=w;win.innerHeight=h;
  const cv=createCanvas(w,h), ctx=cv.getContext("2d");
  for(const quality of ["low","high"] as const){
    g.quality=quality;g.settings.shake=quality==="low"?0:1;
    g.primary=g.makeSlot(WEAPONS.find(x=>x.model==="shotgun")!,false);
    const original=Math.random;const prior=state();
    Math.random=()=>{throw new Error("Render consumed simulation random stream");};
    try {
      render(ctx as any,g,0);
      if(g.bossRef){g.bossIntroT=0;g.bossRef.phaseT=1;g.bossRef.bphase=2;}
      render(ctx as any,g,0);
      if(g.bossRef){g.bossIntroT=3;g.bossRef.phaseT=0;g.bossRef.bphase=1;}
    } finally {Math.random=original;}
    assert.deepEqual(state(),prior);
    assert.ok(cv.toBuffer("image/png").length>1024);
  }
  console.log(`PASS ${w}×${h}: active low-HP, muzzle, nuke and boss entry/phase render with reduced/full FX, no global RNG consumption`);
}

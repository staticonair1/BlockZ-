import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
const db=new Map<string,string>();
Object.assign(globalThis,{window:{innerWidth:844,innerHeight:390,devicePixelRatio:1},document:{createElement:()=>createCanvas(8,8)},localStorage:{getItem:(k:string)=>db.get(k)??null,setItem:(k:string,v:string)=>db.set(k,v),removeItem:(k:string)=>db.delete(k)}});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const {WEAPONS}=await import("../src/game/data");
const {render}=await import("../src/game/render");
function replay(quality:"low"|"high",seed:number,w:number){
 db.clear();
 const i={actions:new Set<string>(),moveX:0,moveY:0,mouseX:null,mouseY:null,mouseDown:true,
  aim:{active:true,x:0,y:0,ox:0,oy:0},stick:{active:false}, isTouchDevice:true,setMenuMode(){},
  textEvents:[],endStep(){this.actions.clear()},consume(c:string){const yes=this.actions.has(c);this.actions.delete(c);return yes;}};
 const g=new Game(i as any,new Proxy({}, {get:()=>()=>{}}) as any);
 g.profiles.create("QA");g.loadProfile();g.startCampaign("city","guard");g.runSeed=seed;g.wave=w-1;
 g.quality=quality; g.settings.shake=quality==="low"?0:1; g.settings.autoAim=false;
 g.upgrades={dmg:3,crit:4,hp:3};
 g.primary=g.makeSlot(WEAPONS.find(x=>x.id==="rifle")??WEAPONS[0],false);
 g.setupMap(1,true);g.nextWave();
 const canvas=createCanvas(844,390), ctx=canvas.getContext("2d") as any;
 const digest=[];
 for(let f=0;f<1200&&g.state==="playing";f++){
  const a=f*.013;i.moveX=Math.cos(a);i.moveY=Math.sin(a);
  i.aim.x=60*Math.cos(a+.8);i.aim.y=60*Math.sin(a+.8);
  if(f%245===0)i.actions.add("ShiftLeft");
  if(f%347===0)i.actions.add("KeyE");
  g.update(1/60);
  if(f%35===0)render(ctx,g,1/60);
  if(f%30===0)digest.push([g.hp,g.px,g.py,g.kills,g.zombiesLeft,g.score,g.wallet.coins,g.primary.ammo,
   g.zombies.filter(z=>z.alive).map(z=>[z.kind,z.x,z.y,z.hp,z.atk]),
   g.bullets.filter(b=>b.alive).map(b=>[b.x,b.y,b.dmg,b.crit])]);
 }
 return {digest,state:g.state,wave:g.wave};
}
const hash=(x:unknown)=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
for(const [seed,wave] of [[11,21],[77,42],[121,99]])assert.equal(hash(replay("low",seed,wave)),hash(replay("high",seed,wave)),`wave ${wave}`);
console.log("PASS identical input/seed replays across full/reduced FX at waves 21, 42, 99");

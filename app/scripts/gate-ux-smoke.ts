import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
const win={innerWidth:640,innerHeight:360,devicePixelRatio:1};
const kv=new Map<string,string>();
Object.assign(globalThis,{window:win, document:{createElement:()=>createCanvas(10,10)},
localStorage:{getItem:(k:string)=>kv.get(k)??null,setItem:(k:string,v:string)=>kv.set(k,v),removeItem:(k:string)=>kv.delete(k)}});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const {render}=await import("../src/game/render");
for(const [w,h] of [[640,360],[844,390],[1024,432]]){
 win.innerWidth=w;win.innerHeight=h;
 const g=new Game({setMenuMode(){},isTouchDevice:true,stick:{active:false},aim:{active:false}} as any,new Proxy({}, {get:()=>()=>{}}) as any);
 g.profiles.create("QA");g.loadProfile();g.bestWave=21;g.difficultyId="nightmare";g.startCampaign("city","guard");g.quitToMenu();
 g.safeInsets={l:34,r:30,t:11,b:20};
 const c=createCanvas(w,h).getContext("2d");const capture:string[]=[];
 const f=c.fillText.bind(c); c.fillText=(...args:Parameters<typeof f>)=>{capture.push(args[0]);f(...args);};
 const paint=()=>{capture.length=0;render(c as any,g,0);};
 paint();
 assert.ok(capture.some(t=>t.includes("شهر خاموش")&&t.includes("موج 1")&&t.includes("کابوس")),JSON.stringify(capture));
 const resume=g.buttons[1];assert.ok(resume.h>=44&&resume.y>=g.safeInsets.t&&resume.y+resume.h<=h-g.safeInsets.b);
 g.handleTap(resume.x+resume.w/2,resume.y+resume.h/2);assert.equal(g.state,"playing");assert.equal(g.diff.id,"nightmare");
 for(const [cause,hint] of [["منطقهٔ خطر","مرز خط‌چین"],["شبح شبکه","رله‌ها"]]){
   g.go("gameover");g.deathCause=cause;g.runCoins=123;
   paint();
   assert.ok(capture.some(t=>t.includes("عامل شکست")&&t.includes(cause)),JSON.stringify(capture));
   assert.ok(capture.some(t=>t.includes(hint)),JSON.stringify(capture));
   assert.ok(capture.some(t=>t==="۱۲۳"));
   const action=g.buttons.slice(-2);
   for(const b of action)assert.ok(!b.clip&&b.h>=44&&b.y+b.h<=h-g.safeInsets.b&&b.x>=g.safeInsets.l&&b.x+b.w<=w-g.safeInsets.r,JSON.stringify(b));
   g.scrollY=g.scrollMax; paint();
   assert.deepEqual(g.buttons.slice(-2).map(b=>[b.x,b.y]),action.map(b=>[b.x,b.y]));
 }
 console.log(`PASS ${w}×${h}: safe-inset Continue tap with saved difficulty; adaptive result, cause/hint/rewards, non-scrolling 44px footer`);
}

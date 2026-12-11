import { performance } from "node:perf_hooks";
import { createCanvas } from "@napi-rs/canvas";
const database = new Map<string,string>();
Object.assign(globalThis,{window:{innerWidth:844,innerHeight:390,devicePixelRatio:1},document:{createElement:()=>createCanvas(8,8)},localStorage:{getItem:(k:string)=>database.get(k)??null,setItem:(k:string,v:string)=>database.set(k,v),removeItem:(k:string)=>database.delete(k)}});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const {spawnMinion}=await import("../src/game/enemies");
const {render}=await import("../src/game/render");
for(const quality of ["low","high"] as const){
 const g=new Game({setMenuMode(){},endStep(){},consume(){return false},moveX:0,moveY:0,mouseX:null,mouseY:null,mouseDown:false,aim:{active:false},stick:{active:false},isTouchDevice:true} as any,new Proxy({}, {get:()=>()=>{}}) as any);
 g.profiles.create(quality);g.loadProfile();g.startCampaign("city","guard");g.runSeed=123;g.wave=79;g.nextWave();g.quality=quality;
 for(let i=0;i<100;i++){
   const a=i/100*Math.PI*2,r=220+(i%7)*24;
   const z=spawnMinion(g,i%4===0?"sniper":i%3===0?"screamer":"runner",g.px+Math.cos(a)*r,g.py+Math.sin(a)*r,1);
   if(z)z.spawnT=0;
 }
 const cv=createCanvas(844,390), ctx=cv.getContext("2d") as any;
 const times:number[]=[];
 for(let i=0;i<260;i++){
   g.hp=g.maxHp;const t=performance.now();g.update(1/60);render(ctx,g,1/60);
   if(i>=40)times.push(performance.now()-t);
 }
 times.sort((a,b)=>a-b);
 console.log(JSON.stringify({quality,frames:times.length,p50:+times[Math.floor(times.length*.5)].toFixed(2),p95:+times[Math.floor(times.length*.95)].toFixed(2),max:+times.at(-1)!.toFixed(2),wave:g.wave,alive:g.zombies.filter(z=>z.alive).length}));
}

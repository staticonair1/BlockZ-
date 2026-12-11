import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
const storage = new Map<string,string>();
Object.assign(globalThis, {
  window: {innerWidth:844, innerHeight:390, devicePixelRatio:1},
  document: {createElement:()=>createCanvas(10,10)},
  localStorage: {getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v),removeItem:(k:string)=>storage.delete(k)},
});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const {makeRng}=await import("../src/game/world");
const {WEAPONS}=await import("../src/game/data");
type Policy="circle/fire"|"counterplay";
const args=process.argv.slice(2);
const seeds=(args[0]??"11,77,121").split(",").map(Number);
const waves=(args[1]??"1,20,21,40,60,80,100").split(",").map(Number);
const builds=(args[2]??"field,plasma").split(",");
const sector=(args[3]??"city") as "city"|"foundry"|"lab";
const rndOriginal=Math.random;
const start=performance.now();
for(const wave of waves)for(const build of builds)for(const seed of seeds)for(const policy of ["circle/fire","counterplay"] as const){
  storage.clear(); Math.random=makeRng(seed);
  const input={
    actions:new Set<string>(), moveX:0,moveY:0,mouseX:null,mouseY:null,mouseDown:true,
    aim:{active:true,x:0,y:0,ox:0,oy:0}, stick:{active:false},
    isTouchDevice:true, setMenuMode(){},endStep(){this.actions.clear()},textEvents:[],
    consume(c:string){const has=this.actions.has(c); if(has)this.actions.delete(c);return has;},
  };
  const g=new Game(input as any,new Proxy({}, {get:()=>()=>{}}) as any);
  g.profiles.create("QA");g.loadProfile();g.settings.autoAim=true;
  if(sector!=="city")g.campaign.sectors.city={best:100};if(sector==="lab")g.campaign.sectors.foundry={best:100};
  g.startCampaign(sector,"guard");g.runSeed=seed;g.wave=wave-1;
  const weapon=wave<5?"pistol":build==="plasma"?"plasma":"rifle";
  const tier=Math.min(5,Math.floor(wave/16));
  if(wave>4){
    g.upgrades={dmg:tier+2,rate:tier+1,hp:tier,armor:tier,speed:tier,ammo:tier,regen:tier,crit:tier,pierce:Math.max(1,tier-1),multi:Math.min(tier,2)};
    g.weaponLevels[weapon]=Math.min(5,Math.max(1,tier));
    g.maxHp+=25*tier;g.hp=g.maxHp;
    if(tier>=3){g.perks.add("vampire");g.perks.add("gunsmith");}
  }
  g.primary=g.makeSlot(WEAPONS.find(w=>w.id===weapon)!,false);
  g.setupMap(1);g.px=g.aw/2;g.py=g.ah/2;
  g.nextWave();
  const dt=1/60, initial=g.hp; let seconds=0,lastDmg=0,mode:"clear"|"dead"|"timeout"="timeout", cause="";
  let dashes=0,skills=0,cutoffs=0;
  let waypoint=0;
  if(policy==="circle/fire"){
    const targets=[[190,190],[g.aw-190,190],[g.aw-190,g.ah-190],[190,g.ah-190]];
    waypoint=0;
    for(let i=0;i<60*90&&g.state==="playing";i++){
      let [x,y]=targets[waypoint];if(Math.hypot(g.px-x,g.py-y)<150){waypoint=(waypoint+1)%4;[x,y]=targets[waypoint];}
      const angle=Math.atan2(y-g.py,x-g.px);
      input.moveX=Math.cos(angle);input.moveY=Math.sin(angle);
      input.aim.x=0;input.aim.y=0; // hold and let built-in assist aim; no automatic skill/dash
      g.update(dt);seconds+=dt;lastDmg=Math.max(lastDmg,g.dmgTakenThisWave);
    }
  }else{
    for(let i=0;i<60*90&&g.state==="playing";i++){
      let nearest=Infinity,nx=0,ny=0,sx=0,sy=0,target:any=null,priority=Infinity;
      for(const z of g.zombies){if(!z.alive||z.spawnT>0)continue;
        const x=g.px-z.x,y=g.py-z.y,d=Math.max(1,Math.hypot(x,y));
        if(d<nearest){nearest=d;nx=x/d;ny=y/d;}
        const strength=d<370?(1-d/370)*(z.boss?1.6:1):0;
        sx+=x/d*strength;sy+=y/d*strength;
        const p=d-(["screamer","medic","sniper"].includes(z.kind)?140:0)-(z.boss?235:0);
        if(d<615&&p<priority){target=z;priority=p;}
      }
      const towardX=g.aw/2-g.px,towardY=g.ah/2-g.py,towardD=Math.max(1,Math.hypot(towardX,towardY));
      sx+=towardX/towardD*0.55;sy+=towardY/towardD*0.55;
      if(nearest<280){sx+=nx*0.55;sy+=ny*0.55;}
      if(target&&nearest>260){const x=target.x-g.px,y=target.y-g.py,d=Math.max(1,Math.hypot(x,y));sx+=x/d*0.40;sy+=y/d*0.40;}
      let a=Math.atan2(sy,sx);
      for (const off of [0,0.65,-0.65,1.3,-1.3,2.1,-2.1,Math.PI]){
        const test=a+off,x=g.px+Math.cos(test)*90,y=g.py+Math.sin(test)*90;
        if(x>65&&y>65&&x<g.aw-65&&y<g.ah-65&&!g.hitObstacle(x,y,18)){a=test;break;}
      }
      input.moveX=Math.cos(a);input.moveY=Math.sin(a);
      if(target){const a=Math.atan2(target.y-g.py,target.x-g.px);input.aim.x=Math.cos(a)*60;input.aim.y=Math.sin(a)*60;}
      else { input.aim.x=0;input.aim.y=0; }
      if(nearest<86&&g.dashCd<=0){input.actions.add("ShiftLeft");dashes++;}
      if(nearest<220&&g.skillCd<=0){input.actions.add("KeyE");skills++;}
      g.update(dt);seconds+=dt;lastDmg=Math.max(lastDmg,g.dmgTakenThisWave);
    }
  }
  if(g.state==="gameover"){mode="dead";cause=g.deathCause||"gameover";}
  else if (g.state!=="playing")mode="clear";
  if(mode==="timeout")cause="90s cap";
  if(policy==="circle/fire")assert.equal(dashes+skills,0);
  cutoffs=g.toasts.filter(t=>t.txt.includes("جناح")).length; // active warnings, not cumulative
  console.log(JSON.stringify({sector,seed,wave,build,policy,mode,cause,seconds:+seconds.toFixed(2),damage:+lastDmg.toFixed(2),
    hpStart:initial,hpEnd:+g.hp.toFixed(2),kills:g.kills,remaining:g.zombiesLeft,dashes,skills,activeCutoffWarnings:cutoffs}));
}
Math.random=rndOriginal;
console.error("run ms",Math.round(performance.now()-start));

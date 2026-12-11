/** Campaign-only periodic fights keep their original moves, then gain a family counterplay at higher waves. */
import type { Game } from "./game";
import type { Zombie } from "./types";
import { spawnMinion } from "./enemies";

type Family = "hunter" | "commander" | "guardian";
type Mark = {x:number;y:number;radius:number;delay:number};
type Trial = {
  family:Family;tier:number;next:number;wind:number;open:number;hpStart:number;
  facing:number;marks:Mark[];life:number;
};
const trials = new WeakMap<Zombie,Trial>();
const COMMANDERS=new Set(["gravos","necro","hive"]);
const HUNTERS=new Set(["brutus","ignis","phantom"]);
export const resetPeriodicBoss=(z:Zombie)=>trials.delete(z);
export function periodicBossFamily(g:Game,z:Zombie):Family|undefined {
  const id=z.boss?.id;
  if(!id||!g.campaignSector||g.wave<20||g.wave>=100||g.wave%5!==0||id.startsWith("circuit-"))return;
  return COMMANDERS.has(id)?"commander":HUNTERS.has(id)?"hunter":"guardian";
}
const span=(n:number)=>Math.atan2(Math.sin(n),Math.cos(n));
function init(z:Zombie,family:Family,wave:number):Trial{
  const tier=wave<45?1:wave<75?2:3;
  const s:Trial={family,tier,next:5.2,wind:0,open:0,hpStart:0,facing:0,marks:[],life:0};
  trials.set(z,s);return s;
}
function hunterMarks(g:Game,s:Trial):Mark[] {
  const lead=s.tier===1?0.34:0.54;
  const bound=(x:number,y:number,r:number)=>({
    x:Math.min(g.aw-r-30,Math.max(r+30,x)),y:Math.min(g.ah-r-30,Math.max(r+30,y)),radius:r,
  });
  const primary=bound(g.px+g.pvx*lead,g.py+g.pvy*lead,101+s.tier*6);
  const out:Mark[]=[{...primary,delay:s.wind}];
  if(s.tier===3){
    const len=Math.max(1,Math.hypot(g.pvx,g.pvy));
    const alt=bound(primary.x-(-g.pvy/len)*230,primary.y-(g.pvx/len)*230,94);
    if(Math.hypot(primary.x-alt.x,primary.y-alt.y)>primary.radius+alt.radius+10)out.push({...alt,delay:s.wind+0.38});
  }
  return out;
}
/** Returns true while a family move owns the boss action slot; ordinary moves are serialized behind it. */
export function tickPeriodicBoss(g:Game,z:Zombie,dt:number):boolean{
  const family=periodicBossFamily(g,z);
  if(!family)return false;
  const s=trials.get(z)??init(z,family,g.wave);
  if(z.phaseT>0){
    // Calling reinforcements or raising the guard cannot go unnoticed behind an intro.
    s.wind=0;s.life=0;s.marks=[];s.open=0;s.next=Math.max(s.next,2.4);return false;
  }
  if(s.open>0){s.open=Math.max(0,s.open-dt);return true;}
  if(s.life>0){
    s.life=Math.max(0,s.life-dt);
    if(!s.life){s.open=1.55;g.addText(z.x,z.y-50,"فرصت ضدحمله","#6ee7a0",17);}
    return true;
  }
  if(s.wind>0){
    if(family==="commander"&&s.hpStart-z.hp>=Math.max(24,z.maxHp*(s.tier===3?0.055:0.045))){
      s.wind=0;s.open=1.9;
      g.addText(z.x,z.y-50,"فراخوان قطع شد!","#6ee7a0",17);g.audio.sfx("empty");return true;
    }
    s.wind=Math.max(0,s.wind-dt);
    if(s.wind>0)return true;
    if(family==="hunter"){s.life=s.marks.length>1?0.52:0.14;return true;}
    if(family==="guardian"){s.life=s.tier===3?2.45:2.05;return true;}
    const live=g.zombies.filter(e=>e.alive).length;
    const count=Math.max(0,Math.min(1+s.tier,54-live));
    for(let i=0;i<count;i++){
      const angle=s.facing+Math.PI+(i-(count-1)/2)*0.46;
      const x=Math.max(65,Math.min(g.aw-65,z.x+Math.cos(angle)*135));
      const y=Math.max(65,Math.min(g.ah-65,z.y+Math.sin(angle)*135));
      if(Math.hypot(g.px-x,g.py-y)<140||g.hitObstacle(x,y,24))continue;
      spawnMinion(g,z.boss!.minion,x,y,0.65);
    }
    s.open=1.4;return true;
  }
  s.next-=dt;
  if(s.next>0||z.atk||z.spawnT>0)return false;
  s.next=(family==="commander"?12:10.4)-(s.tier-1)*1.1 + (g.campaignPath==="shelter"?1:0);
  s.wind=family==="commander"?1.65:family==="guardian"?0.95:1.28;
  s.facing=Math.atan2(g.py-z.y,g.px-z.x);s.hpStart=z.hp;
  if(family==="hunter"){
    s.marks=hunterMarks(g,s);
    for(const mark of s.marks)g.tele("circle",mark.x,mark.y,mark.radius,mark.delay,"slam",z.boss!.damage*0.68,"#ff965e");
  }
  g.audio.sfx("fuse");
  return true;
}
export function periodicBossDamage(g:Game,z:Zombie,kbx:number,kby:number):number{
  const s=trials.get(z);
  if(!s||s.family!=="guardian")return 1;
  if(s.open>0)return 1.24;
  if(s.life<=0)return 1;
  const source=kbx||kby?Math.atan2(-kby,-kbx):Math.atan2(g.py-z.y,g.px-z.x);
  return Math.abs(span(source-s.facing))<(s.tier>=2?1.06:0.83)?0.4:1;
}
export function drawPeriodicBoss(ctx:CanvasRenderingContext2D,g:Game,z:Zombie):boolean{
  const s=trials.get(z);
  if(!s||!(s.wind>0||s.life>0||s.open>0))return false;
  ctx.save();
  ctx.globalAlpha=0.93;ctx.lineWidth=4;
  const y=z.y-11,r=z.def.radius+16;
  if(s.family==="guardian"&&s.life>0){
    const half=s.tier>=2?1.06:0.83;
    ctx.strokeStyle="#81d8fa";ctx.beginPath();
    ctx.arc(z.x,y,r,s.facing-half,s.facing+half);ctx.stroke();
  } else if(s.wind>0||s.open>0){
    ctx.strokeStyle=s.open>0?"#6ee7a0":s.family==="commander"?"#c998ff":"#ffbe76";
    ctx.setLineDash(s.open>0?[6,8]:[12,5]);ctx.beginPath();ctx.arc(z.x,y,r,0,Math.PI*2);ctx.stroke();
    ctx.setLineDash([]);
  }
  const cue=s.open>0?"ضدحمله":s.family==="commander"?"فراخوان را قطع کن":s.family==="guardian"?
    (s.life>0?"جناح سپر باز است":"استقرار سپر"):"از نشان شکار خارج شو";
  ctx.font="bold 14px sans-serif";ctx.textAlign="center";ctx.direction="rtl";
  ctx.strokeStyle="#0a1120";ctx.lineWidth=4;ctx.strokeText(cue,z.x,y-r-8);
  ctx.fillStyle="#edf6ff";ctx.fillText(cue,z.x,y-r-8);
  ctx.restore(); return true;
}

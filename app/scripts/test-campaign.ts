import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
const kv = new Map<string,string>();
Object.assign(globalThis, {
  window: {innerWidth:844, innerHeight:390, devicePixelRatio:1},
  document: {createElement:()=>createCanvas(10,10)},
  localStorage: {getItem:(k:string)=>kv.get(k)??null,setItem:(k:string,v:string)=>kv.set(k,v),removeItem:(k:string)=>kv.delete(k)},
});
const {setCanvasFactory}=await import("../src/game/canvasUtil");
setCanvasFactory((w,h)=>createCanvas(w,h) as any);
const {Game}=await import("../src/game/game");
const {isUnlocked,finalBoss,CAMPAIGN_MAPS,normalizeCampaign}=await import("../src/game/campaign");
const make=()=>new Game({setMenuMode(){}} as any, new Proxy({}, {get:()=>()=>{}}) as any);
const clear=(g:InstanceType<typeof Game>)=>{
  g.zombiesLeft=0;g.bossAlive=false;g.bossRef=null;
  for(const z of g.zombies)z.alive=false;
  g.onWaveClear();
};
const next=(g:InstanceType<typeof Game>)=>{
  if(g.state==="circuitBrief"){g.choosePath("shelter");g.chooseContract("none");}
  if(g.state==="perk")g.pickPerk(g.perkChoices[0]);
  assert.equal(g.state,"shop");g.closeShop();
};
let g=make();
const p=g.profiles.create("QA");g.loadProfile();
assert.equal(isUnlocked(g.campaign,"foundry"),false);
g.startCampaign("foundry","tech");assert.equal(g.campaignSector,null);
g.startCampaign("city","guard");assert.equal(g.wave,1);
for(let i=1;i<=13;i++){assert.equal(g.wave,i);clear(g);next(g)}
assert.equal(g.wave,14);
assert.equal(g.campaign.sectors.city!.milestone!.wave,11);
const seed=g.runSeed, coins=g.wallet.coins;
g.wallet.coins+=100;g.save(); // uncommitted interrupted wave
g=make();g.continueCampaign();
assert.equal(g.wave,14);assert.equal(g.runSeed,seed);assert.equal(g.wallet.coins,coins);
assert.equal(g.campaignRole,"guard");
clear(g);const offer=JSON.stringify(g.offers), perks=g.perkChoices.map(x=>x.id), paid=g.wallet.coins;
g.onWaveClear();assert.equal(g.wallet.coins,paid);
g=make();g.continueCampaign();
assert.equal(g.wave,14);assert.equal(JSON.stringify(g.offers),offer);assert.deepEqual(g.perkChoices.map(x=>x.id),perks);
next(g);assert.equal(g.wave,15);
g.hp=0;(g as any).gameOver();g=make();g.continueCampaign();assert.equal(g.wave,11);
const wallet=g.wallet.coins;clear(g);assert.equal(g.wallet.coins,wallet);next(g);
console.log("PASS same-wave cold resume, exact perk/shop offers, save milestones and death payout guard");
for (const [i,map] of CAMPAIGN_MAPS.entries()){
  if(i)g.startCampaign(map.id,i===1?"tech":"scout");
  else { g.wave=0;g.nextWave(); }
  for(let n=1;n<100;n++){assert.equal(g.wave,n);clear(g);next(g)}
  assert.equal(g.wave,100);
  assert.equal(g.bossRef?.boss?.id,finalBoss(map.id).id);
  if(i<2)assert.equal(isUnlocked(g.campaign,CAMPAIGN_MAPS[i+1].id),false);
  g.onWaveClear();assert.equal(g.state,"playing"); // cannot unlock while boss/spawns remain
  clear(g);assert.equal(g.state,"campaignWon");assert.equal(g.campaign.sectors[map.id]!.best,100);
  if(i<2)assert.ok(isUnlocked(g.campaign,CAMPAIGN_MAPS[i+1].id));
}
assert.equal(new Set(CAMPAIGN_MAPS.map(x=>finalBoss(x.id).id)).size,3);
g=make();assert.equal(g.campaign.sectors.lab?.best,100);
g.profiles.create("QA second");g.loadProfile();assert.equal(isUnlocked(g.campaign,"foundry"),false);
g.profiles.switchTo(p.id);g.loadProfile();assert.equal(g.campaign.sectors.lab?.best,100);
g.startRun();assert.equal(g.campaignSector,null);assert.equal(g.wave,1);
assert.deepEqual(normalizeCampaign({version:1,last:"lab",sectors:{lab:{best:NaN,resume:{} as any}}}).sectors.lab,{best:0,resume:undefined,milestone:undefined});
console.log("PASS 300 fixture waves, three distinct final bosses, unlock order, profile isolation, legacy survival");

g=make();g.profiles.create("QA contract");g.loadProfile();g.startCampaign("city","tech");
g.wave=5;g.nextWave();g.wave=5;clear(g);
assert.equal(g.state,"circuitBrief");
g.choosePath("grid");g=make();g.continueCampaign();
assert.equal(g.campaignPath,"grid");assert.equal(g.state,"circuitBrief");
g.choosePath("shelter");assert.equal(g.campaignPath,"grid");
g.chooseContract("overheat");g=make();g.continueCampaign();
assert.equal(g.campaignContract,"overheat");assert.ok(g.state==="perk"||g.state==="shop");
console.log("PASS story and optional Hell contract persist across cold reload");

const replayProfile=g.profiles.current!.id;
g.quitToMenu();
const practiceBefore=JSON.stringify(g.profiles.readSave(replayProfile));
g.go("campaign");g.startCircuitPractice("city",21);
assert.equal(g.wave,21);assert.equal(g.circuitPractice,true);
g.wallet.coins+=8500;g.save(true);g.quitToMenu();
assert.equal(g.circuitPractice,false);
assert.equal(JSON.stringify(g.profiles.readSave(replayProfile)),practiceBefore);
g.startCircuitPractice("city",100);
assert.equal(g.bossRef?.boss?.id,finalBoss("city").id);
clear(g);
assert.equal(g.circuitPractice,false);
assert.equal(JSON.stringify(g.profiles.readSave(replayProfile)),practiceBefore);
console.log("PASS practice at waves 21/100 cannot change save, wallet or map unlocks");

const key="game.blockz2.save."+replayProfile, backupKey="game.blockz2.backup."+replayProfile;
g.save(); // preserve a new known state and its previous version
assert.ok(kv.has(backupKey));
kv.set(key,"{not-json");
g=make();
assert.equal(g.profiles.saveWarning,"recovered");
assert.ok(g.campaignResume);
const raw=JSON.parse(kv.get(backupKey)!);
raw.campaign.version=99;
kv.set(key,JSON.stringify(raw));g=make();g.save(true);
assert.equal(g.profiles.saveWarning,"partial");
assert.equal(JSON.parse(kv.get(key)!).campaign.version,99);
console.log("PASS corrupted primary fallback and no overwrite of unfamiliar schema");

g=make();g.profiles.create("QA intro/build");g.loadProfile();
g.go("campaign");g.prepareSectorIntro("city","guard");
assert.equal(g.state,"sectorIntro");assert.equal(g.campaignResume,undefined);
g.cancelSectorIntro();assert.equal(g.state,"campaign");assert.equal(g.campaignResume,undefined);
g.prepareSectorIntro("foundry","guard");assert.equal(g.state,"campaign");
g.prepareSectorIntro("city","tech");g.acceptSectorIntro();assert.equal(g.wave,1);
g.wave=5;clear(g);g.choosePath("grid");g.chooseContract("none");
assert.ok(g.perkChoices.some(p=>p.id==="circuit-precision"));
g=make();g.continueCampaign();
assert.ok(g.perkChoices.some(p=>p.id==="circuit-precision"));
const precision=g.perkChoices.find(p=>p.id==="circuit-precision")!;
const mobility=g.perkChoices.find(p=>p.id==="circuit-mobility")!;
const beforeRate=g.rateMul();g.pickPerk(precision);g.pickPerk(mobility);
assert.ok(g.perks.has(precision.id) && !g.perks.has(mobility.id));assert.equal(g.rateMul(),beforeRate*.86);
g=make();g.continueCampaign();assert.ok(g.perks.has(precision.id));
console.log("PASS cancel/skip opening, locked-map guard, build offer/purchase/cold-resume, no second path");

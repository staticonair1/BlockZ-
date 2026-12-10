/** Browser integration tests for BlockZ vNext. Model stress steps intentionally force
 * selected starting state instead of claiming a human playthrough. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';

const dist=resolve(process.env.BLOCKZ_DIST||'dist');
const apps={'/':'/index.html'};
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const server=createServer(async (req,res)=>{
  const raw=new URL(req.url,'http://127.0.0.1').pathname;
  const path=resolve(dist,'.'+(apps[raw]||raw));
  if(!path.startsWith(dist+sep)){res.writeHead(400).end();return;}
  try{const b=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(b);}
  catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try {
  const exe=process.env.CHROMIUM_PATH;
  browser=await chromium.launch(exe&&existsSync(exe)?{executablePath:exe,args:['--no-sandbox','--disable-dev-shm-usage']}:undefined);
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  const url='http://127.0.0.1:'+server.address().port+'/';
  await page.goto(url);
  await page.waitForFunction(()=>window.__GAME_READY__ && !!window.__game);
  const report=await page.evaluate(()=>{
    const g=window.__game;
    const expect=(truth,msg)=>{if(!truth)throw new Error(msg);};
    g.newName='QA arena';
    g.createProfile(); g.startRun();
    expect(g.state==='playing'&&g.wave===1,'new run does not enter Wave 1');

    // 12 overlapping zombies, a typical failure condition after being circled.
    g.px=250;g.py=250;
    const checks=[];
    const actualOverlap=(group,range)=>group.reduce((n,a,i)=>n+group.slice(i+1).filter(b=>Math.hypot(a.x-b.x,a.y-b.y)<range).length,0);
    const initial=g.zombies.slice(0,12);
    const def=g.zombies[0].def;
    for(const z of initial){z.alive=true;g.placeZombie(z,def,'walker',650,410,1,1);z.spawnT=0;}
    const before=actualOverlap(initial,7);
    for(let i=0;i<42;i++)g.updateZombies(1/60);
    const after=actualOverlap(initial,7);
    expect(before===66&&after<before*0.4,'zombies remain an inseparable center pile: '+after+'/'+before);
    checks.push({name:'pile separation',before,after});

    g.clearPools();g.zombiesLeft=0;g.wave=2;g.nextWave();
    expect(g.waveEventLabel.length>0,'wave 3 does not signal its featured event');
    checks.push({name:'featured event',event:g.waveEventLabel});
    g.state='shop';g.resetCrateCost();g.wallet.coins=1200;g.hp=40;
    const cost=g.healCost(), amount=g.healAmount();
    expect(g.buyHeal()&&g.hp===40+amount&&g.wallet.coins===1200-cost&&g.healCost()>cost,
      'limited paid healing or cost scaling failed');
    const offer=g.shopWeaponOffer();
    expect(offer&&g.buyShopWeapon()&&g.primary.def.id===offer.def.id&&g.shopWeaponOffer()===null,
      'featured shop weapon does not equip or sells twice');
    checks.push({name:'shop and healing',heal:amount,cost,weapon:offer.def.id});
    g.state='playing';
    g.clearPools();g.zombiesLeft=0;
    g.wave=4;g.nextWave();
    const boss1=g.bossRef?.boss?.id??g.bossRef?.boss?.attack;
    const map1=g.map.id??g.map.name;
    expect(g.wave===5&&!!boss1,'first boss missing at Wave 5');
    g.clearPools();g.zombiesLeft=0;
    g.wave=9;g.nextWave();
    const boss2=g.bossRef?.boss?.id??g.bossRef?.boss?.attack;
    const map2=g.map.id??g.map.name;
    expect(g.wave===10&&!!boss2&&boss1!==boss2,'boss type not rotated');
    expect(map1!==map2,'map did not change across stages');
    checks.push({name:'boss/map rotation',boss1,boss2,map1,map2});

    // Real nextWave/clear reward, selecting its perk through the game method.
    g.clearPools();g.zombiesLeft=0;g.bossAlive=false;g.bossRef=null;
    const oldCoins=g.wallet.coins;
    g.onWaveClear();
    if(g.state==='perk')g.pickPerk(g.perkChoices[0]);
    expect(g.wallet.coins>oldCoins,'no wave reward');
    if(g.state==='shop')g.closeShop();
    expect(g.checkpointWave()>0,'boss-wave checkpoint not saved');
    const saved=g.checkpointWave();
    const coins=g.wallet.coins;
    checks.push({name:'checkpoint after boss',saved,coins});
    return {checks,saved,coins};
  });
  await page.reload();
  await page.waitForFunction(()=>window.__GAME_READY__ && !!window.__game);
  const resumed=await page.evaluate(()=>{
    const g=window.__game;
    const wave=g.checkpointWave();
    const original=g.profiles.currentId;
    g.newName='QA second';
    g.createProfile();
    if(g.checkpointWave()!==0)throw Error('checkpoint leaked to a different profile');
    g.switchProfile(original);
    if(g.checkpointWave()!==wave)throw Error('switching profile lost original checkpoint');
    const ok=g.resumeRun();
    return {wave,ok,coins:g.wallet.coins,actual:g.wave,state:g.state,availableAfter:g.checkpointWave()};
  });
  assert.equal(resumed.wave,report.saved);
  assert.equal(resumed.ok,true);
  assert.equal(resumed.coins,report.coins,'resume duplicates or loses coin rewards');
  assert.equal(resumed.actual,report.saved);
  assert.equal(resumed.availableAfter,0,'checkpoint should be consumed to prevent reward farming');
  assert.deepEqual(errors,[],'browser errors');
  console.log('VERIFY UPGRADE OK',JSON.stringify({checks:report.checks,resumed,profileIsolation:true}));
} finally {
  if(browser) await browser.close();
  await new Promise(r=>server.close(r));
}

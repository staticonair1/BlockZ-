import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve,join } from 'node:path';
import { chromium } from 'playwright';
const [file,dir]=process.argv.slice(2);
if(!file||!dir)throw Error('Usage: verify-survival-browser.mjs game.html screenshot-directory');
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
const errors=[];
try {
 for(const [w,h] of [[568,320],[853,393],[1280,720]]){
  const c=await browser.newContext({viewport:{width:w,height:h},offline:true,hasTouch:w<1000,isMobile:w<1000});
  const p=await c.newPage();
  const requests=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
  await p.goto(pathToFileURL(resolve(file)).href);
  await p.waitForFunction(()=>window.__GAME_READY__ && window.__game);
  await p.evaluate(()=>{const g=window.__game;g.newName='تستر';g.createProfile();g.state='title'});
  await p.waitForTimeout(100);
  await p.screenshot({path:join(dir,w+'-menu.png')});
  const snapshot=await p.evaluate(()=>{
   const g=window.__game;
   g.startRun();
   g.nextWave();
   g.iframes=120;
   for(let i=0;i<720&&!g.fieldObjective;i++)g.updatePlaying(1/60);
   if(g.fieldObjective?.kind!=='cache'||g.fieldObjective.state!=='active')throw Error('Wave 2 supply cache did not activate');
   return {kind:g.fieldObjective.kind,wave:g.wave,remaining:g.fieldObjective.remaining,coins:g.wallet.coins};
  });
  assert.equal(snapshot.wave,2);
  assert(snapshot.remaining>0);
  await p.evaluate(()=>{const g=window.__game,f=g.fieldObjective;g.px=f.x-96;g.py=f.y;g.pvx=g.pvy=0;});
  await p.waitForTimeout(350);
  await p.screenshot({path:join(dir,w+'-cache.png')});
  const paid=await p.evaluate(()=>{
   const g=window.__game,f=g.fieldObjective;
   g.px=f.x;g.py=f.y;g.pvx=g.pvy=0;
   const before=g.wallet.coins;
   for(let i=0;i<30;i++)g.updatePlaying(1/60);
   const one=g.wallet.coins;
   for(let i=0;i<12;i++)g.updatePlaying(1/60);
   return {state:f.state,diff:one-before,additional:g.wallet.coins-one,reward:f.reward};
  });
  assert.equal(paid.state,'completed');
  assert.equal(paid.diff,paid.reward);
  assert.equal(paid.additional,0);
  const relay=await p.evaluate(()=>{
   const g=window.__game;
   g.clearPools();g.nextWave();g.waveElapsed=8.6;g.update(1/60);
   const f=g.fieldObjective;if(f?.kind!=='relay')throw Error('Wave 3 relay did not activate');
   g.px=f.x-98;g.py=f.y;g.pvx=g.pvy=0;
   return f.state;
  });
  assert.equal(relay,'active');
  await p.waitForTimeout(300);
  await p.screenshot({path:join(dir,w+'-relay.png')});
  assert.deepEqual(requests,[]);
  console.log(`PASS ${w}×${h}: offline title, wave 2 cache pickup, exactly-one payment ${paid.reward}`);
  await c.close();
 }
 assert.deepEqual(errors,[]);
} finally { await browser.close(); }

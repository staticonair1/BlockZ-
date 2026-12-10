/** Landscape art, real touch actions, fixed no-reticle and field HUD/role fixtures. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
const out=process.env.BLOCKZ_VISUAL_DIR||"/tmp/blockz-survival";
const dist=new URL("../dist/",import.meta.url);
await fs.mkdir(out,{recursive:true});
const types={".html":"text/html",".css":"text/css",".js":"application/javascript"};
const app=createServer(async(req,res)=>{
  const file=new URL(new URL(req.url,"http://127.0.0.1").pathname.slice(1)||"index.html",dist);
  try{
    if(!file.href.startsWith(dist.href))return res.writeHead(403).end();
    res.setHeader("Content-Type",types[path.extname(file.pathname)]||"application/octet-stream");
    res.end(await fs.readFile(file));
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>app.listen(0,"127.0.0.1",r));
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox"]});
  for(const [width,height] of [[568,320],[853,393],[390,844]]){
    const c=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true});
    const p=await c.newPage();
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.goto(`http://127.0.0.1:${app.address().port}`);
    await p.waitForFunction(()=>window.__GAME_READY__&&window.__game.buttons.length>0);
    const settled=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const toState=state=>p.waitForFunction(s=>window.__game.state===s&&window.__game.buttons.length>0,state);
    const hit=async i=>{
      const b=await p.evaluate(k=>window.__game.buttons.at(k),i);
      assert(b,"missing control");
      await p.touchscreen.tap(b.x+b.w/2,b.y+b.h/2);
    };
    const capture=async name=>p.locator("canvas").screenshot({path:path.join(out,`${width}x${height}-${name}.png`)});
    await p.evaluate(()=>{const g=window.__game;g.newName="مرتضا";g.createProfile();});
    await toState("title");await settled();
    await capture("title");
    await hit(0);await toState("select");await settled();
    await capture("select");
    await hit(-2);await toState("playing");
    await p.evaluate(()=>{
      const g=window.__game;g.time=8;g.update=()=>{};g.wave=3;g.zombiesLeft=10;
      g.waveBannerT=g.stageBannerT=g.shakeT=0;
      g.px=1050;g.py=720;g.camX=g.px-innerWidth*.49;g.camY=g.py-innerHeight*.61;
      g.fieldObjective={kind:"relay",state:"active",x:g.px-74,y:g.py-40,radius:61,
        remaining:16,duration:21,progress:1.75,required:3.8,reward:114,label:"ایستگاه برق",contested:true};
      for(const z of g.zombies)z.alive=false;
      for(const [i,role] of ["lurker","carrier","lurker"].entries()){
        g.wave=role==="carrier"?4:2;
        g.spawnedThisWave=role==="carrier"?2:1;
        const z=g.zombies.find(z=>!z.alive);
        if(!g.spawnZombie()||!z?.alive||z.kind!==role)throw new Error("Missing role "+role);
        z.x=g.px+[-47,85,32][i];z.y=g.py+[18,19,-48][i];z.spawnT=0;z.mode=[0,0,2][i];z.ritualPulse=1;z.phase=6;
      }
      g.wave=3;
    });
    await settled();await capture("relay");
    const buffer=()=>p.evaluate(()=>document.querySelector("canvas").toDataURL());
    const before=await buffer();
    const cdp=await c.newCDPSession(p);
    const x=Math.floor(width*.83), y=Math.floor(height*.55);
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{id:1,x,y}]});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{id:1,x:x-29,y:y+11}]});
    assert(await p.evaluate(()=>window.__game.input.aim.active),"real touch did not engage right aim region");
    await settled();
    assert.equal(await buffer(),before,"aim added visible pixels to frozen objective/role fixture");
    await cdp.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
    await p.evaluate(()=>{
      const g=window.__game;
      g.fieldObjective={...g.fieldObjective,kind:"cache",label:"صندوق تدارکات",x:g.camX-70,progress:0,required:1,remaining:11,contested:false};
    });
    await settled();await capture("cache-offscreen");
    assert.notEqual(await buffer(),before,"objective navigation and status did not change");
    assert.deepEqual(errors,[]);
    await c.close();
    console.log(`PASS ${width}×${height}: illustrated title, touch-start, field HUD and no visible aim pixels`);
  }
}finally{await browser?.close();await new Promise(r=>app.close(r));}

/** Browser smoke of actual APK assets, not an Android install. Supply old and new APKs. */
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const [, , oldApk, newApk] = process.argv;
if (!oldApk || !newApk) throw new Error("Usage: node scripts/verify-circuit-apk.mjs OLD.apk NEW.apk");
const unpack = f => execFileSync("unzip", ["-p", f, "assets/game/index.html"], {encoding:"utf8",maxBuffer:4000000});
const old = unpack(oldApk), fresh = unpack(newApk);
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const frame = page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
try{
for(const [width,height] of [[640,360],[844,390],[1024,432]]){
 const c=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width,height}});
 const p=await c.newPage(), errors=[], remote=[];
 let html=old;
 p.on("pageerror", e=>errors.push(String(e)));
 p.on("console",m=>{if(m.type()==="error")errors.push(m.text())});
 await c.route("**/*",r=>{if(r.request().isNavigationRequest())return r.fulfill({contentType:"text/html; charset=utf-8",body:html});remote.push(r.request().url());return r.abort()});
 const state=s=>p.waitForFunction(s=>window.__game.state===s,s,{timeout:3500});
 const tapIndex=async i=>{
  const b=await p.evaluate(i=>window.__game.buttons.at(i),i);
  await p.touchscreen.tap(b.x+b.w/2,b.y+b.h/2);
 };
 await p.goto("https://appassets.androidplatform.net/");await p.waitForFunction(()=>window.__GAME_READY__);
 await p.evaluate(()=>{const g=window.__game;g.profiles.create("QA", "#32ffdc");g.loadProfile();g.go("title");g.startCampaign("city","tech");g.wave=13;g.nextWave()});
 html=fresh; await p.reload();await p.waitForFunction(()=>window.__GAME_READY__);await state("title");await frame(p);
 await tapIndex(1);
 await p.waitForFunction(()=>window.__game.state==="playing"&&window.__game.wave===14&&window.__game.campaignRole==="tech");
 const cdp=await c.newCDPSession(p);
 const touch=(type,touchPoints)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
 const pre=await p.evaluate(()=>({x:window.__game.px,y:window.__game.py,ammo:window.__game.primary.ammo}));
 await touch("touchStart",[{x:width*.22,y:height*.66,id:0},{x:width*.64,y:height*.6,id:1}]);
 await touch("touchMove",[{x:width*.31,y:height*.62,id:0},{x:width*.75,y:height*.57,id:1}]);
 await p.waitForFunction(({x,y,ammo})=>Math.hypot(window.__game.px-x,window.__game.py-y)>3 && window.__game.primary.ammo<ammo,pre,{timeout:3500});
 await touch("touchCancel",[]);
 await p.evaluate(()=>window.dispatchEvent(new Event("blur")));await state("paused");
 assert.equal(await p.evaluate(()=>window.__game.input.aim.active||window.__game.input.stick.active),false);
 await p.keyboard.press("Escape");await state("playing");
 await p.keyboard.press("Escape");await state("paused");await frame(p);
 // Campaign pause: Resume, Settings, Exit.
 await tapIndex(1);await state("settings");
 await p.keyboard.press("Escape");await state("paused");
 await p.keyboard.press("Escape");await state("playing");
 await p.evaluate(()=>{const g=window.__game;g.togglePause();g.quitToMenu();g.go("campaign");});
 await frame(p);await p.evaluate(()=>{window.__game.scrollY=window.__game.scrollMax});await frame(p);
 await tapIndex(-2);
 await p.waitForFunction(()=>window.__game.circuitPractice&&window.__game.wave===21);
 await p.evaluate(()=>window.__game.quitToMenu());await state("campaign");
 assert.equal(await p.evaluate(()=>window.__game.campaignResume.wave),14);
 assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
 console.log("PASS",width+"x"+height,"old save, Continue, dual touch, touch cancel, focus-loss pause, settings return, practice preserves save");
 await c.close();
}
}finally{await browser.close()}

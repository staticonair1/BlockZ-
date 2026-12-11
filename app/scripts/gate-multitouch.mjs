import {chromium} from "playwright";
import assert from "node:assert/strict";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
 for(const [width,height] of [[640,360],[844,390],[1024,432]]){
 for(const left of [false,true]){
  const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width,height}});
  const page=await context.newPage(),error=[];page.on("pageerror", e=>error.push(String(e)));
  await page.goto("http://127.0.0.1:5182/");
  await page.waitForFunction(()=>window.__GAME_READY__);
  await page.evaluate(left=>{
    const g=window.__game;g.profiles.create("QA");g.loadProfile();g.changeSettings({leftHanded:left,autoAim:false});g.startCampaign("city","tech");
  },left);await page.waitForFunction(()=>window.__game.state==="playing"&&window.__game.buttons.length>=4);
  const cdp=await context.newCDPSession(page);
  const ev=(type,touchPoints)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
  const mirror=x=>width*(left?1-x:x);
  const a={x:mirror(.21),y:height*.57,id:0},b={x:mirror(.61),y:height*.47,id:1};
  const moved=[{...a,x:mirror(.31),y:height*.53},{...b,x:mirror(.69),y:height*.43}];
  const before=await page.evaluate(()=>[window.__game.px,window.__game.py,window.__game.primary.ammo]);
  await ev("touchStart",[a,b]);await ev("touchMove",moved);
  await page.waitForFunction(([x,y,a])=>{const g=window.__game; return Math.hypot(g.px-x,g.py-y)>3 && g.primary.ammo<a && g.input.stick.active && g.input.aim.active;},before);
  const dash=await page.evaluate(()=>{const b=window.__game.buttons[2];return {x:b.x+b.w/2,y:b.y+b.h/2,id:2}});
  await ev("touchStart",[...moved,dash]);
  await page.waitForFunction(()=>{const g=window.__game;return g.dashCd>0&&g.input.stick.active&&g.input.aim.active});
  await ev("touchCancel",[]);
  await page.waitForFunction(()=>{const g=window.__game;return !g.input.stick.active&&!g.input.aim.active&&!g.input.mouseDown});
  assert.deepEqual(error,[]);
  console.log(`PASS ${width}×${height} ${left?"left-handed":"default"}: simultaneous motion+aim+firing+Dash; cancellation fully releases fire`);
  await context.close();
 }}
}finally{await browser.close()}

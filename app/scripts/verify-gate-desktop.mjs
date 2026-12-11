import {chromium} from "playwright";
import assert from "node:assert/strict";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto(process.env.BLOCKZ_DEV_URL||"http://127.0.0.1:5182/");
 await page.waitForFunction(()=>window.__GAME_READY__);
 await page.evaluate(()=>{const g=window.__game;g.profiles.create("QA Desktop");g.loadProfile();g.go("campaign");g.prepareSectorIntro("city","guard");});
 await page.waitForFunction(()=>window.__game.state==="sectorIntro"&&window.__game.buttons.length>=2);
 const click=async i=>{const b=await page.evaluate(i=>window.__game.buttons.at(i),i);await page.mouse.click(b.x+b.w/2,b.y+b.h/2);};
 await page.keyboard.press("Escape");await page.waitForFunction(()=>window.__game.state==="campaign");
 assert.equal(await page.evaluate(()=>!!window.__game.campaignResume),false);
 await page.evaluate(()=>window.__game.prepareSectorIntro("city","guard"));
 await page.waitForFunction(()=>window.__game.state==="sectorIntro"&&window.__game.buttons.length===2);
 await click(-1);await page.waitForFunction(()=>window.__game.state==="playing"&&window.__game.wave===1);
 const prev=await page.evaluate(()=>({x:window.__game.px,ammo:window.__game.primary.ammo}));
 await page.keyboard.down("d");await page.mouse.move(900,370);await page.mouse.down();
 await page.waitForFunction(({x,ammo})=>window.__game.px>x+8&&window.__game.primary.ammo<ammo,prev);
 await page.mouse.up();await page.keyboard.up("d");
 await page.keyboard.press("Escape");await page.waitForFunction(()=>window.__game.state==="paused");
 await page.keyboard.press("Escape");await page.waitForFunction(()=>window.__game.state==="playing");
 assert.deepEqual(errors,[]);
 console.log("PASS desktop source: cancel intro, skip intro, no premature save, WASD, mouse fire, Escape pause/resume");
}finally{await browser.close();}

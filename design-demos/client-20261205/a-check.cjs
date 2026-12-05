const {chromium}=require('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1201-1055-0_26.1201.1055.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
const path=require('node:path'),fs=require('node:fs');
const root=__dirname; const url='file:///'+path.join(root,'dir-1.html').replaceAll('\\','/');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const p=await browser.newPage({viewport:{width:393,height:852},deviceScaleFactor:1});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(url+'?mode=mobile');await p.evaluate(()=>localStorage.clear());await p.reload();
 fs.mkdirSync(path.join(root,'shots'),{recursive:true});
 await p.screenshot({path:path.join(root,'shots/a-first-mobile.png')});
 const board=await browser.newPage({viewport:{width:1600,height:1200},deviceScaleFactor:1});await board.goto(url);await board.screenshot({path:path.join(root,'shots/a-first-board.png'),fullPage:true});
 console.log(JSON.stringify({errors,mobileOverflow:await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth})),boardScreens:await board.locator('.screen').count()}));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});

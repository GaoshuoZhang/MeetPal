const {chromium}=require('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1201-1055-0_26.1201.1055.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
const fs=require('fs');
const root='D:/MeetPal/design-demos/client-20261205';
const url='file:///'+root+'/dir-3.html';
(async()=>{
 fs.mkdirSync(root+'/shots',{recursive:true});
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1100}});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url);await page.screenshot({path:root+'/shots/c-first-board.png',fullPage:true});
 await page.setViewportSize({width:393,height:852});await page.goto(url+'?mode=mobile');
 await page.screenshot({path:root+'/shots/c-first-mobile.png',fullPage:true});
 console.log(JSON.stringify({errors,documentWidth:await page.evaluate(()=>document.documentElement.scrollWidth),viewport:393}));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});

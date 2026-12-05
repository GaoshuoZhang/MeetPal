const { chromium }=require('C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1201-1055-0_26.1201.1055.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=__dirname,url='file:///'+path.join(root,'dir-2.html').replace(/\\/g,'/');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1440,height:1000}});let errors=[];page.on('pageerror',e=>errors.push(e.message));fs.mkdirSync(path.join(root,'shots'),{recursive:true});
 await page.goto(url);await page.evaluate(()=>{localStorage.clear();location.reload()});await page.waitForLoadState('load');await page.screenshot({path:path.join(root,'shots/b-first-board.png'),fullPage:true});
 await page.setViewportSize({width:393,height:852});await page.goto(url+'?mode=mobile');await page.screenshot({path:path.join(root,'shots/b-first-mobile.png')});
 console.log(JSON.stringify({phase:'first screenshots',errors,logoLoaded:await page.locator('[data-fid="0"] .brand img').evaluate(x=>x.complete&&x.naturalWidth>0)}));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});

import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
 await context.addInitScript(()=>Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,fail){fail({code:1})}}}));
 let snapshots=0,allowLocation=false,lookups=0;
 await context.route('**/api/v1/snapshot',r=>++snapshots<=2?r.fulfill({status:503,json:{message:'测试短暂故障'}}):r.continue());
 await context.route('**/api/v1/geo/location',r=>{lookups++;return allowLocation?r.fulfill({json:{locatedCity:'海口市',scope:[]}}):r.abort()});
 await context.route('https://api.ipify.org/**',r=>r.abort());
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:4311/');
 await page.getByText('正在重新连接…').waitFor();
 await page.getByText('还未确定位置，正在重试。您也可以先选择城市。',{exact:true}).waitFor();
 assert(snapshots>=3,'initial data really retried');
 await fs.mkdir('artifacts/home-loading',{recursive:true});
 await page.screenshot({path:'artifacts/home-loading/retrying.png'});
 allowLocation=true;
 await page.locator('.city-name').getByText('海口市',{exact:true}).waitFor();
 await page.locator('.date-invitation').first().waitFor();
 assert.equal(await page.locator('.location-guidance').count(),0,'data replaces loading without another click');
 assert(lookups>=2);
 // Exhausted retries offer a usable manual fallback, not an endless spinner.
 allowLocation=false;
 await page.evaluate(()=>localStorage.clear());
 await page.reload();
 await page.getByRole('button',{name:'重新定位',exact:true}).waitFor({timeout:10000});
 assert(await page.locator('.city-trigger').isEnabled());
 await page.setViewportSize({width:320,height:852});
 await page.locator('.settings-trigger').click();
 assert(await page.locator('main').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 const heading=await page.locator('.location-guidance').boundingBox(),button=await page.getByRole('button',{name:'重新定位',exact:true}).boundingBox();
 assert(button.y>=heading.y+heading.height,'large text guidance and action do not overlap');
 await page.screenshot({path:'artifacts/home-loading/fallback-large.png'});
  let releaseLookup,lookupStarted;
  const started=new Promise(resolve=>{lookupStarted=resolve});
  await context.route('**/api/v1/geo/location',async r=>{
   lookupStarted();
   await new Promise(resolve=>{releaseLookup=resolve});
   await r.fulfill({json:{locatedCity:'三亚市',scope:[]}});
  });
  await page.locator('.city-trigger').click();
  await page.getByRole('button',{name:'自动定位',exact:true}).click();
  await started;
  assert(await page.getByLabel('或者看看其他城市').isEnabled(),'manual city remains available during automatic lookup');
  await page.getByLabel('或者看看其他城市').selectOption('海口市');
  await page.getByRole('button',{name:'查看这个城市',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'detached'});
  await page.locator('.city-trigger').click();
  releaseLookup();
  await page.waitForTimeout(100);
  assert.equal(await page.locator('.city-name').innerText(),'海口市');
  assert(await page.getByRole('dialog').isVisible(),'superseded lookup must not close a newly opened city dialog');
 assert.deepEqual(errors,[]);
 console.log('PASS initial fetch retries, location retries, immediate feed display, bounded failure and large-text fallback');
} finally { await browser.close(); }


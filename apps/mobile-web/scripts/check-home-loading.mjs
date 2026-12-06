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
 await page.getByText('网络有些慢，正在重新加载…').waitFor();
 await page.getByText('网络有些慢，正在重新尝试。加载好后会自动显示。',{exact:true}).waitFor();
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
 assert.deepEqual(errors,[]);
 console.log('PASS initial fetch retries, location retries, immediate feed display, bounded failure and large-text fallback');
} finally { await browser.close(); }


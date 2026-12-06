import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({channel:'chrome', headless:true});
const base = process.env.MEETPAL_TEST_URL || 'http://127.0.0.1:4311';
try {
  const context = await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
  await context.addInitScript(() => {
    Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(_ok,fail){fail({code:1});}}});
  });
  let fail = true, delay = 0, snapshots = 0, lookups = 0;
  await context.route('**/api/v1/snapshot', async route => {
    snapshots++;
    if (fail) return route.abort();
    if (delay) await new Promise(resolve => setTimeout(resolve,delay));
    await route.continue();
  });
  await context.route('**/api/v1/geo/location', route => {
    lookups++;
    return fail ? route.abort() : route.fulfill({json:{locatedCity:'海口市',scope:[]}});
  });
  await context.route('https://api.ipify.org/**',route=>route.abort());
  const page = await context.newPage(), errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base);
  await page.getByRole('button',{name:'重新加载',exact:true}).waitFor();
  // The HTML is available, but initial API attempts fail until connectivity returns.
  await context.setOffline(true);
  fail=false;
  await context.setOffline(false);
  await page.locator('.date-invitation').first().waitFor();
  assert.equal(await page.locator('.city-name').innerText(),'海口市');
  const firstTitle = await page.locator('.date-invitation').first().innerText();
  fail=true;
  await context.setOffline(true);
  await page.waitForTimeout(5200);
  assert.equal(await page.locator('.date-invitation').first().innerText(),firstTitle);
  assert.equal(await page.locator('.city-name').innerText(),'海口市');
  fail=false;
  const before=snapshots;
  await context.setOffline(false);
  await page.waitForFunction(()=>!document.querySelector('.location-guidance'));
  await page.waitForTimeout(1200);
  assert(snapshots>before,'online automatically refreshes activities');
  // Slow responses must preserve the existing feed and eventually settle.
  delay=6500;
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await page.waitForTimeout(1000);
  assert.equal(await page.locator('.date-invitation').first().innerText(),firstTitle);
  await page.waitForTimeout(7000);
  delay=0;
  let timeoutStarted;
  const timeoutRequest = new Promise(resolve=>{timeoutStarted=resolve});
  await context.route('**/api/v1/snapshot', async route=>{
    timeoutStarted();
    await new Promise(resolve=>setTimeout(resolve,13000));
    await route.abort().catch(()=>{});
  }, {times:1});
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await timeoutRequest;
  await page.waitForTimeout(14000);
  assert.equal(await page.locator('.city-name').innerText(),'海口市');
  assert.equal(await page.locator('.date-invitation').first().innerText(),firstTitle);
  // Simulate background/foreground lifecycle and simultaneous focus events.
  const previous=lookups;
  await page.evaluate(()=>{
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  await page.waitForTimeout(1200);
  assert.equal(lookups,previous+1,'foreground events coalesce');
  await page.reload();
  await page.locator('.date-invitation').first().waitFor();
  assert.equal(await page.locator('.city-name').innerText(),'海口市');
  // Location exhaustion also recovers on online without manual intervention.
  await page.evaluate(()=>localStorage.clear());
  await context.unroute('**/api/v1/geo/location');
  let locateFail=true;
  await context.route('**/api/v1/geo/location',route=>locateFail?route.abort():route.fulfill({json:{locatedCity:'海口市',scope:[]}}));
  await page.reload();
  await page.getByRole('button',{name:'重新定位',exact:true}).waitFor({timeout:15000});
  await context.setOffline(true);
  locateFail=false;
  await context.setOffline(false);
  await page.locator('.date-invitation').first().waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS initial API recovery, offline retention, online refresh, weak network, foreground coalescing, reload and exhausted location recovery');
} finally { await browser.close(); }

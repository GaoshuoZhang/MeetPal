import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
const page=await context.newPage(),base='http://127.0.0.1:4311';
try {
 const s=await(await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 const a=s.activities.find(a=>a.destination && a.allowDestination); assert(a);
 s.identity=s.activities.find(x=>x.hostId!==a.hostId).hostId; a.registrations[s.identity]={meeting:"origin",attendance:"pending",at:s.now};
 s.notices=[1,2].map(i=>({id:`test-notice-${i}`,userId:s.identity,title:'您的反馈已有回复',body:'已收到您的反馈，请按更新后的时间会合。',href:`/me/records/${a.id}`,at:s.now}));
 await context.route('**/api/v1/snapshot',r=>r.fulfill({json:s}));
 let writes=0;
 await context.route('**/api/v1/commands',async r=>{const body=r.request().postDataJSON();assert.equal(body.action,'readNotices');writes++;for(const n of s.notices)if(body.args[0].includes(n.id))n.readAt=s.now;await r.fulfill({json:{ok:true}});});
 await fs.mkdir('artifacts/participant-notices',{recursive:true});
 for(const route of [`/activities/${a.id}`,`/me/records/${a.id}`]){
  await page.goto(base+route);await page.locator('.meet-info').waitFor();
  assert.equal(await page.getByText('查看我的活动记录',{exact:true}).count(),0);
  assert.equal(await page.locator('.meet-destination').count(),1);
  for(const width of [320,393]){await page.setViewportSize({width,height:852});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await page.screenshot({path:`artifacts/participant-notices/${route.includes('records')?'record':'detail'}.png`,fullPage:true});
 }
 await page.goto(base+'/me');await page.locator('.person-notices .unread-badge').waitFor();assert.deepEqual(await page.locator('.unread-badge').allTextContents(),['2','2']);
 await page.goto(base+'/me/notices');await page.locator('.notification-cards').waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('.unread-badge').length===0);
 assert.equal(await page.getByRole('button',{name:'全部已读'}).count(),0);assert.equal(writes,1);
 await page.screenshot({path:'artifacts/participant-notices/notices.png',fullPage:true});
 await page.reload();await page.locator('.notification-cards').waitFor();assert.equal(writes,1);assert.equal(await page.locator('.unread-badge').count(),0);
 await page.getByRole('link',{name:'查看详情'}).first().click();await page.waitForURL('**/me/records/'+a.id);
 console.log('PASS participant layout, badge parity, automatic read, reload and notice navigation (mocked writes)');
} finally {await browser.close();}

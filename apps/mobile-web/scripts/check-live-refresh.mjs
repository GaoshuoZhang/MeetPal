import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const c=await browser.newContext({viewport:{width:393,height:852},hasTouch:true}),p=await c.newPage(),base=process.env.MEETPAL_TEST_URL || 'http://127.0.0.1:4311';
 const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();s.identity=s.activities[0].hostId;s.notices=[];
 let requests=0;
 await c.route('**/api/v1/snapshot',r=>{requests++;return r.fulfill({json:s});});
 await p.goto(base+'/me');await p.locator('.person-notices').waitFor();await p.waitForTimeout(300);
 assert.equal(await p.locator('.unread-badge').count(),0);
 s.notices=[{id:'test-live',userId:s.identity,at:s.now,title:'测试通知',body:'测试',href:'/me'}];
 await p.locator('.person-notices .unread-badge').waitFor({timeout:7000});assert.equal(await p.locator('.unread-badge').count(),2);
 async function pull(dy){await p.locator('main').evaluate((el,dy)=>{const t=y=>new Touch({identifier:1,target:el,clientX:180,clientY:y});el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[t(100)]}));el.dispatchEvent(new TouchEvent('touchmove',{bubbles:true,cancelable:true,touches:[t(100+dy)]}));el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[]}));},dy);}
 for(const path of ['/me','/']){
  await p.goto(base+path);await p.locator('.pull-refresh').waitFor({state:'attached'});await p.waitForTimeout(300);
  const before=requests;await pull(30);await p.waitForTimeout(150);assert.equal(requests,before);
  const started=Date.now();await pull(160);await p.getByRole('status').filter({hasText:'加载中'}).waitFor();await p.waitForFunction(()=>document.querySelector('.pull-refresh')?.textContent==='已刷新');assert(Date.now()-started>=500);assert(requests>before);
  await p.waitForFunction(()=>document.querySelector('.pull-refresh')?.textContent==='');
  assert(await p.locator('.pull-refresh').evaluate(el=>parseFloat(getComputedStyle(el).height)>0),'collapse starts smoothly');
  await p.waitForTimeout(280);assert(await p.locator('.pull-refresh').evaluate(el=>el.getBoundingClientRect().height<1));
  const scrolled=await p.locator('main').evaluate(el=>{el.scrollTop=100;return el.scrollTop>0;});if(scrolled){await p.waitForTimeout(300);const mid=requests;await pull(160);await p.waitForTimeout(150);assert.equal(requests,mid);}
 }
 console.log('PASS badges update without reload; pull refresh on both pages; short and scrolled gestures ignored (browser touch simulation)');
}finally{await browser.close();}

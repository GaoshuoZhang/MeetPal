import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base=process.env.MEETPAL_TEST_BASE || 'http://127.0.0.1:14311';
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
const snapshot=await (await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
const activity=snapshot.activities[0], team=snapshot.teams[0];
assert(activity && team,'需要活动及小队测试数据');
snapshot.discoveryIds=[activity.id,team.id];
snapshot.discoveryCity='海口市';snapshot.discoveryFallback=null;
snapshot.geo={...snapshot.geo,mode:'precise',city:'海口市'};
await context.route('**/api/v1/snapshot',route=>route.fulfill({json:snapshot}));
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
try {
 for(const width of [320,360,393,768]) {
  await page.setViewportSize({width,height:852});
  await page.goto(base+'/');await page.locator('.discovery-title-row').waitFor();
  await page.evaluate(()=>document.documentElement.classList.add('large-text'));
  const heading=await page.locator('.discovery-title').evaluate(el=>({height:el.getBoundingClientRect().height,line:parseFloat(getComputedStyle(el).lineHeight),size:parseFloat(getComputedStyle(el).fontSize)}));
  assert(heading.size>=28 && heading.height<=heading.line*1.2,`首页标题在 ${width}px 应保持清楚且不多行: ${JSON.stringify(heading)} ${await page.locator('.discovery-title').innerText()}`);
  const sort=page.locator('.sort-toggle'); if(await sort.count()) {const b=await sort.boundingBox();assert(b.height>=44);}
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(width===393)await page.screenshot({path:'artifacts/large-layout-home.png'});
  for(const [kind,id] of [['activities',activity.id],['teams',team.id]]) {
   await page.goto(`${base}/${kind}/${id}`);const top=page.locator('.meeting-top').first();await top.waitFor();
   await page.evaluate(()=>document.documentElement.classList.add('large-text'));
   const geo=await top.evaluate(el=>{const d=el.querySelector('.meet-date').getBoundingClientRect(),t=el.querySelector('.meet-time').getBoundingClientRect(),c=el.querySelector('.detail-cover-button').getBoundingClientRect();return {date:d.toJSON(),time:t.toJSON(),cover:c.toJSON(),dateSize:parseFloat(getComputedStyle(el.querySelector('.meet-date')).fontSize),size:parseFloat(getComputedStyle(el.querySelector('.meet-time')).fontSize)};});
   assert(geo.size>=(kind==='activities'?56:40),`时间字号应易读 ${width}`);
   assert(geo.date.bottom<=geo.time.top+1 && geo.date.bottom<=geo.cover.top+1,`日期应位于时间及封面之上 ${kind} ${width}`);
   if(kind==='activities') {
    assert(geo.dateSize>=36,`活动日期应保持大字号 ${width}`);
    assert(geo.time.bottom<=geo.cover.top+1,`活动封面应位于时间下方 ${width}`);
    const topWidth=await top.evaluate(el=>el.getBoundingClientRect().width);
    assert(Math.abs(geo.cover.width-topWidth)<1 && geo.cover.height>=100,`活动封面应填满可用宽度 ${width}`);
   } else {
    assert(Math.abs((geo.time.top+geo.time.height/2)-(geo.cover.top+geo.cover.height/2))<2,`小队时间与封面应并排居中 ${width}`);
    assert(geo.time.right<=geo.cover.left,`小队时间与封面不应重叠 ${width}`);
   }
   assert(geo.cover.width>=44 && geo.cover.height>=44,`封面应可点 ${kind} ${width}`);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await top.locator('.detail-cover-button').click();const dialog=page.locator('dialog.cover-viewer');await dialog.waitFor();await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
   if(width===393 && kind==='activities'){await top.scrollIntoViewIfNeeded();await page.screenshot({path:'artifacts/large-layout-detail.png'});}
  }
 }
 for(const width of [320,393]) {
  await page.setViewportSize({width,height:852});
  snapshot.discoveryCity='海南省某某特别行政区';
  await page.goto(base+'/');await page.locator('.discovery-title-row').waitFor();
  await page.evaluate(()=>{document.documentElement.classList.add('large-text');document.body.style.zoom='1.25';});
  const geometry=await page.locator('.discovery-title-row').evaluate(el=>{const title=el.querySelector('.discovery-title').getBoundingClientRect(), button=el.querySelector('.sort-toggle')?.getBoundingClientRect();return {title:title.toJSON(),button:button?.toJSON()};});
  assert(geometry.title.left>=0 && geometry.title.right<=width+1,`长地名不应横向溢出 ${width}`);
  if(geometry.button)assert(geometry.title.bottom<=geometry.button.top+1 || geometry.title.right<=geometry.button.left+1,`长地名和排序按钮不能重叠 ${width}`);
  await page.evaluate(()=>{document.body.style.zoom='';});
 }
 assert.deepEqual(errors,[]);console.log('PASS 大字首页标题、活动与小队详情对齐、封面操作和窄屏布局');
}finally{await browser.close();}

import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { mockLocationServices } from './location-fixture.mjs';
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
const page=await context.newPage(),base='http://127.0.0.1:4311',before=process.argv.includes('--before');
await mockLocationServices(context,{ipCity:'海口市'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const snapshot=await (await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
const activity=snapshot.activities[0],team=snapshot.teams[0];
await page.route('**/api/v1/snapshot',r=>r.fulfill({json:snapshot}));
await fs.mkdir('artifacts/detail-polish',{recursive:true});
try {
 for(const [kind,item] of [['activities',activity],['teams',team]]){
  await page.goto(`${base}/${kind}/${item.id}`);await page.locator('.detail-title').waitFor();
  assert.equal(await page.locator(".art-label").count(),0);
  assert(await page.locator('.detail-body').evaluate(el=>{
    const title=el.querySelector('h1'),intro=el.querySelector('.detail-intro'),art=el.querySelector('.detail-cover-button');
    return !!(title.compareDocumentPosition(art)&Node.DOCUMENT_POSITION_FOLLOWING) && (!intro || !!(title.compareDocumentPosition(intro)&Node.DOCUMENT_POSITION_FOLLOWING) && !!(intro.compareDocumentPosition(art)&Node.DOCUMENT_POSITION_FOLLOWING));
  }));
  assert.equal(await page.getByText('加入后按计划见面，不用每次报名。',{exact:true}).count(),0);
  await page.screenshot({path:`artifacts/detail-polish/${kind}-${before?'before':'after'}.png`});
  if(before)continue;
  for(const [width,height] of [[320,852],[375,812],[393,852],[768,1024],[852,393]])for(const large of [false,true]){
   await page.setViewportSize({width,height});
   await page.evaluate(large=>document.documentElement.classList.toggle('large-text',large),large);
   assert(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   assert.equal(await page.locator('h1').count(),1);
   const control=page.locator('.detail-body button, .detail-body a');
   if(await control.count()) {await control.last().scrollIntoViewIfNeeded();assert(await control.last().isVisible());}
   const footer=page.locator('#form-footer .btn');
   if(await footer.count()) {
     const before=await footer.first().boundingBox();
     await page.locator('main').evaluate(el=>el.scrollTop=el.scrollHeight);
     const after=await footer.first().boundingBox();
     const nav=await page.locator('.tabbar').boundingBox();
     assert(before && after && nav && Math.abs(before.y-after.y)<1 && after.y+after.height<=nav.y);
   }
  }
  await page.locator('.detail-title').evaluate(el=>el.textContent='这是一个很长的小队或活动名称用来检查文字是否能够完整换行而不超出屏幕');
  await page.locator('.meet-place').evaluate(el=>el.textContent='集合地点包含很长的地址与楼栋信息ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789');
  assert(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  for(const button of await page.locator('.detail-body .btn').all()) {
    const box=await button.boundingBox(); assert(box && box.height>=44);
  }
  await page.setViewportSize({width:393,height:852});await page.evaluate(()=>document.documentElement.classList.remove('large-text'));
 }
 if(!before){
  snapshot.identity='review-member';snapshot.now='2026-12-05T09:00:00+08:00';
  activity.date='2099-01-01';activity.hidden=false;activity.status='open';
  activity.registrationCount=activity.capacity || 8;activity.capacity=activity.registrationCount;
  await page.goto(`${base}/activities/${activity.id}`);
  await page.getByRole('button',{name:'已满员，暂不能报名',exact:true}).waitFor();
  assert(await page.getByRole('button',{name:'已满员，暂不能报名',exact:true}).isDisabled());
  assert.equal(await page.getByText('查看我的会合安排',{exact:true}).count(),0);
  activity.registrations[snapshot.identity]={meeting:'origin',attendance:'pending'};
  await page.reload();await page.getByRole('button',{name:'取消报名',exact:true}).waitFor();
  assert.equal(await page.getByText('查看我的会合安排',{exact:true}).count(),0);
  await page.getByRole('button',{name:'取消报名',exact:true}).click();
  await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
  assert(await page.getByRole('button',{name:'取消报名',exact:true}).evaluate(el=>el===document.activeElement));
  team.members[snapshot.identity]='2026-01-01T00:00:00+08:00';team.memberCount=15;
  snapshot.proposals=[{id:'review-pending',teamId:team.id,status:'pending'}];
  await page.goto(`${base}/teams/${team.id}`);
  await page.getByRole('button',{name:'待当前提议完成',exact:true}).waitFor();
  await page.getByRole('button',{name:'离开小队',exact:true}).click();
  await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
  assert(await page.getByRole('button',{name:'离开小队',exact:true}).evaluate(el=>el===document.activeElement));
  const colors=await page.locator('.meet-info').evaluate(el=>{
    // The morphable panel paints its background on a separate surface layer.
    const surface=el.querySelector(':scope > .invitation-panel-surface') || el;
    return {bg:getComputedStyle(surface).backgroundColor,ink:getComputedStyle(el.querySelector('.meet-place')).color,muted:getComputedStyle(el.querySelector('.muted')).color};
  });
  const background=colors.bg.match(/[\d.]+/g).map(Number);
  assert(background.length===3 || background[3]===1,'Contrast must use an opaque rendered panel surface');
  const luminance=color=>{const c=color.match(/\d+/g).slice(0,3).map(n=>{const v=Number(n)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
  for(const key of ['ink','muted']){const a=luminance(colors[key]),b=luminance(colors.bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);assert(ratio>=4.5,`${key} contrast ${ratio.toFixed(2)} against ${colors.bg}`);console.log(`${key} contrast ${ratio.toFixed(2)}:1`);}
  await page.goto(`${base}/teams/not-found`);await page.getByText('这个小队暂时找不到了').waitFor();
  await page.goto(`${base}/activities/not-found`);await page.getByText('这个活动暂时找不到了').waitFor();
 }
 assert.deepEqual(errors,[]);console.log(`PASS ${before?'baseline captures':'detail layouts, controls and large text'}; no business mutations`);
}finally{await browser.close();}

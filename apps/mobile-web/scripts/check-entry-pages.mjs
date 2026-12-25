import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { mockLocationServices } from './location-fixture.mjs';
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
const page=await context.newPage(),base=process.env.MEETPAL_TEST_BASE || 'http://127.0.0.1:4311';
await mockLocationServices(context,{ipCity:'海口市'});
const original=await (await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
let snapshot=structuredClone(original);
snapshot.settings={...snapshot.settings,aiInvitation:{...snapshot.settings?.aiInvitation,enabled:true}};
await page.route('**/api/v1/snapshot',r=>r.fulfill({json:snapshot}));
await page.route('**/api/v1/auth/logout',r=>r.fulfill({status:503,json:{message:'退出未完成，请重试。'}}));
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const go=async route=>{await page.goto(base+route);await page.locator('h1').waitFor();};
await fs.mkdir('artifacts/entry-pages',{recursive:true});
try{
 await go('/start');await page.screenshot({path:'artifacts/entry-pages/start.png'});
 const voice=page.getByRole('link',{name:'用语音发起活动',exact:true});
 assert(await voice.isVisible());assert.equal(await voice.getAttribute('href'),'/start/voice');
 const firstVoiceBox=await voice.boundingBox(), tabBox=await page.getByRole('navigation',{name:'主要导航'}).boundingBox();
 assert(firstVoiceBox.y + firstVoiceBox.height <= tabBox.y + 1);
 await page.locator('.screen-content').evaluate(el=>{el.scrollTop=el.scrollHeight;});
 const scrolledVoiceBox=await voice.boundingBox();assert(Math.abs(scrolledVoiceBox.y-firstVoiceBox.y)<1, '语音入口应固定在底部');
 await page.locator('.screen-content').evaluate(el=>{el.scrollTop=0;});
 assert.equal(await page.getByText('和老友帮一起填写邀约').count(),0);
 assert.equal(await page.locator('.voice-start-panel').count(),0);
 assert.equal(await page.getByText('想偶尔约一次，还是固定相聚？').count(),0);
 assert.equal(await page.locator('.start-card-arrow').count(),2);
 assert.equal(await page.locator('.start-invitation-foot').count(),0);
 snapshot.settings.aiInvitation.enabled=false;await go('/start');
 assert.equal(await page.getByRole('link',{name:'用语音发起活动',exact:true}).count(),0);
 snapshot.settings.aiInvitation.enabled=true;await go('/start');
 await page.getByRole('link',{name:'用语音发起活动',exact:true}).focus();
 await page.keyboard.press('Enter');await page.waitForURL('**/start/voice');
 await go('/start');
 const cards=await page.locator('.start-invitation').all();assert.equal(cards.length,2);
 const pairs=await Promise.all(cards.map(card=>card.evaluate(el=>({bg:getComputedStyle(el).backgroundColor,title:getComputedStyle(el.querySelector('h2')).color,body:getComputedStyle(el.querySelector('.start-description')).color}))));
 const lum=c=>{const v=c.match(/\d+/g).slice(0,3).map(n=>{const x=+n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return v[0]*.2126+v[1]*.7152+v[2]*.0722;};
 for(const [index,pair] of pairs.entries())for(const key of ['title','body']){const a=lum(pair[key]),b=lum(pair.bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);assert(ratio>=4.5,`card ${index+1} ${key} contrast ${ratio.toFixed(2)}`);console.log(`card ${index+1} ${key} contrast ${ratio.toFixed(2)}:1`);}
 for(const [name,path] of [['发起一次活动','/start/activity'],['建一个小队','/start/team']]){
  await go('/start');const link=page.getByRole('link',{name:new RegExp(name)});
  await link.focus();assert.notEqual(await link.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  await page.keyboard.press('Enter');await page.waitForURL('**'+path);
 }
 await go('/me');await page.getByRole('button',{name:'登录/注册',exact:true}).click();
 await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
 assert(await page.getByRole('button',{name:'登录/注册',exact:true}).evaluate(el=>el===document.activeElement));
 snapshot={...original,settings:{...original.settings,aiInvitation:{...original.settings?.aiInvitation,enabled:true}},identity:'entry-review',names:{...original.names,'entry-review':'林阿姨'},profile:{id:'entry-review',name:'林阿姨',avatar:'sun',phone:'13800138000',isDemo:true}};
 await go('/me');assert.match(await page.locator('.me-hub').innerText(),/已加入 0 个小队/);
 assert.match(await page.locator('.me-hub').innerText(),/已报名或发起 0 场活动/);
 await page.screenshot({path:'artifacts/entry-pages/me.png'});
 assert.doesNotMatch(await page.locator('.me-hub').innerText(),/下次见面，在这里找回|编辑个人资料|消息与反馈|安排变化和反馈进展/);
 for(const target of ['.person-profile .profile-avatar','.person-profile h1']){
  await go('/me');await page.locator(target).click();await page.waitForURL('**/me/profile');
 }
 for(const [name,path] of [['我的小队','/me/teams'],['活动记录','/me/records'],['通知','/me/notices'],['编辑个人资料','/me/profile']]){
  await go('/me');await page.getByRole('link',{name:new RegExp(name)}).click();await page.waitForURL('**'+path);
 }
 await go('/me');await page.getByRole('button',{name:'退出登录',exact:true}).click();await page.getByText('退出未完成，请重试。').waitFor();
 assert(await page.getByRole('button',{name:'退出登录',exact:true}).isEnabled());
 for(const route of ['/start','/me'])for(const width of [320,393,768])for(const large of [false,true]){
  await page.setViewportSize({width,height:852});await go(route);
  await page.evaluate(on=>document.documentElement.classList.toggle('large-text',on),large);
  assert(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  if(route==='/start' && large){
   const button=page.getByRole('link',{name:'用语音发起活动',exact:true});
   assert(await button.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=22));
   assert(await button.evaluate(el=>el.scrollHeight<=el.clientHeight+1));
   assert((await button.boundingBox()).height<=72, '大字模式下语音入口保持紧凑');
  }
  if(route==='/me'){
   const profile=await page.locator('.person-profile').boundingBox(),bell=await page.locator('.person-notices').boundingBox();
   assert(bell.width>=44 && bell.height>=44 && profile.x+profile.width<=bell.x);
   await page.locator('.person-notices').focus();
   assert.notEqual(await page.locator('.person-notices').evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  }
  for(const link of await page.locator('.content-pad a').all()){
   await link.scrollIntoViewIfNeeded();assert(await link.isVisible());const b=await link.boundingBox();assert(b.height>=24);
  }
 }
 for(const [width,height] of [[320,568],[320,640],[360,640],[393,700]])for(const large of [false,true]){
  await page.setViewportSize({width,height});await go('/start');
  await page.evaluate(on=>document.documentElement.classList.toggle('large-text',on),large);
  assert(await page.locator('.screen-content').evaluate(el=>el.scrollHeight<=el.clientHeight+1), `发起页应完整显示: ${width}x${height} large=${large}`);
  for(const card of await page.locator('.start-invitation').all()) assert(await card.evaluate(el=>{const box=el.getBoundingClientRect();return [...el.querySelectorAll('h2,p')].every(n=>n.getBoundingClientRect().bottom<=box.bottom+1);}),`卡片文字不得裁切: ${width}x${height} large=${large}`);
 }
 await page.setViewportSize({width:393,height:852});await go('/start');
 await page.evaluate(()=>document.documentElement.classList.remove('large-text'));
 const filling=await page.locator('.start-hub').evaluate(el=>{const hub=el.getBoundingClientRect(),items=[...el.querySelectorAll('.start-invitation')].map(x=>x.getBoundingClientRect());return {bottom:hub.bottom,last:items[1].bottom,heights:items.map(x=>x.height)};});
 assert(filling.bottom-filling.last<20 && Math.abs(filling.heights[0]-filling.heights[1])<2,'两张卡片应均分并填满可用空间');
 await page.evaluate(()=>document.documentElement.classList.add('large-text'));
 const largeFilling=await page.locator('.start-hub').evaluate(el=>{const hub=el.getBoundingClientRect(),items=[...el.querySelectorAll('.start-invitation')].map(x=>x.getBoundingClientRect()),img=el.querySelector('.start-scene').getBoundingClientRect(),body=el.querySelector('.start-invitation-body').getBoundingClientRect();return {bottom:hub.bottom,last:items[1].bottom,heights:items.map(x=>x.height),img:img.toJSON(),body:body.toJSON()};});
 assert(largeFilling.bottom-largeFilling.last<20 && Math.abs(largeFilling.heights[0]-largeFilling.heights[1])<2,'大字卡片应均分并填满可用空间');
 assert(largeFilling.img.bottom<=largeFilling.body.top+1 && largeFilling.img.width>250,'大字卡片图片应位于上方且铺满宽度');
 assert(await page.locator('.screen-content').evaluate(el=>el.scrollHeight<=el.clientHeight+1),'大字发起页不应滚动');
 assert.deepEqual(errors,[]);console.log('PASS entry links, compact start page, keyboard, guest login, zero counts, logout failure, narrow/large layouts; logout mocked');
}finally{await browser.close();}

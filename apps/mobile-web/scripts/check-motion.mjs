import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',headless:true});
const c=await b.newContext({viewport:{width:393,height:852}});
const p=await c.newPage(),base=process.env.MEETPAL_TEST_URL || 'http://127.0.0.1:4311',errors=[];
p.on('pageerror',e=>errors.push(e.message));
await c.addInitScript(()=>{
 window.motion=[];
 const original=document.startViewTransition?.bind(document);
 if(original)document.startViewTransition=(options)=>{
  const entry={types:[...(options.types||[])],animations:[]};window.motion.push(entry);
  const result=original(options);
  result.ready.then(()=>entry.animations=document.getAnimations().map(a=>({name:a.animationName,pseudo:a.effect?.pseudoElement}))).catch(e=>entry.error=String(e));
  return result;
 };
});
try{
 const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 const a=s.activities[0],t=s.teams[0];s.identity='motion-user';s.now='2026-12-01T00:00:00+08:00';
 Object.assign(a,{date:'2026-12-20',hidden:false,status:'open',registrations:{},registrationCount:0,capacity:6});
 Object.assign(t,{hidden:false,members:{},memberCount:2});
 let writes=0;
 await c.route('**/api/v1/**',async r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.endsWith('/snapshot'))return r.fulfill({json:s});
  if(path.endsWith('/registration')){writes++;await new Promise(r=>setTimeout(r,400));a.registrations[s.identity]={meeting:'origin',attendance:'pending'};a.registrationCount=1;return r.fulfill({json:{result:'ok'}});}
  if(path.endsWith('/membership')){writes++;await new Promise(r=>setTimeout(r,400));t.members[s.identity]=s.now;return r.fulfill({json:{result:'ok'}});}
  if(r.request().method()!=='GET')return r.fulfill({json:{result:'ok'}});
  return r.fallback();
 });
 await p.goto(base);await p.locator('.date-invitation').first().waitFor();
 for(const large of [false,true]){await p.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);for(const width of [320,393]){await p.setViewportSize({width,height:852});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}}
 await p.evaluate(()=>document.documentElement.classList.remove('large-text'));
 const numbers=await p.locator('.date-invitation').first().evaluate(e=>['.date-number','.indexed-time'].map(s=>{const n=e.querySelector(s),c=getComputedStyle(n);return{size:c.fontSize,weight:c.fontWeight,top:n.getBoundingClientRect().top};}));assert.equal(numbers[0].size,numbers[1].size);assert.equal(numbers[0].weight,numbers[1].weight);assert(Math.abs(numbers[0].top-numbers[1].top)<1);
 console.log('PASS normal / large text layout and number alignment');
 await p.locator('.date-invitation').first().click();await p.locator('.detail-title').waitFor();await p.waitForTimeout(450);
 assert(await p.evaluate(()=>window.motion.some(m=>m.types.includes('invitation-open') && m.animations.length>0)));
 assert(await p.evaluate(()=>window.motion.some(m=>m.animations.some(a=>a.pseudo?.includes('title-invitation-')))));console.log('PASS shared invitation title morph');
 await p.getByRole('button',{name:'返回',exact:true}).click();await p.locator('.date-invitation').first().waitFor();await p.waitForTimeout(400);
 await p.getByRole('navigation').getByRole('link',{name:'发起',exact:true}).click();await p.waitForURL('**/start');await p.waitForTimeout(350);
 await p.goBack();await p.waitForTimeout(400);
 assert(await p.evaluate(()=>window.motion.filter(m=>m.animations.length).length>=4));console.log('PASS app back, browser back and lateral animations');
 assert(await p.evaluate(()=>window.motion.some(m=>m.types.includes('lateral'))));
 await p.goto(base+'/activities/'+a.id);
 const cover=p.getByRole('button',{name:/封面大图/});await cover.click();await p.getByRole('dialog').waitFor();assert.match(await p.getByRole('dialog').evaluate(e=>getComputedStyle(e).animationName),/page-fade/);
 await p.keyboard.press('Escape');await p.getByRole('dialog').waitFor({state:'detached'});
 await p.getByRole('button',{name:'我要报名',exact:true}).click();await p.locator('[aria-busy="true"]').waitFor();assert.equal(await p.locator('[aria-busy="true"]').isDisabled(),true);
 await p.getByText('报名成功',{exact:true}).waitFor();await p.getByRole('button',{name:'取消报名',exact:true}).waitFor();
 await p.goto(base+'/teams/'+t.id);await p.getByRole('button',{name:'加入小队，保存计划',exact:true}).click();await p.getByRole('button',{name:'正在加入…',exact:true}).waitFor();await p.getByText('已加入，可在“我的小队”查看。',{exact:true}).waitFor();
 assert.equal(writes,2);assert.deepEqual(errors,[]);
 console.log('PASS navigation, cover open/close, registration and team join (mock writes)');
 await p.emulateMedia({reducedMotion:'reduce'});await p.getByRole('button',{name:/封面大图/}).click();assert.equal(await p.getByRole('dialog').evaluate(e=>getComputedStyle(e).animationName),'none');await p.keyboard.press('Escape');await p.getByRole('dialog').waitFor({state:'detached'});
 await p.evaluate(()=>document.startViewTransition=undefined);await p.getByRole('button',{name:'返回',exact:true}).click();await p.waitForURL(base+'/me');console.log('PASS reduced motion and unsupported API navigation');
}finally{await b.close();}

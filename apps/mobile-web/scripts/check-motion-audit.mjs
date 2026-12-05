import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.MEETPAL_TEST_URL||'http://127.0.0.1:4311';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:393,height:852},hasTouch:true});
 const page=await context.newPage();page.setDefaultTimeout(6000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const s=await(await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 const a=s.activities.find(a=>a.placeLocation.city==='海口市'),t=s.teams[0];s.identity=a.hostId;t.members[s.identity]=new Date(Date.parse(s.now)-20*86400000).toISOString();
 s.profile={id:s.identity,name:'动画审查用户',phone:null,avatar:'leaf',isDemo:true};s.notices=[];
 await context.route('**/api/v1/**',r=>{
  if(r.request().url().endsWith('/snapshot'))return r.fulfill({json:s});
  if(r.request().method()!=='GET')return r.fulfill({json:{result:'ok'}});
  if(r.request().url().includes('/drafts/'))return r.fulfill({json:{data:null}});
  return r.fallback();
 });
 await context.addInitScript(()=>{
  document.addEventListener('click',e=>{if(e.target.closest?.('.date-invitation'))window.originScroll=document.querySelector('main').scrollTop;},true);window.motion=[];const native=document.startViewTransition?.bind(document);
  if(native)document.startViewTransition=options=>{const event={types:options.types||[]};window.motion.push(event);const vt=native(options);vt.ready.then(()=>event.pseudos=document.getAnimations().map(a=>a.effect?.pseudoElement).filter(Boolean)).catch(e=>{if(e.name!=='AbortError')event.error=e.message;});return vt;};
 });
 for(const large of [false,true]){
  await page.goto(base);await page.locator('.date-invitation').first().waitFor();await page.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
  await page.getByRole('button',{name:'下一页',exact:true}).click();await page.getByRole('button',{name:'下一页',exact:true}).click();
  const card=page.locator('.date-invitation').nth(2),href=await card.getAttribute('href');await card.scrollIntoViewIfNeeded();const scroll=await page.locator('main').evaluate(e=>e.scrollTop);
  for(const browserBack of [false,true]){
   await page.locator(`.date-invitation[href="${href}"]`).click();await page.waitForTimeout(500);
   if(browserBack)await page.goBack();else await page.getByRole('button',{name:'返回',exact:true}).click();
   await page.waitForTimeout(550);assert.equal(await page.locator('.feed-pagination span').textContent(),'3 / 4');
   assert.equal(await page.locator(`.date-invitation[href="${href}"]`).count(),1);
   const actualScroll=await page.locator('main').evaluate(e=>e.scrollTop);assert(Math.abs(actualScroll-(await page.evaluate(()=>window.originScroll)))<2,JSON.stringify({large,browserBack,scroll,actualScroll}));
  }
 }
 const routes=['/start','/start/activity','/start/team','/me','/me/profile','/me/teams','/me/records','/me/notices',`/activities/${a.id}`,`/teams/${t.id}`,`/teams/${t.id}/edit`,`/manage/activities/${a.id}`,`/me/records/${a.id}`,'/not-a-real-route'];
 for(const path of routes){
  await page.goto(base+path);await page.locator('h1').first().waitFor();await page.waitForTimeout(100);
  await page.getByRole('navigation',{name:'主要导航'}).getByRole('link',{name:'发起',exact:true}).click();await page.waitForURL('**/start');await page.waitForTimeout(280);
  const last=await page.evaluate(()=>window.motion.at(-1));assert(!last?.error,JSON.stringify(last));
  assert(!last?.pseudos?.some(p=>/invitation-|cover--/.test(p)),`${path} must not share elements with start`);
  assert.equal(await page.locator('#form-footer').textContent(),'');
 }
 // Activity records reuse meeting UI, but must never pair its text/panel with detail.
 const registered=s.activities.find(x=>x.id!==a.id);registered.registrations[s.identity]={meeting:'origin',attendance:'pending'};
 await page.goto(base+`/me/records/${registered.id}`);await page.locator(`a[href='/activities/${registered.id}']`).click();await page.waitForTimeout(500);
 assert(!await page.evaluate(()=>window.motion.at(-1)?.pseudos?.some(p=>/::view-transition-group\(invitation-|(?:month|day|weekday|time|place-origin|panel|panel-content)-invitation-|cover--/.test(p))),'record to detail must use only basic page reveal');
 await page.getByRole('button',{name:'返回',exact:true}).click();await page.waitForTimeout(400);assert(!await page.evaluate(()=>window.motion.at(-1)?.pseudos?.some(p=>/::view-transition-group\(invitation-|(?:month|day|weekday|time|place-origin|panel|panel-content)-invitation-|cover--/.test(p))),'detail to record must not morph the meeting panel');
 // A browser back during the 100ms detail action exit supersedes the old click.
 await page.goto(base+'/start');await page.getByRole('navigation',{name:'主要导航'}).getByRole('link',{name:'活动',exact:true}).click();await page.locator('.date-invitation').first().waitFor();await page.locator('.date-invitation').first().click();await page.waitForTimeout(500);
 await page.getByRole('navigation',{name:'主要导航'}).getByRole('link',{name:'我的',exact:true}).evaluate(e=>e.click());await page.goBack();await page.waitForTimeout(600);assert.equal(new URL(page.url()).pathname,'/','stale delayed navigation must not override browser history');
 // A navigation during an in-flight refresh must not leave a spinner on return.
 await page.goto(base);await page.locator('.date-invitation').first().waitFor();
 await page.locator('main').evaluate(el=>{el.scrollTop=0;const touch=y=>new Touch({identifier:1,target:el,clientX:180,clientY:y});el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[touch(100)]}));el.dispatchEvent(new TouchEvent('touchmove',{bubbles:true,cancelable:true,touches:[touch(270)]}));el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[]}));});
 await page.getByRole('navigation',{name:'主要导航'}).getByRole('link',{name:'发起',exact:true}).click();await page.waitForURL('**/start');await page.goBack();await page.waitForTimeout(1800);assert.equal(await page.locator('.pull-refresh').textContent(),'');
 assert.deepEqual(errors,[]);
 console.log('PASS page 3 return and browser history in normal/large text; all 14 route exits; no unrelated shared elements or residual footer; refresh interruption. API writes mocked.');
}finally{await browser.close();}

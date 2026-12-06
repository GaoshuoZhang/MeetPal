import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
const base='http://127.0.0.1:4311',p=await context.newPage();
const snapshot=await(await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
const user=snapshot.activities[0].hostId;snapshot.identity=user;
const activity=snapshot.activities.find(a=>a.status==='open')||snapshot.activities[0];
activity.accessibility=['轮椅友好','其它残障友好'];activity.durationHours=2;
const team=snapshot.teams[0];team.members[user]=snapshot.now;
await context.addInitScript(()=>{Object.keys(localStorage).filter(k=>k.startsWith('meetpal-drafts')).forEach(k=>localStorage.removeItem(k));localStorage.setItem('meetpal-large-text','1');localStorage.setItem('meetpal-city','海口市')});
let currentDraft=null;
await context.route('**/api/v1/**',async r=>{const path=new URL(r.request().url()).pathname;if(path.endsWith('/snapshot'))return r.fulfill({json:snapshot});if(path.includes('/me/drafts/'))return r.fulfill({json:{data:currentDraft,updatedAt:null}});if(path.endsWith('/geo/location'))return r.fulfill({json:{locatedCity:'海口市',scope:[]}});if(r.request().method()!=='GET')return r.fulfill({json:{}});return r.fallback();});
const dir='artifacts/large-interface/after';await fs.mkdir(dir,{recursive:true});
const errors=[];p.on('pageerror',e=>errors.push(e.message));
const results=[];
async function capture(name){
 await p.screenshot({path:`${dir}/${name}.png`});
 const overflow=await p.evaluate(()=>[...document.querySelectorAll('.screen-content *,dialog[open] *')].filter(e=>{
  // The carousel intentionally clips adjacent slides; inspect the first card separately.
  if(e.closest('.upcoming-track'))return false;
  const r=e.getBoundingClientRect(),s=getComputedStyle(e);
  return r.width>0&&s.position!=='absolute'&&(r.right>innerWidth+1||r.left< -1);
 }).map(e=>({tag:e.tagName,cls:e.className,text:e.textContent.slice(0,55)})));
 results.push({name,overflow});assert.deepEqual(overflow,[],name);
 for(const selector of ['.meet-time','.indexed-time','.upcoming-card:first-child .upcoming-time strong']){
  for(const el of await p.locator(selector).all())assert(await el.evaluate(e=>e.scrollWidth<=e.clientWidth+1),`${name}: ${selector} fits`);
 }
}
for(const width of [393,320]) {await p.setViewportSize({width,height:852});for(const [name,path] of [['home','/'],['activity','/activities/'+activity.id],['team','/teams/'+team.id],['start','/start'],['me','/me'],['records','/me/records']]){await p.goto(base+path);await p.locator('.app').waitFor();await p.waitForTimeout(250);if(name==='activity'||name==='team')await p.locator('.meeting-top').first().scrollIntoViewIfNeeded();if(name==='me')await p.locator('.upcoming-card').first().scrollIntoViewIfNeeded();await capture(`${name}-${width}`)}
const venue=activity.placeLocation;
for(const kind of ['activity','team'])for(const step of (kind==='activity'?[1,2,3,4,5,6]:[1,2,3,4])){
 const draft={id:crypto.randomUUID(),kind,step,title:'一起去公园看看花',description:'慢慢走，边走边聊。',place:venue.name,placeLocation:venue,time:'09:00',date:'2099-01-01',cycle:{kind:'weekly',calendar:'solar',days:[2]},recognition:'在入口处等候',capacity:'8',duration:'',effort:'轻度',cost:'免费',trip:true,destination:venue.name,destinationLocation:venue,arrival:'10:00',destinationRecognition:'在入口处会合',allowDestination:true};
 currentDraft=draft; await p.evaluate(({user,draft,kind})=>localStorage.setItem(`meetpal-drafts-v2:${user}`,JSON.stringify({[`${user}:${kind}`]:draft})),{user,draft,kind});await p.goto(base+'/start/'+kind);await p.locator('.app').waitFor();await p.waitForTimeout(150);await capture(`${kind}-step${step}-${width}`); if(kind==="activity" && step===5){for(const selector of [".duration-choice",".accessibility-choice"]){if(await p.locator(selector).count()){await p.locator(selector).scrollIntoViewIfNeeded();await capture(`${kind}-${selector.slice(1)}-${width}`)}}}
}
await p.goto(base);await p.locator('.city-trigger').click();await capture('city-'+width);
const close=p.locator('dialog[open] .close-button');
assert(await close.getAttribute('aria-label'),'close button has accessible name');
const heading=await p.locator('dialog[open] .modal-heading h2').boundingBox(),button=await close.boundingBox();
assert(button.x>=heading.x+heading.width,'close button stays beside heading');
await p.keyboard.press('Escape');assert.equal(await p.locator('dialog[open]').count(),0);
assert(await p.locator('.city-trigger').evaluate(e=>e===document.activeElement),'dialog restores focus');
}
for(const width of [320,393,768]){
 await p.setViewportSize({width,height:852});await p.goto(base);
 await p.locator('.settings-trigger').click();
 await capture('normal-'+width);
 assert.equal(await p.evaluate(()=>getComputedStyle(document.documentElement).fontSize),'18px');
 for(const large of [false,true]){
  await p.goto(base+'/activities/'+activity.id);await p.locator('.participation-summary').waitFor();
  if(!large)await p.locator('.settings-trigger').click();
  await p.locator('.participation-summary').scrollIntoViewIfNeeded();
  await capture(`participation-${large?'large':'normal'}-${width}`);
  assert(await p.locator('.participation-summary dt').evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height<=parseFloat(getComputedStyle(el).lineHeight)+1)),'labels remain one line');
 }
}
assert.deepEqual(errors,[]);
console.log(JSON.stringify({screens:results.length,errors},null,2));await fs.writeFile(dir+'/results.json',JSON.stringify({results,errors},null,2));await browser.close();




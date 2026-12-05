import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const b=await chromium.launch({channel:'chrome',headless:true});const c=await b.newContext({viewport:{width:393,height:852}});const p=await c.newPage(),base=process.env.MEETPAL_TEST_URL || 'http://127.0.0.1:4311',errors=[];
p.on('pageerror',e=>errors.push(e.message));
await c.addInitScript(()=>{window.envelopes=[];window.hold=false;const native=document.startViewTransition.bind(document);document.startViewTransition=options=>{const vt=native(options);vt.ready.then(async()=>{await new Promise(requestAnimationFrame);const animations=document.getAnimations();const sheet=animations.find(a=>a.effect?.pseudoElement?.startsWith('::view-transition-group(invitation-'));if(sheet){window.envelopes.push({keyframes:sheet.effect.getKeyframes(),duration:sheet.effect.getTiming().duration,participants:animations.map(a=>a.effect?.pseudoElement),textScales:animations.filter(a=>a.effect?.pseudoElement?.includes('title-invitation-')).map(a=>a.effect.getKeyframes().map(k=>k.scale).filter(Boolean)).filter(a=>a.length),types:[...(options.types||[])]});if(window.hold){window.held=animations;animations.forEach(a=>a.pause());}}}).catch(e=>window.envelopes.push({error:String(e)}));return vt;};});
try{
const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();s.now='2026-12-01T00:00:00+08:00';const fixtures=s.activities.slice(0,3);s.discoveryIds=fixtures.map(a=>a.id);s.teams=[];fixtures.forEach((a,i)=>Object.assign(a,{date:'2026-12-20',time:['07:00','08:00','09:00'][i],title:'海边慢走一小时',description:'沿着步道慢慢走，途中一起休息。',capacity:6,registrationCount:1,registrations:{},status:'open',destination:undefined,allowDestination:false,recognition:'在入口附近等候'}));for(const a of s.activities){a.placeLocation={...a.placeLocation,address:'海南省海口市秀英区海秀路交叉口北侧300米'};}await c.route('**/api/v1/snapshot',r=>r.fulfill({json:s}));await p.goto(base);await p.locator('.date-invitation').first().waitFor();
await fs.mkdir('artifacts/invitation-motion',{recursive:true});
const card=p.locator('.date-invitation').nth(2);await card.scrollIntoViewIfNeeded();const href=await card.getAttribute('href');const scroll=await p.locator('.screen-content').evaluate(e=>e.scrollTop);const origin=await card.boundingBox();
await p.evaluate(()=>window.hold=true);await card.click();await p.waitForFunction(()=>window.held?.length);
await p.evaluate(()=>window.held.forEach(a=>a.currentTime=210));
const layers=await p.evaluate(()=>{const get=part=>{const a=window.held.find(a=>a.effect?.pseudoElement?.startsWith('::view-transition-group('+part));const c=getComputedStyle(document.documentElement,a.effect.pseudoElement);return {z:Number(c.zIndex),border:c.borderTopWidth};};return {panel:get('panel-invitation-'),text:get('title-invitation-'),cover:get('cover--')};});assert(layers.panel.z<layers.cover.z&&layers.cover.z<layers.text.z);assert.equal(layers.panel.border,'1px');
await p.screenshot({path:'artifacts/invitation-motion/open-mid.png'});
await p.evaluate(()=>window.held.forEach(a=>a.currentTime=380));
const foreground=await p.evaluate(()=>{const a=window.held.find(a=>a.effect?.pseudoElement?.startsWith('::view-transition-group(panel-content-'));const pseudo=a.effect.pseudoElement;const name=pseudo.slice(pseudo.indexOf('(')+1,-1);return {z:Number(getComputedStyle(document.documentElement,pseudo).zIndex),opacity:Number(getComputedStyle(document.documentElement,'::view-transition-new('+name+')').opacity)};});assert(foreground.z>layers.panel.z);assert.equal(foreground.opacity,1);await p.screenshot({path:'artifacts/invitation-motion/open-late.png'});
await p.evaluate(()=>{window.hold=false;window.held.forEach(a=>a.finish());window.held=null;});await p.waitForURL('**'+href);await p.waitForTimeout(80);
await p.screenshot({path:'artifacts/invitation-motion/detail.png'});
await p.locator('.screen-content').evaluate(e=>e.scrollTop=70);
await p.evaluate(()=>window.hold=true);await p.getByRole('button',{name:'返回',exact:true}).click();await p.waitForFunction(()=>window.held?.length);
await p.evaluate(()=>window.held.forEach(a=>a.currentTime=210));await p.screenshot({path:'artifacts/invitation-motion/close-mid.png'});
await p.evaluate(()=>{window.hold=false;window.held.forEach(a=>a.finish());window.held=null;});await p.waitForURL(base+'/');await p.waitForTimeout(80);
assert(Math.abs(await p.locator('.screen-content').evaluate(e=>e.scrollTop)-scroll)<2);
const end=await p.locator(`.date-invitation[href="${href}"]`).boundingBox();assert(Math.abs(end.y-origin.y)<2);
const frames=await p.evaluate(()=>window.envelopes);assert(frames.length>=2);assert(frames.every(f=>!f.error));assert.equal(frames[0].duration,440);assert.equal(frames[1].duration,440);assert(frames.every(f=>f.participants.some(p=>p?.includes('title-invitation-'))));for(const part of ['cover--','kind-invitation-','place-origin-invitation-','month-invitation-','day-invitation-','weekday-invitation-','time-invitation-','host-invitation-','capacity-invitation-','panel-invitation-'])assert(frames[0].participants.some(p=>p?.includes(part)),part);console.log('title scales',JSON.stringify(frames.map(f=>f.textScales)));assert(frames.every(f=>f.textScales.some(a=>a.some(s=>s!=='1'))));
// Browser history and large text use the same shared title and sheet.
await p.evaluate(()=>document.documentElement.classList.add('large-text'));
await p.locator(`.date-invitation[href="${href}"]`).click();await p.waitForURL('**'+href);await p.waitForTimeout(500);await p.goBack();await p.waitForURL(base+'/');await p.waitForTimeout(500);
assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
await p.emulateMedia({reducedMotion:'reduce'});await p.locator(`.date-invitation[href="${href}"]`).click();await p.waitForURL('**'+href);await p.waitForTimeout(100);const reduced=await p.evaluate(()=>window.envelopes.at(-1));assert.equal(reduced.duration,0);
assert.deepEqual(errors,[]);console.log('PASS invitation expand/collapse, scrolled origin restoration, no runtime errors');
}finally{await b.close();}

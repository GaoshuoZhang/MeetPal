import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const base=process.env.MEETPAL_TEST_URL||process.env.MEETPAL_URL||'http://127.0.0.1:4311';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:393,height:852}}),page=await context.newPage(),errors=[],checks=[];
 const s=await(await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 const a=s.activities.filter(a=>a.placeLocation?.city==="海口市").sort((a,b)=>a.date.localeCompare(b.date))[0],t=s.teams[0];s.identity=a.hostId;t.members[s.identity]=new Date(Date.parse(s.now)-20*86400000).toISOString();
 await context.route('**/api/v1/**',r=>{
  if(r.request().url().endsWith('/snapshot'))return r.fulfill({json:s});
  if(r.request().url().includes('/drafts/'))return r.fulfill({json:{data:null}});
  if(r.request().method()!=='GET')return r.fulfill({json:{result:'ok'}});
  return r.fallback();
 });
 await context.addInitScript(()=>{const native=document.startViewTransition.bind(document);document.startViewTransition=o=>{const vt=native(o);vt.ready.then(()=>{window.held=document.getAnimations().filter(a=>a.effect?.pseudoElement?.includes('view-transition'));window.held.forEach(a=>a.pause());}).catch(e=>window.motionError=String(e));return vt;};});
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
 const paths=[
  ['/me/teams',`a[href='/teams/${t.id}']`,`/teams/${t.id}`,'joined-team'],
  ['/',`a[href='/activities/${a.id}']`,`/activities/${a.id}`,'home-activity'],
  ['/me',"a[href='/me/teams']",'/me/teams','me-teams'],
  ['/me',"a[href='/me/records']",'/me/records','me-records'],
  ['/me',"a[href='/me/notices']",'/me/notices','me-notices'],
  ['/start',"a[href='/start/team']",'/start/team','start-team'],
  ['/start',"a[href='/start/activity']",'/start/activity','start-activity'],
  [`/teams/${t.id}`,`a[href='/teams/${t.id}/edit']`,`/teams/${t.id}/edit`,'team-edit'],
  ['/',".tabbar a[href='/me']",'/me','tab-me'],
 ];
 for(const width of [393,768])for(const [from,selector,to,label] of paths){
  await page.setViewportSize({width,height:852});await page.goto(base+from);await page.locator(selector).first().waitFor();await page.locator(selector).first().click();await page.waitForFunction(()=>window.held?.length);
  assert.equal(await page.evaluate(()=>window.motionError),undefined);
  const shared=label==='home-activity';
  assert.equal(await page.evaluate(()=>window.held.some(a=>a.effect.pseudoElement.startsWith('::view-transition-group(invitation-'))),shared);
  if(!shared){
   for(const time of [0,40,99,100,140,200,260]){
    const overlap=await page.evaluate(time=>{window.held.forEach(a=>a.currentTime=time);return window.held.filter(a=>a.effect.pseudoElement.startsWith('::view-transition-old(')&&!a.effect.pseudoElement.includes('app-actions')).some(a=>getComputedStyle(document.documentElement,a.effect.pseudoElement).display!=='none'&&Number(getComputedStyle(document.documentElement,a.effect.pseudoElement).opacity)>.001);},time);
    assert.equal(overlap,false,`${label}: old page overlays new page at ${time}ms`);
   }
  }
  await page.evaluate(()=>{window.held.forEach(a=>a.finish());window.held=null;});await page.waitForURL(base+to);await page.waitForTimeout(40);assert.equal(await page.locator('.route-page').count(),1);
  checks.push(`${width}px ${label}: ${shared?'invitation shared sheet':'7 frames without old text overlay'}`);
 }
 await fs.mkdir('artifacts',{recursive:true});await fs.writeFile('artifacts/transition-checks.json',JSON.stringify({checks,errors},null,2));assert.deepEqual(errors,[]);
 console.log(`PASS ${checks.length} transition paths: current read-only snapshot fixture, 393/768px; shared home invitation and opacity-only other pages.`);
}finally{await browser.close();}

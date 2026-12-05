import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
const p=await context.newPage(), base='http://127.0.0.1:4311';
try {
const snapshot=await (await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
const user=snapshot.activities[0].hostId; snapshot.identity=user; snapshot.now='2026-12-05T00:00:00+08:00';
snapshot.activities=snapshot.activities.slice(0,1); Object.assign(snapshot.activities[0],{hostId:user,status:'open',date:'2026-12-06',time:'09:00',registrations:{}});
const team=snapshot.teams[0]; snapshot.teams=[team]; Object.assign(team,{title:'周末喝茶小队',members:{[user]:snapshot.now},memberCount:1,hidden:false,cycle:{kind:'daily',days:[],calendar:'solar'},time:'09:00'});
snapshot.proposals=[];
snapshot.activities[0].cover=team.cover='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="88" height="66"><rect width="88" height="66" fill="tan"/></svg>';
await context.route('**/api/v1/**',async r=>{const path=new URL(r.request().url()).pathname;if(path.endsWith('/snapshot'))return r.fulfill({json:snapshot});if(path.includes('/me/drafts/'))return r.fulfill({json:{data:null,updatedAt:null}});return r.fallback();});
team.cover='';
await p.goto(base+'/me'); await p.locator('.upcoming-card').first().waitFor();
assert.equal(await p.locator('.upcoming-card').count(),2);
assert.equal(await p.locator('.upcoming-cover').count(),2);
assert.equal(await p.locator('.upcoming-cover').first().getAttribute('src'),`/images/${team.art}.webp`);
assert.match(await p.locator('.upcoming-cover').nth(1).getAttribute('src'),/^data:image/);
assert(await p.locator('.upcoming-card').first().evaluate(el=>el.querySelector('.upcoming-time').getBoundingClientRect().top<el.querySelector('h3').getBoundingClientRect().top));

assert.equal(await p.locator('.upcoming-relative').count(),0);
assert.match(await p.locator('.upcoming-time').first().innerText(),/今天/);
assert.match(await p.locator('.upcoming-time').nth(1).innerText(),/明天/);
assert.equal(await p.locator('.upcoming-time').first().locator('strong').evaluateAll(els=>new Set(els.map(el=>getComputedStyle(el).fontSize+getComputedStyle(el).fontWeight)).size),1);
assert.equal(await p.locator('.upcoming-place').first().locator('span').innerText(),'集合点');

await p.getByRole('button',{name:'下一个安排'}).click();await p.waitForFunction(()=>document.querySelector('.upcoming-controls span').textContent==='2 / 2');
await p.getByRole('button',{name:'上一个安排'}).click();await p.waitForFunction(()=>document.querySelector('.upcoming-controls span').textContent==='1 / 2');
for(const width of [320,393]){await p.setViewportSize({width,height:852});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
const top=await p.locator('.hub-card').first().boundingBox(), card=await p.locator('.upcoming-card').first().boundingBox();
assert(Math.abs(top.width-card.width)<1, 'Upcoming card matches navigation card width');
assert(Math.abs(top.x-card.x)<1, 'Upcoming card aligns with navigation card');
}
await fs.mkdir('artifacts/form-upcoming',{recursive:true}); await p.screenshot({path:'artifacts/form-upcoming/me.png',fullPage:true});
console.log('PASS upcoming layout');
}finally{await browser.close();}

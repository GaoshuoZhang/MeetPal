import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const base=process.env.MEETPAL_TEST_BASE || 'http://127.0.0.1:14311';
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
await context.route('**/api/v1/snapshot',async route=>{const response=await route.fetch();const data=await response.json();data.settings.aiInvitation={enabled:true,transcription:false,speech:false};await route.fulfill({response,json:data});});
const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await fs.mkdir('artifacts/typeset-large',{recursive:true});
try {
 await page.goto(base+'/start/voice');await page.getByRole('button',{name:'陈建华 · 演示'}).click();await page.locator('.voice-chat-row').waitFor();
 const snap=await (await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 const hosted=snap.activities.find(x=>x.hostId===snap.identity) || snap.activities[0];
 const team=snap.teams.find(x=>x.members?.[snap.identity]) || snap.teams[0];
 assert(hosted && team);
 const routes=[['home','/'],['activity',`/activities/${hosted.id}`],['team',`/teams/${team.id}`],['team-edit',`/teams/${team.id}/edit`],['start','/start'],['voice','/start/voice'],['create-activity','/start/activity'],['create-team','/start/team'],['me','/me'],['profile','/me/profile'],['my-teams','/me/teams'],['records','/me/records'],['record',`/me/records/${hosted.id}`],['notices','/me/notices'],['manage',`/manage/activities/${hosted.id}`],['not-found','/missing-page']];
 for(const width of [320,393])for(const [name,path] of routes){
  await page.setViewportSize({width,height:852});await page.goto(base+path,{waitUntil:'domcontentloaded'});
  await page.locator('.route-page').waitFor();await page.evaluate(()=>document.documentElement.classList.add('large-text'));
  await page.waitForTimeout(120);
  const geometry=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,body:parseFloat(getComputedStyle(document.documentElement).fontSize),heading:[...document.querySelectorAll('.route-page h1,.route-page h2')].filter(x=>x.getBoundingClientRect().width>1&&!x.classList.contains('sr-only')&&!x.classList.contains('voice-chat-current-question')).map(x=>({text:x.textContent?.slice(0,30),width:x.getBoundingClientRect().width,scroll:x.scrollWidth,client:x.clientWidth}))}));
  assert(geometry.width<=geometry.viewport+1,`${name} ${width} 横向溢出`);
  assert(geometry.body>=26,`${name} ${width} 大字正文过小`);
  for(const h of geometry.heading)assert(h.scroll<=h.client+1,`${name} ${width} 标题溢出：${h.text}`);
  if(width===393) await page.screenshot({path:`artifacts/typeset-large/${name}.png`});
 }
 assert.deepEqual(errors,[]);console.log(`PASS ${routes.length} 个客户端路由在 320/393px 的大字排版与标题溢出检查`);
}finally{await browser.close();}

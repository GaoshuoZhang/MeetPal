import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const browser = await chromium.launch({channel:"chrome",headless:true});
try {
 const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:"reduce"});
 const base="http://127.0.0.1:4311";
 const snapshot=await (await context.request.post(base+"/api/v1/snapshot",{data:{city:"海口市"},headers:{"X-Meetpal-Request":"1"}})).json();
 const a=snapshot.activities[0]; snapshot.identity=a.hostId; snapshot.now="2026-12-05T12:00:00+08:00";
 a.date="2026-12-05"; a.time="09:00"; a.status="open";
 a.registrations={sample:{meeting:"origin",attendance:"pending"}};
 snapshot.names.sample="赵叔";snapshot.attendeePhones={sample:"130****0991"};
 a.changes=["原安排：2026-12-07 08:00，邻里中心。现安排：2026-12-05 09:00，邻里中心。原因：天气调整"];
 await context.route("**/api/v1/snapshot",r=>r.fulfill({json:snapshot}));
 const page=await context.newPage(); await page.goto(base+"/manage/activities/"+a.id);
 await page.getByRole("heading",{name:"赵叔 · 130****0991"}).waitFor();
 assert.equal(await page.getByText("待核对",{exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"确认本场结束",exact:true}).count(),0);
 await page.getByRole("button",{name:"确认已到场",exact:true}).waitFor();
 a.registrations.sample.attendance="unavailable";
 await page.reload();
 await page.getByRole("button",{name:"实际已到场",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"确认已到场",exact:true}).count(),0);
 assert.equal(await page.getByText("改为",{exact:true}).count(),1);
 assert.equal(await page.getByText("更换活动封面",{exact:true}).count(),0);
 assert.equal(await page.getByText("建议使用4:3横图，也支持竖图。",{exact:true}).count(),0);
 for(const width of [320,393,768]) {
  await page.setViewportSize({width,height:852});
  for(const large of [true,false]) {
   await page.locator('.app').evaluate((el,v)=>el.classList.toggle('large-text',v),large);
   assert(await page.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  }
 }
 await page.setViewportSize({width:393,height:852});
 await page.locator('.private-person').scrollIntoViewIfNeeded();
 await fs.mkdir('artifacts/management',{recursive:true});await page.screenshot({path:'artifacts/management/compact.png'});
 console.log("PASS compact roster, masked phone, change summary and removed controls; writes mocked");
} finally {await browser.close();}

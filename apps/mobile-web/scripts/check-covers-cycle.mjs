import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { mockLocationServices } from "./location-fixture.mjs";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({viewport:{width:393,height:852}, reducedMotion:"reduce"});
const page = await context.newPage(), base = "http://127.0.0.1:4311";
await mockLocationServices(context);
const errors=[];page.on("pageerror", e=>errors.push(e.message));
const go = async path=>{await page.goto(base+path);await page.locator(".app").waitFor();};
try {
  const config = await (await context.request.get(base+"/api/v1/settings/public")).json();
  await go("/me");await page.getByRole("button",{name:"登录/注册",exact:true}).click();
  await page.getByRole("button",{name:`${config.demoAccounts[0].name} · 演示`,exact:true}).click();
  await page.locator("dialog").waitFor({state:"detached"});
  const snapshot = await (await context.request.post(base+"/api/v1/snapshot",{data:{city:"海口市"},headers:{"X-Meetpal-Request":"1"}})).json();
  const team=snapshot.teams.find(t=>t.members[snapshot.identity]);
  team.memberCount=1;team.members={[snapshot.identity]:new Date().toISOString()};team.hidden=false;
  snapshot.proposals=[];
  let uploads=0;
  const cover="/api/v1/covers/11111111-1111-4111-8111-111111111111";
  const image=Buffer.from(await page.evaluate(()=>{const c=document.createElement("canvas");c.width=600;c.height=800;const x=c.getContext("2d");x.fillStyle="#285641";x.fillRect(0,0,600,800);return c.toDataURL("image/jpeg").split(",")[1];}),"base64");
  await page.route("**/api/v1/**", async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith("/snapshot"))return route.fulfill({json:snapshot});
    if(path===cover)return route.fulfill({contentType:"image/jpeg",body:image});
    if(path.endsWith("/covers")){uploads++;assert(route.request().postDataJSON().image.length>100);return route.fulfill({json:{cover}});}
    if(path.includes("/me/drafts/"))return route.fulfill({json:{data:null,updatedAt:null}});
    if(path===`/api/v1/teams/${team.id}` && route.request().method()==="PATCH"){
      Object.assign(team,route.request().postDataJSON());team.version++;return route.fulfill({json:{result:"updated"}});
    }
    if(route.request().method()!=="GET"&&!path.includes("/geo/"))throw new Error(`Unexpected mutation ${path}`);
    return route.fallback();
  });
  await go(`/teams/${team.id}`);
  await page.getByRole("link",{name:"更正小队信息",exact:true}).click();
  await page.getByRole("button",{name:"开始填写",exact:true}).click();
  await page.getByLabel("选择封面照片").setInputFiles({name:"phone.jpg",mimeType:"image/jpeg",buffer:image});
  await page.getByRole("button",{name:"更换封面照片",exact:true}).waitFor();
  assert.equal(uploads,1);assert(await page.locator(".cover-preview").evaluate(el=>el.complete&&el.naturalWidth>0));
  await page.getByRole("button",{name:"下一步",exact:true}).click();
  await page.getByRole("button",{name:"下一步",exact:true}).click();
  await page.getByLabel("多久见一次").selectOption("monthly");
  assert.equal(await page.getByRole("button",{name:"31日",exact:true}).count(),1);
  await page.getByRole("button",{name:"31日",exact:true}).click();
  await page.getByLabel("按哪种日历").selectOption("lunar");
  assert.equal(await page.getByRole("button",{name:"31日",exact:true}).count(),0);
  await page.getByRole("button",{name:"初八",exact:true}).click();
  assert.equal(await page.getByText(/^已选：/).count(),0);
  await fs.mkdir("artifacts/covers-cycle",{recursive:true});
  await page.screenshot({path:"artifacts/covers-cycle/monthly.png",fullPage:true});
  await page.getByRole("button",{name:"下一步",exact:true}).click();
  await page.getByRole("button",{name:"确认提交修改",exact:true}).waitFor();
  await page.getByRole("button",{name:"确认提交修改",exact:true}).click();
  await page.waitForURL("**/me/teams");
  assert.equal(team.cover,cover);assert.equal(team.cycle.calendar,"lunar");assert(team.cycle.days.includes(8));
  await go(`/teams/${team.id}`);
  assert.equal(await page.locator(".detail-art .art-label").count(),0);
  const rect=await page.locator(".detail-art").boundingBox();assert(Math.abs(rect.width/rect.height-4/3)<0.01);
  assert.equal(await page.locator(".detail-art img").evaluate(el=>getComputedStyle(el).objectFit),"contain");
  await page.screenshot({path:"artifacts/covers-cycle/detail.png",fullPage:true});
  assert.deepEqual(errors,[]);
  console.log("PASS browser portrait upload, preview, direct small-team save, inline monthly calendar, photo label and 4:3 detail; writes mocked");
} finally {await browser.close();}

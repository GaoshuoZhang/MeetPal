import { chromium } from "playwright";
import { mockLocationServices, mockVenueSearch } from "./location-fixture.mjs";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311",
  ops = "http://127.0.0.1:4312";

const env = Object.fromEntries(
  (await fs.readFile(new URL("../../../.env", import.meta.url), "utf8"))
    .split(/\r?\n/)
    .filter((x) => x.includes("="))
    .map((x) => {
      const i = x.indexOf("=");
      return [x.slice(0, i), x.slice(i + 1).replace(/^(['"])(.*)\1$/, "$2")];
    }),
);
await fs.mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
  geolocation: { latitude: 20.0348, longitude: 110.3064 },
  permissions: ["geolocation"],
  reducedMotion:"reduce",
});
const page = await context.newPage();
await mockLocationServices(context);
await mockVenueSearch(context);
page.setDefaultTimeout(10000);
const errors = [],
  checks = [],
  layouts = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (
    m.type() === "error" &&
    !(
      /401/.test(m.text()) &&
      /\/ops\/(state|auth\/session)/.test(m.location().url)
    )
  )
    errors.push(m.text() + " " + m.location().url);
});
const check = (name, condition) => {
  assert(condition, name);
  checks.push(name);
  console.log("PASS", name);
};
const go = async (route) => {
  await page.goto(base + route, { waitUntil: "networkidle" });
  await page.locator(".app").waitFor();
};
const next = async () => {
  const previous = await page.locator(".form-step").innerText();
  await page.getByRole("button", { name: /^下一步(?: · .+)?$/, exact: true }).click();
  await page.waitForFunction(text => document.querySelector(".form-step")?.textContent !== text, previous);
};
const shot = async (name) =>
  page.screenshot({ path: `artifacts/${name}.png`, fullPage: true });
async function pickVenue(label, name) {
  await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  await page.getByRole("combobox", { name: label, exact: true }).fill(name);
  await page.getByRole("button", { name: `搜索${label}`, exact: true }).click();
  await page.getByRole("option").first().click();
}
async function customChoice(label, value) {
 const group=page.locator('fieldset').filter({has:page.locator('legend',{hasText:label})});
 await group.getByRole('button',{name:'文字说明',exact:true}).click();
 await group.getByRole('textbox').fill(value);
}
// This layout smoke test keeps draft writes in a per-context fixture.
const drafts=new Map();
await context.route('**/api/v1/me/drafts/**',route=>{
 const key=new URL(route.request().url()).pathname;
 if(route.request().method()==='PUT')drafts.set(key,route.request().postDataJSON().data);
 return route.fulfill({json:{data:drafts.get(key)||null,updatedAt:null}});
});
try {
  await go("/");
  await page.locator(".date-invitation").first().waitFor();
  check(
    "real location lists seeded plans",
    (await page.locator(".date-invitation").count()) >= 4,
  );
  check(
    "discovery has no demo toolbar",
    !(await page.getByRole("button", { name: "演示", exact: true }).count()),
  );
  await shot("connected-home");
  await go("/me");
  await page.getByRole("button", { name: "登录/注册" }).click();
  await page.getByRole("button", { name: /· 演示$/, exact: true }).first().click();
  await page.getByRole("button", { name: "退出登录", exact: true }).waitFor();
  check("resident demo login", (await page.locator("dialog").count()) === 0);
  await shot("connected-me");
  const snapshot=await (await context.request.post(base+"/api/v1/snapshot",{data:{city:"海口市"},headers:{"X-Meetpal-Request":"1"}})).json();
  const owned=snapshot.activities.find(a=>a.hostId===snapshot.identity);
  const joined=snapshot.teams.filter(t=>t.members[snapshot.identity]);
  assert(owned&&joined.length);
  await go("/me/teams");
  await page.locator(".team-summary").first().waitFor();
  check(
    "joined team list has next plans",
    (await page.locator(".team-summary").count()) === joined.length,
  );
  check("proposal UI matches current memberships",
   snapshot.proposals.some(p=>p.status==='pending') ? await page.locator('.proposal-toggle').count()>0 : await page.locator('.proposal-toggle').count()===0);
  await shot("connected-my-teams");
  await go("/me/records");
  check(
    "records combine host and participant",
    (await page.getByText(/我发起的/).count()) > 0 &&
      (await page.getByText(/我参加的/).count()) > 0,
  );
  await shot("connected-records");
  await go("/start/team");
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.getByLabel("小队名", { exact: true }).fill("浏览器验证小队");
  await page
    .getByLabel("简短介绍", { exact: false })
    .fill("浏览器检查草稿，不发布。");
  await next();
  await page.getByRole("tab", { name: "每月", exact: true }).click();
  await page.getByRole("tab", { name: "农历", exact: true }).click();
  await page.getByRole("button", { name: "初八", exact: true }).click();
  await page.getByRole("button", { name: "廿二", exact: true }).click();
  await shot("connected-team-lunar");
  check(
    "lunar multiple dates selected",
    (await page
      .getByRole("button", { name: "初八", exact: true })
      .getAttribute("aria-pressed")) === "true" &&
      (await page
        .getByRole("button", { name: "廿二", exact: true })
        .getAttribute("aria-pressed")) === "true",
  );
  await page.reload({ waitUntil: "networkidle" });
  check(
    "own draft survives reload",
    (await page
      .getByRole("button", { name: "初八", exact: true })
      .getAttribute("aria-pressed")) === "true",
  );
  await go("/start/activity");
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.getByLabel("活动名", { exact: true }).fill("浏览器验证出游");
  await page
    .getByLabel("简短介绍", { exact: false })
    .fill("检查多页填写，不发布。");
  await next();
  await page.getByLabel("自定预计时长",{exact:true}).fill("1.5");
  check(
    "time step has only three inputs",
    (await page.locator("form input").count()) === 3,
  );
  await shot("connected-activity-time");
  await next();
  await pickVenue("集合地点", "邻里中心");
  await customChoice("碰头点", "戴蓝色帽子");
  await page.getByText("集合后，一同前往目的地").click();
  await next();
  await pickVenue("目的地", "海湾观景台");
  check(
    "destination and meeting controls share one step",
    await page.getByLabel("预计到达时间").isVisible() &&
      await page.getByRole("checkbox", { name: "允许报名者直接前往目的地再会合" }).isVisible(),
  );
  await page.getByRole("checkbox", { name: "允许报名者直接前往目的地再会合" }).check();
  await page.getByRole("button", { name: "入口处", exact: true }).click();
  await shot("connected-destination-meeting");
  for (const width of [320, 393, 768]) {
    await page.setViewportSize({ width, height: 852 });
    for (const route of [
      "/",
      "/me",
      "/me/teams",
      "/me/records",
      "/start",
      `/teams/${joined[0].id}`,
      `/activities/${owned.id}`,
      `/manage/activities/${owned.id}`,
    ]) {
      await go(route);
      const result = await page.evaluate(() => ({
        document: document.documentElement.scrollWidth,
        width: innerWidth,
        main: document.querySelector("main").scrollWidth,
        client: document.querySelector("main").clientWidth,
      }));
      layouts.push({ width, route, ...result });
      assert(
        result.document <= width + 1 && result.main <= result.client + 1,
        `horizontal overflow ${width} ${route}`,
      );
    }
  }
  check("24 mobile and tablet layouts fit viewport", layouts.length === 24);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(ops, { waitUntil: "networkidle" });
  await page.getByLabel("用户名", { exact: true }).fill(env.ADMIN_USERNAME);
  await page.getByLabel("密码", { exact: true }).fill(env.ADMIN_PASSWORD);
  await page.getByRole("button", { name: "登录工作台" }).click();
  await page.getByRole("heading", { name: "工作台", exact: true }).waitFor();
  check(
    "admin authenticates from env credentials",
    (await page.getByText("系统管理员", { exact: true }).count()) > 0,
  );
  check(
    "desktop workspace starts beside navigation",
    await page.locator(".content").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top < 150 && r.left > 200;
    }),
  );
  await shot("connected-admin-overview");
  for (const label of [
    "活动管理",
    "小队管理",
    "小队提议",
    "居民反馈",
    "居民账号",
    "操作日志",
  ]) {
    await page.getByRole("menuitem", { name: label, exact: true }).click();
    await page.getByRole("heading", { name: label, exact: true }).waitFor();
    check(
      `admin ${label} loads`,
      (await page.locator(".ant-table").count()) > 0,
    );
  }
  await page.getByRole("menuitem", { name: "小队管理", exact: true }).click();
  await page.getByLabel("搜索当前列表").fill(joined[0].id);
  await page
    .getByRole("button", { name: joined[0].title, exact: true })
    .click();
  await page.getByRole("heading", { name: "成员与编辑资格" }).waitFor();
  check(
    "admin detail exposes member eligibility",
    (await page.getByText("可发起提议", { exact: true }).count()) > 0,
  );
  await shot("connected-admin-team");
  await page.getByRole("button", { name: /关闭|Close/, exact: true }).last().click();
  await page.getByRole("menuitem", { name: "系统配置", exact: true }).click();
  await page.getByLabel("Web 服务 Key", { exact: true }).waitFor();
  check(
    "AMap configuration replaces public-place management",
    (await page.getByLabel("Web 服务 Key", { exact: true }).count()) === 1 &&
      (await page
        .getByRole("menuitem", { name: "公共地点", exact: true })
        .count()) === 0,
  );
  await page.setViewportSize({ width: 393, height: 852 });
  await shot("connected-admin-mobile");
  check(
    "admin mobile document does not overflow",
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  check("no browser runtime or console errors", errors.length === 0);
} catch (error) {
  await shot("connected-failure");
  console.log((await page.locator("body").innerText()).slice(-1400));
  throw error;
} finally {
  await fs.writeFile(
    "artifacts/connected-checks.json",
    JSON.stringify({ checks, layouts, errors }, null, 2),
  );
  await browser.close();
}

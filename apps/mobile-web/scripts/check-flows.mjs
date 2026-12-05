import { chromium } from "playwright";
import { mockLocationServices, mockVenueSearch } from "./location-fixture.mjs";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const apiDir = fileURLToPath(new URL("../../api/", import.meta.url)),
  require = createRequire(new URL("../../api/package.json", import.meta.url));
const fixtureAction = (mode) =>
  execFileSync(
    process.execPath,
    [require.resolve("tsx/cli"), "scripts/browser-fixtures.ts", mode],
    { cwd: apiDir, stdio: "pipe" },
  );
await fs.mkdir("artifacts", { recursive: true });
fixtureAction("prepare");
const f = JSON.parse(
  await fs.readFile("artifacts/browser-fixture.json", "utf8"),
);

const env = Object.fromEntries(
  (await fs.readFile(new URL("../../../.env", import.meta.url), "utf8"))
    .split(/\r?\n/)
    .filter((x) => x.includes("="))
    .map((x) => {
      const i = x.indexOf("=");
      return [x.slice(0, i), x.slice(i + 1).replace(/^(['"])(.*)\1$/, "$2")];
    }),
);
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311",
  browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
    headless: true,
  });
const c = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion:"reduce" }),
  page = await c.newPage();
await mockLocationServices(c);
await mockVenueSearch(c);
page.setDefaultTimeout(10000);
const errors = [],
  checks = [];
page.on("pageerror", (e) => errors.push(e.message));
const check = (name, value) => {
  assert(value, name);
  checks.push(name);
  console.log("PASS", name);
};
const next = async () => {
  const previous = await page.locator(".form-step").innerText();
  await page.getByRole("button", { name: /^下一步(?: · .+)?$/, exact: true }).click();
  await page.waitForFunction(
    (text) => document.querySelector(".form-step")?.textContent !== text,
    previous,
  );
};
const go = async (route, p = page) => {
  await p.goto(base + route, { waitUntil: "networkidle" });
  await p.locator(".app").waitFor();
};
async function pickVenue(label, name) {
  await page.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  await page.getByRole("combobox", {name:label,exact:true}).fill(name);
  assert.equal(await page.getByRole("combobox",{name:label,exact:true}).inputValue(),name);
  await page.getByRole("button", {name:`搜索${label}`,exact:true}).click();
  await page.getByRole("option").first().click();
}
async function customChoice(label, value) {
  const field=page.locator("fieldset").filter({has:page.locator("legend",{hasText:label})});
  await field.getByRole("button",{name:"文字说明",exact:true}).click();
  await field.getByRole("textbox").fill(value);
}
try {
  await go("/me");
  await page.getByRole("button", { name: "登录/注册" }).click();
  // Provider calls are simulated; registration and business writes use the real API.
  await c.route("**/api/v1/auth/sms/challenges", (r) =>
    r.fulfill({
      json: { challengeId: f.challengeId, retryAfter: 60, expiresIn: 300 },
    }),
  );
  await c.route("**/api/v1/auth/sms/verify", (r) =>
    r.fulfill({
      json: { status: "nickname_required", registrationTicket: f.ticket },
    }),
  );
  await page.getByLabel("手机号", { exact: true }).fill(f.username);
  await page.getByRole("button", { name: "发送验证码", exact: true }).click();
  await page.getByLabel("验证码", { exact: true }).fill("123456");
  await page.getByRole("button", { name: "验证并继续", exact: true }).click();
  await page.getByLabel("昵称", { exact: true }).fill("浏览器验证居民");
  await page.getByRole("button", { name: "完成注册", exact: true }).click();
  await page
    .getByRole("heading", { name: "浏览器验证居民", exact: true })
    .waitFor();
  check("new resident registers through UI", true);
  await go("/start/team");
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.getByLabel("小队名", { exact: true }).fill(f.title + "小队");
  await next();
  await page.getByRole("tab", { name: "每天", exact: true }).click();
  await next();
  await pickVenue("集合地点", "邻里中心");
  await next();
  await page.getByRole("button", { name: "确认创建小队" }).click();
  await page.waitForURL(/\/teams\/[^/]+$/);
  const teamId = new URL(page.url()).pathname.split("/").at(-1);
  await page
    .getByRole("heading", { name: f.title + "小队", exact: true })
    .waitFor();
  check("create team persists and navigates to detail", !!teamId);
  check(
    "new small-team creator can edit immediately",
    await page
      .getByRole("link", { name: "更正小队信息", exact: true })
      .count() === 1,
  );
  await go("/start/activity");
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.getByLabel("活动名", { exact: true }).fill(f.title + "出游");
  await page.getByLabel("简短介绍").fill("联调浏览器完整发布与报名流程。");
  await next();
  await page.getByLabel("自定预计时长",{exact:true}).fill("1.5");
  await next();
  await pickVenue("集合地点", "邻里中心");
  await customChoice("碰头点", "戴蓝帽子");
  await page.getByText("集合后，一同前往目的地").click();
  await next();
  await pickVenue("目的地", "海湾观景台");
  await customChoice("碰头点", "观景台入口见");
  await next();
  await page.getByLabel("自定报名人数", { exact: true }).fill("2");
  await page.getByRole("button",{name:"轻度",exact:true}).click();
  await customChoice("费用说明", "免费，交通自理");
  await next();
  await page.getByRole("button", { name: "确认发布活动" }).click();
  await page.waitForURL(/\/activities\/[^/]+$/);
  const activityId = new URL(page.url()).pathname.split("/").at(-1);
  await page
    .getByRole("heading", { name: f.title + "出游", exact: true })
    .waitFor();
  check("multi-step activity publication writes API data", !!activityId);
  await page.reload({ waitUntil: "networkidle" });
  await page
    .getByRole("heading", { name: f.title + "出游", exact: true })
    .waitFor();
  check("published activity survives reload", true);
  const cc = await browser.newContext({
      viewport: { width: 393, height: 852 },
      reducedMotion:"reduce",
    }),
    participant = await cc.newPage();
  await mockLocationServices(cc);
  participant.setDefaultTimeout(10000);
  participant.on("pageerror", (e) => errors.push(e.message));
  await go("/me", participant);
  await participant.getByRole("button", { name: "登录/注册" }).click();
  const demoAccounts=await (await cc.request.get(base+"/api/v1/auth/demo-accounts")).json();
  const demo=demoAccounts[0];
  await participant
    .getByRole("button", { name: demo.name+" · 演示", exact: true })
    .click();
  await participant
    .getByRole("heading", { name: demo.name, exact: true })
    .waitFor();
  await go(`/activities/${activityId}`, participant);
  await participant.locator('input[value="destination"]').check();
  await participant
    .getByRole("button", { name: "我要报名", exact: true })
    .click();
  await participant
    .getByRole("button", { name: "取消报名", exact: true })
    .waitFor();
  check("another resident registers at destination", true);
  fixtureAction("start");
  await go(`/manage/activities/${activityId}`);
  await page.getByRole("button", { name: "确认已到场" }).click();
  await page.getByText("已到场", { exact: true }).waitFor();
  check("no manual activity closure", await page.getByRole("button",{name:"确认本场结束",exact:true}).count()===0);
  fixtureAction("end-day");
  await go(`/manage/activities/${activityId}`);
  await page.getByText("我发起的 · 已结束", { exact: true }).waitFor();
  check("past-date activity ends automatically", true);
  await go(`/me/records/${activityId}`, participant);
  await participant.locator(".record-status").filter({hasText:/^已到场$/}).waitFor();
  check("participant sees completed snapshot and arrival", true);
  await participant.getByRole("button", { name: /反馈|核对|遇到/ }).click();
  await participant.getByLabel("需要核对什么").fill(f.title + "反馈");
  await participant.getByRole("button", { name: "提交反馈" }).click();
  await participant.locator("dialog").waitFor({ state: "detached" });
  check("feedback persists through the UI", true);
  await go(`/teams/${teamId}/edit`);
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.getByLabel("小队名", { exact: true }).fill(f.title + "小队更新");
  await next();
  await next();
  await next();
  await page.getByRole("button", { name: "确认提交修改" }).click();
  await page.waitForURL("**/me/teams");
  await page.getByRole("heading", { name: f.title + "小队更新" }).waitFor();
  check("eligible member edits small team through wizard", true);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("http://127.0.0.1:4312", { waitUntil: "networkidle" });
  await page.getByLabel("用户名", { exact: true }).fill(env.ADMIN_USERNAME);
  await page.getByLabel("密码", { exact: true }).fill(env.ADMIN_PASSWORD);
  await page.getByRole("button", { name: "登录工作台" }).click();
  await page.getByRole("heading", { name: "工作台", exact: true }).waitFor();
  await page.getByRole("menuitem", { name: /^居民反馈/ }).click();
  await page.getByLabel("搜索当前列表").fill(f.title);
  await page.getByRole("button", { name: "核对并回复" }).click();
  await page.getByLabel("回复内容").fill(f.title + "已核实回复");
  await page.getByRole("button", { name: "确认并保存" }).click();
  await page.getByText("已回复", { exact: true }).first().waitFor();
  check("operator resolves resident feedback", true);
  await go("/me/notices", participant);
  await participant
    .getByText(f.title + "已核实回复", { exact: true })
    .waitFor();
  check("operator reply is delivered to resident inbox", true);
  await page.getByRole("menuitem", { name: "小队管理", exact: true }).click();
  await page.getByLabel("搜索当前列表").fill(f.title);
  await page
    .getByRole("row")
    .filter({ hasText: f.title + "小队更新" })
    .getByRole("button", { name: "暂停展示", exact: true })
    .click();
  await page.getByLabel("处理原因").fill("浏览器验证暂停展示");
  await page.getByRole("button", { name: "确认并保存" }).click();
  await page.getByRole("button", { name: "恢复展示", exact: true }).waitFor();
  check("operator moderation persists", true);
  await go(`/teams/${teamId}`);
  await page
    .getByText("小队已暂停展示，暂不能更正。原计划保留。")
    .waitFor();
  check("member keeps hidden plan with explicit notice", true);
  check("no client runtime errors", errors.length === 0);
} catch (error) {
  await page.screenshot({ path: "artifacts/flow-failure.png", fullPage: true });
  console.log((await page.locator("body").innerText()).slice(-1400));
  throw error;
} finally {
  await fs.writeFile(
    "artifacts/flow-checks.json",
    JSON.stringify({ checks, errors }, null, 2),
  );
  await browser.close();
  fixtureAction("cleanup");
}

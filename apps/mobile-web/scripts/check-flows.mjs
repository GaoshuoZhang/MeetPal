import { chromium } from "playwright";
import { mockLocationServices } from "./location-fixture.mjs";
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
const accounts = JSON.parse(
  await fs.readFile(
    new URL("../../../.seed-accounts.json", import.meta.url),
    "utf8",
  ),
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
const c = await browser.newContext({ viewport: { width: 393, height: 852 } }),
  page = await c.newPage();
await mockLocationServices(c);
page.setDefaultTimeout(10000);
const errors = [],
  checks = [];
page.on("pageerror", (e) => errors.push(e.message));
const check = (name, value) => {
  assert(value, name);
  checks.push(name);
  console.log("PASS", name);
};
const next = () =>
  page.getByRole("button", { name: "下一步", exact: true }).click();
const go = async (route, p = page) => {
  await p.goto(base + route, { waitUntil: "networkidle" });
  await p.locator(".app").waitFor();
};
try {
  await go("/me");
  await page.getByRole("button", { name: "登录 / 创建账号" }).click();
  await page.getByRole("button", { name: "第一次来，创建账号" }).click();
  await page.getByLabel("您的称呼").fill("浏览器验证居民");
  await page.getByLabel("账号", { exact: false }).fill(f.username);
  await page.getByLabel("密码", { exact: false }).fill(f.password);
  await page.getByRole("button", { name: "创建账号并继续" }).click();
  await page
    .getByRole("heading", { name: "浏览器验证居民", exact: true })
    .waitFor();
  check("new resident registers through UI", true);
  await go("/start/team");
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.getByLabel("小队名", { exact: true }).fill(f.title + "小队");
  await next();
  await page.getByLabel("公共集合点", { exact: true }).selectOption("邻里中心");
  await next();
  await page.getByLabel("多久见一次").selectOption("daily");
  await next();
  await page.getByRole("button", { name: "确认创建小队" }).click();
  await page.waitForURL(/\/teams\/[^/]+$/);
  const teamId = new URL(page.url()).pathname.split("/").at(-1);
  await page
    .getByRole("heading", { name: f.title + "小队", exact: true })
    .waitFor();
  check("create team persists and navigates to detail", !!teamId);
  check(
    "new creator observes seven-day edit wait",
    await page
      .getByRole("button", { name: "修改小队资料", exact: true })
      .isDisabled(),
  );
  await go("/start/activity");
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.getByLabel("活动名", { exact: true }).fill(f.title + "出游");
  await page.getByLabel("简短介绍").fill("联调浏览器完整发布与报名流程。");
  await next();
  await page.getByLabel("预计时长", { exact: false }).fill("1.5");
  await next();
  await page.getByLabel("公共集合点", { exact: true }).selectOption("邻里中心");
  await page.getByLabel("怎样认出您", { exact: false }).fill("戴蓝帽子");
  await page.getByText("这是一次出游，还要前往另一个目的地").click();
  await next();
  await page.getByLabel("目的地", { exact: true }).selectOption("海湾观景台");
  await next();
  await page
    .getByLabel("目的地怎样会合", { exact: false })
    .fill("观景台入口见");
  await next();
  await page.getByLabel("可报名人数").fill("2");
  await page.getByLabel("行走或体力说明", {exact:true}).fill("轻松慢走，可随时休息");
  await page.getByLabel("费用说明", {exact:true}).fill("免费，交通自理");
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
    }),
    participant = await cc.newPage();
  await mockLocationServices(cc);
  participant.setDefaultTimeout(10000);
  participant.on("pageerror", (e) => errors.push(e.message));
  await go("/me", participant);
  await participant.getByRole("button", { name: "登录 / 创建账号" }).click();
  await participant
    .getByLabel("账号", { exact: false })
    .fill(accounts.lin.username);
  await participant
    .getByLabel("密码", { exact: false })
    .fill(accounts.lin.password);
  await participant.getByRole("button", { name: "登录并继续" }).click();
  await participant
    .getByRole("heading", { name: "林阿姨", exact: true })
    .waitFor();
  await go(`/activities/${activityId}`, participant);
  await participant.locator('input[value="destination"]').check();
  await participant
    .getByRole("button", { name: "我要报名", exact: true })
    .click();
  await participant
    .getByRole("button", { name: "已报名 · 取消报名", exact: true })
    .waitFor();
  check("another resident registers at destination", true);
  fixtureAction("start");
  await go(`/manage/activities/${activityId}`);
  await page.getByRole("button", { name: "确认已到场" }).click();
  await page.getByText("已到场", { exact: true }).waitFor();
  await page.getByRole("button", { name: "确认本场结束", exact: true }).click();
  await page
    .getByText("已核对完整名单，其他未告知、未点名的居民记为未到场")
    .click();
  await page.getByRole("button", { name: "确认结束并保存结果" }).click();
  await page.getByText("我发起的 · 已结束", { exact: true }).waitFor();
  check("host confirms arrival and closes activity", true);
  await go(`/me/records/${activityId}`, participant);
  await participant.getByText("参加结果：已到场", { exact: true }).waitFor();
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
  await page.setViewportSize({ width: 1440, height: 1000 });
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
  await page.getByRole("row").filter({hasText:f.title+"小队更新"}).getByRole("button", { name: "暂停展示", exact: true }).click();
  await page.getByLabel("处理原因").fill("浏览器验证暂停展示");
  await page.getByRole("button", { name: "确认并保存" }).click();
  await page.getByRole("button", { name: "恢复展示", exact: true }).waitFor();
  check("operator moderation persists", true);
  await go(`/teams/${teamId}`);
  await page
    .getByText("这个小队已暂停公开展示，已有计划保留。恢复前暂不能编辑。")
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

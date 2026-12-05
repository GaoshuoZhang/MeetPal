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
const shot = async (name) =>
  page.screenshot({ path: `artifacts/${name}.png`, fullPage: true });
async function pickVenue(label, name) {
  await page.getByRole("button", { name: label, exact: true }).click();
  const modal = page.getByRole("dialog");
  await modal.getByLabel("地点名称", { exact: true }).fill(name);
  await modal.getByRole("button", { name: "搜索", exact: true }).click();
  await modal.locator(".venue-results button").first().click();
}
async function customChoice(label, value) {
  await page
    .locator("fieldset")
    .filter({ has: page.locator("legend", { hasText: label }) })
    .getByRole("button", { name: "另行说明", exact: true })
    .click();
  await page.getByLabel(`${label}（另行说明）`, { exact: true }).fill(value);
}
try {
  await go("/");
  await page
    .getByRole("link", { name: "查看榕树下象棋小队", exact: true })
    .waitFor();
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
  await page.getByRole("button", { name: /^陈(叔|大伯) · 演示$/, exact: true }).click();
  await page.getByRole("heading", { name: /^陈(叔|大伯)$/, exact: true }).waitFor();
  check("resident demo login", (await page.locator("dialog").count()) === 0);
  await shot("connected-me");
  await go("/me/teams");
  check(
    "joined team list has next plans",
    (await page.locator(".team-summary").count()) >= 3,
  );
  check(
    "proposal shows unvoted choices or collapses an existing vote",
    (await page.getByRole("button", { name: "不清楚", exact: true }).count()) > 0 ||
      (await page.locator('.proposal-toggle[aria-expanded="false"]').count()) > 0,
  );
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
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await pickVenue("集合地点", "邻里中心");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await page.getByLabel("多久见一次").selectOption("monthly");
  await page.getByLabel("按哪种日历").selectOption("lunar");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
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
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await customChoice("预计时长（选填）", "1.5");
  check(
    "time step has only three inputs",
    (await page.locator("form input").count()) === 3,
  );
  await shot("connected-activity-time");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await pickVenue("集合地点", "邻里中心");
  await customChoice("怎样认出您", "戴蓝色帽子");
  await page.getByText("这是一次出游，还要前往另一个目的地").click();
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await pickVenue("目的地", "海湾观景台");
  check(
    "destination step contains two inputs",
    (await page.locator("form input, form .venue-trigger").count()) === 2,
  );
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await page.getByRole("heading", { name: "可以在目的地会合吗" }).waitFor();
  check(
    "meeting instructions are a separate step",
    (await page
      .getByRole("heading", { name: "可以在目的地会合吗" })
      .count()) === 1,
  );
  await shot("connected-destination-meeting");
  for (const width of [320, 393, 768]) {
    await page.setViewportSize({ width, height: 852 });
    for (const route of [
      "/",
      "/me",
      "/me/teams",
      "/me/records",
      "/start",
      "/teams/96c90dce-dee5-4074-a49b-1372c776c004",
      "/activities/806dd37f-bbfe-43ee-9599-d53a79fd1a3c",
      "/manage/activities/a1fa893b-b9ab-4bf3-9ab3-ee5261668709",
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
  await page
    .getByRole("button", { name: "榕树下象棋小队", exact: true })
    .click();
  await page.getByRole("heading", { name: "成员与编辑资格" }).waitFor();
  check(
    "admin detail exposes member eligibility",
    (await page.getByText("已满一周", { exact: true }).count()) > 0,
  );
  await shot("connected-admin-team");
  await page.getByRole("button", { name: "关闭", exact: true }).last().click();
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

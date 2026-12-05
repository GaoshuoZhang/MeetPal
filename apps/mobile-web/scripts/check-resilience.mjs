import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { mockLocationServices } from "./location-fixture.mjs";
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
  headless: true,
});
const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
  }),
  page = await context.newPage();
page.setDefaultTimeout(15000);
const checks = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const check = (name, value) => {
  assert(value, name);
  checks.push(name);
  console.log("PASS", name);
};
try {
  await mockLocationServices(context);
  let failed = false;
  await page.route("**/api/v1/snapshot", async (route) => {
    if (!failed) {
      failed = true;
      return route.abort("internetdisconnected");
    }
    const response = await route.fetch();
    const snapshot = await response.json();
    const activity = snapshot.activities[0];
    Object.assign(activity, { status: "open", date: "2099-01-01", destination: "韧性测试目的地", destinationLocation: {...activity.placeLocation, name: "韧性测试目的地"}, allowDestination: true, nearby: "destination", distance: 20, registrations: {}, registrationCount: 0 });
    snapshot.discoveryIds = [activity.id];
    return route.fulfill({ json: snapshot });
  });
  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "重新连接" }).waitFor();
  check("initial API failure has a retry action", true);
  await page.getByRole("button", { name: "重新连接" }).click();
  await page.locator(".app").waitFor();
  await page.locator('.city-trigger[aria-busy="false"]').waitFor();
  check(
    "location denial does not invent a city",
    (await page
      .getByRole("button", { name: "选择所在城市", exact: true })
      .count()) === 1,
  );
  await page.locator(".city-trigger").click();
  await page.getByLabel("或者看看其他城市").selectOption("海口市");
  await page.getByRole("button", { name: "查看这个城市", exact: true }).click();
  await page.locator("dialog").waitFor({ state: "detached" });
  await page.locator(".date-invitation").first().waitFor();
  check(
    "manual city browsing hides all distances",
    (await page.locator(".distance").count()) === 0,
  );
  await page.screenshot({
    path: "artifacts/connected-city.png",
    fullPage: true,
  });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 20.047, longitude: 110.263 });
  await page.locator(".city-trigger").click();
  await page.getByRole("button", { name: /点击刷新定位|点击获取当前位置/ }).click();
  await page.locator("dialog").waitFor({ state: "detached" });
  await page.locator(".distance").filter({ hasText: "距目的地" }).waitFor();
  check("near destination card shows destination distance only", true);
  await page.getByRole("button", { name: "使用大字号", exact: true }).click();
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 852 });
    for (const path of ["/", "/me", "/start/team"]) {
      await page.goto(base + path, { waitUntil: "networkidle" });
      await page.locator(".app").waitFor();
      const fits = await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth + 1 &&
          document.querySelector("main").scrollWidth <=
            document.querySelector("main").clientWidth + 1,
      );
      check(`large text ${width} ${path} fits`, fits);
    }
  }
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.locator("dialog").waitFor();
  check(
    "guest action opens accessible login dialog",
    (await page.getByRole("dialog", { name: "登录/注册" }).count()) === 1,
  );
  await page.screenshot({
    path: "artifacts/connected-login-large.png",
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });
  check(
    "Escape restores triggering control focus",
    await page
      .getByRole("button", { name: "开始填写" })
      .evaluate((el) => el === document.activeElement),
  );
  for (const port of [4311, 4312]) {
    for (const file of [".env", ".seed-accounts.json"]) {
      const result = await context.request.get(
        `http://127.0.0.1:${port}/@fs/D:/MeetPal/${file}`,
      );
      check(
        `development server ${port} blocks ${file}`,
        result.status() === 403,
      );
    }
  }
  check(
    "no runtime errors in failure and large-text states",
    errors.length === 0,
  );
} catch (error) {
  await page.screenshot({
    path: "artifacts/resilience-failure.png",
    fullPage: true,
  });
  throw error;
} finally {
  await fs.writeFile(
    "artifacts/resilience-checks.json",
    JSON.stringify({ checks, errors }, null, 2),
  );
  await browser.close();
}

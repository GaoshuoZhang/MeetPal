import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const env = Object.fromEntries(
  (await fs.readFile(new URL("../../../.env", import.meta.url), "utf8"))
    .split(/\r?\n/)
    .filter((v) => v.includes("="))
    .map((v) => {
      const i = v.indexOf("=");
      return [v.slice(0, i), v.slice(i + 1).replace(/^(['"])(.*)\1$/, "$2")];
    }),
);
const b = await chromium.launch({ channel: "chrome", headless: true });
const c = await b.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce" }),
  p = await c.newPage();
const base = "http://127.0.0.1:4312",
  headers = { "X-Meetpal-Request": "1" };
let original;
try {
  p.setDefaultTimeout(8000);
  await p.goto(base);
  await p.getByLabel("用户名", { exact: true }).fill(env.ADMIN_USERNAME);
  await p.getByLabel("密码", { exact: true }).fill(env.ADMIN_PASSWORD);
  await p.getByRole("button", { name: "登录工作台", exact: true }).click();
  await p.getByRole("menuitem", { name: "系统配置", exact: true }).click();
  await p.getByLabel("应用名称", { exact: true }).waitFor();
  original = await (await c.request.get(base + "/api/v1/ops/settings")).json();
  const basic = await p.locator(".settings-basic").boundingBox();
  const sms = await p.locator(".settings-sms").boundingBox();
  assert(Math.abs(basic.y - sms.y) < 1 && sms.x > basic.x + basic.width);
  assert(sms.x + sms.width > 1870, "settings should use the desktop content width");
  const save = await p.getByRole("button", { name: "保存系统配置", exact: true }).boundingBox();
  assert(save.y + save.height < 1080, "save action should fit the desktop viewport");
  await p.evaluate(async () => { await document.fonts.ready; await Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))); window.scrollTo(0, 0); });
  await fs.mkdir("artifacts/auth", { recursive: true });
  await p.screenshot({ path: "artifacts/auth/system-settings-1920x1080.png" });
  assert.equal(
    await p.getByLabel("AccessKey Secret", { exact: true }).inputValue(),
    "",
  );
  assert.equal(
    await p.getByLabel("登录/注册模板", { exact: true }).inputValue(),
    "100001",
  );
  await p.getByLabel("应用名称", { exact: true }).fill("邻里测试");
  await p.getByLabel("演示快捷登录", { exact: true }).uncheck();
  await p.getByRole("button", { name: "保存系统配置", exact: true }).click();
  await p.getByText("系统配置已保存", { exact: true }).waitFor();
  const pub = await (
    await c.request.get(base + "/api/v1/settings/public")
  ).json();
  assert.equal(pub.appName, "邻里测试");
  assert.equal(pub.demoAccounts.length, 0);
  assert(!JSON.stringify(pub).includes("accessKey"));
  for (const width of [1440, 1024, 393]) {
    await p.setViewportSize({ width, height: 1080 });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    if (width < 1280) {
      const a = await p.locator(".settings-basic").boundingBox(), b = await p.locator(".settings-sms").boundingBox();
      assert(b.y > a.y + a.height, "narrow screens should stack the cards");
    }
  }
  console.log(
    "PASS admin system settings form, persistence, public configuration and demo disable switch",
  );
} finally {
  if (original) {
    const { credentialsConfigured, amapConfigured, ...data } = original;
    const restored = await c.request.patch(base + "/api/v1/ops/settings", { headers, data });
    assert.equal(restored.status(), 200, "settings must be restored after the check");
  }
  await b.close();
}

import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mockLocationServices } from "./location-fixture.mjs";
const require = createRequire(
  new URL("../../api/package.json", import.meta.url),
);
const fixture = (mode) =>
  execFileSync(
    process.execPath,
    [require.resolve("tsx/cli"), "scripts/browser-fixtures.ts", mode],
    {
      cwd: fileURLToPath(new URL("../../api/", import.meta.url)),
      stdio: "pipe",
    },
  );
const base = "http://127.0.0.1:4311";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
await fs.mkdir("artifacts/map-wizard", { recursive: true });
fixture("prepare");
const f = JSON.parse(
  await fs.readFile("artifacts/browser-fixture.json", "utf8"),
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
let c, p;
try {
  c = await browser.newContext({
    viewport: { width: 393, height: 852 },
    reducedMotion: "reduce",
  });
  await mockLocationServices(c, { ipCity: "海口市" });
  const register = await c.request.post(`${base}/api/v1/auth/register`, {
    headers: { "X-Meetpal-Request": "1" },
    data: { registrationTicket: f.ticket, name: "地图流程验证居民" },
  });
  assert.equal(register.status(), 201, await register.text());
  p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.goto(base + "/start/activity");
  await p.getByRole("button", { name: "开始填写", exact: true }).click();
  await p.getByLabel("活动名", { exact: true }).fill(f.title + "地图活动");
  await p
    .getByLabel("简短介绍", { exact: true })
    .fill("去公园散步，浏览器验证完成后清理。");
  const next = () =>
    p.getByRole("button", { name: "下一步", exact: true }).click();
  await next();
  await p.getByRole("button", { name: "2小时", exact: true }).click();
  await next();
  await next(); // Exercise opening a location picker after required-field validation.
  assert.equal(
    await p
      .getByRole("button", { name: "集合地点", exact: true })
      .getAttribute("aria-invalid"),
    "true",
  );
  await p.getByRole("button", { name: "集合地点", exact: true }).click();
  const modal = p.getByRole("dialog");
  assert.equal(await modal.locator(".region-options").count(), 0);
  for (const label of ["省", "市", "区/县"]) {
    const select = modal.getByRole("combobox", { name: label, exact: true });
    assert.equal(await select.locator('option[value=""]').textContent(), label);
    assert.equal(
      await select.locator('option[value="unlimited"]').textContent(),
      "不限",
    );
  }
  await p.mouse.click(2, 2);
  await modal.waitFor({ state: "detached" });
  await p.getByRole("button", { name: "集合地点", exact: true }).click();
  await modal.waitFor();
  const trigger = p.getByRole("button", { name: "集合地点", exact: true });
  for (const large of [false, true]) {
    if (large) {
      await modal
        .getByRole("button", { name: "关闭弹窗", exact: true })
        .click();
      await p.locator(".settings-trigger").click();
      await trigger.click();
    }
    assert(
      await modal.locator("h2").evaluate((el) => el === document.activeElement),
      "modal takes focus immediately",
    );
    const feedback = () =>
      trigger.evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          background: s.backgroundColor,
          filter: s.filter,
          outline: s.outline,
        };
      });
    const before = await feedback();
    await modal.getByRole("heading").click();
    assert.deepEqual(
      await feedback(),
      before,
      "background trigger does not change after dialog interaction",
    );
    assert.equal(before.filter, "none");
    for (const width of [320, 393]) {
      await p.setViewportSize({ width, height: 852 });
      const input = await modal
        .getByRole("textbox", { name: "地点名称", exact: true })
        .boundingBox();
      const button = await modal
        .getByRole("button", { name: "搜索", exact: true })
        .boundingBox();
      assert(
        Math.abs(input.y - button.y) < 1 &&
          Math.abs(input.height - button.height) < 1,
        "search input/button align and have equal height",
      );
      await p.screenshot({
        path: `artifacts/map-wizard/dropdowns-${width}-${large ? "large" : "normal"}.png`,
      });
    }
  }
  await modal.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  await p.locator(".settings-trigger").click();
  await trigger.click();
  for (const width of [320, 393]) {
    await p.setViewportSize({ width, height: 852 });
    const columns = await modal
      .locator(".region-scope .region-select")
      .evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width };
        }),
      );
    assert.equal(columns.length, 3);
    assert(columns.every((r) => r.y === columns[0].y));
    assert(columns[0].x < columns[1].x && columns[1].x < columns[2].x);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.screenshot({
      path: `artifacts/map-wizard/region-columns-${width}.png`,
    });
  }
  await modal
    .getByRole("combobox", { name: "区/县", exact: true })
    .selectOption({ label: "美兰区" });
  assert.equal(
    await modal
      .getByRole("combobox", { name: "乡镇/街道（可选）", exact: true })
      .inputValue(),
    "",
  );
  await modal
    .getByRole("combobox", { name: "区/县", exact: true })
    .selectOption("");
  await modal.getByLabel("地点名称", { exact: true }).fill("万绿园");
  await modal.getByRole("button", { name: "搜索", exact: true }).click();
  await modal
    .locator(".venue-results button")
    .first()
    .waitFor({ timeout: 45000 });
  await p.screenshot({ path: "artifacts/map-wizard/search-live.png" });
  await modal.locator(".venue-results button").first().click();
  await p.getByRole("button", { name: "在入口处等候", exact: true }).click();
  await p.getByRole("checkbox", { name: /允许报名者看到您的电话/ }).check();
  await next();
  assert.equal(
    await p.locator(".invitation-form input[type=text]").count(),
    0,
    "quick choices precede text inputs",
  );
  await p.getByRole("button", { name: "轻松慢走", exact: true }).click();
  await p.getByRole("button", { name: "免费", exact: true }).click();
  for (const width of [320, 393])
    for (const large of [false, true]) {
      await p.setViewportSize({ width, height: 852 });
      const toggle = p.locator(".settings-trigger");
      if (((await toggle.getAttribute("aria-pressed")) === "true") !== large)
        await toggle.click();
      await p
        .locator("main")
        .evaluate((el) => (el.scrollTop = el.scrollHeight));
      const rects = await p
        .locator(".wizard-actions button")
        .evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, bottom: r.bottom, width: r.width };
          }),
        );
      const nav = await p.locator(".tabbar").boundingBox();
      assert.equal(rects.length, 2);
      assert.equal(rects[0].y, rects[1].y);
      assert(rects[0].x < rects[1].x);
      assert(rects.every((r) => r.bottom <= nav.y));
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.screenshot({
        path: `artifacts/map-wizard/choices-${width}-${large ? "large" : "normal"}.png`,
      });
    }
  await p.setViewportSize({ width: 393, height: 852 });
  if (
    (await p.locator(".settings-trigger").getAttribute("aria-pressed")) ===
    "true"
  )
    await p.locator(".settings-trigger").click();
  await next();
  assert.equal(await p.locator(".preview-edit-links").count(), 0);
  await p.locator(".preview-row").filter({ hasText: "参加准备" }).click();
  await p
    .getByRole("button", { name: "保存并继续核对", exact: true })
    .waitFor();
  assert.equal(await p.locator(".wizard-actions button").count(), 1);
  assert.equal(
    await p.getByRole("button", { name: "上一步", exact: true }).count(),
    0,
  );
  await p
    .locator("fieldset")
    .filter({ has: p.locator("legend", { hasText: "费用说明" }) })
    .getByRole("button", { name: "另行说明", exact: true })
    .click();
  await p.getByLabel("费用说明（另行说明）", { exact: true }).fill("门票自理");
  await p.screenshot({ path: "artifacts/map-wizard/correction.png" });
  await p.getByRole("button", { name: "保存并继续核对", exact: true }).click();
  await p.screenshot({ path: "artifacts/map-wizard/review.png" });
  await p
    .getByRole("button", { name: "先存草稿，不发布", exact: true })
    .click();
  await p.waitForURL(base + "/start");
  const saved = await c.request.get(base + "/api/v1/me/drafts/activity");
  assert.equal((await saved.json()).data.cost, "门票自理");
  const cookies = await c.cookies();
  await c.close();
  c = await browser.newContext({
    viewport: { width: 393, height: 852 },
    reducedMotion: "reduce",
  });
  await c.addCookies(cookies);
  await mockLocationServices(c, { ipCity: "海口市" });
  p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.goto(base + "/start/activity");
  await p.getByRole("button", { name: "确认发布活动", exact: true }).waitFor();
  assert(
    await p
      .locator(".preview-table")
      .textContent()
      .then((s) => s.includes("门票自理")),
  );
  await p.getByRole("button", { name: "确认发布活动", exact: true }).click();
  await p.waitForURL(/\/activities\/[a-f0-9-]+$/);
  assert.equal(
    (await (await c.request.get(base + "/api/v1/me/drafts/activity")).json())
      .data,
    null,
  );
  // With no location permission/result, the three columns still support manual selection.
  await mockLocationServices(c);
  await p.goto(base + "/start/team");
  await p.getByRole("button", { name: "开始填写", exact: true }).click();
  await p.getByLabel("小队名", { exact: true }).fill("手动选址检查");
  await p.getByRole("button", { name: "下一步", exact: true }).click();
  await p.getByRole("button", { name: "集合地点", exact: true }).click();
  const manual = p.getByRole("dialog");
  await manual.getByRole("combobox", { name: "省", exact: true }).waitFor();
  assert(
    await manual
      .getByRole("combobox", { name: "市", exact: true })
      .isDisabled(),
  );
  await p.screenshot({ path: "artifacts/map-wizard/region-empty.png" });
  for (const [label, value] of [
    ["省", "海南省"],
    ["市", "海口市"],
    ["区/县", "秀英区"],
    ["乡镇/街道（可选）", "长流镇"],
  ]) {
    await manual
      .getByRole("combobox", { name: label, exact: true })
      .selectOption({ label: value });
  }
  await manual
    .getByRole("combobox", { name: "省", exact: true })
    .selectOption("");
  assert.equal(await manual.locator(".region-town").count(), 0);
  assert(
    await manual
      .getByRole("combobox", { name: "区/县", exact: true })
      .isDisabled(),
  );
  await manual.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  await mockLocationServices(c, { ipCity: "海外" });
  await p.goto(base);
  await p
    .getByRole("button", { name: "当前城市：海外，切换城市", exact: true })
    .click();
  const cityPanel = p.getByRole("dialog");
  await cityPanel
    .getByRole("button", { name: "当前在 海外 点击刷新定位", exact: true })
    .waitFor();
  assert.equal(await cityPanel.getByText(/当前位置：/).count(), 0);
  await cityPanel
    .getByRole("combobox", { name: "或者看看其他城市", exact: true })
    .selectOption("海口市");
  await p.screenshot({ path: "artifacts/map-wizard/city-panel.png" });
  await cityPanel
    .getByRole("button", { name: "查看这个城市", exact: true })
    .click();
  await cityPanel.waitFor({ state: "detached" });
  await p.locator(".city-trigger").click();
  await cityPanel
    .getByRole("button", { name: "当前在 海外 点击刷新定位", exact: true })
    .waitFor();
  await cityPanel
    .getByRole("button", { name: "当前在 海外 点击刷新定位", exact: true })
    .click();
  await cityPanel.waitFor({ state: "detached" });
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(
    "PASS live AMap scope switching/search, 320/393 normal+large fixed footer, quick choices, direct correction, cloud draft across browser contexts and publication cleanup",
  );
} catch (e) {
  if (p) {
    await p.screenshot({ path: "artifacts/map-wizard/failure.png" });
    console.log((await p.locator("body").innerText()).slice(-1200));
  }
  throw e;
} finally {
  await browser.close();
  fixture("cleanup");
}

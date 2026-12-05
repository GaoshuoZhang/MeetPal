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
    [require.resolve("tsx/cli"), "scripts/resident-browser-fixture.ts", mode],
    {
      cwd: fileURLToPath(new URL("../../api/", import.meta.url)),
      stdio: "pipe",
    },
  );
const env = Object.fromEntries(
  (await fs.readFile(new URL("../../../.env", import.meta.url), "utf8"))
    .split(/\r?\n/)
    .filter((s) => s.includes("="))
    .map((s) => {
      const i = s.indexOf("=");
      return [s.slice(0, i), s.slice(i + 1).replace(/^(['"])(.*)\1$/, "$2")];
    }),
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
let prepared = false;
try {
  fixture("prepare");
  prepared = true;
  const f = JSON.parse(
    await fs.readFile("artifacts/resident-fixture.json", "utf8"),
  );
  const c = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    reducedMotion: "reduce",
  });
  const p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(10000);
  await p.goto("http://127.0.0.1:4312");
  await p.getByLabel("用户名", { exact: true }).fill(env.ADMIN_USERNAME);
  await p.getByLabel("密码", { exact: true }).fill(env.ADMIN_PASSWORD);
  assert.equal(
    await p
      .getByRole("button", { name: "登录工作台", exact: true })
      .evaluate((e) => getComputedStyle(e).backgroundColor),
    "rgb(22, 119, 255)",
  );
  await p.getByRole("button", { name: "登录工作台", exact: true }).click();
  await p.getByRole("menuitem", { name: "居民账号", exact: true }).click();
  await p.getByRole("button", { name: "居民详情验证", exact: true }).click();
  const drawer = p.getByRole("dialog", {
    name: "居民详情验证 · 居民详情",
    exact: true,
  });
  await drawer.waitFor();
  const phone = p.getByRole("button", { name: "显示完整手机号", exact: true });
  assert.equal(
    await phone.innerText(),
    f.phone.slice(0, 3) + "****" + f.phone.slice(-4),
  );
  assert(!(await drawer.innerText()).includes(f.phone));
  await phone.click();
  await p.getByRole("button", { name: "隐藏完整手机号" }).waitFor();
  assert((await drawer.innerText()).includes(f.phone));
  await p.getByRole("button", { name: "隐藏完整手机号" }).click();
  assert(await drawer.getByText("发起人", { exact: true }).count());
  assert(await drawer.getByText("参与者", { exact: true }).count());
  await fs.mkdir("artifacts/auth", { recursive: true });
  await p.screenshot({ path: "artifacts/auth/resident-detail-1920x1080.png" });
  await drawer.getByRole("tab", { name: /加入的小队/ }).click();
  await drawer.getByRole("columnheader", { name: "下次安排" }).waitFor();
  await p.screenshot({ path: "artifacts/auth/resident-teams-1920x1080.png" });
  await drawer
    .getByRole("button", { name: "更改绑定手机号", exact: true })
    .click();
  await drawer.getByLabel("新手机号", { exact: true }).fill(f.nextPhone);
  await drawer
    .getByLabel("更改原因", { exact: true })
    .fill("居民原手机号停用，已核实本人身份");
  await drawer.getByRole("button", { name: "保存手机号", exact: true }).click();
  const modal = p.getByRole("dialog", {
    name: "确认更改绑定手机号",
    exact: true,
  });
  await modal.getByRole("button", { name: "确认更改", exact: true }).click();
  await drawer
    .getByText("手机号已更新，居民可使用新手机号登录。", { exact: true })
    .waitFor();
  await p
    .getByRole("button", { name: "显示完整手机号", exact: true })
    .waitFor();
  assert.equal(
    await p
      .getByRole("button", { name: "显示完整手机号", exact: true })
      .innerText(),
    f.nextPhone.slice(0, 3) + "****" + f.nextPhone.slice(-4),
  );
  await p.reload();
  await p.getByRole("menuitem", { name: "居民账号", exact: true }).click();
  await p.getByRole("button", { name: "居民详情验证", exact: true }).click();
  assert.equal(
    await p
      .getByRole("button", { name: "显示完整手机号", exact: true })
      .innerText(),
    f.nextPhone.slice(0, 3) + "****" + f.nextPhone.slice(-4),
  );
  const mobile = await browser.newContext({
    viewport: { width: 375, height: 812 },
    reducedMotion: "reduce",
  });
  await mockLocationServices(mobile, { ipCity: "海口市" });
  const m = await mobile.newPage();
  m.on("pageerror", (e) => errors.push(e.message));
  await m.goto("http://127.0.0.1:4311/me");
  for (const large of [false, true]) {
    if (large)
      await m.getByRole("button", { name: "使用大字号", exact: true }).click();
    await m.getByRole("button", { name: "登录/注册", exact: true }).click();
    await m.getByText("演示账户", { exact: true }).waitFor();
    const first = m.getByRole("button", { name: /· 演示$/, exact: true }).nth(0),
      second = m.getByRole("button", { name: /· 演示$/, exact: true }).nth(1);
    const a = await first.boundingBox(),
      b = await second.boundingBox();
    assert(
      Math.abs(a.y - b.y) < 1 && Math.abs(a.x - b.x) > 100,
      "demo buttons share one row",
    );
    assert.equal(
      await m.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await m.screenshot({
      path: `artifacts/auth/demo-${large ? "large" : "normal"}.png`,
    });
    await m.getByRole("button", { name: /关闭/ }).click();
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS admin default blue, resident detail, phone privacy/rebind persistence, activity/team records, side-by-side demos in both font modes",
  );
} finally {
  if (prepared) fixture("cleanup");
  await browser.close();
}

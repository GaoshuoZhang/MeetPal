import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { mockLocationServices } from "./location-fixture.mjs";
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const c = await b.newContext({
    viewport: { width: 393, height: 852 },
    reducedMotion: "reduce",
  });
  await mockLocationServices(c, { ipCity: "海口市" });
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(base + "/me");
  await p.getByRole("button", { name: "登录/注册", exact: true }).click();
  assert.equal(await p.locator('input[type="password"]').count(), 0);
  assert.equal(await p.getByRole("button", { name: /· 演示/ }).count(), 2);
  await fs.mkdir("artifacts/auth", { recursive: true });
  await p.screenshot({ path: "artifacts/auth/login.png" });
  await p
    .getByRole("button", { name: /^陈(叔|大伯) · 演示$/, exact: true })
    .click();
  await p.getByRole("button", { name: "退出登录", exact: true }).waitFor();
  const headers = { "X-Meetpal-Request": "1" };
  const original = await (
    await c.request.get(base + "/api/v1/me/profile")
  ).json();
  try {
    await p.getByRole("link", { name: "编辑个人资料", exact: true }).click();
    await p.getByLabel("昵称", { exact: true }).fill("短信资料验证");
    await p.locator('input[name="avatar"][value="leaf"]').check();
    await p.getByRole("button", { name: "保存资料", exact: true }).click();
    await p.getByText("个人资料已保存。", { exact: true }).waitFor();
    await p.reload();
    assert.equal(
      await p.getByLabel("昵称", { exact: true }).inputValue(),
      "短信资料验证",
    );
    assert.equal(await p.locator('input[value="leaf"]').isChecked(), true);
    assert.equal(
      await p.getByRole("button", { name: "更换手机号", exact: true }).count(),
      0,
    );
    await p.screenshot({ path: "artifacts/auth/profile.png" });
  } finally {
    await c.request.patch(base + "/api/v1/me/profile", {
      headers,
      data: { name: original.name, avatar: original.avatar },
    });
  }
  assert.equal(
    (
      await c.request.post(base + "/api/v1/auth/login", {
        headers,
        data: { username: "test", password: "testpassword" },
      })
    ).status(),
    404,
  );
  assert.equal(
    (
      await c.request.post(base + "/api/v1/me/phone/challenges", {
        headers,
        data: { phone: "19900000000" },
      })
    ).status(),
    403,
  );
  assert.equal(
    (await c.request.get(base + "/api/v1/ops/settings")).status(),
    401,
  );
  const oldId = original.id;
  await c.request.post(base + "/api/v1/auth/logout", { headers, data: {} });
  await p.goto(base + "/me");
  await p.getByRole("button", { name: "登录/注册", exact: true }).click();
  let sends = 0;
  await c.route("**/api/v1/auth/sms/challenges", (r) => {
    sends++;
    return r.fulfill({
      json: {
        challengeId: "00000000-0000-4000-8000-000000000000",
        retryAfter: 60,
        expiresIn: 300,
      },
    });
  });
  let failed = true;
  await c.route("**/api/v1/auth/sms/verify", async (r) => {
    if (failed) {
      failed = false;
      return r.fulfill({
        status: 400,
        json: { message: "验证码不正确，请重新输入。" },
      });
    }
    // Existing-user branch: issue a real allowed demo session, while OTP transport is mocked.
    await c.request.post(base + "/api/v1/auth/demo-login", {
      headers,
      data: { id: oldId },
    });
    return r.fulfill({ json: { status: "authenticated", id: oldId } });
  });
  await p.getByLabel("手机号", { exact: true }).fill("19900000000");
  await p.getByRole("button", { name: "发送验证码", exact: true }).click();
  assert.equal(
    await p.getByRole("button", { name: /秒后重新发送/ }).isDisabled(),
    true,
  );
  await p.getByLabel("验证码", { exact: true }).fill("000000");
  await p.getByRole("button", { name: "验证并继续", exact: true }).click();
  await p.getByText("验证码不正确，请重新输入。", { exact: true }).waitFor();
  await p.getByLabel("验证码", { exact: true }).fill("123456");
  await p.getByRole("button", { name: "验证并继续", exact: true }).click();
  await p.getByRole("button", { name: "退出登录", exact: true }).waitFor();
  assert.equal(sends, 1);
  assert.deepEqual(errors, []);
  console.log(
    "PASS passwordless login, two demo accounts, profile persistence, demo binding guard, OTP errors/countdown/existing login",
  );
  await c.close();
} finally {
  await b.close();
}

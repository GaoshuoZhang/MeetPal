import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";

const base = process.env.MEETPAL_LAN_URL;
if (!base)
  throw new Error(
    "Set MEETPAL_LAN_URL to this computer's LAN URL on port 4311.",
  );
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
});
const checks = [];
const check = (name, pass) => {
  assert(pass, name);
  checks.push(name);
  console.log("PASS", name);
};
const headers = { "X-Meetpal-Request": "1", Origin: base };
try {
  let location = { country_code: "JP", city: "東京都" };
  await context.route("https://ipwho.is/**", (route) =>
    route.fulfill({ json: { success: true, ...location } }),
  );
  await context.route("https://api.bigdatacloud.net/**", (route) =>
    route.fulfill({
      json: { countryCode: location.country_code, city: location.city },
    }),
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const [country_code, city, expected] of [
    ["JP", "東京都", "海外"],
    ["CN", "海口", "海口市"],
    ["HK", "Kowloon", "香港"],
    ["MO", "Taipa", "澳门"],
    ["TW", "臺北市", "台湾"],
  ]) {
    location = { country_code, city };
    await page.goto(base);
    await page.waitForFunction(
      (city) =>
        document.querySelector('.city-trigger[aria-busy="false"] .city-name')
          ?.textContent === city,
      expected,
    );
    check(`LAN header ${country_code} → ${expected}`, true);
  }
  check(
    "LAN HTTP is an insecure context with IP fallback",
    await page.evaluate(() => !isSecureContext),
  );
  for (const file of [".env", ".seed-accounts.json"]) {
    const response = await context.request.get(
      `${base}/@fs/D:/MeetPal/${file}`,
    );
    check(
      `LAN cannot read ${file}`,
      response.status() === 403 || response.status() === 404,
    );
  }
  const rejected = await context.request.post(`${base}/api/v1/snapshot`, {
    headers: { ...headers, Origin: "http://untrusted.example" },
    data: {},
  });
  check("API still rejects unrelated origins", rejected.status() === 403);
  const accounts = JSON.parse(
    await fs.readFile(
      new URL("../../../.seed-accounts.json", import.meta.url),
      "utf8",
    ),
  );
  await page.goto(base + "/me");
  await page.getByRole("button", { name: "登录 / 创建账号" }).click();
  await page.getByLabel("账号", { exact: false }).fill(accounts.zhang.username);
  await page.getByLabel("密码", { exact: false }).fill(accounts.zhang.password);
  await page.getByRole("button", { name: "登录并继续" }).click();
  await page.getByRole("heading", { name: "张阿姨", exact: true }).waitFor();
  check("LAN login and session cookie work", true);
  await page.goto(base + "/start/activity");
  await page.getByRole("button", { name: "开始填写" }).click();
  await page.getByLabel("活动名", { exact: true }).fill("局域网填写验证");
  await page.getByLabel("简短介绍").fill("只检查草稿，不发布活动。");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await page.getByLabel("预计时长", { exact: false }).waitFor();
  check("LAN HTTP can create a draft and advance the wizard", true);
  check("no browser runtime errors", errors.length === 0);
  await fs.mkdir("artifacts/location", { recursive: true });
  location = { country_code: "JP", city: "東京都" };
  await page.goto(base);
  await page.waitForFunction(
    () =>
      document.querySelector('.city-trigger[aria-busy="false"] .city-name')
        ?.textContent === "海外",
  );
  await page.screenshot({ path: "artifacts/location/lan-overseas.png" });
  await fs.writeFile(
    "artifacts/location/lan-checks.json",
    JSON.stringify({ base, checks }, null, 2),
  );
} finally {
  await context.request
    .post(`${base}/api/v1/auth/logout`, { headers, data: {} })
    .catch(() => {});
  await context.close();
  await browser.close();
}

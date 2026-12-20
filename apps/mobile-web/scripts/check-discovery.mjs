import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
});
try {
  let geo = {
    country_code: "JP",
    city: "東京都",
    latitude: 35.68,
    longitude: 139.69,
  };
  await context.route("**/api/v1/geo/location", (route) =>
    route.fulfill({
      json: {
        locatedCity: geo.country_code === "CN" ? geo.city : "海外",
        approximateCoordinates: {
          latitude: geo.latitude,
          longitude: geo.longitude,
        },
        scope: [],
      },
    }),
  );
  await context.route("https://api.ipify.org/**", (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.waitForFunction(
    () =>
      document.querySelector('.city-trigger[aria-busy="false"] .city-name')
        ?.textContent === "海外",
  );
  await page
    .locator(".discovery-title")
    .filter({ hasText: "清宁，不妨看看" })
    .waitFor();
  await page.locator(".date-invitation").first().waitFor();
  assert.equal(await page.locator(".distance").count(), 0);
  await page.locator(".city-trigger").click();
  const options = await page
    .getByLabel("或者看看其他城市")
    .locator("option")
    .evaluateAll((nodes) => nodes.map((n) => n.value).filter(Boolean));
  assert(options.includes("海口市"));
  assert.equal(
    await page.getByLabel("或者看看其他城市").inputValue(),
    options[0],
  );
  await page.getByLabel("或者看看其他城市").selectOption("海口市");
  let fail = true;
  await page.route("**/api/v1/snapshot", (route) => {
    if (route.request().postDataJSON().city === "海口市" && fail) {
      fail = false;
      return route.abort();
    }
    return route.continue();
  });
  await page.getByRole("button", { name: "查看这个城市", exact: true }).click();
  await page.locator(".city-panel .error").waitFor();
  assert.equal(
    await page.getByRole("button", { name: "重新加载", exact: true }).count(),
    0,
  );
  assert.equal(await page.locator(".city-name").innerText(), "海外");
  await page.getByRole("button", { name: "查看这个城市", exact: true }).click();
  await page.locator("dialog").waitFor({ state: "detached" });
  assert.equal(await page.locator(".city-name").innerText(), "海口市");
  console.log(
    "PASS overseas selection matches visible option; failed request stays local; retry selects Haikou",
  );
  geo = {
    country_code: "CN",
    city: "北京市",
    latitude: 39.9,
    longitude: 116.4,
  };
  // Start a new location scenario without the previous manual city selection.
  await page.evaluate(() => localStorage.removeItem("meetpal-city"));
  await page.reload();
  await page
    .locator(".discovery-title")
    .filter({ hasText: "清宁，不妨看看" })
    .waitFor();
  await page.locator(".date-invitation").first().waitFor();
  assert.equal(await page.locator(".distance").count(), 0);
  assert.deepEqual(errors, []);
  await fs.mkdir("artifacts/location", { recursive: true });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document.getAnimations().map((a) => a.finished.catch(() => {})),
    );
  });
  await page.screenshot({
    path: "artifacts/location/beijing-recommendations.png",
  });
  console.log(
    "PASS empty Beijing city shows nearest recommendations, IP mode hides distances",
  );
} finally {
  await context.close();
  await browser.close();
}

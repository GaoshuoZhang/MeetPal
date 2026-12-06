import { chromium } from "playwright";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const c = await b.newContext({ geolocation: { latitude: 20.04, longitude: 110.32 }, permissions: ["geolocation"] });
  let city = "海口市",
    lookups = 0,
    hold = false,
    fail = false,
    release;
  let started;
  await c.route("**/api/v1/geo/location", async (r) => {
    lookups++;
    if (fail) return r.abort();
    const result = city;
    if (hold) {
      started?.();
      await new Promise((resolve) => {
        release = resolve;
      });
    }
    await r.fulfill({
      json: {
        locatedCity: result,
        approximateCoordinates: { latitude: 20.04, longitude: 110.32 },
        scope: [],
      },
    });
  });
  await c.route("https://api.ipify.org/**", (r) => r.abort());
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  await p.goto("http://127.0.0.1:4311/");
  await p.locator(".city-name").getByText("海口市", { exact: true }).waitFor();
  let before = lookups;
  city = "三亚市";
  await p.evaluate(() => {
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await p.locator(".city-name").getByText("三亚市", { exact: true }).waitFor();
  assert.equal(lookups, before + 1);
  await p.locator(".city-trigger").click();
  await p
    .getByRole("button", { name: "当前在 三亚市 点击刷新定位", exact: true })
    .waitFor();
  await p.getByRole("button", { name: "关闭弹窗", exact: true }).click();
  console.log("PASS returning refreshes location and coalesces resume events");
  assert.equal(await p.evaluate(()=>localStorage.getItem("meetpal-last-located-city")),"三亚市");
  fail = true;
  before = lookups;
  await p.reload();
  await p.locator(".city-name").getByText("三亚市", { exact: true }).waitFor();
  await p.waitForTimeout(300);
  assert(lookups > before, "automatic location is retried after restoration");
  assert.equal(await p.locator(".city-name").innerText(), "三亚市");
  assert.equal(await p.getByText("先选择您所在的城市",{exact:true}).count(),0);
  fail = false;
  city = "无效城市";
  await p.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await p.waitForTimeout(300);
  assert.equal(await p.locator(".city-name").innerText(), "三亚市");
  console.log("PASS reload restores automatic city despite failed or invalid location lookup");
  hold = true;
  city = "北京市";
  const lookupStarted = new Promise((resolve) => (started = resolve));
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await lookupStarted;
  await p.locator(".city-trigger").click();
  await p.getByLabel("或者看看其他城市").selectOption("海口市");
  await p.getByRole("button", { name: "查看这个城市", exact: true }).click();
  await p.getByRole("dialog").waitFor({ state: "detached" });
  release();
  hold = false;
  await p.waitForTimeout(300);
  assert.equal(await p.locator(".city-name").innerText(), "海口市");
  before = lookups;
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p.waitForTimeout(300);
  assert.equal(lookups, before);
  assert.equal(await p.locator(".city-name").innerText(), "海口市");
  console.log(
    "PASS explicit city wins pending auto-location; later return preserves manual choice",
  );
  await p.reload();
  await p.locator(".city-name").getByText("海口市", { exact: true }).waitFor();
  await p.waitForTimeout(300);
  assert.equal(lookups, before, "initial automatic lookup must not override a saved manual city");
  console.log("PASS reload preserves manual city without starting automatic location");
  await c.close();
  const gps = await b.newContext({
    permissions: ["geolocation"],
    geolocation: { latitude: 20.04, longitude: 110.32 },
  });
  await gps.route("https://api.ipify.org/**", (route) => route.abort());
  await gps.route("**/api/v1/geo/location", (route) => {
    const { coordinates } = route.request().postDataJSON();
    const latitude = coordinates?.latitude || 0;
    return route.fulfill({
      json: {
        locatedCity: latitude > 30 ? "上海市" : "海口市",
        coordinates,
        rawCoordinates: coordinates,
        scope: [],
      },
    });
  });
  const moved = await gps.newPage();
  moved.setDefaultTimeout(8000);
  let latest;
  moved.on("request", (req) => {
    if (req.url().endsWith("/snapshot")) latest = req.postDataJSON();
  });
  await moved.goto("http://127.0.0.1:4311/");
  await moved
    .locator(".city-name")
    .getByText("海口市", { exact: true })
    .waitFor();
  await gps.setGeolocation({ latitude: 31.23, longitude: 121.47 });
  await moved.evaluate(() => window.dispatchEvent(new Event("focus")));
  await moved
    .locator(".city-name")
    .getByText("上海市", { exact: true })
    .waitFor();
  assert.deepEqual(latest.coordinates, { latitude: 31.23, longitude: 121.47 });
  console.log(
    "PASS GPS resume sends fresh device coordinates after moving cities",
  );
  await gps.close();
} finally {
  await b.close();
}

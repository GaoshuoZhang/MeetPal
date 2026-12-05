import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const base = "http://127.0.0.1:4311";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    timezoneId: "America/Los_Angeles",
  });
  const response = await context.request.post(`${base}/api/v1/snapshot`, {
    headers: { "X-Meetpal-Request": "1" },
    data: { city: "海口市" },
  });
  assert(response.ok());
  const original = await response.json();
  const sample = original.activities.find((a) => !a.hidden);
  assert(sample);
  const fixture = {
    ...original,
    identity: "feed-test",
    now: "2026-12-05T00:30:00Z",
    discoveryFallback: undefined,
  };
  fixture.activities = Array.from({ length: 41 }, (_, i) => ({
    ...sample,
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    title: `邀约 ${i + 1}`,
    date: "2026-12-06",
    time: "09:00",
    status: "open",
    destination: undefined,
    capacity: 8,
    registrationCount: i === 1 ? 8 : 1,
    registrations: i === 0 ? { "feed-test": { meeting: "origin" } } : {},
  }));
  fixture.teams = original.teams
    .slice(0, 1)
    .map((t) => ({ ...t, members: { "feed-test": "2026-12-01" } }));
  fixture.discoveryIds = [
    ...fixture.teams.map((t) => t.id),
    ...fixture.activities.map((a) => a.id),
  ];
  let failLocation = false,
    lookups = 0,
    snapshots = 0;
  await context.route("https://api.ipify.org/**", (r) =>
    r.fulfill({ json: { ip: "36.101.1.1" } }),
  );
  await context.route("**/api/v1/geo/location", (r) => {
    lookups++;
    return r.fulfill({
      json: failLocation ? { scope: [] } : { locatedCity: "海口市", scope: [] },
    });
  });
  await context.route("**/api/v1/snapshot", (r) => {
    snapshots++;
    const input = r.request().postDataJSON();
    const city = input.city || input.locatedCity;
    return r.fulfill({
      json: {
        ...fixture,
        geo: { city, mode: city ? "ip" : "none" },
        location: city ? "ip" : "none",
        discoveryIds: city ? fixture.discoveryIds : [],
      },
    });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.locator(".date-invitation").first().waitFor();
  assert.equal(await page.locator(".date-invitation").count(), 10);
  assert.deepEqual(
    await page.locator(".today-calendar span").allTextContents(),
    ["12月5号", "十月廿七", "周六"],
  );
  assert.equal(
    await page.locator(".card-corner.registered").innerText(),
    "已报名",
  );
  assert.equal(await page.locator(".card-corner.full").innerText(), "已满员");
  assert.equal(
    await page.locator(".date-countdown").first().innerText(),
    "明天",
  );
  await fs.mkdir("artifacts/feed-updates", { recursive: true });
  await page.screenshot({ path: "artifacts/feed-updates/home.png" });
  const ids1 = await page
    .locator(".date-invitation")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href")));
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  assert.equal(await page.locator(".date-invitation").count(), 10);
  const ids2 = await page
    .locator(".date-invitation")
    .evaluateAll((els) => els.map((el) => el.getAttribute("href")));
  assert(ids2.every((id) => !ids1.includes(id)));
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  await page.getByRole("button", { name: "下一页", exact: true }).click();
  assert.equal(await page.locator(".date-invitation").count(), 1);
  assert(
    await page
      .getByRole("button", { name: "下一页", exact: true })
      .isDisabled(),
  );
  failLocation = true;
  const before = lookups;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert(lookups > before);
  assert.equal(await page.locator(".city-name").innerText(), "海口市");
  assert.equal(await page.locator(".date-invitation").count(), 1);
  const snapshotCount = snapshots;
  await page.waitForTimeout(31000);
  assert(snapshots > snapshotCount, "idle refresh runs");
  assert.equal(await page.locator(".city-name").innerText(), "海口市");
  failLocation = false;
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 852 });
    for (const large of [false, true]) {
      await page.goto(base);
      const toggle = page.locator(".settings-trigger");
      if (((await toggle.getAttribute("aria-pressed")) === "true") !== large)
        await toggle.click();
      await page.locator(".date-invitation").first().waitFor();
      await page.screenshot({
        path: `artifacts/feed-updates/home-${width}-${large ? "large" : "normal"}.png`,
      });
      let expected;
      for (const path of [
        "/",
        "/start",
        "/me",
        "/start/activity",
        `/activities/${fixture.activities[0].id}`,
      ]) {
        await page.goto(base + path);
        await page.locator(".settings-trigger").waitFor();
        const box = await page.locator(".settings-trigger").boundingBox();
        if (!expected) expected = box;
        assert.deepEqual(
          box,
          expected,
          `${width} ${large} ${path}: global button must stay fixed`,
        );
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS 10/10/10/10/1 pagination, joined-team exclusion, dates, colored corners, idle and failed-location preservation, fixed header in normal/large at 320/393px",
  );
  await context.close();
} finally {
  await browser.close();
}

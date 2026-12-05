import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const base = "http://127.0.0.1:4311";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  await fs.mkdir("artifacts/discovery-sorting", { recursive: true });
  for (const precise of [false, true])
    for (const local of [true, false]) {
      const c = await browser.newContext({
        viewport: { width: 393, height: 852 },
      });
      const reply = await c.request.post(`${base}/api/v1/snapshot`, {
        headers: { "X-Meetpal-Request": "1" },
        data: { city: "海口市" },
      });
      assert(reply.ok());
      const original = await reply.json(),
        sample = original.activities[0];
      assert(sample);
      const city = local ? "海口市" : "三亚市";
      const activities = Array.from({ length: 25 }, (_, i) => ({
        ...sample,
        id: `sort-${i}`,
        title: `邀约${i}`,
        date: "2026-12-06",
        time: `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
        distance: precise ? (25 - i) * 100 : 0,
        registrations: {},
        registrationCount: 0,
        destination: undefined,
      }));
      const fixture = {
        ...original,
        now: "2026-12-05T00:00:00Z",
        activities,
        teams: [],
        identity: "",
        discoveryCity: "海口市",
        geo: { mode: precise ? "precise" : "ip", city },
        location: precise ? "normal" : "ip",
        discoveryFallback: local ? undefined : "nearest",
        discoveryIds: activities.map((a) => a.id).reverse(),
      };
      await c.route("**/api/v1/snapshot", (r) => r.fulfill({ json: fixture }));
      await c.route("**/api/v1/geo/location", (r) =>
        r.fulfill({ json: { locatedCity: city, scope: [] } }),
      );
      const p = await c.newPage();
      await p.goto(base);
      await p.locator(".date-invitation").first().waitFor();
      assert.equal(await p.locator(".city-name").innerText(), city);
      assert.equal(await p.locator(".date-invitation").count(), 10);
      assert.equal(await p.locator(".sort-toggle").count(), precise ? 1 : 0);
      const expectFirst = async (n) =>
        assert.equal(
          await p.locator(".date-invitation").first().getAttribute("href"),
          `/activities/sort-${n}`,
        );
      await expectFirst(precise && !local ? 24 : 0);
      if (precise) {
        const before = await p.locator(".sort-toggle").innerText();
        await p.getByRole("button", { name: "下一页", exact: true }).click();
        assert.equal(await p.locator(".date-invitation").count(), 10);
        await p.getByRole("button", { name: "下一页", exact: true }).click();
        assert.equal(await p.locator(".date-invitation").count(), 5);
        await p.locator(".sort-toggle").click();
        assert.equal(await p.locator(".date-invitation").count(), 10);
        await expectFirst(local ? 24 : 0);
        assert.notEqual(await p.locator(".sort-toggle").innerText(), before);
        await p.evaluate(() => window.dispatchEvent(new Event("focus")));
        await p.waitForTimeout(150);
        await expectFirst(local ? 24 : 0);
      }
      for (const width of [320, 393]) {
        await p.setViewportSize({ width, height: 852 });
        for (const large of [false, true]) {
          const toggle = p.locator(".settings-trigger");
          if (
            ((await toggle.getAttribute("aria-pressed")) === "true") !==
            large
          )
            await toggle.click();
          assert(
            await p.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
          await p.screenshot({
            path: `artifacts/discovery-sorting/${precise ? "gps" : "ip"}-${local ? "local" : "nearby"}-${width}-${large ? "large" : "normal"}.png`,
          });
        }
      }
      console.log(
        `PASS ${precise ? "GPS" : "IP"} ${local ? "local" : "nearest city"}: default order, toggle visibility, retained user city, pagination and refresh`,
      );
      await c.close();
    }
} finally {
  await browser.close();
}

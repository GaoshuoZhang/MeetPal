import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { mockLocationServices } from "./location-fixture.mjs";

const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const directory = "artifacts/location";
await fs.mkdir(directory, { recursive: true });
const checks = [];
try {
  for (const mode of [
    "gps",
    "denied",
    "timeout",
    "unavailable",
    "unsupported",
    "ip-backup",
    "all-failed",
    "detail-entry",
  ]) {
    const context = await browser.newContext({
      viewport: { width: 393, height: 852 },
      ...(mode === "gps"
        ? {
            geolocation: { latitude: 20.1, longitude: 110.4 },
            permissions: ["geolocation"],
          }
        : {}),
    });
    try {
      await mockLocationServices(context, {
        ipCity: mode === "all-failed" ? undefined : "海口市",
      });
      if (mode === "ip-backup")
        await context.route("**/api/v1/geo/location", (route) =>
          route.request().postDataJSON().ip
            ? route.fallback()
            : route.fulfill({ json: { scope: [] } }),
        );
      if (["timeout", "unavailable", "unsupported"].includes(mode)) {
        await context.addInitScript((mode) => {
          Object.defineProperty(navigator, "geolocation", {
            value:
              mode === "unsupported"
                ? undefined
                : {
                    getCurrentPosition: (_success, failure) =>
                      failure({ code: mode === "timeout" ? 3 : 2 }),
                  },
          });
        }, mode);
      }
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const expectedMode = mode === "gps" ? "precise" : mode === "all-failed" ? "none" : "ip";
      const settledSnapshot = page.waitForResponse(async response => {
        if (!response.url().endsWith("/snapshot") || !response.ok()) return false;
        const data = await response.json().catch(() => null);
        return data?.geo.mode === expectedMode && (mode === "all-failed" || data?.geo.city === "海口市");
      });
      await page.goto(base + (mode === "detail-entry" ? "/me" : "/"));
      if (mode === "detail-entry")
        await page.getByRole("link", { name: "活动", exact: true }).click();
      await page.waitForFunction(
        (failed) => {
          const trigger = document.querySelector(".city-trigger");
          return (
            trigger?.getAttribute("aria-busy") === "false" &&
            trigger.textContent.trim() === (failed ? "选择城市" : "海口市")
          );
        },
        mode === "all-failed",
        { timeout: 18000 },
      );
      const latest = await (await settledSnapshot).json();
      assert.equal(
        latest.geo.mode,
        mode === "gps" ? "precise" : mode === "all-failed" ? "none" : "ip",
      );
      assert.equal(
        latest.geo.city,
        mode === "all-failed" ? undefined : "海口市",
      );
      if (mode !== "detail-entry" && latest.discoveryIds.length) {
        await page.waitForFunction(
          (count) =>
            document.querySelectorAll(".date-invitation").length === count,
          Math.min(latest.discoveryIds.length, 10),
        );
      }
      if (mode === "gps") {
        await page.locator(".distance").first().waitFor();
        assert((await page.locator(".distance").count()) > 0);
        assert.match(
          await page.locator(".sort-toggle").innerText(),
          /即将发生/,
        );
      } else {
        assert.equal(await page.locator(".distance").count(), 0);
      }
      assert.deepEqual(errors, []);
      if (["gps", "denied", "all-failed"].includes(mode))
        await page.screenshot({ path: `${directory}/${mode}.png` });
      checks.push(mode);
      console.log("PASS", mode);
    } finally {
      await context.close();
    }
  }
  await fs.writeFile(
    `${directory}/checks.json`,
    JSON.stringify(checks, null, 2),
  );
} finally {
  await browser.close();
}

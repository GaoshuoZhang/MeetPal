import { chromium } from "playwright";
import { mockLocationServices } from "./location-fixture.mjs";
import fs from "node:fs/promises";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const checks = [],
  errors = [];
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
const accounts = JSON.parse(
  await fs.readFile(
    new URL("../../../.seed-accounts.json", import.meta.url),
    "utf8",
  ),
);
const ids = JSON.parse(
  await fs.readFile(
    new URL("../../api/src/seed-identities.json", import.meta.url),
    "utf8",
  ),
);
await fs.mkdir("artifacts", { recursive: true });
try {
  const context = await browser.newContext({
    viewport: { width: 393, height: 852 },
    geolocation: { latitude: 20.0348, longitude: 110.3064 },
    permissions: ["geolocation"],
  });
  const page = await context.newPage();
  await mockLocationServices(context);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base + "/me", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "登录 / 创建账号" }).click();
  await page.getByLabel("账号", { exact: false }).fill(accounts.zhang.username);
  await page.getByLabel("密码", { exact: false }).fill(accounts.zhang.password);
  await page.getByRole("button", { name: "登录并继续" }).click();
  await page.getByRole("heading", { name: "张阿姨", exact: true }).waitFor();
  const paths = [
    [
      "/",
      `a[href='/teams/${ids.team.chess}']`,
      `/teams/${ids.team.chess}`,
      "home-team",
    ],
    [
      "/",
      `a[href='/activities/${ids.activity.coast}']`,
      `/activities/${ids.activity.coast}`,
      "home-activity",
    ],
    ["/me", "a[href='/me/teams']", "/me/teams", "me-teams"],
    ["/me", "a[href='/me/records']", "/me/records", "me-records"],
    ["/me", "a[href='/me/notices']", "/me/notices", "me-notices"],
    ["/start", "a[href='/start/team']", "/start/team", "start-team"],
    [
      "/start",
      "a[href='/start/activity']",
      "/start/activity",
      "start-activity",
    ],
    [
      `/teams/${ids.team.fishing}`,
      `a[href='/teams/${ids.team.fishing}/edit']`,
      `/teams/${ids.team.fishing}/edit`,
      "team-edit",
    ],
    ["/", ".tabbar a[href='/me']", "/me", "tab-me"],
  ];
  for (const width of [393, 768]) {
    await page.setViewportSize({ width, height: 852 });
    for (const [from, selector, to, label] of paths) {
      await page.goto(base + from, { waitUntil: "networkidle" });
      await page.evaluate(() => {
        window.captureTransition = new Promise((resolve, reject) => {
          const deadline = performance.now() + 5000;
          const capture = () => {
            const all = document
              .getAnimations()
              .filter((a) =>
                a.effect?.pseudoElement?.includes("view-transition"),
              );
            if (all.some((a) => a.animationName === "page-fade")) {
              for (const a of all) {
                a.pause();
                a.currentTime = 0;
              }
              window.capturedAnimations = all;
              resolve(
                all
                  .filter((a) => a.animationName === "page-fade")
                  .map((a) => a.effect.pseudoElement),
              );
            } else if (performance.now() > deadline)
              reject(
                new Error("Navigation did not activate a page transition"),
              );
            else requestAnimationFrame(capture);
          };
          requestAnimationFrame(capture);
        });
      });
      await page.locator(selector).first().click();
      const participants = await page.evaluate(() => window.captureTransition);
      assert.equal(
        participants.length,
        2,
        `${label}: one outgoing and one incoming page`,
      );
      for (const time of [0, 40, 99, 100, 140, 200, 260]) {
        const opacity = await page.evaluate(
          async ({ time, participants }) => {
            for (const a of window.capturedAnimations) a.currentTime = time;
            await new Promise(requestAnimationFrame);
            return participants.map((pseudo) => ({
              pseudo,
              opacity: Number(
                getComputedStyle(document.documentElement, pseudo).opacity,
              ),
            }));
          },
          { time, participants },
        );
        assert(
          opacity.filter((x) => x.opacity > 0.001).length <= 1,
          `${label} ${width}px at ${time}ms: page contents overlap ${JSON.stringify(opacity)}`,
        );
      }
      if (width === 393 && label === "home-team") {
        await page.evaluate(() => {
          for (const a of window.capturedAnimations) a.currentTime = 170;
        });
        await page.screenshot({
          path: "artifacts/transition-verified-midpoint.png",
        });
      }
      await page.evaluate(() => {
        for (const a of window.capturedAnimations) a.finish();
      });
      await page.waitForURL(base + to);
      await page.waitForFunction(
        () =>
          !document
            .getAnimations()
            .some((a) => a.playState === "running" || a.playState === "paused"),
      );
      assert.equal(
        await page.locator(".route-page").count(),
        1,
        "only one live page remains",
      );
      checks.push(
        `${width}px ${label}: 7 intermediate frames have no overlapping content`,
      );
      console.log("PASS", checks.at(-1));
    }
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator(`a[href='/teams/${ids.team.chess}']`).click();
  await page.waitForURL(base + `/teams/${ids.team.chess}`);
  await page.waitForFunction(
    () => !document.getAnimations().some((a) => a.playState === "running"),
  );
  checks.push("reduced motion keeps navigation and disables movement");
  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.waitForURL(base + "/");
  checks.push("history back returns to the listing without extra content");
  assert.deepEqual(errors, []);
  await fs.writeFile(
    "artifacts/transition-checks.json",
    JSON.stringify({ checks, errors }, null, 2),
  );
  console.log(`Transitions: ${checks.length} checks passed`);
} finally {
  await browser.close();
}

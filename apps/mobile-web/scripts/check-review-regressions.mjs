import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mockLocationServices } from "./location-fixture.mjs";
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const context = await browser.newContext();
  await mockLocationServices(context, { ipCity: "海口市" });
  const response = await context.request.post(base + "/api/v1/snapshot", {
    data: { city: "海口市" },
    headers: { "X-Meetpal-Request": "1" },
  });
  const snapshot = await response.json();
  snapshot.identity = "review-alice";
  await context.route("**/api/v1/snapshot", (r) =>
    r.fulfill({ json: snapshot }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base + "/start/team");
  await page.getByRole("button", { name: "开始填写", exact: true }).click();
  await page.getByLabel("小队名", { exact: true }).fill("Alice private draft");
  await page.waitForFunction(
    () =>
      JSON.parse(
        localStorage.getItem("meetpal-drafts-v2:review-alice") || "{}",
      )["review-alice:team"]?.title === "Alice private draft",
  );
  const saved = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("meetpal-drafts-v2:review-alice"))[
        "review-alice:team"
      ],
  );
  const bob = { ...saved, id: randomUUID(), title: "Bob existing draft" };
  await page.evaluate(
    (bob) =>
      localStorage.setItem(
        "meetpal-drafts-v2:review-bob",
        JSON.stringify({ "review-bob:team": bob }),
      ),
    bob,
  );
  snapshot.identity = "review-bob";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(
    () =>
      document.querySelector('input[name="title"]')?.value ===
      "Bob existing draft",
  );
  await page.waitForTimeout(300);
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("meetpal-drafts-v2:review-bob"))[
          "review-bob:team"
        ].id,
    ),
    bob.id,
  );
  snapshot.identity = "";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("button", { name: "开始填写", exact: true }).waitFor();
  await page.getByRole("button", { name: "开始填写", exact: true }).click();
  let loginIdentity = "review-alice";
  await context.route("**/api/v1/auth/login", (route) => {
    snapshot.identity = loginIdentity;
    return route.fulfill({ json: { ok: true } });
  });
  await page.getByLabel("账号", { exact: false }).fill("review-user");
  await page.getByLabel("密码", { exact: false }).fill("review-password");
  await page.getByRole("button", { name: "登录并继续", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(
    await page.getByLabel("小队名", { exact: true }).inputValue(),
    "Alice private draft",
  );
  await page.waitForTimeout(300);
  assert.equal(
    await page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("meetpal-drafts-v2:review-alice"))[
          "review-alice:team"
        ].id,
    ),
    saved.id,
  );
  snapshot.identity = "";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByRole("button", { name: "开始填写", exact: true }).click();
  loginIdentity = "review-new";
  await page.getByLabel("账号", { exact: false }).fill("review-user");
  await page.getByLabel("密码", { exact: false }).fill("review-password");
  await page.getByRole("button", { name: "登录并继续", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });

  assert.equal(
    await page.getByLabel("小队名", { exact: true }).inputValue(),
    "",
  );
  await page.getByLabel("小队名", { exact: true }).fill("Guest new draft");
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("meetpal-drafts-v2:review-new") || "{}")[
        "review-new:team"
      ]?.title === "Guest new draft",
  );
  assert.equal(
    await page.getByLabel("小队名", { exact: true }).inputValue(),
    "Guest new draft",
  );
  console.log(
    "PASS account changes load the correct draft; logout resets form; guest login restores existing work or starts a new draft",
  );
  const trip = snapshot.activities.find((a) => a.destination);
  assert(trip);
  trip.allowDestination = false;
  trip.nearby = "destination";
  snapshot.discoveryIds = [trip.id];
  snapshot.location = "normal";
  snapshot.discoveryFallback = undefined;
  snapshot.geo = { mode: "precise", city: "海口市" };
  await page.goto(base + "/");
  const card = page.locator(".date-invitation");
  await card.waitFor();
  assert.equal(await card.locator(".where").innerText(), trip.place);
  assert((await card.locator(".indexed-time").innerText()).includes(trip.time));
  assert(
    (await card.locator(".distance").innerText()).includes(
      "附近活动 · 距目的地",
    ),
  );
  assert((await card.innerText()).includes("需在出发点集合"));
  assert(!(await card.innerText()).includes("也可自行前往"));
  trip.allowDestination = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(
    (destination) =>
      document.querySelector(".date-invitation .where")?.textContent ===
      destination,
    trip.destination,
  );
  assert((await card.innerText()).includes("也可自行前往"));
  assert.deepEqual(errors, []);
  console.log(
    "PASS destination-nearby cards respect both allowed meeting policies",
  );
  await context.close();
} finally {
  await browser.close();
}

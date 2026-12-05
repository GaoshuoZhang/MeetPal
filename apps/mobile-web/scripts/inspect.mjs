import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(
  process.env.MEETPAL_NODE_MODULES
    ? path.join(process.env.MEETPAL_NODE_MODULES, "playwright")
    : "playwright",
);
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
const output = path.resolve("artifacts");
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => {
  if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
});
for (const [name, route] of [
  ["home", "/"],
  ["team", "/teams/chess"],
  ["activity", "/activities/walk"],
  ["start", "/start"],
  ["me", "/me"],
  ["my-teams", "/me/teams"],
  ["records", "/me/records"],
  ["form", "/start/team"],
]) {
  await page.goto(base + route, { waitUntil: "networkidle" });
  await page.locator(".app").waitFor();
  await page.screenshot({ path: path.join(output, `${name}-first.png`) });
  console.log(
    name,
    await page.locator("h1").allTextContents(),
    await page
      .locator("img")
      .evaluateAll((imgs) =>
        imgs.every((img) => img.complete && img.naturalWidth > 0),
      ),
  );
}
console.log(
  JSON.stringify({
    errors,
    controls: await page.locator("button").allTextContents(),
  }),
);
await browser.close();

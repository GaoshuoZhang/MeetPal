import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { mockLocationServices } from "./location-fixture.mjs";

const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" });
const page = await context.newPage();
await mockLocationServices(context);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.setDefaultTimeout(10000);
const check = (name, value) => { assert(value, name); console.log("PASS", name); };
const go = async (path) => { await page.goto(base + path); await page.locator(".app").waitFor(); };
try {
  const config = await (await context.request.get(base + "/api/v1/settings/public")).json();
  await go("/me");
  await page.getByRole("button", { name: "登录/注册", exact: true }).click();
  await page.getByRole("button", { name: `${config.demoAccounts[0].name} · 演示`, exact: true }).click();
  await page.locator("dialog").waitFor({ state: "detached" });
  const snapshot = await (await context.request.post(base + "/api/v1/snapshot", { data: { city: "海口市" }, headers: { "X-Meetpal-Request": "1" } })).json();
  const team = snapshot.teams.find((t) => t.members[snapshot.identity]);
  assert(team);
  team.hidden = false;
  team.members[snapshot.identity] = "2020-01-01T00:00:00Z";
  const proposal = {
    id: crypto.randomUUID(), teamId: team.id, author: crypto.randomUUID(),
    before: { time: team.time }, after: { time: "10:00" },
    candidates: [snapshot.identity], total: 15, threshold: 5,
    counts: { yes: 3, no: 0, unsure: 0 }, votes: {}, status: "pending",
  };
  snapshot.proposals = [proposal];
  let voteWrites = 0, failVote = false;
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/snapshot")) return route.fulfill({ json: snapshot });
    if (path.endsWith(`/proposals/${proposal.id}/vote`)) {
      voteWrites++;
      if (failVote) return route.fulfill({ status: 503, json: { error: { message: "投票暂未保存，请重试。" } } });
      const choice = route.request().postDataJSON().choice;
      proposal.votes[snapshot.identity] = choice;
      proposal.counts[choice]++;
      return route.fulfill({ json: { result: null } });
    }
    if (path.includes("/me/drafts/")) return route.fulfill({ json: { data: null, updatedAt: null } });
    if (route.request().method() !== "GET" && !path.includes("/geo/"))
      throw new Error(`Unexpected mutation ${path}`);
    return route.fallback();
  });
  await go(`/teams/${team.id}`);
  check("pending detail edit button is disabled", await page.getByRole("button", { name: "待当前提议完成", exact: true }).isDisabled());
  await go(`/teams/${team.id}/edit`);
  await page.getByRole("heading", { name: "待当前提议完成", exact: true }).waitFor();
  check("direct edit URL cannot bypass pending lock", await page.locator('[name="title"]').count() === 0);
  snapshot.proposals = [];
  await go(`/teams/${team.id}`);
  await page.getByRole("link", { name: "提议更正小队信息", exact: true }).waitFor();
  check("normal team uses proposal wording", true);
  snapshot.proposals = [proposal];
  for (const [choice, label] of [["yes", "我赞同"], ["no", "不赞同"], ["unsure", "不清楚"]]) {
    proposal.votes = {};
    proposal.counts = { yes: 3, no: 0, unsure: 0 };
    await go("/me/teams");
    const card = page.locator(".proposal").first();
    check(`${choice}: three initial options`, await card.locator(".votes button:visible").count() === 3);
    if (choice === "yes") {
      failVote = true;
      await card.getByRole("button", { name: label, exact: true }).click();
      await page.getByRole("alert").filter({ hasText: "投票暂未保存" }).waitFor();
      check("failed vote retains options", await card.locator(".votes button:visible").count() === 3);
      failVote = false;
    }
    await card.getByRole("button", { name: label, exact: true }).click();
    await card.locator('.proposal-toggle[aria-expanded="false"]').waitFor();
    check(`${choice}: auto collapses after success`, await card.locator(".votes button:visible").count() === 0);
    await card.locator(".proposal-toggle").click();
    check(`${choice}: only selected option remains`, await card.locator(".votes button:visible").count() === 1);
    assert.equal(await card.locator(".votes button").innerText(), label + (choice === "yes" ? "\n还少1票" : ""));
    check(`${choice}: no old explanatory paragraph`, !(await card.innerText()).includes("再有"));
    await go("/me");
    await go("/me/teams");
    check(`${choice}: reentry remains collapsed`, await card.locator(".proposal-toggle").getAttribute("aria-expanded") === "false");
    await page.reload();
    await card.locator('.proposal-toggle[aria-expanded="false"]').waitFor();
  }
  proposal.votes = { [snapshot.identity]: "yes" };
  proposal.counts = { yes: 4, no: 0, unsure: 0 };
  await fs.mkdir("artifacts/team-proposals", { recursive: true });
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 852 });
    for (const large of [false, true]) {
      await go("/me/teams");
      const button = page.getByRole("button", { name: /^使用(大|标准)字号$/ });
      if ((await button.getAttribute("aria-pressed") === "true") !== large) await button.click();
      await page.locator(".proposal-toggle").click();
      check(`${width}/${large}: no horizontal overflow`, await page.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      await page.screenshot({ path: `artifacts/team-proposals/${width}-${large}.png` });
    }
  }
  assert.equal(voteWrites, 4);
  assert.deepEqual(errors, []);
  console.log("Team proposal browser checks passed; all votes mocked, no business data changed.");
} finally { await browser.close(); }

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
  const config = await (await context.request.get(base + "/api/v1/auth/demo-accounts")).json();
  await go("/me");
  await page.getByRole("button", { name: "登录/注册", exact: true }).click();
  await page.getByRole("button", { name: `${config[0].name} · 演示`, exact: true }).click();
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
      if (proposal.votes[snapshot.identity]) proposal.counts[proposal.votes[snapshot.identity]]--;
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
  check("joined team detail selects My tab", await page.locator(".tabbar a[aria-current=page]").getAttribute("href") === "/me");
  check("team has no share invitation button", await page.getByRole("button", { name: /分享邀约/ }).count() === 0);
  check("pending detail edit button is disabled", await page.getByRole("button", { name: "待当前提议完成", exact: true }).isDisabled());
  await go(`/teams/${team.id}/edit`);
  await page.getByRole("heading", { name: "待当前提议完成", exact: true }).waitFor();
  check("direct edit URL cannot bypass pending lock", await page.locator('[name="title"]').count() === 0);
  snapshot.proposals = [];
  await go(`/teams/${team.id}`);
  await page.getByRole("link", { name: "提议更正小队信息", exact: true }).waitFor();
  check("normal team uses proposal wording", true);
  check("eligibility hint removed", await page.getByText("您已加入满7天，可以提出修改。", { exact: true }).count() === 0);
  check("leave is last detail action", await page.locator(".detail-body button").last().innerText() === "离开小队");
  await page.getByRole("button", { name: "离开小队", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("button", { name: "继续留在小队", exact: true }).click();
  team.members[snapshot.identity] = new Date().toISOString();
  await go(`/teams/${team.id}`);
  check("new member has no edit entry", await page.getByText("提议更正小队信息", { exact: true }).count() === 0);
  team.members[snapshot.identity] = "2020-01-01T00:00:00Z";
  snapshot.proposals = [proposal];
  for (const [choice, label] of [["yes", "赞成"], ["no", "反对"], ["unsure", "弃权"]]) {
    proposal.votes = {};
    proposal.counts = { yes: 3, no: 0, unsure: 0 };
    await go(choice === "yes" ? "/me" : "/me/teams");
    if (choice === "yes") check("pending proposal can be handled on My page", await page.getByRole("heading", { name: "我的小队", exact: true }).isVisible());
    const card = page.locator(".proposal").first();
    check(`${choice}: three initial options`, await card.locator(".votes button:visible").count() === 3);
    if (choice === "yes") {
      failVote = true;
      await card.getByRole("button", { name: new RegExp(`^${label} `) }).click();
      await page.getByRole("alert").filter({ hasText: "投票暂未保存" }).waitFor();
      check("failed vote retains options", await card.locator(".votes button:visible").count() === 3);
      failVote = false;
    }
    await card.getByRole("button", { name: new RegExp(`^${label} `) }).click();
    await card.locator('.proposal-toggle[aria-expanded="false"]').waitFor();
    check(`${choice}: auto collapses after success`, await card.locator(".votes button:visible").count() === 0);
    check(`${choice}: collapsed status wording`, await card.locator(".proposal-toggle").innerText() === "待完成提议，您已表态");
    await card.locator(".proposal-toggle").focus();
    await page.keyboard.press("Enter");
    check(`${choice}: three vote cards remain`, await card.locator(".votes button:visible").count() === 3);
    assert.equal(await card.locator('.votes button[aria-pressed="true"]').innerText(), `${label} ${proposal.counts[choice]} 票`);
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
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  check("200 percent text no horizontal overflow", await page.locator("main").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await page.screenshot({ path: "artifacts/team-proposals/zoom-200.png", fullPage: true });
  await page.locator('.votes button').filter({ hasText: "反对" }).click();
  await page.locator('.proposal-toggle[aria-expanded="false"]').waitFor();
  await page.locator('.proposal-toggle').click();
  check("changing vote removes previous tally", await page.getByRole("button", { name: "赞成 3 票", exact: true }).count() === 1);
  check("changing vote records new tally", await page.getByRole("button", { name: "反对 1 票", exact: true }).getAttribute("aria-pressed") === "true");
  proposal.status = "rejected";
  await page.reload();
  await page.locator(".proposal-history summary").click();
  await page.locator(".proposal-toggle").click();
  check("finished proposal prevents vote changes", await page.locator(".votes button:disabled").count() === 3);
  assert.equal(voteWrites, 5);
  assert.deepEqual(errors, []);
  console.log("Team proposal browser checks passed; all votes mocked, no business data changed.");
} finally { await browser.close(); }

import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mockLocationServices } from "./location-fixture.mjs";
const require = createRequire(
  new URL("../../api/package.json", import.meta.url),
);
const fixture = (mode) =>
  execFileSync(
    process.execPath,
    [require.resolve("tsx/cli"), "scripts/browser-fixtures.ts", mode],
    {
      cwd: fileURLToPath(new URL("../../api/", import.meta.url)),
      stdio: "pipe",
    },
  );
const base = "http://127.0.0.1:4311";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
await fs.mkdir("artifacts/map-wizard", { recursive: true });
fixture("prepare");
const f = JSON.parse(
  await fs.readFile("artifacts/browser-fixture.json", "utf8"),
);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
let c, p;
try {
  c = await browser.newContext({
    viewport: { width: 393, height: 852 },
    reducedMotion: "reduce",
  });
  await mockLocationServices(c, { ipCity: "海口市" });
  const register = await c.request.post(`${base}/api/v1/auth/register`, {
    headers: { "X-Meetpal-Request": "1" },
    data: { registrationTicket: f.ticket, name: "地图流程验证居民" },
  });
  assert.equal(register.status(), 201, await register.text());
  p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.goto(base + "/start/activity");
  await p.getByRole("button", { name: "开始填写", exact: true }).click();
  await p.getByLabel("活动名", { exact: true }).fill(f.title + "地图活动");
  await p
    .getByLabel("简短介绍", { exact: true })
    .fill("去公园散步，浏览器验证完成后清理。");
  const next = async () => {
    const old = await p.locator('.form-step').innerText();
    await p.getByRole('button', {name:/^下一步(?: · .+)?$/,exact:true}).click();
    await p.waitForFunction(old => document.querySelector('.form-step')?.textContent !== old, old);
  };
  await next();
  await p.getByLabel("自定预计时长", {exact:true}).fill("2");
  await next();
  // The current picker is inline: validate, search without region controls, select,
  // then verify that choosing a result does not reopen the software keyboard.
  await p.getByRole('button',{name:/^下一步(?: · .+)?$/,exact:true}).click();
  const input=p.getByRole('combobox',{name:'集合地点',exact:true});
  assert.equal(await input.getAttribute('aria-invalid'),'true');
  assert.equal(await p.getByRole('dialog').count(),0);
  assert.equal(await p.locator('select').count(),0);
  for(const large of [false,true])for(const width of [320,393]){
    await p.setViewportSize({width,height:852});
    await p.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
    const a=await input.boundingBox(),b=await p.getByRole('button',{name:'搜索集合地点',exact:true}).boundingBox();
    assert(Math.abs(a.y-b.y)<1 && Math.abs(a.height-b.height)<1,'inline search controls align');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.screenshot({path:`artifacts/map-wizard/search-${width}-${large}.png`});
  }
  await p.evaluate(()=>document.documentElement.classList.remove('large-text'));
  await input.fill('万绿园');
  await p.getByRole('button',{name:'搜索集合地点',exact:true}).click();
  await p.getByRole('option').first().waitFor({timeout:45000});
  await p.screenshot({path:'artifacts/map-wizard/search-live.png'});
  await p.getByRole('option').first().click();
  assert.equal(await input.evaluate(el=>el===document.activeElement),false);
  await p.getByRole('button',{name:'入口处',exact:true}).click();
  await next();
  assert.equal(
    await p.locator(".invitation-form input[type=text]").count(),
    0,
    "quick choices precede text inputs",
  );
  await p.getByRole("button", { name: "轻度", exact: true }).click();
  await p.getByRole("button", { name: "免费", exact: true }).click();
  for (const width of [320, 393])
    for (const large of [false, true]) {
      await p.setViewportSize({ width, height: 852 });
      const toggle = p.locator(".settings-trigger");
      if ((await p.locator("html").evaluate(el=>el.classList.contains("large-text"))) !== large)
        await toggle.click();
      await p
        .locator("main")
        .evaluate((el) => (el.scrollTop = el.scrollHeight));
      const rects = await p
        .locator(".wizard-actions button")
        .evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, bottom: r.bottom, width: r.width };
          }),
        );
      const nav = await p.locator(".tabbar").boundingBox();
      assert.equal(rects.length, 2);
      assert.equal(rects[0].y, rects[1].y);
      assert(rects[0].x < rects[1].x);
      assert(rects.every((r) => r.bottom <= nav.y));
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.screenshot({
        path: `artifacts/map-wizard/choices-${width}-${large ? "large" : "normal"}.png`,
      });
    }
  await p.setViewportSize({ width: 393, height: 852 });
  if (await p.locator("html").evaluate(el=>el.classList.contains("large-text")))
    await p.locator(".settings-trigger").click();
  await next();
  assert.equal(await p.locator(".preview-edit-links").count(), 0);
  await p.locator(".preview-row").filter({ hasText: "费用说明" }).click();
  await p
    .getByRole("button", { name: "保存并继续核对", exact: true })
    .waitFor();
  assert.equal(await p.locator(".wizard-actions button").count(), 1);
  assert.equal(
    await p.getByRole("button", { name: "上一步", exact: true }).count(),
    0,
  );
  await p
    .locator("fieldset")
    .filter({ has: p.locator("legend", { hasText: "费用说明" }) })
    .getByRole("button", { name: "文字说明", exact: true })
    .click();
  await p.locator('[name="cost"]').fill("门票自理");
  await p.screenshot({ path: "artifacts/map-wizard/correction.png" });
  await p.getByRole("button", { name: "保存并继续核对", exact: true }).click();
  await p.screenshot({ path: "artifacts/map-wizard/review.png" });
  await p
    .getByRole("button", { name: "先存草稿，不发布", exact: true })
    .click();
  await p.waitForURL(base + "/start");
  const saved = await c.request.get(base + "/api/v1/me/drafts/activity");
  assert.equal((await saved.json()).data.cost, "门票自理");
  const cookies = await c.cookies();
  await c.close();
  c = await browser.newContext({
    viewport: { width: 393, height: 852 },
    reducedMotion: "reduce",
  });
  await c.addCookies(cookies);
  await mockLocationServices(c, { ipCity: "海口市" });
  p = await c.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(15000);
  await p.goto(base + "/start/activity");
  await p.getByRole("button", { name: "确认发布活动", exact: true }).waitFor();
  assert(
    await p
      .locator(".preview-table")
      .textContent()
      .then((s) => s.includes("门票自理")),
  );
  await p.getByRole("button", { name: "确认发布活动", exact: true }).click();
  await p.waitForURL(/\/activities\/[a-f0-9-]+$/);
  assert.equal(
    (await (await c.request.get(base + "/api/v1/me/drafts/activity")).json())
      .data,
    null,
  );
  // No location permission is required for manually searching a team meeting point.
  await mockLocationServices(c);
  await p.goto(base+'/start/team');
  await p.getByRole('button',{name:'开始填写',exact:true}).click();
  await p.getByLabel('小队名',{exact:true}).fill('手动选址检查');
  await p.getByLabel('简短介绍',{exact:false}).fill('无定位权限仍可搜索集合点');
  await next(); await next();
  const manual=p.getByRole('combobox',{name:'集合地点',exact:true});
  await manual.waitFor();
  await p.evaluate(async()=>{await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
  await manual.fill('万绿园');
  assert.equal(await manual.inputValue(),'万绿园');
  await p.getByRole('button',{name:'搜索集合地点',exact:true}).click();
  await p.getByRole('option').first().waitFor({timeout:45000});
  assert.equal(await p.getByRole('dialog').count(),0);
  await p.getByRole('option').first().click();
  assert.equal(await manual.evaluate(el=>el===document.activeElement),false);
  await mockLocationServices(c, { ipCity: "海外" });
  await p.goto(base);
  await p
    .getByRole("button", { name: "当前城市：海外，切换城市", exact: true })
    .click();
  const cityPanel = p.getByRole("dialog");
  await cityPanel
    .getByRole("button", { name: "当前在 海外 点击刷新定位", exact: true })
    .waitFor();
  assert.equal(await cityPanel.getByText(/当前位置：/).count(), 0);
  await cityPanel
    .getByRole("combobox", { name: "或者看看其他城市", exact: true })
    .selectOption("海口市");
  await p.screenshot({ path: "artifacts/map-wizard/city-panel.png" });
  await cityPanel
    .getByRole("button", { name: "查看这个城市", exact: true })
    .click();
  await cityPanel.waitFor({ state: "detached" });
  await p.locator(".city-trigger").click();
  await cityPanel
    .getByRole("button", { name: "当前在 海外 点击刷新定位", exact: true })
    .waitFor();
  await cityPanel
    .getByRole("button", { name: "当前在 海外 点击刷新定位", exact: true })
    .click();
  await cityPanel.waitFor({ state: "detached" });
  assert.equal(errors.length, 0, errors.join("\n"));
  console.log(
    "PASS live AMap inline search with and without location, 320/393 normal+large fixed footer, quick choices, direct correction, cloud draft across browser contexts and publication cleanup",
  );
} catch (e) {
  if (p) {
    await p.screenshot({ path: "artifacts/map-wizard/failure.png" });
    console.log((await p.locator("body").innerText()).slice(-1200));
  }
  throw e;
} finally {
  await browser.close();
  fixture("cleanup");
}

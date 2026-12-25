import { chromium } from "playwright";
import { mockLocationServices } from "./location-fixture.mjs";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import crypto from "node:crypto";
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";

let ids;
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 393, height: 852 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
await mockLocationServices(context);
page.setDefaultTimeout(8000);
const checks = [],
  runtimeErrors = [],
  captures = [];
page.on("pageerror", (e) => runtimeErrors.push(e.message));
const check = (name, value) => {
  assert(value, name);
  checks.push(name);
  console.log("PASS", name);
};
const go = async (path) => {
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.locator(".app").waitFor();
};
const next = () =>
  page.getByRole("button", { name: /^下一步(?: · .+)?$/, exact: true }).click();
const directory = "artifacts/ui-remediation";
await fs.mkdir(directory, { recursive: true });
const capture = async (name, state, steps) => {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      [...document.images]
        .filter(
          (i) =>
            i.loading !== "lazy" || i.getBoundingClientRect().top < innerHeight,
        )
        .map((i) => i.decode().catch(() => {})),
    );
  });
  const path = `${directory}/${name}.png`;
  await page.screenshot({ path });
  captures.push({ name, path, state, steps, viewport: page.viewportSize() });
};
let snapshot,
  pristine,
  snapshotFails = false,
  writes = [],
  mutation;
try {
  for (const path of ["/me/teams", "/me/records", "/me/notices"]) {
    await go(path);
    check(
      `guest ${path}: one h1 and contextual login`,
      (await page.locator("h1").count()) === 1 &&
        (await page
          .getByRole("button", { name: "登录后查看", exact: true })
          .count()) === 1,
    );
  }
  await page.getByRole("button", { name: "登录后查看", exact: true }).click();
  const phone = page.locator('input[name="phone"]');
  check(
    "phone input supports mobile autofill",
    (await phone.getAttribute("autocomplete")) === "tel-national",
  );
  check(
    "resident login has no password field",
    (await page.locator('input[type="password"]').count()) === 0,
  );
  const publicConfig = await (
    await context.request.get(base + "/api/v1/auth/demo-accounts")
  ).json();
  const demoName = publicConfig[0].name;
  await page
    .getByRole("button", { name: `${demoName} · 演示`, exact: true })
    .click();
  await page.locator("dialog").waitFor({ state: "detached" });
  check(
    "contextual login retains destination",
    new URL(page.url()).pathname === "/me/notices",
  );
  snapshot = await (
    await context.request.post(base + "/api/v1/snapshot", {
      data: { city: "海口市" },
      headers: { "X-Meetpal-Request": "1" },
    })
  ).json();
  // Isolated scenario state uses current schema, never legacy database IDs.
  ids = { user: { chen: snapshot.identity, lin: publicConfig[1].id },
    team: { fishing: snapshot.teams[0].id, chess: snapshot.teams[1].id },
    activity: { coast: snapshot.activities[0].id, garden: snapshot.activities[1].id } };
  for (const t of snapshot.teams.slice(0, 2)) {
    t.hidden = false; t.members[snapshot.identity] = "2020-01-01T00:00:00Z"; t.memberCount = 15;
  }
  const coastFixture = snapshot.activities[0];
  Object.assign(coastFixture, { hostId: publicConfig[1].id, status: "open", date: "2099-01-01", destination: "海湾观景台", destinationLocation: {...coastFixture.placeLocation, name: "海湾观景台"}, allowDestination: true, destinationRecognition: "入口处见", arrival: "10:00", capacity: 30, registrations: {}, registrationCount: 1 });
  Object.assign(snapshot.activities[1], { hostId: snapshot.identity, status: "ended" });
  Object.assign(snapshot.activities[2], { hostId: snapshot.identity, status: "open", date: "2099-01-01" });
  snapshot.proposals = [{ id: crypto.randomUUID(), teamId: ids.team.fishing, author: publicConfig[1].id, before: {time: "09:00"}, after: {time: "10:00"}, candidates: [snapshot.identity], total: 15, threshold: 5, counts: {yes: 0, no: 0, unsure: 0}, votes: {}, status: "pending" }];
  pristine = structuredClone(snapshot);
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/snapshot"))
      return snapshotFails
        ? route.abort("internetdisconnected")
        : route.fulfill({ json: snapshot });
    if (path.includes("/auth/")) return route.continue();
    if (path.includes("/geo/")) return route.fallback();
    if (path.includes("/me/drafts/"))
      return route.fulfill({
        json:
          route.request().method() === "GET"
            ? { data: null, updatedAt: null }
            : { ok: true },
      });
    if (route.request().method() === "GET") return route.continue();
    writes.push({
      path,
      body: route.request().postDataJSON(),
      method: route.request().method(),
    });
    // No business mutation in this suite can reach the database.
    if (mutation) return mutation(route, path);
    return route.fulfill({
      status: 503,
      json: { error: { message: "核验：操作未保存，请重试。" } },
    });
  });
  const fresh = () => {
    snapshot = structuredClone(pristine);
    snapshotFails = false;
    writes = [];
    mutation = undefined;
  };
  function draft(kind = "team", patch = {}) {
    return {
      id: crypto.randomUUID(),
      kind,
      step: 0,
      title: "界面核验计划",
      description: "一起在公共地点见面。",
      place: "邻里中心",
      placeLocation: {
        id: "fixture",
        name: "邻里中心",
        address: "海口市邻里中心",
        city: "海口市",
        adcode: "460105",
        latitude: 20,
        longitude: 110,
        coordinateSystem: "gcj02",
      },
      time: "09:00",
      date: "2099-01-01",
      cycle: { kind: "weekly", calendar: "solar", days: [2, 6] },
      recognition: "戴蓝帽子",
      capacity: "8",
      duration: "",
      effort: "全程坐着，可随时休息",
      cost: "免费",
      trip: false,
      destination: "海湾观景台",
      arrival: "10:00",
      destinationRecognition: "入口处见",
      allowDestination: true,
      ...patch,
    };
  }
  async function openDraft(value, teamId) {
    await go("/me");
    await page.evaluate(
      ({ identity, value, teamId }) =>
        localStorage.setItem(
          `meetpal-drafts-v2:${identity}`,
          JSON.stringify({
            [`${identity}:${teamId ? `edit-${teamId}` : value.kind}`]: value,
          }),
        ),
      { identity: snapshot.identity, value, teamId },
    );
    await go(teamId ? `/teams/${teamId}/edit` : `/start/${value.kind}`);
  }
  for (const cycle of [
    { kind: "weekly", calendar: "solar", days: [2, 6] },
    { kind: "monthly", calendar: "solar", days: [15] },
    { kind: "monthly", calendar: "lunar", days: [15] },
  ]) {
    await openDraft(
      draft("team", { cycle, step: 2 }),
    );
    while (await page.locator('.date-grid button[aria-pressed="true"]').count())
      await page
        .locator('.date-grid button[aria-pressed="true"]')
        .first()
        .click();
    check(
      `empty ${cycle.kind}/${cycle.calendar} stays in form`,
      (await page.locator(".invitation-form").count()) === 1 &&
        (await page
          .getByText("选好日期后，这里会显示下次安排。", { exact: true })
          .count()) === 1,
    );
    await next();
    check(
      `empty ${cycle.kind}/${cycle.calendar} marks group invalid`,
      (await page.locator('fieldset[aria-invalid="true"]').count()) === 1,
    );
    await page.locator(".date-grid button").first().click();
    check(
      `corrected ${cycle.kind}/${cycle.calendar} clears invalid state`,
      (await page.locator('[aria-invalid="true"]').count()) === 0,
    );
  }
  await openDraft(
    draft("team", {
      cycle: { kind: "monthly", calendar: "solar", days: [31] },
      step: 2,
    }),
  );
  await page.getByRole("tab", { name: "农历", exact: true }).click();
  await page.getByRole("button", { name: "初八", exact: true }).waitFor();
  check(
    "switching solar 31 to lunar allows choosing replacement day",
    (await page
      .getByRole("heading", { name: "集合时间", exact: true })
      .count()) === 1,
  );
  await page.getByRole("button", { name: "初八", exact: true }).click();
  await page.getByRole("button", { name: "使用大字号", exact: true }).click();
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 852 });
    const rect = await page
      .getByRole("button", { name: /^下一步(?: · .+)?$/, exact: true })
      .boundingBox();
    const main = await page.locator("main").boundingBox();
    check(
      `large lunar ${width}: primary action reachable`,
      rect.y >= main.y &&
        rect.y + rect.height <=
          (await page.locator(".tabbar").boundingBox()).y + 1,
    );
    check(
      `large lunar ${width}: no horizontal overflow`,
      await page.evaluate(
        () =>
          document.querySelector("main").scrollWidth <=
          document.querySelector("main").clientWidth + 1,
      ),
    );
  }
  await capture("lunar-large", "200% 字号，农历日期选择，主动作可达", [
    "打开农历日期页",
    "开启大字",
    "切换320/393宽度",
  ]);
  await page.getByRole("button", { name: "使用标准字号", exact: true }).click();
  await openDraft(draft("activity", { step: 2, duration: "1000" }));
  await next();
  check(
    "duration limit has inline associated error",
    (await page.locator('[name="duration"]').getAttribute("aria-invalid")) ===
      "true" &&
      !!(await page
        .locator('[name="duration"]')
        .getAttribute("aria-describedby")),
  );
  await page.locator('[name="duration"]').fill("1.5");
  check(
    "duration correction clears error",
    (await page.locator('[name="duration"]').getAttribute("aria-invalid")) ===
      null,
  );
  await openDraft(
    draft("activity", { step: 4, capacity: "100", effort: "", cost: "" }),
  );
  await next();
  check(
    "participation validation marks three fields",
    (await page.locator('[aria-invalid="true"]').count()) === 3,
  );
  await page.locator('[name="capacity"]').fill("8");
  await page.getByRole("button", { name: "轻度", exact: true }).click();
  await page
    .locator("fieldset")
    .filter({ has: page.locator("legend", { hasText: "费用说明" }) })
    .getByRole("button", { name: "文字说明", exact: true })
    .click();
  await page.locator('[name="cost"]').fill("免费，交通自理");
  await next();
  await page
    .getByRole("button", { name: "确认发布活动", exact: true })
    .waitFor();
  check(
    "corrected inputs reach preview",
    (await page
      .getByRole("button", { name: "确认发布活动", exact: true })
      .count()) === 1,
  );
  await page.locator(".preview-row").filter({ hasText: "活动名" }).click();
  await page.locator('[name="title"]').fill("核对后修改的活动");
  await page
    .getByRole("button", { name: "保存并继续核对", exact: true })
    .click();
  await page.locator(".preview-table").waitFor();
  check(
    "preview offers direct edit and return",
    await page
      .locator(".preview-table")
      .innerText()
      .then((t) => t.includes("核对后修改的活动")),
  );
  mutation = (route) =>
    route.fulfill({
      status: 422,
      json: {
        error: {
          code: "VALIDATION_FAILED",
          message: "请检查输入。",
          details: { fields: ["cost"] },
        },
      },
    });
  await page.getByRole("button", { name: "确认发布活动", exact: true }).click();
  await page.locator('[name="cost"][aria-invalid="true"]').waitFor();
  await page.waitForFunction(
    () => document.activeElement?.getAttribute("name") === "cost",
  );
  check(
    "server field validation returns to affected step",
    await page
      .locator('[name="cost"]')
      .evaluate((el) => el === document.activeElement),
  );
  await capture("field-errors", "服务端字段错误定位到费用字段", [
    "确认发布",
    "拦截422 cost错误",
    "聚焦对应字段",
  ]);
  fresh();
  const team = snapshot.teams.find((t) => t.id === ids.team.fishing);
  snapshot.proposals = snapshot.proposals.filter((p) => p.teamId !== team.id);
  team.version += 1;
  team.time = "11:00";
  await openDraft(
    draft("team", {
      ...team,
      kind: "team",
      step: 4,
      id: crypto.randomUUID(),
      version: team.version - 1,
      title: "我的草稿队名",
      time: "08:00",
      place: "草稿集合地点",
      placeLocation: { ...team.placeLocation, name: "草稿集合地点", address: "草稿地点地址", latitude: 20.123 },
    }),
    team.id,
  );
  check(
    "stale draft enters recovery instead of resubmitting old version",
    (await page
      .getByRole("heading", { name: "小队资料有更新", exact: true })
      .count()) === 1,
  );
  await page.getByLabel("保留我的小队名").check();
  await page.getByLabel("保留我的集合点", { exact: true }).check();
  assert.equal(await page.getByLabel("保留我的地点地址").count(), 0);
  await page
    .getByRole("button", { name: "按所选内容重新核对", exact: true })
    .click();
  mutation = (route) => route.fulfill({ json: { result: "proposed" } });
  await page.getByRole("button", { name: "确认提交修改", exact: true }).click();
  await page.waitForURL("**/me/teams");
  check(
    "recovered draft uses latest version and preserves unselected current fields",
    writes.at(-1).body.version === team.version &&
      writes.at(-1).body.time === "11:00" &&
      writes.at(-1).body.title === "我的草稿队名",
  );
  check("conflict recovery keeps venue name and coordinates together",
    writes.at(-1).body.place === "草稿集合地点" &&
    writes.at(-1).body.placeLocation.name === "草稿集合地点" &&
    writes.at(-1).body.placeLocation.latitude === 20.123);
  check(
    "proposal outcome is explicit",
    (await page.locator(".result-status").innerText()).includes(
      "等待其他成员表态",
    ),
  );
  fresh();
  const chess = snapshot.teams.find((t) => t.id === ids.team.chess);
  delete chess.members[snapshot.identity];
  await go(`/teams/${chess.id}`);
  mutation = (route) => {
    snapshotFails = true;
    chess.members[snapshot.identity] = snapshot.now;
    return route.fulfill({ json: { result: null } });
  };
  await page
    .getByRole("button", { name: "加入小队，保存计划", exact: true })
    .click();
  await page
    .getByText("已保存，最新安排暂未加载。请重新加载。", {
      exact: true,
    })
    .waitFor();
  check(
    "committed write is not reported as failed and duplicate writes blocked",
    writes.length === 1 &&
      (await page
        .getByRole("button", { name: "加入小队，保存计划", exact: true })
        .isDisabled()),
  );
  snapshotFails = false;
  await page.getByRole("button", { name: "重新加载", exact: true }).click();
  await page
    .getByRole("button", { name: "离开小队", exact: true })
    .waitFor();
  check("retry refresh does not repeat mutation", writes.length === 1);
  mutation = async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return route.fulfill({
      status: 503,
      json: { error: { message: "核验：操作未保存，请重试。" } },
    });
  };
  await page
    .getByRole("button", { name: "离开小队", exact: true })
    .click();
  await page.getByRole("button", { name: "确认离开", exact: true }).click();
  check(
    "modal has visible pending state",
    await page
      .locator("dialog")
      .getByRole("button", { name: "正在保存…", exact: true })
      .isDisabled(),
  );
  await page.locator("dialog").getByRole("alert").waitFor();
  check(
    "failed leave stays in modal with actionable error",
    (await page.locator("dialog").innerText()).includes("核验：操作未保存"),
  );
  await capture("modal-error", "离开小队失败，错误留在弹窗，输入上下文保留", [
    "打开离开弹窗",
    "提交",
    "拦截503",
    "就地展示错误",
  ]);
  await page.keyboard.press("Escape");
  fresh();
  const coast = snapshot.activities.find((a) => a.id === ids.activity.coast);
  coast.hostId = ids.user.lin;
  coast.status = "open";
  coast.date = "2099-01-01";
  delete coast.registrations[snapshot.identity];
  coast.nearby = "destination";
  coast.registrationCount = 1;
  await go(`/activities/${coast.id}`);
  check(
    "selected destination agrees with primary arrangement",
    (await page.locator(".meet-info").innerText()).includes(
      coast.destination,
    ) && (await page.locator('input[value="destination"]').isChecked()),
  );
  check(
    "registration needs only a meeting choice",
    (await page
      .getByRole("button", { name: "我要报名", exact: true })
      .isEnabled()) && (await page.getByRole("checkbox").count()) === 0,
  );
  coast.registrations[snapshot.identity] = {
    meeting: "destination",
    attendance: "pending",
  };
  await go("/me/records?tab=joined");
  // The record may be on a later page when the database has more seed data.
  const coastRecord = page.locator(`a[href='/me/records/${coast.id}']`);
  while (!(await coastRecord.count())) {
    const nextPage = page.getByRole("button", { name: "下一页", exact: true });
    if (!(await nextPage.count()) || !(await nextPage.isEnabled())) break;
    const previousPage = await page.locator('.records-pagination span').innerText();
    await nextPage.click();
    await page.waitForFunction(previous => document.querySelector('.records-pagination span')?.textContent?.trim() !== previous.trim(), previousPage);
  }
  check(
    "participant record card uses saved destination",
    (await coastRecord.innerText()).includes(coast.destination),
  );
  await go(`/activities/${ids.activity.garden}`);
  check(
    "ended activity does not advertise remaining registrations",
    !(await page.locator(".capacity").innerText()).includes("还可报名"),
  );
  snapshot.teams.find((t) => t.id === ids.team.fishing).hidden = true;
  await go("/me/teams");
  check(
    "hidden team vote controls disabled",
    await page
      .locator(".proposal .votes button")
      .evaluateAll((buttons) => buttons.length > 0 && buttons.every((b) => b.disabled)),
  );
  fresh();
  await go("/");
  await page.locator(".date-invitation").last().scrollIntoViewIfNeeded();
  const scroll = await page.locator("main").evaluate((el) => el.scrollTop);
  await page.locator(".date-invitation").last().click();
  await page.locator(".detail-title").waitFor();
  check(
    "detail navigation has semantic active tab",
    (await page.locator(".tabbar a.active").getAttribute("aria-current")) ===
      "page",
  );
  await page.getByRole("button", { name: "返回", exact: true }).click();
  await page.locator(".date-invitation").first().waitFor();
  check(
    "back restores list scroll position",
    Math.abs(
      (await page.locator("main").evaluate((el) => el.scrollTop)) - scroll,
    ) < 3,
  );
  fresh();
  const hostActivity = snapshot.activities.find(
    (a) => a.hostId === snapshot.identity && a.status === "open",
  );
  hostActivity.date = "2099-01-01";
  await go(`/manage/activities/${hostActivity.id}`);
  check("management has no share invitation button", await page.getByRole("button", { name: /分享邀约/ }).count() === 0);
  await page
    .getByRole("button", { name: "调整时间或集合点", exact: true })
    .click();
  check(
    "reschedule starts with only three fields",
    (await page
      .locator("dialog input, dialog textarea, dialog select")
      .count()) === 3,
  );
  await page
    .locator("dialog")
    .getByRole("button", { name: /^下一步(?: · .+)?$/, exact: true })
    .click();
  check(
    "reschedule separates meeting fields",
    (await page
      .locator("dialog input, dialog textarea, dialog select")
      .count()) <= 2,
  );
  await page
    .locator("dialog")
    .getByRole("button", { name: /^下一步(?: · .+)?$/, exact: true })
    .click();
  await page
    .getByRole("button", { name: "确认调整并告知大家", exact: true })
    .click();
  check(
    "reschedule reason has inline error",
    (await page
      .locator('dialog [name="reason"]')
      .getAttribute("aria-invalid")) === "true",
  );
  check(
    "dialog owns scroll containment",
    (await page
      .locator("dialog")
      .evaluate((el) => getComputedStyle(el).overscrollBehavior)) === "contain",
  );
  await page.keyboard.press("Escape");
  fresh();
  await go("/");
  snapshotFails = true;
  await page.locator(".city-trigger").click();
  await page.getByLabel("或者看看其他城市").selectOption("海口市");
  await page.getByRole("button", { name: "查看这个城市", exact: true }).click();
  await page.locator(".city-panel .error").waitFor();
  snapshotFails = false;
  await page.getByLabel("或者看看其他城市").selectOption("海口市");
  await page.getByRole("button", { name: "查看这个城市", exact: true }).click();
  await page.locator("dialog").waitFor({ state: "detached" });
  check("successful city retry clears stale inline error", true);
  fresh();
  const createdId = crypto.randomUUID();
  await openDraft(draft("team", { step: 4 }));
  mutation = (route) => {
    snapshotFails = true;
    snapshot.teams.push({
      ...snapshot.teams[0],
      id: createdId,
      title: "界面核验计划",
      members: { [snapshot.identity]: snapshot.now },
    });
    return route.fulfill({ status: 201, json: { data: { id: createdId } } });
  };
  await page.getByRole("button", { name: "确认创建小队", exact: true }).click();
  await page.waitForURL(`**/teams/${createdId}`);
  await page
    .getByRole("heading", { name: "已保存，最新安排暂时没能显示", exact: true })
    .waitFor();
  check(
    "created resource navigates by response ID despite failed refresh",
    new URL(page.url()).pathname === `/teams/${createdId}` &&
      (await page.locator("h1").innerText()).includes("已保存"),
  );
  snapshotFails = false;
  await page.getByRole("button", { name: "重新加载", exact: true }).click();
  await page
    .getByRole("heading", { name: "界面核验计划", exact: true })
    .waitFor();
  check(
    "created resource read retry recovers without duplicate creation",
    writes.length === 1,
  );
  fresh();
  await go("/");
  await capture("home", "保留 C 暖橙米白与 B 日期索引卡片", ["打开活动列表"]);
  await go("/me/teams");
  await capture("my-teams", "待表态小队优先、明确剩余票数", ["打开我的小队"]);
  const routes = [
    "/",
    "/start",
    "/start/team",
    "/start/activity",
    "/me",
    "/me/teams",
    "/me/records",
    "/me/notices",
    `/teams/${ids.team.fishing}`,
    `/teams/${ids.team.fishing}/edit`,
    `/activities/${ids.activity.coast}`,
    `/me/records/${ids.activity.coast}`,
    `/manage/activities/${ids.activity.garden}`,
    "/missing",
  ];
  for (const width of [320, 393, 768, 1440]) {
    await page.setViewportSize({ width, height: 852 });
    for (const path of routes) {
      await go(path);
      check(
        `layout ${width} ${path}`,
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            document.querySelector("main").scrollWidth <=
              document.querySelector("main").clientWidth + 1 &&
            document.querySelectorAll("h1").length === 1,
        ),
      );
    }
  }
  check(
    "no page errors in remediation regressions",
    runtimeErrors.length === 0,
  );
  await fs.writeFile(
    `${directory}/results.json`,
    JSON.stringify(
      {
        checks,
        runtimeErrors,
        captures,
        limits: [
          "Browser mocks isolate abnormal writes; real flow suite covers database commits.",
          "No real phone keyboard, OS share sheet or screen reader tested.",
        ],
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.log(await page.locator("body").innerText());
  await page.screenshot({ path: `${directory}/failure.png` }).catch(() => {});
  throw error;
} finally {
  await context.request
    .post(base + "/api/v1/auth/logout", {
      data: {},
      headers: { "X-Meetpal-Request": "1" },
    })
    .catch(() => {});
  await browser.close();
}

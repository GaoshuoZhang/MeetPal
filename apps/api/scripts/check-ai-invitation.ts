import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { localDate, type AiSettingsInput, type InvitationIntent } from "@meetpal/domain";
import { DatabaseService } from "../src/database.service";
import { hashPassword } from "../src/auth";
import { json } from "../src/repository";
import { sessionFixture } from "./auth-fixtures";

// Local verification only. An isolated mock provider supplies AI results;
// no credentials or recordings are sent to a live provider.
async function main() {
  const database = new DatabaseService();
  const client = database.client;
  const key = "ai-invitation";
  const old = await client.systemSetting.findUnique({ where: { key } });
  const adminId = randomUUID(), residentId = randomUUID();
  const password = randomUUID(), secret = "local-ai-test-secret";
  const tomorrow = localDate(new Date(Date.now() + 2 * 86400000).toISOString());
  let providerCalls = 0;
  const provider = createServer(async (req, res) => {
    providerCalls++;
    assert.equal(req.headers.authorization, `Bearer ${secret}`);
    const chunks: Buffer[] = [];
    for await (const part of req) chunks.push(Buffer.from(part));
    const body = Buffer.concat(chunks);
    if (req.url?.endsWith("/audio/transcriptions")) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ text: "想约老友一起下棋。" }));
      return;
    }
    if (req.url?.endsWith("/audio/speech")) {
      res.setHeader("Content-Type", "audio/mpeg");
      res.end(Buffer.from("ID3fixture"));
      return;
    }
    const payload = JSON.parse(body.toString());
    const input = JSON.parse(payload.messages[1].content);
    const phrase = input.text as string;
    let patch: InvitationIntent = {};
    let clear: (keyof InvitationIntent)[] | undefined;
    if (phrase.includes("无效输出")) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: "not json" } }] }));
      return;
    }
    if (phrase === "时间先不定" || phrase === "改成九点半" || phrase === "不是八点半，时间先不定" || phrase === "八点不行，改成九点") clear = ["time"];
    else if (phrase === "早上八点不行，改成九点") patch = { time: "09:00" };
    else if (phrase.includes("八点半") || phrase.includes("八点二十") || phrase.includes("八点一起") || phrase.includes("八点三十一起") || phrase.includes("八点一块儿")) patch = { title: "一起散步" };
    else if (phrase === "一次") patch = { kind: "activity" };
    else if (phrase === "后天") patch = { date: tomorrow };
    else if (phrase === "上午") patch = { time: input.question.includes("九点半") ? "09:30" : input.question.includes("八点半") ? "08:30" : input.question.includes("八点二十") ? "08:20" : "08:00" };
    else if (phrase.includes("后天") && phrase.includes("打牌")) patch = {
      kind: "activity", title: "一起打牌", date: tomorrow, time: "15:00", placeQuery: "万绿园东门",
    };
    else if (phrase.includes("后天")) patch = {
      kind: "activity", title: "一起散步", date: tomorrow, time: "08:00",
      placeQuery: "万绿园东门", capacity: "6", cost: "免费", effort: "轻松", recognition: "穿白色上衣",
    };
    else if (phrase.includes("太极")) patch = { title: "一起打太极" };
    else if (phrase.includes("下棋")) patch = { title: "一起下棋" };
    else if (phrase.includes("每周日")) patch = {
      cycle: { kind: "weekly", calendar: "solar", days: [0] }, time: "09:00",
    };
    else if (phrase.includes("每周六")) patch = {
      cycle: { kind: "weekly", calendar: "solar", days: [6] }, time: "08:00",
    };
    else if (phrase.includes("每周")) patch = { kind: "team" };
    else if (phrase.includes("万绿园")) patch = { placeQuery: "万绿园" };
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ patch, ...(clear ? { clear } : {}) }) } }] }));
  });
  await new Promise<void>(resolve => provider.listen(0, "127.0.0.1", resolve));
  const address = provider.address();
  assert(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}/v1`;
  const browserRequire = createRequire(resolve(process.cwd(), "../mobile-web/package.json"));
  const { chromium } = browserRequire("playwright");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  let adminCookie = "";
  const errors: string[] = [];
  async function call(path: string, body?: unknown, method?: string, cookie = adminCookie) {
    const response = await fetch(`http://127.0.0.1:4310/api/v1${path}`, {
      method: method || (body === undefined ? "GET" : "POST"),
      headers: { "Content-Type": "application/json", "X-Meetpal-Request": "1", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, data: await response.json(), cookie: response.headers.getSetCookie().at(-1)?.split(";")[0] || "" };
  }
  try {
    await client.user.createMany({ data: [
      { id: adminId, username: adminId, name: "AI线路验证管理员", role: "admin", passwordHash: await hashPassword(password) },
      { id: residentId, username: residentId, name: "AI邀约验证居民", role: "resident" },
    ] });
    const login = await call("/ops/auth/login", { username: adminId, password });
    assert.equal(login.status, 201);
    adminCookie = login.cookie;
    const line = { enabled: true, baseUrl, model: "fixture", voice: "fixture", apiKey: secret };
    const config: AiSettingsInput = { chat: line, transcription: line, speech: line };
    assert.equal((await call("/ops/ai/settings", config, "PATCH", "")).status, 401);
    const beforeSettings = await call("/ops/ai/settings", undefined, "GET");
    const versionsOf = (value: any) => Object.fromEntries(["chat", "transcription", "speech"].map(kind => [kind, value[kind].version]));
    const saved = await call("/ops/ai/settings", { ...config, versions: versionsOf(beforeSettings.data) }, "PATCH");
    assert.equal(saved.status, 200);
    assert.equal(saved.data.chat.keyConfigured, true);
    assert(!JSON.stringify(saved.data).includes(secret));
    const stored = await client.systemSetting.findUniqueOrThrow({ where: { key } });
    assert(!JSON.stringify(stored.value).includes(secret));
    const publicSettings = await call("/settings/public", undefined, "GET", "");
    assert.deepEqual(publicSettings.data.aiInvitation, { enabled: true, transcription: true, speech: true });
    assert(!JSON.stringify(publicSettings.data).includes(baseUrl));
    for (const kind of ["chat", "transcription", "speech"]) assert.equal((await call("/ops/ai/test", { kind, version: saved.data[kind].version })).status, 201);
    const planAsr = { ...line, baseUrl: "wss://openspeech.bytedance.com/api/v3/plan/sauc/bigmodel_nostream", model: "volc.seedasr.sauc.duration" };
    const plan = await call("/ops/ai/settings", { ...config, transcription: planAsr, versions: versionsOf(saved.data) }, "PATCH");
    assert.equal(plan.status, 200);
    assert.equal((await call("/settings/public", undefined, "GET", "")).data.aiInvitation.transcriptionFormat, "wav");
    const restored = await call("/ops/ai/settings", { ...config, versions: versionsOf(plan.data) }, "PATCH");
    assert.equal(restored.status, 200);
    const invalid = await call("/ai/invitation/turn", { intent: {}, text: "无效输出", question: "测试" }, "POST", "");
    assert.equal(invalid.status, 401);
    for (const endpoint of ["/ai/invitation/places", "/ai/transcription", "/ai/speech"])
      assert.equal((await call(endpoint, {}, "POST", "")).status, 401);
    console.log("PASS AI 线路鉴权、密钥加密和脱敏、三类线路测试及异常响应");

    const disabledVoice = { ...line, enabled: false, apiKey: "" };
    const updated = await call("/ops/ai/settings", { chat: { ...line, apiKey: "" }, transcription: disabledVoice, speech: disabledVoice, versions: versionsOf(restored.data) }, "PATCH");
    assert.equal(updated.data.chat.keyConfigured, true);
    const context = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" });
    await context.addCookies([
      { name: "meetpal_session", value: (await sessionFixture(client, residentId)).split("=")[1], domain: "127.0.0.1", path: "/api/v1" },
      { name: "meetpal_ops", value: adminCookie.split("=")[1], domain: "127.0.0.1", path: "/api/v1" },
    ]);
    const previousCloudDraft = { id: randomUUID(), intent: { title: "旧版草稿" }, lastReply: "", pendingReply: "" };
    const previousSave = await context.request.put("http://127.0.0.1:4311/api/v1/me/voice-draft", {
      headers: { "X-Meetpal-Request": "1" }, data: { data: previousCloudDraft, updatedAt: null },
    });
    assert.equal(previousSave.status(), 200);
    const venue = { id: "ai-test-poi", name: "万绿园东门", address: "海口市万绿园东门", city: "海口市", adcode: "460105", latitude: 20.03, longitude: 110.2, coordinateSystem: "gcj02" };
    await context.route("**/api/v1/geo/location", route => route.fulfill({ json: { locatedCity: "海口市", scope: [] } }));
    await context.route("**/api/v1/ai/invitation/places", route => route.fulfill({ json: { data: [venue, { ...venue, id: "ai-test-south", name: "万绿园南门", address: "海口市万绿园南门" }] } }));
    await context.route("https://api.ipify.org/**", route => route.fulfill({ json: { ip: "1.2.3.4" } }));
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    const voiceDraftPageRequests: string[] = [];
    page.on("request", request => { if (request.url().includes("/api/v1/me/voice-draft")) voiceDraftPageRequests.push(request.method()); });
    const artifact = resolve(process.cwd(), "../../artifacts/ai-implementation");
    await mkdir(artifact, { recursive: true });
    await page.goto("http://127.0.0.1:4312");
    await page.getByRole("menuitem", { name: "系统配置", exact: true }).click();
    await page.locator("#ai-settings").getByText("AI 线路配置", { exact: true }).waitFor();
    await page.getByRole("button", { name: "保存 AI 线路配置", exact: true }).click();
    await page.getByText("AI 线路配置已保存，可测试已启用的线路。", { exact: true }).waitFor();
    await page.getByRole("button", { name: "测试已保存线路", exact: true }).first().click();
    await page.getByText("测试通过", { exact: true }).waitFor();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator("#ai-settings").getByText("AI 线路配置", { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: resolve(artifact, "ops-ai-settings.png"), fullPage: true });
    console.log("PASS 运营后台 AI 线路配置页面");
    await page.setViewportSize({ width: 393, height: 852 });
    await page.goto("http://127.0.0.1:4311/start");
    try {
      await page.getByRole("link", { name: /用语音发起活动/ }).waitFor({ timeout: 15000 });
    } catch (error) {
      const snapshot = await call("/snapshot", { city: "海口市" }, "POST", "");
      console.error("Resident snapshot availability:", snapshot.data.settings?.aiInvitation, "Page:", (await page.locator("body").innerText()).slice(0, 1200));
      await page.screenshot({ path: resolve(artifact, "voice-start-error.png") });
      throw error;
    }
    // Open the normal route directly so the verification never turns on a microphone.
    await page.goto("http://127.0.0.1:4311/start/voice");
    async function answer(text: string) {
      await page.getByRole("button", { name: "用文字回答", exact: true }).click();
      await page.getByLabel("您想说的话").fill(text);
      await page.getByRole("button", { name: "发送这句话", exact: true }).click();
    }
    async function question(text: string) {
      await page.getByRole("heading", { name: text, exact: true }).waitFor();
    }
    await question("您想约大家一起做什么？");
    await answer("想约大家打太极");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("以后每周都见面");
    await question("您想每天、每周哪几天，还是每月固定哪几天见面？");
    await answer("每周六早上八点");
    await question("您想在哪里集合呢？");
    await answer("万绿园");
    await page.getByRole("button", { name: /万绿园东门/ }).waitFor();
    await page.screenshot({ path: resolve(artifact, "voice-place.png") });
    await answer("第一个");
    await question("信息都齐了，准备发布。");
    await answer("改成每周日早上九点");
    await page.getByText("每周日", { exact: true }).waitFor();
    await page.screenshot({ path: resolve(artifact, "voice-review.png") });
    await answer("确认发布");
    await question("小队已创建");
    assert.equal(await client.team.count({ where: { creatorId: residentId } }), 1);
    console.log("PASS 实际 AI 回合接口、语音邀约追问、地点确认、纠错及真实小队发布");
    await page.goto("http://127.0.0.1:4311/start/voice");
    await answer("后天早上八点在万绿园东门约六个人散步，免费，轻松，我穿白色上衣");
    await page.getByRole("button", { name: /万绿园东门/ }).click();
    await question("信息都齐了，准备发布。");
    await answer("好的");
    await question("信息都齐了，准备发布。");
    assert.equal(await client.activity.count({ where: { hostId: residentId } }), 0);
    await page.locator(".voice-invite-summary .message-review-row dt").getByText("留言", { exact: true }).waitFor();
    await page.addScriptTag({ content: `
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } });
      class MessageRecorder {
        static isTypeSupported() { return true; }
        state = 'inactive';
        constructor(stream, options) { this.mimeType = options.mimeType; }
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob([new Uint8Array([0x1a,0x45,0xdf,0xa3,1,2,3])], { type: this.mimeType }) }); this.onstop?.(); }
      }
      window.MediaRecorder = MessageRecorder;
      window.messageTranscript = '大家不要迟到';
      window.SpeechRecognition = class {
        start() {} abort() {}
        stop() { this.onresult?.({ results: [[{ transcript: window.messageTranscript }]] }); this.onend?.(); }
      };
    ` });
    const messageRecord = page.getByRole("button", { name: "按住说话，松开发送", exact: true });
    await messageRecord.focus(); await page.keyboard.down("Space"); await page.waitForTimeout(500); await page.keyboard.up("Space");
    await page.getByText("留言录好了，会和活动一起发布。请核对后确认发布。", { exact: true }).waitFor();
    await page.getByRole("button", { name: "重听留言", exact: true }).waitFor();
    await page.getByRole("button", { name: "删除留言", exact: true }).click();
    await page.evaluate(() => { (window as any).messageTranscript = "不用了"; });
    await messageRecord.focus(); await page.keyboard.down("Space"); await page.waitForTimeout(400); await page.keyboard.up("Space");
    await page.getByText("好的，不录留言。请核对后确认发布。", { exact: true }).waitFor();
    assert.equal(await page.getByRole("button", { name: "重听留言", exact: true }).count(), 0);
    const directRecord = page.getByRole("button", { name: "长按语音留言", exact: true });
    await directRecord.focus(); await page.keyboard.down("Space"); await page.waitForTimeout(400); await page.keyboard.up("Space");
    await page.getByRole("button", { name: "重听留言", exact: true }).waitFor();
    await page.getByRole("button", { name: "确认发布", exact: true }).click();
    await question("活动已发布");
    const activityWithMessage = await client.activity.findFirstOrThrow({ where: { hostId: residentId } });
    assert.match(String((activityWithMessage.data as { messageAudio?: string }).messageAudio), /^\/api\/v1\/voices\//);
    await page.getByRole("link", { name: "查看邀约" }).click();
    await page.getByRole("region", { name: "发起人想说的话" }).waitFor();
    console.log("PASS 完整表达、留言录音、明确确认及真实单次活动发布");
    await page.goto("http://127.0.0.1:4311/start/voice");
    await answer("后天下午三点在万绿园东门打牌");
    await page.getByRole("button", { name: /万绿园东门/ }).click();
    await question("信息都齐了，准备发布。");
    assert.equal(await page.getByText("这次活动比较轻松、中等，还是比较费体力？", { exact: true }).count(), 0);
    await page.getByText("轻松（按活动内容估计）", { exact: true }).waitFor();
    await page.getByText("待商议（可修改）", { exact: true }).waitFor();
    await page.evaluate(id => localStorage.removeItem(`meetpal-voice-invitation:${id}`), residentId);
    await page.reload();
    console.log("PASS 打牌邀约直接整理可修改的默认信息");
    const oldLocal = JSON.stringify(previousCloudDraft);
    await page.evaluate(({ id, oldLocal }) => localStorage.setItem(`meetpal-voice-invitation:${id}`, oldLocal), { id: residentId, oldLocal });
    await page.goto("http://127.0.0.1:4311/start/voice");
    await answer("想约大家打太极");
    assert.equal(await page.getByText("更多操作", { exact: true }).count(), 0);
    assert.equal(await page.getByText("先存草稿", { exact: true }).count(), 0);
    await page.getByRole("button", { name: "返回", exact: true }).click();
    await page.waitForURL(url => !url.pathname.endsWith("/start/voice"));
    await page.goto("http://127.0.0.1:4311/start/voice");
    await question("您想约大家一起做什么？");
    const keptCloud = await (await context.request.get("http://127.0.0.1:4311/api/v1/me/voice-draft")).json();
    assert.equal(keptCloud.data.id, previousCloudDraft.id);
    assert.equal(keptCloud.data.intent.title, "旧版草稿");
    assert.equal(await page.evaluate(id => localStorage.getItem(`meetpal-voice-invitation:${id}`), residentId), oldLocal);
    assert.deepEqual(voiceDraftPageRequests, []);
    const legacyUpdate = await context.request.put("http://127.0.0.1:4311/api/v1/me/voice-draft", {
      headers: { "X-Meetpal-Request": "1" }, data: { data: { ...previousCloudDraft, intent: { title: "旧版草稿更新" } }, updatedAt: keptCloud.updatedAt },
    });
    assert.equal(legacyUpdate.status(), 200);
    const staleUpdate = await context.request.put("http://127.0.0.1:4311/api/v1/me/voice-draft", {
      headers: { "X-Meetpal-Request": "1" }, data: { data: previousCloudDraft, updatedAt: keptCloud.updatedAt },
    });
    assert.equal(staleUpdate.status(), 409);
    const staleDelete = await context.request.delete(`http://127.0.0.1:4311/api/v1/me/voice-draft?id=${previousCloudDraft.id}&updatedAt=${encodeURIComponent(keptCloud.updatedAt)}`, { headers: { "X-Meetpal-Request": "1" } });
    assert.equal(staleDelete.status(), 409);
    const stalePublish = await context.request.post("http://127.0.0.1:4311/api/v1/teams", {
      headers: { "X-Meetpal-Request": "1", "Idempotency-Key": previousCloudDraft.id, "X-Voice-Draft-Version": keptCloud.updatedAt },
      data: { title: "一起打太极", description: "", place: venue.name, placeLocation: venue, time: "08:00", cycle: { kind: "weekly", calendar: "solar", days: [6] } },
    });
    assert.equal(stalePublish.status(), 409);
    console.log("PASS 返回后不保存本次对话，旧版云端草稿保持原样");
    await page.evaluate((id) => {
      localStorage.setItem(`meetpal-voice-invitation:${id}`, JSON.stringify({
        id: "broken", intent: { kind: "team", cycle: { kind: "weekly" } }, lastReply: "", pendingReply: "",
      }));
    }, residentId);
    await page.reload();
    await question("您想约大家一起做什么？");
    await answer("八点半约大家散步");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("一次");
    await question("您想约哪一天，几点开始呢？");
    await answer("后天");
    await question("您刚才说“八点半约大家散步”，是早上还是晚上呢？");
    await answer("上午");
    await question("您想在哪里集合呢？");
    await answer("万绿园");
    await page.getByRole("button", { name: /万绿园东门/ }).click();
    await question("信息都齐了，准备发布。");
    await page.getByText("08:30", { exact: true }).waitFor();
    await page.evaluate(id => localStorage.removeItem(`meetpal-voice-invitation:${id}`), residentId);
    await page.reload();
    await question("您想约大家一起做什么？");
    await answer("八点二十约大家散步");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("一次");
    await question("您想约哪一天，几点开始呢？");
    await answer("后天");
    await question("您刚才说“八点二十约大家散步”，是早上还是晚上呢？");
    await answer("上午");
    await answer("万绿园");
    await page.getByRole("button", { name: /万绿园东门/ }).click();
    await question("信息都齐了，准备发布。");
    await page.getByText("08:20", { exact: true }).waitFor();
    await page.evaluate(id => localStorage.removeItem(`meetpal-voice-invitation:${id}`), residentId);
    await page.reload();
    await question("您想约大家一起做什么？");
    await answer("八点一起散步");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("一次");
    await question("您想约哪一天，几点开始呢？");
    await answer("后天");
    await question("您刚才说“八点一起散步”，是早上还是晚上呢？");
    await page.evaluate(id => localStorage.removeItem(`meetpal-voice-invitation:${id}`), residentId);
    await page.reload();
    await question("您想约大家一起做什么？");
    await answer("八点三十一起散步");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("一次");
    await question("您想约哪一天，几点开始呢？");
    await answer("后天");
    await question("您刚才说“八点三十一起散步”，是早上还是晚上呢？");
    await page.evaluate(id => localStorage.removeItem(`meetpal-voice-invitation:${id}`), residentId);
    await page.reload();
    await question("您想约大家一起做什么？");
    await answer("八点一块儿散步");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("时间先不定");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("一次");
    await question("您想约哪一天，几点开始呢？");
    await answer("后天");
    await question("您想几点集合？请告诉我是上午还是下午。");
    await page.evaluate(id => localStorage.removeItem(`meetpal-voice-invitation:${id}`), residentId);
    await page.reload();
    await question("您想约大家一起做什么？");
    await answer("八点半约大家散步");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("不是八点半，时间先不定");
    await question("您想只约这一次，还是以后固定相聚？");
    await answer("一次");
    await question("您想约哪一天，几点开始呢？");
    await answer("后天");
    await question("您想几点集合？请告诉我是上午还是下午。");
    await page.evaluate(id => localStorage.removeItem(`meetpal-voice-invitation:${id}`), residentId);
    await page.reload();
    await question("您想约大家一起做什么？");
    await answer("后天早上八点在万绿园东门约六个人散步，免费，轻松，我穿白色上衣");
    await page.getByRole("button", { name: /万绿园东门/ }).click();
    await question("信息都齐了，准备发布。");
    await answer("改成九点半");
    await question("您刚才说“九点半”，是早上还是晚上呢？");
    await answer("上午");
    await question("信息都齐了，准备发布。");
    await page.getByText("09:30", { exact: true }).waitFor();
    await answer("八点不行，改成九点");
    await question("您刚才说“九点”，是早上还是晚上呢？");
    await answer("上午");
    await question("信息都齐了，准备发布。");
    await answer("早上八点不行，改成九点");
    await question("您刚才说“九点”，是早上还是晚上呢？");
    await page.evaluate(id => localStorage.removeItem(`meetpal-voice-invitation:${id}`), residentId);
    await page.reload();
    await question("您想约大家一起做什么？");
    console.log("PASS 时间歧义和页面刷新后重新开始");
    await page.setViewportSize({ width: 320, height: 740 });
    await page.getByRole("button", { name: "使用大字号", exact: true }).click();
    const overflow = await page.locator("main").evaluate(el => el.scrollWidth > el.clientWidth + 1);
    assert.equal(overflow, false);
    assert(await page.locator("main").evaluate(el => el.clientHeight >= 250));
    assert(await page.locator(".voice-composer-label").evaluate(el => parseFloat(getComputedStyle(el).fontSize) >= 18));
    assert((await page.getByRole("button", { name: "用文字回答" }).boundingBox())!.width >= 56);
    await page.screenshot({ path: resolve(artifact, "voice-large-320.png") });
    assert.deepEqual(errors, []);
    assert(providerCalls > 5);
    console.log("PASS 320px 大字模式、无页面错误");
    await context.close();
    const guestContext = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const guestCookie = (await sessionFixture(client, residentId)).split("=")[1];
    await guestContext.route("**/api/v1/geo/location", route => route.fulfill({ json: { locatedCity: "海口市", scope: [] } }));
    await guestContext.route("**/api/v1/ai/invitation/places", route => route.fulfill({ json: { data: [venue] } }));
    await guestContext.route("https://api.ipify.org/**", route => route.fulfill({ json: { ip: "1.2.3.4" } }));
    await guestContext.route("**/api/v1/snapshot", async route => {
      const response = await route.fetch();
      const snapshot = await response.json();
      snapshot.settings.demoAccounts = [{ id: residentId, name: "AI邀约验证居民" }, { id: "layout-demo", name: "演示居民" }];
      snapshot.settings.demoLoginEnabled = true;
      await route.fulfill({ response, json: snapshot });
    });
    await guestContext.route("**/api/v1/auth/demo-login", async route => {
      await guestContext.addCookies([{ name: "meetpal_session", value: guestCookie, domain: "127.0.0.1", path: "/api/v1" }]);
      await route.fulfill({ json: { status: "authenticated", id: residentId } });
    });
    const guestPage = await guestContext.newPage();
    guestPage.on("pageerror", error => errors.push(error.message));
    await guestPage.goto("http://127.0.0.1:4311/start");
    await guestPage.goto("http://127.0.0.1:4311/start/voice");
    await guestPage.getByRole("heading", { name: "登录后使用语音邀约", exact: true }).waitFor();
    assert.equal(await guestPage.getByRole("button", { name: "开启语音对话" }).count(), 0);
    for (const width of [320, 393]) {
      await guestPage.setViewportSize({ width, height: 852 });
      for (const large of [false, true]) {
        if (large) await guestPage.getByRole("button", { name: "使用大字号", exact: true }).click();
        const demos = guestPage.locator(".demo-logins .btn");
        await demos.nth(1).waitFor();
        const demoBoxes = await demos.evaluateAll(buttons => buttons.map(button => {
          const { top, right, bottom, left } = button.getBoundingClientRect(); return { top, right, bottom, left };
        }));
        const back = await guestPage.getByRole("link", { name: "返回发起", exact: true }).boundingBox();
        assert(back);
        assert(back.y - Math.max(...demoBoxes.map(box => box.bottom)) >= 12, `登录页演示账号与返回按钮应有间距：${width}px，大字=${large}`);
        assert(demoBoxes[1].left - demoBoxes[0].right >= 8 || demoBoxes[1].top - demoBoxes[0].bottom >= 8, "演示账号之间应有间距");
        if (large) await guestPage.getByRole("button", { name: "使用标准字号", exact: true }).click();
      }
    }
    await guestPage.getByRole("button", { name: /AI邀约验证居民/ }).click();
    await guestPage.getByRole("heading", { name: "您想约大家一起做什么？", exact: true }).waitFor();
    assert.equal(await guestPage.getByText("更多操作", { exact: true }).count(), 0);
    assert.equal(await guestPage.getByText("先存草稿", { exact: true }).count(), 0);
    assert.equal(await guestPage.getByText(/录音只保留在本页/).count(), 0);
    await guestContext.close();
    console.log("PASS 游客登录拦截、登录页按钮间距及页面简化");
    // Simulate the browser's recognition and synthesis callbacks, while still
    // using the real chat API, draft state, validation and publication API.
    const handsFree = await browser.newContext({ viewport: { width: 393, height: 852 } });
    await handsFree.addCookies([{ name: "meetpal_session", value: (await sessionFixture(client, residentId)).split("=")[1], domain: "127.0.0.1", path: "/api/v1" }]);
    await handsFree.addInitScript({ content: `
      window.voiceReplies = ["后天早上八点在万绿园东门约六个人散步，免费，轻松，我穿白色上衣", "第一个", "确认发布"];
      window.heard = []; window.startedRecordings = 0; window.stoppedTracks = 0;
      Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
        cancel() {},
        speak(utterance) {
          window.heard.push(utterance.text);
          setTimeout(() => { utterance.onstart?.(); utterance.onend?.(); }, 30);
        }
      } });
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => { if (window.delayMic) await new Promise(resolve => setTimeout(resolve, 600)); return { getTracks: () => [{ stop() { window.stoppedTracks++; } }] }; } } });
      class FixtureRecorder {
        static isTypeSupported() { return true; }
        state = "inactive";
        constructor(stream, options) { this.mimeType = options.mimeType; }
        start() { this.state = "recording"; window.startedRecordings++; }
        stop() {
          this.state = "inactive";
          this.ondataavailable?.({ data: new Blob([new Uint8Array([0x1a,0x45,0xdf,0xa3,1,2,3])], { type: this.mimeType }) });
          this.onstop?.();
        }
      }
      window.MediaRecorder = FixtureRecorder;
      function FixtureRecognition() {}
      FixtureRecognition.prototype.start = function () {};
      FixtureRecognition.prototype.abort = function () {};
      FixtureRecognition.prototype.stop = function () {
        const finish = () => {
          const transcript = window.voiceReplies.shift();
          if (transcript) this.onresult?.({ results: [[{ transcript }]] });
          this.onend?.();
        };
        if (window.delayRecognition) setTimeout(finish, 200); else finish();
      };
      for (const property of ["SpeechRecognition", "webkitSpeechRecognition"]) {
        Object.defineProperty(window, property, { configurable: true, writable: true, value: FixtureRecognition });
      }
    ` });
    await handsFree.route("**/api/v1/geo/location", route => route.fulfill({ json: { locatedCity: "海口市", scope: [] } }));
    await handsFree.route("**/api/v1/ai/invitation/places", route => route.fulfill({ json: { data: [venue] } }));
    await handsFree.route("https://api.ipify.org/**", route => route.fulfill({ json: { ip: "1.2.3.4" } }));
    const handsFreePage = await handsFree.newPage();
    handsFreePage.on("pageerror", error => errors.push(error.message));
    await handsFreePage.goto("http://127.0.0.1:4311/start");
    await handsFreePage.getByRole("link", { name: /用语音发起活动/ }).click();
    const hold = handsFreePage.getByRole("button", { name: "按住说话，松开发送" });
    async function sendVoice() {
      await hold.focus();
      await handsFreePage.keyboard.down("Space");
      await handsFreePage.waitForTimeout(450);
      await handsFreePage.keyboard.up("Space");
    }
    await handsFreePage.evaluate(() => { (window as any).delayMic = true; });
    await hold.focus(); await handsFreePage.keyboard.down("Space");
    await handsFreePage.waitForTimeout(100);
    await handsFreePage.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: true }); document.dispatchEvent(new Event("visibilitychange")); });
    await handsFreePage.waitForTimeout(700);
    const afterBackground = await handsFreePage.evaluate(() => ({ started: (window as any).startedRecordings, stopped: (window as any).stoppedTracks }));
    assert.equal(afterBackground.started, 0, "后台授权后不能启动录音");
    assert.equal(afterBackground.stopped, 1, "迟到的麦克风授权必须释放");
    await handsFreePage.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: false }); document.dispatchEvent(new Event("visibilitychange")); });
    await handsFreePage.keyboard.up("Space");
    await hold.focus();
    await handsFreePage.keyboard.down("Space");
    await handsFreePage.waitForTimeout(100);
    await handsFreePage.keyboard.up("Space");
    await handsFreePage.getByText("麦克风刚准备好，请再次按住说话。", { exact: true }).waitFor();
    assert.equal(await handsFreePage.getByRole("button", { name: /^播放我的第/ }).count(), 0);
    await handsFreePage.evaluate(() => { (window as any).delayMic = false; });
    const bounds = await hold.boundingBox();
    assert(bounds);
    const startX = bounds.x + bounds.width / 2, startY = bounds.y + bounds.height / 2;
    await handsFreePage.mouse.move(startX, startY);
    await handsFreePage.mouse.down(); await handsFreePage.waitForTimeout(450);
    assert.equal(await handsFreePage.locator(".voice-wave-bars i").first().evaluate(el => getComputedStyle(el).animationName), "voice-level");
    assert.equal(await handsFreePage.getByText(/滑到这里/).count(), 0);
    await handsFreePage.screenshot({ path: resolve(artifact, "voice-record-overlay.png") });
    await handsFreePage.mouse.move(10, startY - 90);
    await handsFreePage.mouse.up();
    await handsFreePage.getByRole("button", { name: /万绿园东门/ }).waitFor();
    assert.equal(await handsFreePage.getByText("语音播放失败，请检查声音设置。", { exact: true }).count(), 0);
    await handsFreePage.waitForFunction(() => (window as any).heard.some((text: string) => text.includes("相关地点")));
    await handsFreePage.screenshot({ path: resolve(artifact, "voice-chat.png") });
    await sendVoice();
    await handsFreePage.getByRole("heading", { name: "信息都齐了，准备发布。" }).waitFor();
    assert.equal(await handsFreePage.getByRole("button", { name: /^播放我的第/ }).count(), 2);
    await handsFreePage.evaluate(() => (window as any).voiceReplies.unshift(""));
    await sendVoice();
    await handsFreePage.getByText("语音留言", { exact: true }).waitFor();
    await handsFreePage.getByText("留言录好了，会和活动一起发布。请核对后确认发布。", { exact: true }).waitFor();
    assert.equal(await handsFreePage.getByText("这段录音还没发送").count(), 0);
    assert.equal(await handsFreePage.getByRole("button", { name: /^播放我的第/ }).count(), 3);
    await handsFreePage.evaluate(() => { (window as any).delayRecognition = true; (window as any).voiceReplies.unshift("中断后继续发送"); });
    await hold.scrollIntoViewIfNeeded();
    const nextHold = await hold.boundingBox(); assert(nextHold);
    await handsFreePage.mouse.move(nextHold.x + nextHold.width / 2, nextHold.y + nextHold.height / 2); await handsFreePage.mouse.down();
    await handsFreePage.waitForTimeout(450);
    await hold.dispatchEvent("pointercancel", { pointerId: 1, pointerType: "mouse", isPrimary: true, button: 0 });
    await handsFreePage.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: true }); document.dispatchEvent(new Event("visibilitychange")); });
    await handsFreePage.waitForTimeout(400); await handsFreePage.mouse.up();
    await handsFreePage.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: false }); document.dispatchEvent(new Event("visibilitychange")); });
    await handsFreePage.getByText("中断后继续发送", { exact: true }).waitFor();
    await handsFreePage.waitForFunction(() => !(document.querySelector('[aria-label="按住说话，松开发送"]') as HTMLButtonElement)?.disabled);
    await handsFreePage.evaluate(() => { (window as any).voiceReplies.unshift("后台也继续发送"); });
    await hold.focus(); await handsFreePage.keyboard.down("Space"); await handsFreePage.waitForTimeout(450);
    await handsFreePage.keyboard.up("Space");
    await handsFreePage.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: true }); document.dispatchEvent(new Event("visibilitychange")); });
    await handsFreePage.waitForTimeout(400);
    await handsFreePage.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, value: false }); document.dispatchEvent(new Event("visibilitychange")); (window as any).delayRecognition = false; });
    await handsFreePage.getByText("后台也继续发送", { exact: true }).waitFor();
    assert.equal(await handsFreePage.getByText("这段录音还没发送").count(), 0);
    await handsFreePage.waitForFunction(() => !(document.querySelector('[aria-label="按住说话，松开发送"]') as HTMLButtonElement)?.disabled);
    await sendVoice();
    const publishDialog = handsFreePage.getByRole("dialog", { name: "确认发布邀约？" });
    try { await publishDialog.waitFor({ timeout: 7000 }); }
    catch (error) { console.error("Voice confirmation debug", await handsFreePage.evaluate(() => ({ text: document.body.innerText.slice(-2500), replies: (window as any).voiceReplies }))); throw error; }
    assert.equal(await client.activity.count({ where: { hostId: residentId } }), 1);
    await publishDialog.getByRole("button", { name: "确认发布", exact: true }).click();
    await handsFreePage.getByRole("heading", { name: "活动已发布", exact: true }).waitFor({ timeout: 15000 });
    assert.equal(await client.activity.count({ where: { hostId: residentId } }), 2);
    const heard = await handsFreePage.evaluate(() => (window as typeof window & { heard: string[] }).heard);
    assert(heard.length >= 1);
    assert.deepEqual(errors, []);
    console.log("PASS 按住录音、松开发送、录音回放与系统语音，模拟浏览器至真实发布");
    await handsFree.close();
    const recorded = await browser.newContext({ viewport: { width: 393, height: 852 } });
    await recorded.addCookies([{ name: "meetpal_session", value: (await sessionFixture(client, residentId)).split("=")[1], domain: "127.0.0.1", path: "/api/v1" }]);
    await recorded.addInitScript({ content: `
      const realTimeout = window.setTimeout.bind(window);
      window.setTimeout = (handler, delay, ...args) => {
        if (delay === 45000) { window.fireVoiceLimit = handler; return realTimeout(() => {}, delay); }
        return realTimeout(handler, delay, ...args);
      };
      Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } });
      HTMLMediaElement.prototype.play = function () { this.dispatchEvent(new Event("play")); this.dispatchEvent(new Event("pause")); return Promise.resolve(); };
      HTMLMediaElement.prototype.pause = function () {};
      class FixtureRecorder {
        static isTypeSupported() { return true; }
        state = "inactive";
        constructor(stream, options) { this.mimeType = options.mimeType; }
        start() { this.state = "recording"; }
        stop() {
          this.state = "inactive";
          const buffer = new ArrayBuffer(44 + 16000), view = new DataView(buffer);
          const write = (offset, text) => [...text].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
          write(0, "RIFF"); view.setUint32(4, buffer.byteLength - 8, true); write(8, "WAVEfmt ");
          view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
          view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
          write(36, "data"); view.setUint32(40, 16000, true);
          this.ondataavailable?.({ data: new Blob([buffer], { type: this.mimeType }) }); this.onstop?.();
        }
      }
      window.MediaRecorder = FixtureRecorder;
    ` });
    await recorded.route("**/api/v1/snapshot", async route => {
      const response = await route.fetch();
      const data = await response.json(); data.settings.aiInvitation.transcription = true; data.settings.aiInvitation.transcriptionFormat = "wav";
      await route.fulfill({ response, json: data });
    });
    let uploads = 0;
    await recorded.route("**/api/v1/ai/transcription", async route => {
      const payload = route.request().postDataJSON();
      assert.equal(payload.mime, "audio/wav");
      const wav = Buffer.from(payload.audio, "base64");
      assert.equal(wav.subarray(0, 4).toString(), "RIFF");
      assert.equal(wav.readUInt32LE(24), 16000);
      assert.equal(wav.readUInt16LE(22), 1);
      uploads++;
      if (uploads <= 3) { await new Promise(resolve => setTimeout(resolve, 200)); await route.fulfill({ status: 503, json: { message: "模拟识别故障" } }); }
      else await route.fulfill({ json: { text: "想约大家打太极" } });
    });
    const recordedPage = await recorded.newPage();
    await recordedPage.goto("http://127.0.0.1:4311/start/voice");
    const recordButton = recordedPage.getByRole("button", { name: "按住说话，松开发送" });
    await recordButton.focus(); await recordedPage.keyboard.down("Space");
    await recordedPage.waitForTimeout(450); await recordedPage.keyboard.up("Space");
    await recordedPage.getByText("正在识别…", { exact: true }).waitFor();
    assert.equal(await recordedPage.getByRole("button", { name: /^播放我的第/ }).count(), 1);
    await recordedPage.getByRole("button", { name: /^播放我的第/ }).click();
    await recordedPage.getByText("识别失败", { exact: true }).waitFor();
    assert.equal(uploads, 1);
    assert.equal(await recordedPage.getByText("这段录音还没发送").count(), 0);
    assert.equal(await recordedPage.getByRole("button", { name: /^播放我的第/ }).count(), 1);
    await recordedPage.screenshot({ path: resolve(artifact, "voice-failed-inline.png") });
    for (const width of [320, 393]) {
      await recordedPage.setViewportSize({ width, height: 852 });
      await recordedPage.getByRole("button", { name: "使用大字号", exact: true }).click();
      const geometry = await recordedPage.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth }));
      assert(geometry.width <= geometry.viewport, `语音页面不能横向溢出：${width}px`);
      if (width === 320) await recordedPage.screenshot({ path: resolve(artifact, "voice-large-inline.png") });
      await recordedPage.getByRole("button", { name: "使用标准字号", exact: true }).click();
    }
    assert.equal(await recordedPage.getByRole("button", { name: "重新识别", exact: true }).count(), 0);
    for (let attempt = 2; attempt <= 3; attempt++) {
      await recordButton.focus(); await recordedPage.keyboard.down("Space"); await recordedPage.waitForTimeout(100); await recordedPage.keyboard.up("Space");
      await recordedPage.waitForFunction(count => [...document.querySelectorAll(".resident .voice-message-text")].filter(el => el.textContent === "识别失败").length >= count, attempt);
    }
    await recordedPage.getByText(/抱歉，刚才没有听清|不好意思，我没听清楚|抱歉，没能听清/).waitFor();
    await recordButton.focus(); await recordedPage.keyboard.down("Space"); await recordedPage.waitForTimeout(100); await recordedPage.keyboard.up("Space");
    await recordedPage.getByText("想约大家打太极", { exact: true }).waitFor();
    assert.equal(uploads, 4);
    assert.equal(await recordedPage.getByRole("button", { name: /^播放我的第/ }).count(), 4);
    await recordedPage.getByRole("heading", { name: "您想只约这一次，还是以后固定相聚？" }).waitFor();
    await recordedPage.waitForFunction(() => !(document.querySelector('[aria-label="按住说话，松开发送"]') as HTMLButtonElement)?.disabled);
    await recordButton.focus(); await recordedPage.keyboard.down("Space");
    await recordedPage.waitForTimeout(450);
    await recordedPage.evaluate(() => (window as any).fireVoiceLimit());
    await recordedPage.keyboard.up("Space");
    await recordedPage.waitForFunction(() => document.querySelectorAll('button[aria-label^="播放我的第"]').length === 5);
    await recordedPage.waitForFunction(() => !(document.querySelector('[aria-label="按住说话，松开发送"]') as HTMLButtonElement)?.disabled);
    assert.equal(uploads, 5, "录音到时应自动发送和识别");
    assert.equal(await recordedPage.getByText("这段录音还没发送").count(), 0);
    await recordedPage.evaluate(() => { Object.defineProperty(window, "MediaRecorder", { configurable: true, value: undefined }); });
    for (let attempt = 0; attempt < 2; attempt++) {
      await recordButton.focus(); await recordedPage.keyboard.down("Space"); await recordedPage.keyboard.up("Space");
      await recordedPage.getByText("当前浏览器无法录音，请使用 HTTPS 或改用文字。", { exact: true }).waitFor();
    }
    await recorded.close();
    console.log("PASS 连续三次转写失败后语音提示、继续对话及录音到时自动发送");
    const autoAudio = await browser.newContext({ viewport: { width: 393, height: 852 } });
    await autoAudio.addCookies([{ name: "meetpal_session", value: (await sessionFixture(client, residentId)).split("=")[1], domain: "127.0.0.1", path: "/api/v1" }]);
    await autoAudio.addInitScript({ content: `
      Math.random = () => 0;
      window.autoPlayed = [];
      HTMLMediaElement.prototype.play = function () {
        if (this.src.startsWith("data:audio/wav") && window.blockAudio) return Promise.reject(new DOMException("blocked", "NotAllowedError"));
        if (this.src.startsWith("data:audio/wav")) window.autoPlayed.push(this.src);
        setTimeout(() => this.onended?.(new Event("ended")), 10);
        return Promise.resolve();
      };
      HTMLMediaElement.prototype.pause = function () {};
      Object.defineProperty(window, "speechSynthesis", { configurable: true, value: { cancel() {}, speak(utterance) { setTimeout(() => utterance.onerror?.(new Event("error")), 0); } } });
    ` });
    await autoAudio.route("**/api/v1/snapshot", async route => {
      const response = await route.fetch(); const data = await response.json(); data.settings.aiInvitation.speech = true;
      await route.fulfill({ response, json: data });
    });
    await autoAudio.route("**/api/v1/me/voice-draft", route => route.fulfill({ json: { data: null, updatedAt: null } }));
    const sampleWav = Buffer.alloc(844, 128);
    sampleWav.write("RIFF", 0); sampleWav.writeUInt32LE(836, 4); sampleWav.write("WAVEfmt ", 8);
    sampleWav.writeUInt32LE(16, 16); sampleWav.writeUInt16LE(1, 20); sampleWav.writeUInt16LE(1, 22);
    sampleWav.writeUInt32LE(8000, 24); sampleWav.writeUInt32LE(8000, 28); sampleWav.writeUInt16LE(1, 32); sampleWav.writeUInt16LE(8, 34);
    sampleWav.write("data", 36); sampleWav.writeUInt32LE(800, 40);
    const speechRequests = new Map<string, number>();
    let failSpeechOnce = false;
    await autoAudio.route("**/api/v1/ai/speech", route => {
      const text = route.request().postDataJSON().text as string;
      speechRequests.set(text, (speechRequests.get(text) || 0) + 1);
      if (failSpeechOnce) { failSpeechOnce = false; return route.fulfill({ status: 503, json: { message: "模拟线路失败" } }); }
      return route.fulfill({ json: { audio: sampleWav.toString("base64"), mime: "audio/wav" } });
    });
    const audioPage = await autoAudio.newPage();
    await audioPage.goto("http://127.0.0.1:4311/start/voice");
    await audioPage.getByRole("heading", { name: "您想约大家一起做什么？", exact: true }).waitFor();
    assert.equal(await audioPage.getByText("听语音", { exact: true }).count(), 0);
    const firstReply = audioPage.getByRole("button", { name: /^播放老友帮第/ }).first();
    assert.equal(await firstReply.locator(".voice-message-icon").count(), 1);
    const greetingText = await firstReply.locator(".voice-message-text").innerText();
    assert.match(greetingText, /(上午好|中午好|下午好|晚上好)/);
    await audioPage.waitForFunction(() => (window as any).autoPlayed.length >= 1);
    await firstReply.click();
    await audioPage.waitForFunction(() => (window as any).autoPlayed.length >= 2);
    assert.equal(speechRequests.get(greetingText), 1, "同一会话重播不重新请求合成");
    await audioPage.getByRole("button", { name: "用文字回答", exact: true }).click();
    await audioPage.getByLabel("您想说的话").fill("想约大家打太极");
    await audioPage.getByRole("button", { name: "发送这句话", exact: true }).click();
    await audioPage.getByRole("heading", { name: "您想只约这一次，还是以后固定相聚？", exact: true }).waitFor();
    await audioPage.waitForFunction(() => (window as any).autoPlayed.length >= 3);
    await audioPage.evaluate(() => { (window as any).blockAudio = true; });
    await audioPage.getByRole("button", { name: "用文字回答", exact: true }).click();
    await audioPage.getByLabel("您想说的话").fill("一次");
    await audioPage.getByRole("button", { name: "发送这句话", exact: true }).click();
    await audioPage.waitForTimeout(200);
    assert.equal(await audioPage.getByText("点语音气泡可播放老友帮的回复", { exact: true }).count(), 0);
    await audioPage.evaluate(() => { (window as any).blockAudio = false; });
    await audioPage.getByRole("button", { name: /^播放老友帮第/ }).last().click();
    await audioPage.waitForFunction(() => (window as any).autoPlayed.length >= 4);
    const counts = [...speechRequests.values()];
    assert(counts.every(count => count === 1), "播放受阻后重试应复用缓存");
    await audioPage.reload();
    await audioPage.waitForFunction(() => (window as any).autoPlayed.length >= 1);
    assert.equal(speechRequests.get(greetingText), 2, "重新进入页面应新建会话缓存");
    failSpeechOnce = true;
    await audioPage.reload();
    await audioPage.waitForFunction(() => !!document.querySelector('button[aria-label^="播放老友帮第"]'));
    await audioPage.waitForTimeout(150);
    assert.equal(speechRequests.get(greetingText), 3);
    await audioPage.getByRole("button", { name: /^播放老友帮第/ }).first().click();
    await audioPage.waitForFunction(() => (window as any).autoPlayed.length >= 1);
    assert.equal(speechRequests.get(greetingText), 4, "合成失败后允许重新请求");
    await autoAudio.close();
    console.log("PASS 自动播放、重播复用会话缓存及新会话重新合成");
  } finally {
    await browser.close();
    await client.team.deleteMany({ where: { creatorId: residentId } });
    await client.activity.deleteMany({ where: { hostId: residentId } });
    await client.publication.deleteMany({ where: { key: { startsWith: residentId + ":" } } });
    await client.audit.deleteMany({ where: { actorId: { in: [adminId, residentId] } } });
    await client.voiceClip.deleteMany({ where: { ownerId: residentId } });
    await client.notice.deleteMany({ where: { userId: residentId } });
    await client.user.deleteMany({ where: { id: { in: [adminId, residentId] } } });
    if (old) await client.systemSetting.upsert({ where: { key }, create: { key, value: json(old.value) }, update: { value: json(old.value) } });
    else await client.systemSetting.deleteMany({ where: { key } });
    await database.onModuleDestroy();
    provider.close();
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });

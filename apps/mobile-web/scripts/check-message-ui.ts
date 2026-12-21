import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" });
const page = await context.newPage(), base = "http://127.0.0.1:4311";
const snapshot = await (await context.request.post(base + "/api/v1/snapshot", { data: { city: "海口市" }, headers: { "X-Meetpal-Request": "1" } })).json();
const identity = "manual-message-test", venue = { id: "message-poi", name: "万绿园东门", address: "海口市万绿园东门", city: "海口市", adcode: "460105", latitude: 20.03, longitude: 110.2, coordinateSystem: "gcj02" };
snapshot.identity = identity;
const messagePaths = [`/api/v1/voices/${randomUUID()}`, `/api/v1/voices/${randomUUID()}`], publishedId = randomUUID();
const draft = { id: randomUUID(), kind: "activity", step: 5, title: "一起去公园", description: "一起散步聊天", place: venue.name, placeLocation: venue, time: "09:00", date: "2099-01-01", cycle: { kind: "daily", calendar: "solar", days: [] }, recognition: "入口处", contactByPhone: false, capacity: "0", duration: "", effort: "轻度", cost: "免费", trip: false, destination: "", arrival: "", destinationRecognition: "", allowDestination: false };
let publishBody: any, uploads = 0;
await context.addInitScript({ content: `
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } });
  class TestRecorder { static isTypeSupported(){return true} state='inactive'; constructor(stream, options){this.mimeType=options.mimeType} start(){this.state='recording'} stop(){this.state='inactive';this.ondataavailable?.({data:new Blob([new Uint8Array([0x1a,0x45,0xdf,0xa3,1,2,3])],{type:this.mimeType})});this.onstop?.()} }
  window.MediaRecorder=TestRecorder;
  HTMLMediaElement.prototype.play=function(){this.dispatchEvent(new Event('play'));return Promise.resolve()};
  HTMLMediaElement.prototype.pause=function(){this.dispatchEvent(new Event('pause'))};
` });
await context.route("**/api/v1/**", async route => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith("/snapshot")) return route.fulfill({ json: snapshot });
  if (url.pathname.endsWith("/me/drafts/activity")) return route.fulfill({ json: { data: draft, updatedAt: null } });
  if (url.pathname.endsWith("/voices") && route.request().method() === "POST") { const voice = messagePaths[uploads++]; assert.ok(voice, "意外的额外上传"); return route.fulfill({ json: { voice } }); }
  if (url.pathname.endsWith("/activities") && route.request().method() === "POST") { publishBody = route.request().postDataJSON(); return route.fulfill({ status: 201, json: { data: { id: publishedId } } }); }
  return route.fallback();
});
try {
  await page.goto(base + "/start/activity");
  const messageRow = page.locator(".preview-table .preview-message-row");
  await messageRow.getByText("留言", { exact: true }).waitFor();
  const record = messageRow.getByRole("button", { name: "长按语音留言", exact: true });
  await record.focus(); await page.keyboard.down("Space"); await page.waitForTimeout(400); await page.keyboard.up("Space");
  const replay = messageRow.getByRole("button", { name: "重听留言", exact: true });
  await replay.waitFor();
  assert.equal(await messageRow.locator(".voice-playback, progress, audio[controls]").count(), 0);
  await replay.click(); await messageRow.getByRole("button", { name: "暂停播放", exact: true }).waitFor();
  await messageRow.getByRole("button", { name: "暂停播放", exact: true }).click();
  const rerecord = messageRow.getByRole("button", { name: "长按重新录音", exact: true });
  await rerecord.focus(); await page.keyboard.down("Space"); await page.waitForTimeout(400); await page.keyboard.up("Space");
  await messageRow.locator(".voice-recorder-message.voice-idle").waitFor();
  assert.equal(uploads, 2, "重录后应保存新录音");
  assert.equal(await messageRow.locator("audio").getAttribute("src"), messagePaths[1], "重听应使用新录音");
  await page.getByRole("button", { name: "确认发布活动", exact: true }).click();
  await page.waitForURL("**/activities/" + publishedId);
  assert.equal(publishBody.messageAudio, messagePaths[1], "发布应使用新录音");
  console.log("PASS 手动发起时录制留言并随活动提交");
} finally { await browser.close(); }

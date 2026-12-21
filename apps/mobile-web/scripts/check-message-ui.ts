import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: "reduce" });
const page = await context.newPage(), base = "http://127.0.0.1:4311";
const snapshot = await (await context.request.post(base + "/api/v1/snapshot", { data: { city: "海口市" }, headers: { "X-Meetpal-Request": "1" } })).json();
const identity = "manual-message-test", venue = { id: "message-poi", name: "万绿园东门", address: "海口市万绿园东门", city: "海口市", adcode: "460105", latitude: 20.03, longitude: 110.2, coordinateSystem: "gcj02" };
snapshot.identity = identity;
const messagePath = `/api/v1/voices/${randomUUID()}`, publishedId = randomUUID();
const draft = { id: randomUUID(), kind: "activity", step: 5, title: "一起去公园", description: "一起散步聊天", place: venue.name, placeLocation: venue, time: "09:00", date: "2099-01-01", cycle: { kind: "daily", calendar: "solar", days: [] }, recognition: "入口处", contactByPhone: false, capacity: "0", duration: "", effort: "轻度", cost: "免费", trip: false, destination: "", arrival: "", destinationRecognition: "", allowDestination: false };
let publishBody: any;
await context.addInitScript({ content: `
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } });
  class TestRecorder { static isTypeSupported(){return true} state='inactive'; constructor(stream, options){this.mimeType=options.mimeType} start(){this.state='recording'} stop(){this.state='inactive';this.ondataavailable?.({data:new Blob([new Uint8Array([0x1a,0x45,0xdf,0xa3,1,2,3])],{type:this.mimeType})});this.onstop?.()} }
  window.MediaRecorder=TestRecorder;
` });
await context.route("**/api/v1/**", async route => {
  const url = new URL(route.request().url());
  if (url.pathname.endsWith("/snapshot")) return route.fulfill({ json: snapshot });
  if (url.pathname.endsWith("/me/drafts/activity")) return route.fulfill({ json: { data: draft, updatedAt: null } });
  if (url.pathname.endsWith("/voices") && route.request().method() === "POST") return route.fulfill({ json: { voice: messagePath } });
  if (url.pathname.endsWith("/activities") && route.request().method() === "POST") { publishBody = route.request().postDataJSON(); return route.fulfill({ status: 201, json: { data: { id: publishedId } } }); }
  return route.fallback();
});
try {
  await page.goto(base + "/start/activity");
  await page.getByRole("heading", { name: "您想对大家说点什么？" }).waitFor();
  const record = page.getByRole("button", { name: /长按录音/ });
  await record.focus(); await page.keyboard.down("Space"); await page.waitForTimeout(400); await page.keyboard.up("Space");
  await page.getByRole("button", { name: "播放语音", exact: true }).waitFor();
  await page.getByRole("button", { name: "确认发布活动", exact: true }).click();
  await page.waitForURL("**/activities/" + publishedId);
  assert.equal(publishBody.messageAudio, messagePath);
  console.log("PASS 手动发起时录制留言并随活动提交");
} finally { await browser.close(); }

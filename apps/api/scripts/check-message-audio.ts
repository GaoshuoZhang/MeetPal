import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { localDate } from "@meetpal/domain";
import { DatabaseService } from "../src/database.service";
import { sessionFixture } from "./auth-fixtures";

async function main() {
  const database = new DatabaseService(), db = database.client;
  const owner = randomUUID(), other = randomUUID();
  const base = "http://127.0.0.1:4310/api/v1";
  let cookie = "";
  async function call(path: string, method = "GET", body?: unknown, key?: string) {
    const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json", "X-Meetpal-Request": "1", Cookie: cookie, ...(key ? { "Idempotency-Key": key } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() as any };
  }
  try {
    await db.user.createMany({ data: [owner, other].map(id => ({ id, username: id, name: "留言测试居民", role: "resident" })) });
    cookie = await sessionFixture(db, owner);
    const bytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]);
    const uploaded = await call("/voices", "POST", { audio: bytes.toString("base64"), mime: "audio/webm", seconds: 1 });
    assert.equal(uploaded.status, 201);
    const clip = uploaded.body.voice as string;
    const foreignId = randomUUID();
    await db.voiceClip.create({ data: { id: foreignId, ownerId: other, mime: "audio/webm", data: new Uint8Array(bytes) } });
    const venue = { id: "message-poi", name: "万绿园东门", address: "海口市万绿园东门", city: "海口市", adcode: "460105", latitude: 20.03, longitude: 110.2, coordinateSystem: "gcj02" };
    const input = { title: "一起散步", description: "一起散步聊天", date: localDate(new Date(Date.now() + 3 * 86400000).toISOString()), time: "09:00", place: venue.name, placeLocation: venue, recognition: "入口处", contactByPhone: false, capacity: 0, effort: "轻度", cost: "免费" };
    const forbidden = await call("/activities", "POST", { ...input, messageAudio: `/api/v1/voices/${foreignId}` }, randomUUID());
    assert.equal(forbidden.status, 403, "不得附带他人的录音");
    const created = await call("/activities", "POST", { ...input, messageAudio: clip }, randomUUID());
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const activity = await call(`/activities/${created.body.data.id}`);
    assert.equal(activity.body.data.messageAudio, clip);
    const recording = await fetch(`http://127.0.0.1:4310${clip}`);
    assert.equal(recording.status, 200);
    assert.deepEqual(Buffer.from(await recording.arrayBuffer()), bytes);
    console.log("PASS 活动留言上传、他人录音权限、发布后读取及音频内容");
  } finally {
    await db.activity.deleteMany({ where: { hostId: { in: [owner, other] } } });
    await db.publication.deleteMany({ where: { OR: [{ key: { startsWith: owner + ":" } }, { key: { startsWith: other + ":" } }] } });
    await db.audit.deleteMany({ where: { actorId: { in: [owner, other] } } });
    await db.voiceClip.deleteMany({ where: { ownerId: { in: [owner, other] } } });
    await db.session.deleteMany({ where: { userId: { in: [owner, other] } } });
    await db.user.deleteMany({ where: { id: { in: [owner, other] } } });
    await database.onModuleDestroy();
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });

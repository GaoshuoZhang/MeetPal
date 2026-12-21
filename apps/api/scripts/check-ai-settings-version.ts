import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../src/database.service";
import { hashPassword } from "../src/auth";
import { json } from "../src/repository";
import { getAiLine } from "../src/ai-settings";

// Local-only: changes the AI settings temporarily; do not run concurrently with other settings tests.
async function main() {
 const db = new DatabaseService(), client = db.client, key = "ai-invitation";
 const old = await client.systemSetting.findUnique({ where: { key } });
 const id = randomUUID(), password = randomUUID();
 let release: (() => void) | undefined, started: (() => void) | undefined;
 const server = createServer(async (_req, res) => {
   started?.(); await new Promise<void>(resolve => { release = resolve; });
   res.setHeader("Content-Type", "application/json");
   res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ patch: { title: "一起下棋" } }) } }] }));
 });
 await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
 const address = server.address(); assert(address && typeof address !== "string");
 let cookie = "";
 async function call(path: string, method: string, body?: unknown) {
   const response = await fetch(`http://127.0.0.1:4310/api/v1${path}`, { method,
     headers: { "Content-Type": "application/json", "X-Meetpal-Request": "1", Cookie: cookie },
     body: body === undefined ? undefined : JSON.stringify(body) });
   const cookies = response.headers.getSetCookie(); const admin = cookies.findLast(value => value.startsWith("meetpal_ops="));
   if (admin) cookie = admin.split(";")[0];
   return { status: response.status, body: await response.json() };
 }
 try {
   await client.user.create({ data: { id, username: id, name: "AI版本测试", role: "admin", passwordHash: await hashPassword(password) } });
   assert.equal((await call("/ops/auth/login", "POST", { username: id, password })).status, 201);
   const line = { enabled: true, baseUrl: `http://127.0.0.1:${address.port}/v1`, model: "test", voice: "test", apiKey: "one" };
   const initial = await call("/ops/ai/settings", "GET");
   const versions = (data: any) => ({ chat: data.chat.version, transcription: data.transcription.version, speech: data.speech.version });
   assert.equal((await call("/ops/ai/settings", "PATCH", { chat: line, transcription: line, speech: line })).status, 409);
   const first = await call("/ops/ai/settings", "PATCH", { chat: line, transcription: line, speech: line, versions: versions(initial.body) });
   assert.equal(first.status, 200);
   const versionA = first.body.chat.version;
   assert.equal((await call("/ops/ai/test", "POST", { kind: "chat" })).status, 409);
   assert(!JSON.stringify(first.body).includes("one"));
   const second = await call("/ops/ai/settings", "PATCH", { chat: { ...line, apiKey: "two" }, transcription: { ...line, apiKey: "" }, speech: { ...line, apiKey: "" }, versions: versions(first.body) });
   assert.notEqual(second.body.chat.version, versionA);
   assert.equal((await call("/ops/ai/settings", "PATCH", { chat: { ...line, apiKey: "" }, transcription: { ...line, apiKey: "" }, speech: { ...line, apiKey: "" }, versions: versions(first.body) })).status, 409);
   assert.equal((await call("/ops/ai/settings", "GET")).body.chat.version, second.body.chat.version);
   assert.equal((await getAiLine(client, "chat")).apiKey, "two");
   assert.equal((await getAiLine(client, "transcription")).apiKey, "one");
   assert.equal((await call("/ops/ai/test", "POST", { kind: "chat", version: versionA })).status, 409);
   const inFlight = new Promise<void>(resolve => { started = resolve; });
   const testing = call("/ops/ai/test", "POST", { kind: "chat", version: second.body.chat.version });
   await inFlight;
   const third = await call("/ops/ai/settings", "PATCH", { chat: { ...line, apiKey: "three" }, transcription: { ...line, apiKey: "" }, speech: { ...line, apiKey: "" }, versions: versions(second.body) });
   assert.equal(third.status, 200);
   release!();
   assert.equal((await testing).status, 409);
   console.log("PASS stale admin configuration and changes during provider test are rejected");
 } finally {
   release?.(); server.close();
   await client.audit.deleteMany({ where: { actorId: id } });
   await client.user.deleteMany({ where: { id } });
   if (old) await client.systemSetting.upsert({ where: { key }, create: { key, value: json(old.value) }, update: { value: json(old.value) } });
   else await client.systemSetting.deleteMany({ where: { key } });
   await db.onModuleDestroy();
 }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });

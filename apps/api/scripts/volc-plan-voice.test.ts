import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";
import WebSocket, { WebSocketServer } from "ws";
import { isVolcPlanAsr, isVolcPlanTts, synthesizeVolcPlan, transcribeVolcPlan } from "../src/volc-plan-voice";

const asr = "wss://openspeech.bytedance.com/api/v3/plan/sauc/bigmodel_nostream";
const tts = "https://openspeech.bytedance.com/api/v3/plan/tts/unidirectional";
function reply(value: unknown, last = false) {
  const payload = gzipSync(Buffer.from(JSON.stringify(value)));
  const header = Buffer.from([0x11, last ? 0x93 : 0x90, 0x11, 0]);
  const meta = Buffer.alloc(last ? 8 : 4);
  if (last) { meta.writeInt32BE(-2, 0); meta.writeUInt32BE(payload.length, 4); } else meta.writeUInt32BE(payload.length, 0);
  return Buffer.concat([header, meta, payload]);
}
function wav() {
  const buffer = Buffer.alloc(16044); buffer.write("RIFF"); buffer.writeUInt32LE(buffer.length - 8, 4); buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(16000, 24); buffer.writeUInt32LE(32000, 28); buffer.writeUInt16LE(2, 32); buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36); buffer.writeUInt32LE(16000, 40); return buffer;
}

test("Agent Plan ASR authenticates, frames WAV and reads the final transcript", async () => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const address = server.address(); assert(address && typeof address !== "string");
  let collected = Buffer.alloc(0), seenHeader = false;
  server.on("connection", (socket, request) => {
    assert.equal(request.headers["x-api-key"], "fixture-key");
    assert.equal(request.headers["x-api-resource-id"], "volc.seedasr.sauc.duration");
    socket.on("message", raw => {
      const frame = Buffer.from(raw as Buffer), type = frame[1] >> 4, flags = frame[1] & 15;
      const size = frame.readUInt32BE(8), body = gunzipSync(frame.subarray(12));
      assert.equal(size, frame.length - 12);
      if (type === 1) { assert.equal(JSON.parse(body.toString()).audio.rate, 16000); seenHeader = true; socket.send(reply({})); }
      else { collected = Buffer.concat([collected, body]); if (flags & 2) socket.send(reply({ result: { text: "一起散步" } }, true)); }
    });
  });
  try {
    const audio = wav();
    const result = await transcribeVolcPlan({ baseUrl: asr, apiKey: "fixture-key", voice: "" }, audio,
      (_url, options) => new WebSocket(`ws://127.0.0.1:${address.port}`, options));
    assert(seenHeader); assert.deepEqual(collected, audio); assert.equal(result.text, "一起散步");
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

test("Agent Plan TTS joins audio chunks and requires completion", async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(input, tts);
      assert.equal((init?.headers as Record<string, string>)["X-Api-Resource-Id"], "seed-tts-2.0");
      assert.equal(JSON.parse(String(init?.body)).req_params.speaker, "fixture-voice");
      return new Response('{"code":0,"data":"YWJj"}\n{"code":20000000}\n');
    };
    assert.equal((await synthesizeVolcPlan({ baseUrl: tts, apiKey: "key", voice: "fixture-voice" }, "你好")).audio, "YWJj");
    globalThis.fetch = async () => new Response('{"code":0,"data":"YWJj"}\n');
    await assert.rejects(synthesizeVolcPlan({ baseUrl: tts, apiKey: "key", voice: "fixture-voice" }, "你好"));
    assert(isVolcPlanAsr(asr)); assert(isVolcPlanTts(tts));
    assert.equal(isVolcPlanAsr("wss://other.example/api/v3/plan/sauc/bigmodel_nostream"), false);
  } finally { globalThis.fetch = originalFetch; }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { transcribeAudio } from "../src/ai-provider";
import { publicAiAvailability } from "../src/ai-settings";
import type { PrismaClient } from "../src/generated/prisma/client";

test("DeepSeek transcription uses its ASR endpoint and a WAV file", async () => {
  const line = { enabled: true, baseUrl: "https://api.deepseek.com/v1", model: "deepseek-flash", voice: "" };
  const client = { systemSetting: { findUnique: async () => ({ value: { chat: line, transcription: line } }) } } as unknown as PrismaClient;
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), "https://api.deepseek.com/v1/tools/asr");
      const form = init?.body as FormData;
      assert.equal(form.get("model"), null);
      assert.equal(form.get("language"), null);
      assert.equal((form.get("file") as File).type, "audio/wav");
      return Response.json({ text: "一起散步" });
    };
    assert.deepEqual(await transcribeAudio(client, new Uint8Array([1, 2]), "audio/wav"), { text: "一起散步" });
    assert.equal((await publicAiAvailability(client)).transcriptionFormat, "wav");
    await assert.rejects(transcribeAudio(client, new Uint8Array([1]), "audio/webm"));
  } finally { globalThis.fetch = originalFetch; }
});

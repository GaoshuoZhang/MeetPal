import { randomUUID } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { ServiceUnavailableException } from "@nestjs/common";
import WebSocket from "ws";

const asrPaths = new Set(["/api/v3/plan/sauc/bigmodel_async", "/api/v3/plan/sauc/bigmodel_nostream"]);
const ttsPath = "/api/v3/plan/tts/unidirectional";
export function isVolcPlanAsr(raw: string) {
  try { const u = new URL(raw); return u.protocol === "wss:" && u.hostname === "openspeech.bytedance.com" && !u.port && !u.search && !u.hash && !u.username && !u.password && asrPaths.has(u.pathname); } catch { return false; }
}
export function isVolcPlanTts(raw: string) {
  try { const u = new URL(raw); return u.protocol === "https:" && u.hostname === "openspeech.bytedance.com" && !u.port && !u.search && !u.hash && !u.username && !u.password && u.pathname === ttsPath; } catch { return false; }
}

type Line = { baseUrl: string; apiKey: string; voice: string };
function packet(type: number, flags: number, sequence: number, payload: Buffer) {
  const compressed = gzipSync(payload);
  const header = Buffer.from([0x11, (type << 4) | flags, 0x11, 0]);
  const meta = Buffer.alloc(8); meta.writeInt32BE(sequence, 0); meta.writeUInt32BE(compressed.length, 4);
  return Buffer.concat([header, meta, compressed]);
}
function parsePacket(data: Buffer) {
  if (data.length < 8 || (data[0] >> 4) !== 1 || (data[0] & 15) < 1) throw new Error("invalid header");
  const type = data[1] >> 4, flags = data[1] & 15, compression = data[2] & 15;
  let offset = (data[0] & 15) * 4;
  if (flags & 1) offset += 4;
  if (flags & 4) offset += 4;
  if (type === 15) offset += 4;
  if (offset + 4 > data.length || ![9, 15].includes(type)) throw new Error("invalid response");
  const size = data.readUInt32BE(offset); offset += 4;
  if (size > 1024 * 1024 || offset + size !== data.length) throw new Error("invalid payload size");
  const payload = data.subarray(offset, offset + size);
  const decoded = compression === 1 ? gunzipSync(payload, { maxOutputLength: 1024 * 1024 }) : compression === 0 ? payload : (() => { throw new Error("invalid compression"); })();
  const result = JSON.parse(decoded.toString("utf8"));
  if (type === 15 || (result.code && result.code !== 1000 && result.code !== 0)) throw new Error("provider error");
  return { last: Boolean(flags & 2), result };
}

export async function transcribeVolcPlan(line: Line, audio: Uint8Array, connect = (url: string, options: WebSocket.ClientOptions) => new WebSocket(url, options)) {
  if (!isVolcPlanAsr(line.baseUrl) || !line.apiKey) throw new ServiceUnavailableException("语音识别线路配置不完整。");
  const wav = Buffer.from(audio);
  if (wav.length < 44 || wav.subarray(0, 4).toString() !== "RIFF" || wav.subarray(8, 12).toString() !== "WAVE" || wav.readUInt16LE(20) !== 1 || wav.readUInt16LE(22) !== 1 || wav.readUInt32LE(24) !== 16000 || wav.readUInt16LE(34) !== 16)
    throw new ServiceUnavailableException("请刷新页面后重新录音，识别线路需要单声道 WAV 录音。");
  return new Promise<{ text: string }>((resolve, reject) => {
    const requestId = randomUUID();
    let socket: WebSocket;
    try { socket = connect(line.baseUrl, { headers: { "X-Api-Key": line.apiKey, "X-Api-Resource-Id": "volc.seedasr.sauc.duration", "X-Api-Request-Id": requestId, "X-Api-Connect-Id": requestId, "X-Api-Sequence": "-1" }, handshakeTimeout: 10000, maxPayload: 1024 * 1024 }); }
    catch { reject(new ServiceUnavailableException("语音识别线路暂时不可用，请检查套餐、专属密钥和资源配置。")); return; }
    let finished = false, started = false, latest = "";
    const end = (error?: Error) => { if (finished) return; finished = true; clearTimeout(timer); socket.terminate(); error ? reject(new ServiceUnavailableException("语音识别线路暂时不可用，请检查套餐、专属密钥和资源配置。")) : resolve({ text: latest }); };
    const timer = setTimeout(() => end(new Error("timeout")), 35000);
    socket.on("open", () => {
      try {
        const body = { user: { uid: "meetpal" }, audio: { format: "wav", codec: "raw", rate: 16000, bits: 16, channel: 1 }, request: { model_name: "bigmodel", enable_itn: true, enable_punc: true, enable_ddc: true, show_utterances: true, enable_nonstream: false } };
        socket.send(packet(1, 1, 1, Buffer.from(JSON.stringify(body))), error => { if (error) end(error); });
      } catch (error) { end(error as Error); }
    });
    socket.on("message", raw => {
      try {
        const { last, result } = parsePacket(Buffer.from(raw as Buffer));
        if (typeof result?.result?.text === "string") latest = result.result.text.slice(0, 1200);
        if (!started) {
          started = true;
          for (let offset = 0, sequence = 2; offset < wav.length; offset += 6400, sequence++) {
            const final = offset + 6400 >= wav.length;
            socket.send(packet(2, final ? 3 : 1, final ? -sequence : sequence, wav.subarray(offset, offset + 6400)), error => { if (error) end(error); });
          }
        }
        if (last) end();
      } catch (error) { end(error as Error); }
    });
    socket.on("error", error => end(error));
    socket.on("close", () => { if (!finished) end(new Error("connection closed")); });
  });
}

export async function synthesizeVolcPlan(line: Line, text: string) {
  if (!isVolcPlanTts(line.baseUrl) || !line.apiKey || !line.voice) throw new ServiceUnavailableException("语音合成线路配置不完整。");
  try {
    const response = await fetch(line.baseUrl, { method: "POST", headers: { "X-Api-Key": line.apiKey, "X-Api-Resource-Id": "seed-tts-2.0", "Content-Type": "application/json" }, body: JSON.stringify({ req_params: { text, speaker: line.voice, audio_params: { format: "mp3", sample_rate: 24000 } } }), redirect: "error", signal: AbortSignal.timeout(35000) });
    if (!response.ok || !response.body) throw new Error("provider error");
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let pending = "", total = 0, done = false; const chunks: Buffer[] = [];
    const processLine = (lineText: string) => {
      if (!lineText.trim()) return;
      const item = JSON.parse(lineText);
      if (item.code === 20000000) { done = true; return; }
      if ((item.code ?? 0) !== 0) throw new Error("invalid audio response");
      if (!item.data) return;
      if (typeof item.data !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(item.data)) throw new Error("invalid audio response");
      const chunk = Buffer.from(item.data, "base64"); total += chunk.length;
      if (total > 2 * 1024 * 1024) throw new Error("audio too large");
      chunks.push(chunk);
    };
    try {
      while (true) {
        const part = await reader.read();
        pending += decoder.decode(part.value, { stream: !part.done });
        if (pending.length > 3 * 1024 * 1024) throw new Error("response too large");
        const lines = pending.split(/\r?\n/); pending = lines.pop() || "";
        for (const item of lines) processLine(item);
        if (part.done || done) break;
      }
      if (!done && pending.trim()) processLine(pending);
    } finally { await reader.cancel().catch(() => {}); }
    if (!done || !total) throw new Error("incomplete audio");
    return { audio: Buffer.concat(chunks).toString("base64"), mime: "audio/mpeg" };
  } catch { throw new ServiceUnavailableException("语音合成线路暂时不可用，请检查套餐、专属密钥和音色。"); }
}

import { BadRequestException, ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";
import type { AiAdminSettings, AiLineKind, AiAvailability } from "@meetpal/domain";
import type { PrismaClient } from "./generated/prisma/client";
import { locked, json } from "./repository";
import { open, seal } from "./config-crypto";
import { randomUUID } from "node:crypto";
import { isVolcPlanAsr } from "./volc-plan-voice";

export const lineKinds = ["chat", "transcription", "speech"] as const;
const key = "ai-invitation";
const lineInput = z.object({
  enabled: z.boolean(),
  baseUrl: z.string().trim().max(500),
  model: z.string().trim().max(150),
  voice: z.string().trim().max(80),
  apiKey: z.string().trim().max(2048).optional(),
}).strict();
const settingsInput = z.object({
  chat: lineInput,
  transcription: lineInput,
  speech: lineInput,
  versions: z.object({ chat: z.string().min(1).max(80), transcription: z.string().min(1).max(80), speech: z.string().min(1).max(80) }).strict().optional(),
}).strict();
type StoredLine = Omit<z.infer<typeof lineInput>, "apiKey"> & { credential?: string; version?: string };
type StoredSettings = Record<AiLineKind, StoredLine>;
const emptyLine = (): StoredLine => ({ enabled: false, baseUrl: "", model: "", voice: "" });

function normalizeBaseUrl(raw: string) {
  if (!raw) return "";
  let url: URL;
  try { url = new URL(raw); }
  catch { throw new BadRequestException("请填写有效的 AI 接口地址。"); }
  if ((!['http:', 'https:'].includes(url.protocol) && !isVolcPlanAsr(raw)) || url.username || url.password || url.search || url.hash)
    throw new BadRequestException("AI 接口地址须为 HTTP/HTTPS 地址，或支持的火山语音识别地址，不能包含账号、查询参数或片段。");
  return url.toString().replace(/\/+$/, "");
}

async function stored(client: Pick<PrismaClient, "systemSetting">): Promise<StoredSettings> {
  const row = await client.systemSetting.findUnique({ where: { key } });
  const value = row?.value as Partial<StoredSettings> | null;
  return {
    chat: { ...emptyLine(), ...value?.chat },
    transcription: { ...emptyLine(), ...value?.transcription },
    speech: { ...emptyLine(), ...value?.speech },
  };
}
export async function getAiAdminSettings(client: PrismaClient): Promise<AiAdminSettings> {
  const value = await stored(client);
  const adminLine = (line: StoredLine) => {
    const { credential, version, ...config } = line;
    return { ...config, version: version || "legacy", keyConfigured: Boolean(credential) };
  };
  return { chat: adminLine(value.chat), transcription: adminLine(value.transcription), speech: adminLine(value.speech) };
}
export async function publicAiAvailability(client: PrismaClient): Promise<AiAvailability> {
  const value = await stored(client);
  let deepseek = false;
  try { deepseek = new URL(value.transcription.baseUrl).hostname === "api.deepseek.com" || isVolcPlanAsr(value.transcription.baseUrl); } catch {}
  return { enabled: value.chat.enabled, transcription: value.chat.enabled && value.transcription.enabled, speech: value.chat.enabled && value.speech.enabled,
    ...(value.chat.enabled && value.transcription.enabled && deepseek ? { transcriptionFormat: "wav" as const } : {}) };
}
export async function saveAiAdminSettings(client: PrismaClient, raw: unknown, actorId: string) {
  const input = settingsInput.parse(raw);
  if (!input.versions) throw new ConflictException("页面版本已过期，请刷新页面后保存线路配置。");
  await locked(client, async (tx) => {
    const old = await stored(tx);
    if (lineKinds.some(kind => (old[kind].version || "legacy") !== input.versions![kind]))
      throw new ConflictException("线路配置已被其他管理员更新，请保留当前输入并重新加载核对后再保存。");
    const next = { ...old };
    for (const kind of lineKinds) {
      const { apiKey, ...config } = input[kind];
      const baseUrl = normalizeBaseUrl(config.baseUrl);
      if (baseUrl.startsWith("wss:") && kind !== "transcription")
        throw new BadRequestException("火山 WebSocket 地址只能用于语音识别线路。");
      if (config.enabled && (!baseUrl || !config.model || (kind === "speech" && !config.voice)))
        throw new BadRequestException("启用的 AI 线路须填写地址、模型，语音合成还需填写音色。");
      if (old[kind].credential && old[kind].baseUrl !== baseUrl && !apiKey && config.enabled)
        throw new BadRequestException("更改 AI 接口地址时，请重新填写该线路的 API Key。");
      const credential = apiKey ? seal(apiKey) : old[kind].baseUrl === baseUrl ? old[kind].credential : undefined;
      next[kind] = { ...config, baseUrl, version: randomUUID(), ...(credential ? { credential } : {}) };
    }
    await tx.systemSetting.upsert({
      where: { key },
      create: { key, value: json(next) },
      update: { value: json(next) },
    });
    await tx.audit.create({ data: {
      actorId, action: "ops.ai.settings", targetId: key,
      detail: json(Object.fromEntries(lineKinds.map((kind) => [kind, { enabled: next[kind].enabled, model: next[kind].model, credentialChanged: Boolean(input[kind].apiKey) }]))),
    } });
  });
  return getAiAdminSettings(client);
}

export async function getAiLine(client: PrismaClient, kind: AiLineKind) {
  const lines = await stored(client);
  const line = lines[kind];
  if (!line.enabled || !line.baseUrl || !line.model)
    throw new ServiceUnavailableException("该 AI 线路暂未开通。");
  const { credential, version: _version, ...config } = line;
  return { ...config, apiKey: credential ? open(credential) : "" };
}

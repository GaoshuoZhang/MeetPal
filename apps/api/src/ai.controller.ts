import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Inject, Patch, Post, Put, Query, Req, ServiceUnavailableException } from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { actor, rateLimit } from "./auth";
import { DatabaseService } from "./database.service";
import { getAiAdminSettings, publicAiAvailability, saveAiAdminSettings } from "./ai-settings";
import { intentSchema, invitationTurn, synthesizeSpeech, testAiLine, transcribeAudio } from "./ai-provider";
import { Amap } from "./amap";
import { demoSearch } from "./demo-places";
import { regions, venue } from "./validation";
import { json, locked } from "./repository";

const voiceDraftSchema = z.object({
  id: z.uuid(),
  intent: intentSchema,
  place: venue.optional(),
  destination: venue.optional(),
  options: z.object({
    point: z.enum(["place", "destination"]),
    query: z.string().max(80),
    values: z.array(venue).max(5),
  }).strict().optional(),
  lastReply: z.string().max(1200),
  pendingReply: z.string().max(1200),
  ambiguousTime: z.string().max(30).optional(),
}).strict();
const voiceDraftSlot = "voice";

@Controller()
export class AiController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  @Get("ops/ai/settings") async adminSettings(@Req() req: Request) {
    await actor(this.db.client, req, true);
    return getAiAdminSettings(this.db.client);
  }
  @Patch("ops/ai/settings") async updateSettings(@Req() req: Request, @Body() body: unknown) {
    const user = (await actor(this.db.client, req, true))!;
    return saveAiAdminSettings(this.db.client, body, user.id);
  }
  @Post("ops/ai/test") async test(@Req() req: Request, @Body() body: unknown) {
    const user = (await actor(this.db.client, req, true))!;
    rateLimit(`ops-ai-test:${user.id}`, 12);
    const { kind, version } = z.object({ kind: z.enum(["chat", "transcription", "speech"]), version: z.string().min(1).max(80).optional() }).strict().parse(body);
    if (!version) throw new ConflictException("页面版本已过期，请刷新页面后测试线路。");
    if ((await getAiAdminSettings(this.db.client))[kind].version !== version)
      throw new ConflictException("线路配置已被更新，请重新加载后测试。");
    let result;
    try { result = await testAiLine(this.db.client, kind); }
    catch (error) {
      if ((await getAiAdminSettings(this.db.client))[kind].version !== version)
        throw new ConflictException("测试期间线路配置已更新，请重新加载后测试。");
      throw error;
    }
    if ((await getAiAdminSettings(this.db.client))[kind].version !== version)
      throw new ConflictException("测试期间线路配置已更新，请重新加载后测试。");
    return result;
  }
  @Get("me/voice-draft") async getDraft(@Req() req: Request) {
    const user = (await actor(this.db.client, req))!;
    const row = await this.db.client.invitationDraft.findUnique({ where: { userId_slot: { userId: user.id, slot: voiceDraftSlot } } });
    const data = row ? voiceDraftSchema.parse(row.data) : null;
    const published = data && await this.db.client.publication.findUnique({ where: { key: `${user.id}:${data.id}` } });
    return { data: published ? null : data, updatedAt: row?.updatedAt.toISOString() || null };
  }
  @Put("me/voice-draft") async putDraft(@Req() req: Request, @Body() body: unknown) {
    const user = (await actor(this.db.client, req))!;
    rateLimit(`voice-draft:${user.id}`, 60);
    const input = z.object({ data: voiceDraftSchema, updatedAt: z.iso.datetime().nullable() }).strict().parse(body);
    return locked(this.db.client, async (tx) => {
      const where = { userId_slot: { userId: user.id, slot: voiceDraftSlot } };
      const previous = await tx.invitationDraft.findUnique({ where });
      if ((previous?.updatedAt.toISOString() || null) !== input.updatedAt)
        throw new ConflictException("语音草稿已在其他页面更新，请重新核对。");
      if (await tx.publication.findUnique({ where: { key: `${user.id}:${input.data.id}` } }))
        throw new ConflictException("这份邀约已发布，请重新发起。");
      const row = await tx.invitationDraft.upsert({
        where, create: { userId: user.id, slot: voiceDraftSlot, data: json(input.data) },
        update: { data: json(input.data) },
      });
      return { updatedAt: row.updatedAt.toISOString() };
    });
  }
  @Delete("me/voice-draft") async removeDraft(
    @Req() req: Request, @Query("id") raw: string, @Query("updatedAt") updatedAt?: string,
  ) {
    const user = (await actor(this.db.client, req))!;
    const id = z.uuid().parse(raw);
    await locked(this.db.client, async (tx) => {
      const where = { userId_slot: { userId: user.id, slot: voiceDraftSlot } };
      const row = await tx.invitationDraft.findUnique({ where });
      if (row && (row.data as { id?: string }).id === id) {
        if (updatedAt !== undefined && row.updatedAt.toISOString() !== z.iso.datetime().parse(updatedAt))
          throw new ConflictException("语音草稿已在其他页面更新，请重新核对。");
        await tx.invitationDraft.delete({ where });
      }
    });
    return { ok: true };
  }

  private async resident(req: Request, operation: string) {
    const user = (await actor(this.db.client, req))!;
    rateLimit(`ai-resident:${operation}:${user.id}`, 60);
    if (!(await publicAiAvailability(this.db.client)).enabled)
      throw new ServiceUnavailableException("语音邀约暂未开通，请使用手动发起。");
  }
  @Post("ai/invitation/turn") async turn(@Req() req: Request, @Body() body: unknown) {
    await this.resident(req, "turn");
    return invitationTurn(this.db.client, body);
  }
  @Post("ai/invitation/places") async places(@Req() req: Request, @Body() body: unknown) {
    await this.resident(req, "places");
    const input = z.object({ keywords: z.string().trim().min(1).max(80), scope: regions }).strict().parse(body);
    const result = process.env.MEETPAL_DEMO === "1"
      ? demoSearch(input.keywords, input.scope, 1)
      : await new Amap(this.db.client).search(input.keywords, input.scope, 1);
    return { data: result.data.slice(0, 5) };
  }
  @Post("ai/transcription") async transcribe(@Req() req: Request, @Body() body: unknown) {
    await this.resident(req, "transcription");
    const { audio, mime } = z.object({
      audio: z.string().min(4).max(2800000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
      mime: z.enum(["audio/webm", "audio/mp4", "audio/ogg", "audio/wav"]),
    }).strict().parse(body);
    const bytes = Buffer.from(audio, "base64");
    const valid = mime === "audio/webm" ? bytes.subarray(0, 4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])) :
      mime === "audio/ogg" ? bytes.subarray(0, 4).toString() === "OggS" : mime === "audio/wav" ?
        bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WAVE" : bytes.subarray(4, 8).toString() === "ftyp";
    if (!valid || bytes.length > 2 * 1024 * 1024) throw new BadRequestException("无法读取录音，请重新录制。");
    return transcribeAudio(this.db.client, bytes, mime);
  }
  @Post("ai/speech") async speech(@Req() req: Request, @Body() body: unknown) {
    await this.resident(req, "speech");
    const { text } = z.object({ text: z.string().trim().min(1).max(1200) }).strict().parse(body);
    return synthesizeSpeech(this.db.client, text);
  }
}

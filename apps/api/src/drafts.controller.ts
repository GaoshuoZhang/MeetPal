import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Put,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { DatabaseService } from "./database.service";
import { actor, rateLimit } from "./auth";
import { draftInput } from "./validation";
import { json, locked } from "./repository";

const slotSchema = z.string().regex(/^(activity|team|edit-[a-f0-9-]{36})$/);
// Drafts intentionally allow incomplete input. Publishing uses the full validation separately.
const draftSchema = draftInput.extend({
  title: z.string().max(60),
  place: z.string().max(120),
  time: z.string().max(5),
});
@Controller("me/drafts")
export class DraftsController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
  @Get(":slot") async get(
    @Req() req: Request,
    @Param("slot") raw: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader("Cache-Control", "no-store");
    const user = (await actor(this.db.client, req))!,
      slot = slotSchema.parse(raw);
    const row = await this.db.client.invitationDraft.findUnique({
      where: { userId_slot: { userId: user.id, slot } },
    });
    return {
      data: row?.data || null,
      updatedAt: row?.updatedAt.toISOString() || null,
    };
  }
  @Put(":slot") async put(
    @Req() req: Request,
    @Param("slot") raw: string,
    @Body() body: unknown,
  ) {
    const user = (await actor(this.db.client, req))!,
      slot = slotSchema.parse(raw);
    rateLimit(`draft:${user.id}`, 60);
    const input = z
      .object({ data: draftSchema, updatedAt: z.iso.datetime().nullable() })
      .strict()
      .parse(body);
    if (
      (slot === "activity" && input.data.kind !== "activity") ||
      (slot !== "activity" && input.data.kind !== "team")
    )
      throw new ConflictException("请重新打开这份草稿。");
    return locked(this.db.client, async (tx) => {
      const where = { userId_slot: { userId: user.id, slot } };
      const old = await tx.invitationDraft.findUnique({ where });
      if ((old?.updatedAt.toISOString() || null) !== input.updatedAt)
        throw new ConflictException("草稿已在其他页面更新，请重新打开后核对。");
      if (
        await tx.publication.findUnique({
          where: { key: `${user.id}:${input.data.id}` },
        })
      )
        throw new ConflictException("这份邀约已经发布，请重新发起。");
      const row = await tx.invitationDraft.upsert({
        where,
        create: { userId: user.id, slot, data: json(input.data) },
        update: { data: json(input.data) },
      });
      return { updatedAt: row.updatedAt.toISOString() };
    });
  }
  @Delete(":slot") async remove(
    @Req() req: Request,
    @Param("slot") raw: string,
    @Query("id") id: string,
  ) {
    const user = (await actor(this.db.client, req))!,
      slot = slotSchema.parse(raw);
    z.uuid().parse(id);
    await locked(this.db.client, async (tx) => {
      const where = { userId_slot: { userId: user.id, slot } },
        old = await tx.invitationDraft.findUnique({ where });
      if (old && (old.data as { id?: string }).id === id)
        await tx.invitationDraft.delete({ where });
    });
    return { ok: true };
  }
}

import { Body, Controller, Get, Post, Param, Req, Res, Inject, BadRequestException, NotFoundException } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { DatabaseService } from "./database.service";
import { actor, rateLimit } from "./auth";

export async function normalizeCover(encoded: string) {
  const bytes = Buffer.from(encoded, "base64");
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) throw new BadRequestException("图片过大，请选择较小的照片。");
  try {
    const image = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "error" });
    const metadata = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(metadata.format || "") || (metadata.pages || 1) !== 1) throw new Error("format");
    return await image.rotate().resize(1600, 1200, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fffcf7" }).jpeg({ quality: 85 }).toBuffer();
  } catch {
    throw new BadRequestException("无法读取图片，请选择 JPG、PNG 或 WebP 照片。");
  }
}

@Controller("covers")
export class CoversController {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
  @Post() async upload(@Req() req: Request, @Body() raw: unknown) {
    const user = (await actor(this.db.client, req))!;
    rateLimit(`cover-upload:${user.id}`, 20);
    const { image } = z.object({ image: z.string().min(4).max(2_800_000).regex(/^[A-Za-z0-9+/]+={0,2}$/) }).strict().parse(raw);
    const data = await normalizeCover(image), id = randomUUID();
    await this.db.client.coverImage.create({ data: { id, ownerId: user.id, data: new Uint8Array(data) } });
    return { cover: `/api/v1/covers/${id}` };
  }
  @Get(":id") async image(@Param("id") raw: string, @Res() res: Response) {
    const id = z.uuid().parse(raw);
    const image = await this.db.client.coverImage.findUnique({ where: { id }, select: { data: true } });
    if (!image) throw new NotFoundException("封面图片不存在。");
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(Buffer.from(image.data));
  }
}

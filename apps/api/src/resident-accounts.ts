import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client";
import { phoneSchema } from "./phone-auth";
import { locked } from "./repository";

export const maskPhone = (phone: string | null) =>
  phone ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : null;
export const phoneChangeInput = z
  .object({
    phone: phoneSchema,
    reason: z.string().trim().min(2).max(200),
    expectedAuthVersion: z.number().int().min(0),
  })
  .strict();

export async function changeResidentPhone(
  client: PrismaClient,
  actorId: string,
  id: string,
  raw: unknown,
) {
  const input = phoneChangeInput.parse(raw);
  return locked(client, async (tx) => {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || user.role !== "resident")
      throw new NotFoundException("未找到该居民。");
    if (user.isDemo)
      throw new ForbiddenException(
        "演示账户供公开体验使用，不能绑定私人手机号。",
      );
    if (user.authVersion !== input.expectedAuthVersion)
      throw new ConflictException("账号信息已有变化，请刷新详情后再操作。");
    if (user.phone === input.phone)
      throw new BadRequestException("新手机号与当前手机号相同。");
    if (
      await tx.user.findFirst({
        where: {
          id: { not: id },
          OR: [{ phone: input.phone }, { username: input.phone }],
        },
      })
    )
      throw new ConflictException("这个手机号已绑定其他账号。");
    await tx.user.update({
      where: { id },
      data: {
        phone: input.phone,
        username: input.phone,
        authVersion: { increment: 1 },
      },
    });
    await tx.session.deleteMany({ where: { userId: id } });
    await tx.smsChallenge.updateMany({
      where: {
        OR: [{ userId: id }, ...(user.phone ? [{ phone: user.phone }] : [])],
      },
      data: { status: "expired", ticketHash: null },
    });
    await tx.audit.create({
      data: {
        actorId,
        action: "ops.phoneChange",
        targetId: id,
        detail: {
          before: maskPhone(user.phone),
          after: maskPhone(input.phone),
          reason: input.reason,
        },
      },
    });
    return { ok: true };
  });
}

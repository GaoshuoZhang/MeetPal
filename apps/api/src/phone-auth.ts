import { randomUUID, randomBytes, createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
} from "@nestjs/common";
import { z } from "zod";
import type { PrismaClient } from "./generated/prisma/client";
import type { SmsProvider } from "./sms-provider";
import { locked } from "./repository";
import { settings } from "./settings";

export const phoneSchema = z
  .string()
  .regex(/^1[3-9]\d{9}$/, "请填写11位手机号。");
export const nicknameSchema = z.string().trim().min(1).max(30);
export const avatars = ["sun", "leaf", "tea", "flower", "sea", "bird"] as const;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export class PhoneAuth {
  constructor(
    private client: PrismaClient,
    private provider: SmsProvider,
  ) {}
  async send(phone: string, purpose: "login" | "bind", userId?: string) {
    phoneSchema.parse(phone);
    if (purpose === "bind") {
      const user = await this.client.user.findUnique({ where: { id: userId } });
      if (!user || user.disabled || user.isDemo)
        throw new ForbiddenException("此账号不能修改手机号。");
      if (user.phone === phone)
        throw new BadRequestException("新手机号与当前手机号相同。");
      if (await this.client.user.findUnique({ where: { phone } }))
        throw new ConflictException("这个手机号已绑定其他账号。");
    }
    const id = randomUUID(),
      scheme = purpose === "bind" ? "MeetPalBind" : "MeetPalLogin";
    await locked(this.client, async (tx) => {
      const recent = await tx.smsChallenge.count({
        where: { phone, createdAt: { gt: new Date(Date.now() - 60_000) } },
      });
      const daily = await tx.smsChallenge.count({
        where: { phone, createdAt: { gt: new Date(Date.now() - 86400_000) } },
      });
      if (recent || daily >= 10)
        throw new HttpException(
          recent
            ? "请一分钟后再发送验证码。"
            : "今天发送次数较多，请明天再试。",
          429,
        );
      await tx.smsChallenge.updateMany({
        where: { phone, purpose, status: "pending" },
        data: { status: "expired" },
      });
      await tx.smsChallenge.create({
        data: {
          id,
          phone,
          purpose,
          userId,
          scheme,
          status: "sending",
          expiresAt: new Date(Date.now() + 300_000),
        },
      });
    });
    try {
      await this.provider.send(phone, scheme, id, purpose);
      await this.client.smsChallenge.updateMany({
        where: { id, status: "sending" },
        data: { status: "pending" },
      });
    } catch (e) {
      await this.client.smsChallenge.update({
        where: { id },
        data: { status: "failed" },
      });
      throw e;
    }
    return { challengeId: id, retryAfter: 60, expiresIn: 300 };
  }
  private async verify(
    challengeId: string,
    code: string,
    purpose: "login" | "bind",
    userId?: string,
  ) {
    const challenge = await this.client.smsChallenge.findUnique({
      where: { id: challengeId },
    });
    if (
      !challenge ||
      challenge.purpose !== purpose ||
      (purpose === "bind" && challenge.userId !== userId)
    )
      throw new BadRequestException("请重新获取验证码。");
    const claimed = await this.client.smsChallenge.updateMany({
      where: {
        id: challengeId,
        status: "pending",
        attempts: { lt: 5 },
        expiresAt: { gt: new Date() },
      },
      data: { status: "checking", attempts: { increment: 1 } },
    });
    if (!claimed.count)
      throw new BadRequestException("验证码已过期或正在核验，请重新获取。");
    let passed: boolean;
    try {
      passed = await this.provider.check(
        challenge.phone,
        challenge.scheme,
        challenge.id,
        code,
      );
    } catch (e) {
      // A timeout has an unknown provider outcome. Never reuse that verification.
      await this.client.smsChallenge.updateMany({
        where: { id: challengeId, status: "checking" },
        data: { status: "failed" },
      });
      throw e;
    }
    if (!passed) {
      await this.client.smsChallenge.updateMany({
        where: { id: challengeId, status: "checking" },
        data: { status: "pending" },
      });
      throw new BadRequestException("验证码不正确，请重新输入。");
    }
    return challenge;
  }
  async login(challengeId: string, code: string) {
    const challenge = await this.verify(challengeId, code, "login");
    const registrationEnabled = (await settings(this.client))
      .registrationEnabled;
    return locked(this.client, async (tx) => {
      const consumed = await tx.smsChallenge.updateMany({
        where: { id: challengeId, status: "checking" },
        data: { status: "consumed" },
      });
      if (!consumed.count) throw new BadRequestException("请重新获取验证码。");
      const user = await tx.user.findUnique({
        where: { phone: challenge.phone },
      });
      if (user) {
        if (user.disabled || user.role !== "resident" || user.isDemo)
          throw new ForbiddenException("这个账号暂时无法登录。");
        return {
          status: "authenticated" as const,
          userId: user.id,
          authVersion: user.authVersion,
        };
      }
      if (!registrationEnabled)
        throw new ForbiddenException("暂未开放新用户注册。");
      const ticket = randomBytes(32).toString("hex");
      await tx.smsChallenge.update({
        where: { id: challengeId },
        data: {
          status: "verified",
          ticketHash: hash(ticket),
          expiresAt: new Date(Date.now() + 600_000),
        },
      });
      return {
        status: "nickname_required" as const,
        registrationTicket: ticket,
      };
    });
  }
  async register(ticket: string, name: string) {
    if (!(await settings(this.client)).registrationEnabled)
      throw new ForbiddenException("暂未开放新用户注册。");
    return locked(this.client, async (tx) => {
      const challenge = await tx.smsChallenge.findUnique({
        where: { ticketHash: hash(ticket) },
      });
      if (!challenge) throw new BadRequestException("请重新验证手机号。");
      const consumed = await tx.smsChallenge.updateMany({
        where: {
          id: challenge.id,
          purpose: "login",
          status: "verified",
          expiresAt: { gt: new Date() },
        },
        data: { status: "consumed", ticketHash: null },
      });
      if (!consumed.count)
        throw new BadRequestException("验证已过期，请重新验证手机号。");
      if (await tx.user.findUnique({ where: { phone: challenge.phone } }))
        throw new ConflictException("此手机号已经注册，请重新登录。");
      if (await tx.user.findUnique({ where: { username: challenge.phone } }))
        throw new ConflictException(
          "此号码关联历史账号，请联系管理员核实并绑定手机号。",
        );
      const user = await tx.user.create({
        data: {
          id: randomUUID(),
          username: challenge.phone,
          phone: challenge.phone,
          name,
          avatar: "sun",
        },
      });
      return { userId: user.id, authVersion: user.authVersion };
    });
  }
  async bind(
    userId: string,
    challengeId: string,
    code: string,
    expectedAuthVersion?: number,
  ) {
    const before = await this.client.user.findUnique({ where: { id: userId } });
    const version = expectedAuthVersion ?? before?.authVersion;
    const challenge = await this.verify(challengeId, code, "bind", userId);
    return locked(this.client, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || user.disabled || user.isDemo || user.authVersion !== version)
        throw new ForbiddenException("账号信息已变化，请重新登录。");
      const consumed = await tx.smsChallenge.updateMany({
        where: { id: challengeId, status: "checking" },
        data: { status: "consumed" },
      });
      if (!consumed.count) throw new BadRequestException("请重新获取验证码。");
      if (
        await tx.user.findFirst({
          where: {
            id: { not: userId },
            OR: [{ phone: challenge.phone }, { username: challenge.phone }],
          },
        })
      )
        throw new ConflictException("这个手机号已绑定其他账号。");
      await tx.user.update({
        where: { id: userId },
        data: {
          phone: challenge.phone,
          username: challenge.phone,
          authVersion: { increment: 1 },
        },
      });
      await tx.session.deleteMany({ where: { userId } });
      return { authVersion: user.authVersion + 1 };
    });
  }
}

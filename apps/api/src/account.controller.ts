import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Res,
  Inject,
  ForbiddenException,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { DatabaseService } from "./database.service";
import { actor, logout, newSession, rateLimit } from "./auth";
import { AliyunSmsProvider } from "./sms-provider";
import { PhoneAuth, phoneSchema, nicknameSchema, avatars } from "./phone-auth";
import {
  adminSettings,
  publicSettings,
  saveSettings,
  settings,
} from "./settings";
const verification = z
  .object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) })
  .strict();
@Controller()
export class AccountController {
  constructor(@Inject(DatabaseService) private database: DatabaseService) {}
  private auth() {
    return new PhoneAuth(
      this.database.client,
      new AliyunSmsProvider(this.database.client),
    );
  }
  private async signIn(
    id: string,
    req: Request,
    res: Response,
    version?: number,
  ) {
    await logout(this.database.client, req, res, false);
    await newSession(this.database.client, res, id, false, version);
    return { status: "authenticated", id };
  }
  @Get("settings/public") async public() {
    return publicSettings(this.database.client);
  }
  @Get("ops/settings") async getSettings(@Req() req: Request) {
    await actor(this.database.client, req, true);
    return adminSettings(this.database.client);
  }
  @Patch("ops/settings") async updateSettings(
    @Req() req: Request,
    @Body() raw: unknown,
  ) {
    const user = (await actor(this.database.client, req, true))!;
    return saveSettings(this.database.client, raw, user.id);
  }
  @Get("auth/demo-accounts") async demos() {
    if (!(await settings(this.database.client)).demoLoginEnabled) return [];
    return this.database.client.user.findMany({
      where: { isDemo: true, disabled: false, role: "resident" },
      select: { id: true, name: true },
      take: 2,
      orderBy: { id: "asc" },
    });
  }
  @Post("auth/demo-login") async demo(
    @Body() raw: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    rateLimit(`demo:${req.ip}`, 15);
    const { id } = z.object({ id: z.string().uuid() }).strict().parse(raw);
    if (!(await this.demos()).some((u) => u.id === id))
      throw new ForbiddenException("该快捷登录入口已关闭。");
    return this.signIn(id, req, res);
  }
  @Post("auth/sms/challenges") async send(
    @Body() raw: unknown,
    @Req() req: Request,
  ) {
    rateLimit(`sms-send:${req.ip}`, 6);
    const { phone } = z.object({ phone: phoneSchema }).strict().parse(raw);
    return this.auth().send(phone, "login");
  }
  @Post("auth/sms/verify") async verify(
    @Body() raw: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    rateLimit(`sms-verify:${req.ip}`, 30);
    const { challengeId, code } = verification.parse(raw);
    const result = await this.auth().login(challengeId, code);
    return result.status === "authenticated"
      ? this.signIn(result.userId, req, res, result.authVersion)
      : result;
  }
  @Post("auth/register") async register(
    @Body() raw: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    rateLimit(`sms-register:${req.ip}`, 10);
    const { registrationTicket, name } = z
      .object({
        registrationTicket: z.string().regex(/^[a-f0-9]{64}$/),
        name: nicknameSchema,
      })
      .strict()
      .parse(raw);
    const registered = await this.auth().register(registrationTicket, name);
    return this.signIn(registered.userId, req, res, registered.authVersion);
  }
  @Get("me/profile") async profile(@Req() req: Request) {
    const u = (await actor(this.database.client, req))!;
    return {
      id: u.id,
      name: u.name,
      phone: u.phone,
      avatar: u.avatar || "sun",
      isDemo: u.isDemo,
    };
  }
  @Patch("me/profile") async updateProfile(
    @Body() raw: unknown,
    @Req() req: Request,
  ) {
    const u = (await actor(this.database.client, req))!;
    const input = z
      .object({ name: nicknameSchema, avatar: z.enum(avatars) })
      .strict()
      .parse(raw);
    await this.database.client.user.update({
      where: { id: u.id },
      data: input,
    });
    return this.profile(req);
  }
  @Post("me/phone/challenges") async sendBinding(
    @Body() raw: unknown,
    @Req() req: Request,
  ) {
    const u = (await actor(this.database.client, req))!;
    rateLimit(`sms-send:${req.ip}`, 6);
    const { phone } = z.object({ phone: phoneSchema }).strict().parse(raw);
    return this.auth().send(phone, "bind", u.id);
  }
  @Post("me/phone") async bind(
    @Body() raw: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const u = (await actor(this.database.client, req))!;
    rateLimit(`sms-verify:${req.ip}`, 30);
    const { challengeId, code } = verification.parse(raw);
    const result = await this.auth().bind(
      u.id,
      challengeId,
      code,
      u.authVersion,
    );
    await newSession(
      this.database.client,
      res,
      u.id,
      false,
      result.authVersion,
    );
    return { ok: true };
  }
}

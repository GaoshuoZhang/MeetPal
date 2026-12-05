import {
  Body,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Req,
  Res,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import {
  nextDates,
  cycleLabel,
  type Activity,
  type Team,
} from "@meetpal/domain";
import { DatabaseService } from "./database.service";
import { actor, rateLimit } from "./auth";
import { changeResidentPhone, maskPhone } from "./resident-accounts";

@Controller("ops/residents")
export class ResidentsController {
  constructor(@Inject(DatabaseService) private database: DatabaseService) {}
  private async resident(raw: string) {
    const id = z.string().uuid().parse(raw);
    const user = await this.database.client.user.findUnique({ where: { id } });
    if (!user || user.role !== "resident")
      throw new NotFoundException("未找到该居民。");
    return user;
  }
  @Get(":id") async detail(
    @Param("id") id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await actor(this.database.client, req, true);
    res.setHeader("Cache-Control", "no-store");
    const u = await this.resident(id),
      client = this.database.client;
    const [activities, memberships] = await Promise.all([
      client.activity.findMany({
        where: {
          OR: [{ hostId: id }, { registrations: { some: { userId: id } } }],
        },
        include: { registrations: { where: { userId: id } } },
      }),
      client.membership.findMany({
        where: { userId: id },
        include: { team: true },
        orderBy: { joinedAt: "desc" },
      }),
    ]);
    const now = new Date().toISOString();
    return {
      user: {
        id: u.id,
        name: u.name,
        phoneMasked: maskPhone(u.phone),
        isDemo: u.isDemo,
        disabled: u.disabled,
        createdAt: u.createdAt,
        authVersion: u.authVersion,
      },
      activities: activities
        .map((row) => {
          const a = row.data as unknown as Activity;
          return {
            id: row.id,
            title: a.title,
            date: a.date,
            time: a.time,
            place: a.place,
            status: a.status,
            role: row.hostId === id ? "host" : "participant",
            attendance: row.registrations[0]?.attendance ?? null,
          };
        })
        .sort((a, b) =>
          `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`),
        ),
      teams: memberships.map((m) => {
        const t = m.team.data as unknown as Team;
        return {
          id: m.teamId,
          title: t.title,
          place: t.place,
          cycle: cycleLabel(t.cycle),
          nextDate: nextDates(t.cycle, t.time, now, 1)[0] ?? null,
          time: t.time,
          joinedAt: m.joinedAt,
          hidden: m.team.hidden,
        };
      }),
    };
  }
  @Get(":id/phone") async phone(
    @Param("id") id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const admin = (await actor(this.database.client, req, true))!;
    res.setHeader("Cache-Control", "no-store");
    const u = await this.resident(id);
    await this.database.client.audit.create({
      data: {
        actorId: admin.id,
        action: "ops.phoneView",
        targetId: id,
        detail: {},
      },
    });
    return { phone: u.phone };
  }
  @Patch(":id/phone") async changePhone(
    @Param("id") id: string,
    @Body() raw: unknown,
    @Req() req: Request,
  ) {
    const admin = (await actor(this.database.client, req, true))!;
    rateLimit(`ops-phone:${admin.id}`, 15);
    z.string().uuid().parse(id);
    return changeResidentPhone(this.database.client, admin.id, id, raw);
  }
}

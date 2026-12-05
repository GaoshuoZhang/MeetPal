import { createHash } from "node:crypto";
import {
  Injectable,
  Inject,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
  HttpException,
} from "@nestjs/common";
import * as domain from "@meetpal/domain";
import type { Database, Place } from "@meetpal/domain";
import { DatabaseService } from "./database.service";
import { locked, readState, writeState, json } from "./repository";
import { commands, opsAction, snapshotInput } from "./validation";
import { locate } from "./location";

@Injectable()
export class ApplicationService {
  constructor(@Inject(DatabaseService) readonly database: DatabaseService) {}
  async snapshot(identity: string, raw: unknown, ip: string) {
    const input = snapshotInput.parse(raw);
    const client = this.database.client;
    const [state, places, users] = await Promise.all([
      client.$transaction((tx) => readState(tx, identity), {
        isolationLevel: "RepeatableRead",
      }),
      client.place.findMany(),
      client.user.findMany({ select: { id: true, name: true, role: true } }),
    ]);
    await locate(state, places, input, ip);
    const allowedNames = new Set<string>([identity]);
    state.teams = state.teams
      .filter((t) => !t.hidden || !!t.members[identity])
      .map((t) => {
        t.memberCount = Object.keys(t.members).length;
        t.members = t.members[identity]
          ? { [identity]: t.members[identity] }
          : {};
        return t;
      });
    state.activities = state.activities
      .filter(
        (a) =>
          (!a.hidden && a.status === "open") ||
          a.hostId === identity ||
          !!a.registrations[identity],
      )
      .map((a) => {
        allowedNames.add(a.hostId);
        a.registrationCount = Object.keys(a.registrations).length;
        if (a.hostId !== identity)
          a.registrations = a.registrations[identity]
            ? { [identity]: a.registrations[identity] }
            : {};
        for (const id of Object.keys(a.registrations)) allowedNames.add(id);
        return a;
      });
    state.proposals = state.proposals
      .filter((p) =>
        state.teams.some((t) => t.id === p.teamId && t.members[identity]),
      )
      .map((p) => {
        allowedNames.add(p.author);
        p.counts = { yes: 0, no: 0, unsure: 0 };
        for (const v of Object.values(p.votes)) p.counts[v]++;
        p.votes = p.votes[identity] ? { [identity]: p.votes[identity] } : {};
        p.candidates = p.candidates.includes(identity) ? [identity] : [];
        return p;
      });
    state.notices = state.notices
      .filter((n) => n.userId === identity)
      .slice(0, 100);
    state.feedback = state.feedback.filter((f) => f.userId === identity);
    state.published = Object.fromEntries(
      Object.entries(state.published).filter(
        ([key]) => identity && key.startsWith(`${identity}:`),
      ),
    );
    state.names = Object.fromEntries(
      users
        .filter((u) => allowedNames.has(u.id) && u.role === "resident")
        .map((u) => [u.id, u.name]),
    );
    state.places = places.filter((p) => p.active);
    state.placeCities = Object.fromEntries(places.map((p) => [p.name, p.city]));
    return state;
  }
  async command(identity: string, raw: unknown) {
    const command = commands.parse(raw);
    return locked(this.database.client, async (tx) => {
      const user = await tx.user.findUnique({ where: { id: identity } });
      if (!user || user.disabled || user.role !== "resident")
        throw new ForbiddenException("这个账号暂时无法使用。");
      let requestHash: string | undefined;
      if (command.action === "publish") {
        const {
          id,
          step: _step,
          version: _version,
          ...payload
        } = command.args[0];
        requestHash = createHash("sha256")
          .update(stableJson(payload))
          .digest("hex");
        const existing = await tx.publication.findUnique({
          where: { key: `${identity}:${id}` },
        });
        if (existing) {
          if (!existing.requestHash)
            throw new ConflictException("这份邀约已经发布，可在“我的”查看。");
          if (existing.requestHash !== requestHash)
            throw new UnprocessableEntityException({
              code: "IDEMPOTENCY_KEY_REUSED",
              message: "这份草稿已经发布过。要发起新的邀约，请重新填写。",
            });
          return { result: existing.entityId };
        }
      }
      const state = await readState(tx, identity),
        before = structuredClone(state);
      const first = command.args[0];
      if (typeof first === "string") {
        const entity =
          state.teams.find((t) => t.id === first) ||
          state.activities.find((a) => a.id === first);
        const proposal = state.proposals.find((p) => p.id === first);
        const hidden =
          entity?.hidden ||
          (proposal &&
            state.teams.find((t) => t.id === proposal.teamId)?.hidden);
        if (
          hidden &&
          ![
            "feedback",
            "cancelRegistration",
            "cannotAttend",
            "markAttendance",
            "finishActivity",
            "cancelActivity",
          ].includes(command.action) &&
          !(command.action === "joinTeam" && command.args[1] === false)
        )
          throw new ForbiddenException("这份邀约已暂停，请稍后再来查看。");
      }
      const places = await tx.place.findMany({ where: { active: true } });
      const checkPlace = (name: string) => {
        if (!places.some((p) => p.name === name))
          throw new BadRequestException("请从可用公共地点中选择。");
      };
      if (command.action === "publish") {
        checkPlace(command.args[0].place);
        if (command.args[0].trip) checkPlace(command.args[0].destination);
      }
      if (command.action === "editTeam") checkPlace(command.args[1].place);
      if (command.action === "reschedule") checkPlace(command.args[3]);
      let result: unknown;
      try {
        // Every allowed command has its own tuple schema; the browser cannot submit state.
        const operation = domain[command.action] as (...args: any[]) => unknown;
        result = operation(state, ...command.args);
      } catch (e) {
        if (e instanceof domain.DomainError) {
          const status = {
            UNAUTHENTICATED: 401,
            FORBIDDEN: 403,
            NOT_FOUND: 404,
            CONFLICT: 409,
          }[e.code];
          throw new HttpException({ code: e.code, message: e.message }, status);
        }
        throw new BadRequestException(
          e instanceof Error ? e.message : "操作失败",
        );
      }
      await writeState(tx, before, state);
      if (command.action === "publish")
        await tx.publication.update({
          where: { key: `${identity}:${command.args[0].id}` },
          data: { requestHash },
        });
      await tx.audit.create({
        data: {
          actorId: identity,
          action: command.action,
          targetId: typeof first === "string" ? first : String(result || ""),
          detail: json({ result: result ?? "ok" }),
        },
      });
      return { result: result ?? null };
    });
  }
  async operations() {
    return this.database.client.$transaction(
      async (tx) => {
        const state = await readState(tx);
        const users = await tx.user.findMany({
          where: { role: "resident" },
          select: {
            id: true,
            username: true,
            name: true,
            disabled: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        });
        return {
          ...state,
          users,
          places: await tx.place.findMany(),
          feedback: await tx.feedback.findMany({
            orderBy: { createdAt: "desc" },
          }),
          audit: await tx.audit.findMany({
            orderBy: { createdAt: "desc" },
            take: 200,
          }),
          names: Object.fromEntries(
            (await tx.user.findMany({ select: { id: true, name: true } })).map(
              (u) => [u.id, u.name],
            ),
          ),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async operate(actorId: string, raw: unknown) {
    const input = opsAction.parse(raw);
    return locked(this.database.client, async (tx) => {
      let targetId = input.id || crypto.randomUUID();
      const before = await readState(tx, actorId),
        after = structuredClone(before);
      if (input.action === "visibility") {
        const target =
          input.kind === "team"
            ? await tx.team.findUnique({ where: { id: input.id } })
            : await tx.activity.findUnique({ where: { id: input.id } });
        if (!target) throw new NotFoundException("内容不存在。");
        if (input.kind === "team")
          await tx.team.update({
            where: { id: input.id },
            data: { hidden: input.hidden },
          });
        else
          await tx.activity.update({
            where: { id: input.id },
            data: { hidden: input.hidden },
          });
        const ids =
          input.kind === "team"
            ? Object.keys(before.teams.find((t) => t.id === input.id)!.members)
            : [
                before.activities.find((a) => a.id === input.id)!.hostId,
                ...Object.keys(
                  before.activities.find((a) => a.id === input.id)!
                    .registrations,
                ),
              ];
        for (const userId of new Set(ids))
          after.notices.push({
            id: crypto.randomUUID(),
            userId,
            at: after.now,
            title: input.hidden ? "内容已暂停展示" : "内容已恢复展示",
            body: input.reason,
            href:
              input.kind === "team"
                ? `/teams/${input.id}`
                : `/me/records/${input.id}`,
          });
      } else if (input.action === "userStatus") {
        const user = await tx.user.findUnique({ where: { id: input.id } });
        if (!user || user.role !== "resident")
          throw new ForbiddenException("只可管理居民账号。");
        await tx.user.update({
          where: { id: input.id },
          data: { disabled: input.disabled },
        });
        if (input.disabled)
          await tx.session.deleteMany({ where: { userId: input.id } });
      } else if (input.action === "resolveFeedback") {
        const ticket = await tx.feedback.findUnique({
          where: { id: input.id },
        });
        if (!ticket) throw new NotFoundException("反馈不存在。");
        if (ticket.status === "resolved")
          throw new BadRequestException("这条反馈已处理，请刷新列表。");
        await tx.feedback.update({
          where: { id: input.id },
          data: { status: "resolved", response: input.response },
        });
        after.notices.push({
          id: crypto.randomUUID(),
          userId: ticket.userId,
          at: after.now,
          title: "您的反馈已有回复",
          body: input.response,
          href: `/me/records/${ticket.activityId}`,
        });
      } else {
        const { action, id, ...data } = input;
        if (id) {
          const old = await tx.place.findUnique({ where: { id } });
          if (!old) throw new NotFoundException("地点不存在。");
          if (
            old.name !== data.name &&
            (before.teams.some((t) => t.place === old.name) ||
              before.activities.some(
                (a) => a.place === old.name || a.destination === old.name,
              ))
          )
            throw new BadRequestException(
              "该地点已有活动或小队使用，请保留名称；可停用后新增地点。",
            );
        }
        await tx.place.upsert({
          where: { id: targetId },
          create: { id: targetId, ...data },
          update: data,
        });
      }
      await writeState(tx, before, after);
      await tx.audit.create({
        data: {
          actorId,
          action: `ops.${input.action}`,
          targetId,
          detail: json(input),
        },
      });
      return { ok: true };
    });
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

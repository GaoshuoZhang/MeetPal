import { maskPhone } from "./resident-accounts";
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
import type { Database, Venue } from "@meetpal/domain";
import { DatabaseService } from "./database.service";
import { locked, readState, writeState, json } from "./repository";
import { commands, opsAction, snapshotInput } from "./validation";
import { locate } from "./location";
import { publicSettings } from "./settings";

@Injectable()
export class ApplicationService {
  constructor(@Inject(DatabaseService) readonly database: DatabaseService) {}
  async snapshot(identity: string, raw: unknown, ip: string) {
    const input = snapshotInput.parse(raw);
    const client = this.database.client;
    const [state, users] = await Promise.all([
      client.$transaction((tx) => readState(tx, identity), {
        isolationLevel: process.env.MEETPAL_DEMO === "1" ? "Serializable" : "RepeatableRead",
      }),
      client.user.findMany({ select: { id: true, name: true, role: true } }),
    ]);
    await locate(state, input);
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
    const attendeeIds = [...new Set(state.activities.filter(a => a.hostId === identity && identity).flatMap(a => Object.keys(a.registrations)))];
    const attendees = attendeeIds.length ? await client.user.findMany({
      where: { id: { in: attendeeIds }, role: "resident" }, select: { id: true, phone: true },
    }) : [];
    state.attendeePhones = Object.fromEntries(attendees.flatMap(u => u.phone ? [[u.id, maskPhone(u.phone)!]] : []));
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

    const [profile, config] = await Promise.all([
      identity
        ? client.user.findUnique({
            where: { id: identity },
            select: {
              id: true,
              name: true,
              phone: true,
              avatar: true,
              isDemo: true,
            },
          })
        : null,
      publicSettings(client),
    ]);
    if (profile)
      state.profile = { ...profile, avatar: profile.avatar || "sun" };
    state.settings = config;
    return state;
  }
  async command(identity: string, raw: unknown, voiceDraftVersion?: string | null) {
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
        if (voiceDraftVersion !== undefined) {
          const voiceDraft = await tx.invitationDraft.findUnique({
            where: { userId_slot: { userId: identity, slot: "voice" } },
          });
          const sameDraft = voiceDraft && (voiceDraft.data as { id?: string }).id === id;
          if ((voiceDraftVersion !== null && (!sameDraft || voiceDraft.updatedAt.toISOString() !== voiceDraftVersion)) ||
              (voiceDraftVersion === null && sameDraft))
            throw new ConflictException("语音草稿已在其他页面更新，请重新核对后发布。");
        }
      }
      const state = await readState(tx, identity),
        before = structuredClone(state);
        state.names = { [identity]: user.name };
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
      const checkVenue = (name: string, venue?: Venue) => {
        if (!venue || venue.name !== name) throw new BadRequestException("请搜索并选择地点。");
      };
      if (command.action === "publish") {
        const d = command.args[0];
        for (const url of [d.recognitionAudio, d.destinationRecognitionAudio, d.costAudio, d.messageAudio].filter(Boolean)) {
          const clip = await tx.voiceClip.findUnique({ where: { id: url!.split("/").at(-1)! }, select: { ownerId: true } });
          if (!clip || clip.ownerId !== identity) throw new ForbiddenException("请重新录制您自己的语音说明");
        }
        checkVenue(d.place, d.placeLocation);
        if (d.trip) checkVenue(d.destination, d.destinationLocation);
        if (d.contactByPhone && !user.phone) throw new BadRequestException("请先在个人资料中绑定手机号，再开启电话联系。");
      }
      if (command.action === "editTeam") checkVenue(command.args[1].place, command.args[1].placeLocation);
      if (command.action === "reschedule") {
        const original = state.activities.find(a => a.id === command.args[0]);
        checkVenue(command.args[3], command.args[7] || (original?.place === command.args[3] ? original.placeLocation : undefined));
      }
      const newCover = command.action === "publish" ? command.args[0].cover
        : command.action === "editTeam" ? command.args[1].cover
        : command.action === "updateActivityCover" ? command.args[1] : undefined;
      const oldCover = command.action === "editTeam" ? state.teams.find(t => t.id === first)?.cover
        : command.action === "updateActivityCover" ? state.activities.find(a => a.id === first)?.cover : undefined;
      if (newCover && newCover !== oldCover) {
        const image = await tx.coverImage.findUnique({ where: { id: newCover.split("/").at(-1)! }, select: { ownerId: true } });
        if (!image || image.ownerId !== identity) throw new ForbiddenException("请重新上传您自己的封面图片。");
      }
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
      if (command.action === "publish") {
        const saved = await tx.invitationDraft.findMany({where:{userId:identity}});
        for (const row of saved) if ((row.data as {id?:string}).id === command.args[0].id) await tx.invitationDraft.delete({where:{userId_slot:{userId:identity,slot:row.slot}}});
      }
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
            phone: true,
            isDemo: true,
            name: true,
            disabled: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        });
        return {
          ...state,
          users: users.map(({ phone, username, ...u }) => ({
            ...u,
            username: phone
              ? maskPhone(phone)
              : /^1[3-9]\d{9}$/.test(username)
                ? maskPhone(username)
                : username,
            phoneMasked: maskPhone(phone),
          })),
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
      { isolationLevel: process.env.MEETPAL_DEMO === "1" ? "Serializable" : "RepeatableRead" },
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

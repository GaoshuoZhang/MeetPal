import type { Prisma, PrismaClient } from "./generated/prisma/client";
import type {
  Activity,
  Database,
  Team,
  Proposal,
  Notice,
  Feedback,
  Registration,
} from "@meetpal/domain";
type Client = Prisma.TransactionClient | PrismaClient;
export const json = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
export async function readState(tx: Client, identity = ""): Promise<Database> {
  const [teams, activities, proposals, notices, feedback, published] =
    await Promise.all([
      tx.team.findMany({ include: { memberships: true } }),
      tx.activity.findMany({ include: { registrations: true } }),
      tx.proposal.findMany({ orderBy: { createdAt: "desc" } }),
      tx.notice.findMany({ orderBy: { createdAt: "desc" } }),
      tx.feedback.findMany(),
      tx.publication.findMany(),
    ]);
  return {
    schema: 1,
    identity,
    now: new Date().toISOString(),
    location: "none",
    largeText: false,
    drafts: {},
    teams: teams.map((t) => ({
      ...(t.data as unknown as Team),
      id: t.id,
      distance: 0,
      creatorId: t.creatorId,
      hidden: t.hidden,
      members: Object.fromEntries(
        t.memberships.map((m) => [m.userId, m.joinedAt.toISOString()]),
      ),
    })),
    activities: activities.map((a) => ({
      ...(a.data as unknown as Activity),
      id: a.id,
      distance: 0,
      hostId: a.hostId,
      hidden: a.hidden,
      registrations: Object.fromEntries(
        a.registrations.map((r) => [
          r.userId,
          {
            meeting: r.meeting,
            attendance: r.attendance,
          } as Registration,
        ]),
      ),
    })),
    proposals: proposals.map((p) => p.data as unknown as Proposal),
    notices: notices.map((n) => n.data as unknown as Notice),
    feedback: feedback.map((f) => ({
      ...(f.data as unknown as Feedback),
      status: f.status as Feedback["status"],
      response: f.response || undefined,
    })),
    published: Object.fromEntries(published.map((p) => [p.key, p.entityId])),
  };
}
const changed = (a: unknown, b: unknown) =>
  JSON.stringify(a) !== JSON.stringify(b);
export async function writeState(
  tx: Client,
  before: Database,
  after: Database,
) {
  const removedTeamIds = before.teams.filter((t) => !after.teams.some((next) => next.id === t.id)).map((t) => t.id);
  if (removedTeamIds.length) {
    // Memberships and proposals cascade with the team in the same transaction.
    await tx.team.deleteMany({ where: { id: { in: removedTeamIds } } });
    const removedNoticeIds = before.notices.filter((n) => !after.notices.some((next) => next.id === n.id)).map((n) => n.id);
    if (removedNoticeIds.length) await tx.notice.deleteMany({ where: { id: { in: removedNoticeIds } } });
  }
  for (const team of after.teams) {
    const old = before.teams.find((t) => t.id === team.id);
    if (!changed(old, team)) continue;
    const { members, hidden, ...data } = team;
    await tx.team.upsert({
      where: { id: team.id },
      create: {
        id: team.id,
        creatorId: team.creatorId || after.identity,
        data: json(data),
      },
      update: { data: json(data) },
    });
    for (const id of Object.keys(old?.members || {}))
      if (!members[id])
        await tx.membership.delete({
          where: { teamId_userId: { teamId: team.id, userId: id } },
        });
    for (const [userId, at] of Object.entries(members))
      if (old?.members[userId] !== at)
        await tx.membership.upsert({
          where: { teamId_userId: { teamId: team.id, userId } },
          create: { teamId: team.id, userId, joinedAt: new Date(at) },
          update: { joinedAt: new Date(at) },
        });
  }
  for (const activity of after.activities) {
    const old = before.activities.find((a) => a.id === activity.id);
    if (!changed(old, activity)) continue;
    const { registrations, hidden, ...data } = activity;
    await tx.activity.upsert({
      where: { id: activity.id },
      create: { id: activity.id, hostId: activity.hostId, data: json(data) },
      update: { data: json(data) },
    });
    for (const id of Object.keys(old?.registrations || {}))
      if (!registrations[id])
        await tx.registration.delete({
          where: { activityId_userId: { activityId: activity.id, userId: id } },
        });
    for (const [userId, r] of Object.entries(registrations))
      if (changed(old?.registrations[userId], r))
        await tx.registration.upsert({
          where: { activityId_userId: { activityId: activity.id, userId } },
          create: { activityId: activity.id, userId, ...r },
          update: r,
        });
  }
  for (const p of after.proposals)
    if (
      changed(
        before.proposals.find((x) => x.id === p.id),
        p,
      )
    )
      await tx.proposal.upsert({
        where: { id: p.id },
        create: { id: p.id, teamId: p.teamId, data: json(p) },
        update: { data: json(p) },
      });
  for (const n of after.notices)
    if (changed(before.notices.find((x) => x.id === n.id), n))
      await tx.notice.upsert({
        where: { id: n.id },
        create: { id: n.id, userId: n.userId, data: json(n) },
        update: { data: json(n) },
      });
  for (const f of after.feedback)
    if (!before.feedback.some((x) => x.id === f.id))
      await tx.feedback.create({
        data: {
          id: f.id,
          userId: f.userId,
          activityId: f.activityId,
          data: json(f),
        },
      });
  for (const [key, entityId] of Object.entries(after.published))
    if (!before.published[key])
      await tx.publication.create({ data: { key, entityId } });
}
// Production uses MySQL row locks. SQLite obtains its write lock by updating
// the same sentinel row; the demo launcher runs only one local API instance.
export async function locked<T>(
  client: PrismaClient,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return client.$transaction(
    async (tx) => {
      if (process.env.MEETPAL_DEMO === "1")
        await tx.$executeRaw`UPDATE MutationLock SET id = id WHERE id = 1`;
      else
        await tx.$queryRaw`SELECT id FROM MutationLock WHERE id = 1 FOR UPDATE`;
      return action(tx);
    },
    { isolationLevel: process.env.MEETPAL_DEMO === "1" ? "Serializable" : "ReadCommitted", maxWait: 10000, timeout: 15000 },
  );
}

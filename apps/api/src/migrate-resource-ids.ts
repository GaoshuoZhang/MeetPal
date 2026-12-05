import "reflect-metadata";
import { DatabaseService } from "./database.service";
import { locked, json } from "./repository";
import {
  seedIds,
  userId,
  teamId,
  activityId,
  teamIds,
  activityIds,
  proposalIds,
  noticeIds,
  feedbackIds,
} from "./resource-identities";
import type {
  Team,
  Activity,
  Proposal,
  Notice,
  Feedback,
} from "@meetpal/domain";
import type { PrismaClient } from "./generated/prisma/client";

/** Idempotent data migration. PK updates cascade through existing MySQL foreign keys. */
export async function migrateResourceIds(client: PrismaClient) {
  await client.mutationLock.upsert({
    where: { id: 1 },
    create: { id: 1 },
    update: {},
  });
  return locked(client, async (tx) => {
    let count = 0;
    for (const [oldId, id] of Object.entries(seedIds.user)) {
      if (!(await tx.user.findUnique({ where: { id: oldId } }))) continue;
      await tx.user.update({ where: { id: oldId }, data: { id } });
      count++;
    }
    for (const row of await tx.team.findMany()) {
      const data = teamIds(row.data as unknown as Team);
      const id = teamId(row.id),
        creatorId = userId(row.creatorId);
      if (
        id === row.id &&
        creatorId === row.creatorId &&
        JSON.stringify(data) === JSON.stringify(row.data)
      )
        continue;
      await tx.team.update({
        where: { id: row.id },
        data: { id, creatorId, data: json(data) },
      });
      count++;
    }
    for (const row of await tx.activity.findMany()) {
      const data = activityIds(row.data as unknown as Activity);
      const id = activityId(row.id),
        hostId = userId(row.hostId);
      if (
        id === row.id &&
        hostId === row.hostId &&
        JSON.stringify(data) === JSON.stringify(row.data)
      )
        continue;
      await tx.activity.update({
        where: { id: row.id },
        data: { id, hostId, data: json(data) },
      });
      count++;
    }
    for (const row of await tx.proposal.findMany())
      await tx.proposal.update({
        where: { id: row.id },
        data: {
          teamId: teamId(row.teamId),
          data: json(proposalIds(row.data as unknown as Proposal)),
        },
      });
    for (const row of await tx.notice.findMany())
      await tx.notice.update({
        where: { id: row.id },
        data: {
          userId: userId(row.userId),
          data: json(noticeIds(row.data as unknown as Notice)),
        },
      });
    for (const row of await tx.feedback.findMany())
      await tx.feedback.update({
        where: { id: row.id },
        data: {
          userId: userId(row.userId),
          activityId: activityId(row.activityId),
          data: json(feedbackIds(row.data as unknown as Feedback)),
        },
      });
    const entityId = (id: string) =>
      seedIds.team[id] || seedIds.activity[id] || seedIds.user[id] || id;
    for (const row of await tx.publication.findMany()) {
      const colon = row.key.indexOf(":"),
        key = userId(row.key.slice(0, colon)) + row.key.slice(colon);
      await tx.publication.update({
        where: { key: row.key },
        data: { key, entityId: entityId(row.entityId) },
      });
    }
    for (const row of await tx.audit.findMany()) {
      const detail = row.detail as Record<string, unknown>;
      await tx.audit.update({
        where: { id: row.id },
        data: {
          actorId: userId(row.actorId),
          // Place IDs are independent of activity IDs (both once used "walk").
          targetId:
            row.action === "place" || row.action === "ops.place"
              ? typeof detail.id === "string"
                ? detail.id
                : row.targetId
              : entityId(row.targetId),
          detail: json(
            typeof detail.result === "string" && row.action === "publish"
              ? { ...detail, result: entityId(detail.result) }
              : detail,
          ),
        },
      });
    }
    return count;
  });
}

if (
  process.argv[1]?.endsWith("migrate-resource-ids.ts") ||
  process.argv[1]?.endsWith("migrate-resource-ids.js")
) {
  const database = new DatabaseService();
  void migrateResourceIds(database.client)
    .then((count) => console.log(`资源编号迁移完成：${count} 项主记录更新。`))
    .catch(() => {
      console.error("资源编号迁移失败，事务已回滚。");
      process.exitCode = 1;
    })
    .finally(() => database.onModuleDestroy());
}

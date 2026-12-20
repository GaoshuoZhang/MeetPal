import { registrationFixture } from "./auth-fixtures";
import "reflect-metadata";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseService } from "../src/database.service";
import { localDate, type Activity, type Notice } from "@meetpal/domain";
const file = resolve(
  process.cwd(),
  "../mobile-web/artifacts/browser-fixture.json",
);
async function main() {
  const database = new DatabaseService(),
    client = database.client;
  try {
    const mode = process.argv[2];
    if (mode === "prepare") {
      const suffix = crypto.randomUUID().replaceAll("-", "");
      const registration = await registrationFixture(client);
      await writeFile(
        file,
        JSON.stringify({
          username: registration.phone,
          ticket: registration.ticket,
          challengeId: registration.id,
          title: `浏览器验证-${suffix.slice(0, 8)}`,
        }),
        { mode: 0o600 },
      );
      return;
    }
    const fixture = JSON.parse(await readFile(file, "utf8")) as {
      username: string;
      title: string;
      challengeId: string;
    };
    if (
      !/^199[0-9]{8}$/.test(fixture.username) ||
      !/^浏览器验证-[a-f0-9]{8}$/.test(fixture.title)
    )
      throw Error("Refusing unrecognized fixture");
    const user = await client.user.findUnique({
      where: { username: fixture.username },
    });
    if (!user) {
      if (mode === "cleanup") await client.smsChallenge.deleteMany({where:{id:fixture.challengeId,phone:fixture.username}});
      return;
    }
    const activities = await client.activity.findMany({
        where: { hostId: user.id },
      }),
      teams = await client.team.findMany({ where: { creatorId: user.id } });
    if (mode === "start") {
      const now = Date.now();
      const today = localDate(new Date(now).toISOString());
      const midnight = Date.parse(`${today}T00:00:00+08:00`);
      const at = new Date(Math.max(now - 3600000, midnight));
      for (const a of activities) {
        const data = a.data as unknown as Activity;
        if (!data.title.startsWith(fixture.title))
          throw Error("Unexpected activity");
        await client.activity.update({
          where: { id: a.id },
          data: {
            data: {
              ...data,
              date: localDate(at.toISOString()),
              time: at.toLocaleTimeString("en-GB", {
                timeZone: "Asia/Shanghai",
                hour: "2-digit",
                minute: "2-digit",
              }),
            },
          },
        });
      }
      await client.membership.updateMany({
        where: { userId: user.id },
        data: { joinedAt: new Date(Date.now() - 8 * 86400000) },
      });
      return;
    }
    if (mode === "end-day") {
      for (const a of activities) {
        const data = a.data as unknown as Activity;
        if (!data.title.startsWith(fixture.title)) throw Error("Unexpected activity");
        await client.activity.update({where:{id:a.id},data:{data:{...data,date:localDate(new Date(Date.now()-86400000).toISOString())}}});
      }
      return;
    }
    if (mode !== "cleanup") throw Error("Unknown fixture action");
    const ids = [...activities, ...teams].map((x) => x.id);
    const tickets = await client.feedback.findMany({
      where: { activityId: { in: ids } },
    });
    const targetIds = [...ids, user.id, ...tickets.map((x) => x.id)];
    const notices = await client.notice.findMany();
    const noticeIds = notices
      .filter(
        (n) =>
          n.userId === user.id ||
          ids.some((id) =>
            (n.data as unknown as Notice).href.endsWith("/" + id),
          ),
      )
      .map((n) => n.id);
    await client.$transaction(async (tx) => {
      await tx.notice.deleteMany({ where: { id: { in: noticeIds } } });
      await tx.feedback.deleteMany({
        where: { id: { in: tickets.map((x) => x.id) } },
      });
      await tx.publication.deleteMany({ where: { entityId: { in: ids } } });
      await tx.audit.deleteMany({
        where: { OR: [{ actorId: user.id }, { targetId: { in: targetIds } }] },
      });
      await tx.team.deleteMany({
        where: { id: { in: teams.map((x) => x.id) } },
      });
      await tx.activity.deleteMany({
        where: { id: { in: activities.map((x) => x.id) } },
      });
      await tx.user.delete({ where: { id: user.id } });
      await tx.smsChallenge.deleteMany({where:{id:fixture.challengeId,phone:fixture.username}});
    });
  } finally {
    await database.onModuleDestroy();
  }
}
void main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

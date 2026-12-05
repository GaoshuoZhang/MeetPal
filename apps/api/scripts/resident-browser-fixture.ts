import { DatabaseService } from "../src/database.service";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
async function main() {
  const db = new DatabaseService(),
    c = db.client;
  const path = "../mobile-web/artifacts/resident-fixture.json";
  try {
    if (process.argv[2] === "prepare") {
      const id = randomUUID(),
        activityId = randomUUID();
      const phone = () =>
        `196${String(randomBytes(4).readUInt32BE() % 100000000).padStart(8, "0")}`;
      const fixture = { id, activityId, phone: phone(), nextPhone: phone() };
      await mkdir("../mobile-web/artifacts", { recursive: true });
      await writeFile(path, JSON.stringify(fixture));
      await c.user.create({
        data: {
          id,
          name: "居民详情验证",
          phone: fixture.phone,
          username: fixture.phone,
        },
      });
      const team = await c.team.findFirstOrThrow();
      await c.membership.create({
        data: { teamId: team.id, userId: id, joinedAt: new Date() },
      });
      const activity = await c.activity.findFirstOrThrow();
      await c.activity.create({
        data: { id: activityId, hostId: id, data: activity.data! },
      });
      await c.registration.create({
        data: {
          activityId: activity.id,
          userId: id,
          meeting: "origin",
          attendance: "present",
        },
      });
    } else {
      const f = JSON.parse(await readFile(path, "utf8"));
      await c.audit.deleteMany({ where: { targetId: f.id } });
      await c.activity.deleteMany({ where: { id: f.activityId } });
      await c.user.deleteMany({ where: { id: f.id } });
    }
  } finally {
    await db.onModuleDestroy();
  }
}
void main();

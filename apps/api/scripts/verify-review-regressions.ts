import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../src/database.service";
import { ApplicationService } from "../src/application.service";
import { userId, activityId } from "../src/resource-identities";
import { migrateResourceIds } from "../src/migrate-resource-ids";

async function main() {
  const database = new DatabaseService(),
    service = new ApplicationService(database),
    client = database.client;
  const placeId = randomUUID(),
    teamId = randomUUID(),
    placeName = `review-place-${placeId}`;
  const auditIds = [randomUUID(), randomUUID()];
  try {
    for (const [index, id] of auditIds.entries()) {
      await client.audit.create({
        data: {
          id,
          actorId: userId("admin"),
          action: "ops.place",
          targetId: index === 0 ? "walk" : activityId("walk"),
          detail: { id: "walk", action: "place" },
        },
      });
    }
    await migrateResourceIds(client);
    await migrateResourceIds(client);
    const logs = await client.audit.findMany({
      where: { id: { in: auditIds } },
    });
    assert.equal(logs.length, 2);
    assert(logs.every((log) => log.targetId === "walk"));
    console.log(
      "PASS repeat migration preserves place audit IDs and repairs previously converted IDs",
    );
    await client.team.create({
      data: {
        id: teamId,
        creatorId: userId("zhang"),
        data: {
          id: teamId,
          title: "城市标识回归",
          description: "",
          place: placeName,
          placeLocation: {id:placeId,name:placeName,address:placeName,city:"上海市",latitude:31.23,longitude:121.47,adcode:"310000",coordinateSystem:"gcj02"},
          time: "09:00",
          cycle: { kind: "daily", calendar: "solar", days: [] },
          art: "tea",
          version: 1,
          distance: 0,
        },
      },
    });
    const snapshot = await service.snapshot(
      "",
      {
        locatedCity: "海外",
        approximateCoordinates: { latitude: 31.23, longitude: 121.47 },
      },
      "127.0.0.1",
    );
    assert(snapshot.discoveryIds?.includes(teamId));
    assert.equal(snapshot.teams.find(t => t.id === teamId)?.placeLocation?.city, "上海市");
    assert(!("places" in snapshot));
    console.log(
      "PASS embedded venue retains invitation city without a public catalogue",
    );
    const ops = await service.operations();
    assert.equal(ops.names[userId("admin")], "系统管理员");
    assert(!ops.users.some((u) => u.id === userId("admin")));
    console.log(
      "PASS UUID administrator has audit name without entering resident directory",
    );
  } finally {
    await client.audit.deleteMany({ where: { id: { in: auditIds } } });
    await client.team.deleteMany({ where: { id: teamId } });
    await database.onModuleDestroy();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

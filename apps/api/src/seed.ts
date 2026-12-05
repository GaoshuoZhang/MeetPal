import "reflect-metadata";
import { localDate, type Database } from "@meetpal/domain";
import { DatabaseService } from "./database.service";
import { hashPassword, verifyPassword } from "./auth";
import { createSeed, residents } from "./seed-data";
import { locked, readState, writeState } from "./repository";
import { userId, activityId } from "./resource-identities";
import { migrateResourceIds } from "./migrate-resource-ids";
async function seed() {
  const database = new DatabaseService(),
    client = database.client;
  try {
    await migrateResourceIds(client);
    const username = process.env.ADMIN_USERNAME,
      password = process.env.ADMIN_PASSWORD;
    if (!username || !password || password.length < 8)
      throw new Error(
        "请在根目录 .env 配置 ADMIN_USERNAME 与至少8位的 ADMIN_PASSWORD。",
      );
    const oldAdmin = await client.user.findUnique({ where: { username } });
    if (oldAdmin && oldAdmin.role !== "admin")
      throw new Error("管理员用户名已被居民账号使用，请调整 ADMIN_USERNAME。");
    const currentAdmin = await client.user.findUnique({
      where: { id: userId("admin") },
    });
    if (
      !currentAdmin ||
      currentAdmin.username !== username ||
      !(await verifyPassword(password, currentAdmin.passwordHash))
    ) {
      const user = await client.user.upsert({
        where: { id: userId("admin") },
        create: {
          id: userId("admin"),
          username,
          name: "系统管理员",
          role: "admin",
          passwordHash: await hashPassword(password),
        },
        update: {
          username,
          passwordHash: await hashPassword(password),
          disabled: false,
        },
      });
      await client.session.deleteMany({ where: { userId: user.id } });
    }
    for (const [alias, name] of Object.entries(residents)) {
      const id = userId(alias);
      if (await client.user.findUnique({ where: { id } })) continue;
      await client.user.create({
        data: { id, username: `resident_${alias}`, name },
      });
    }
    const formerDemo = await client.user.findUnique({
      where: { id: userId("zhang") },
    });
    if (formerDemo?.isDemo) {
      await client.$transaction([
        client.user.update({
          where: { id: formerDemo.id },
          data: { isDemo: false, authVersion: { increment: 1 } },
        }),
        client.session.deleteMany({ where: { userId: formerDemo.id } }),
      ]);
    }
    // Only dedicated seed residents can use the explicit demo entrance.
    await client.user.updateMany({
      where: { id: { in: [userId("chen"), userId("lin")] }, phone: null },
      data: { isDemo: true },
    });
    const seedVenues = [
      {
        id: "square",
        name: "榕树邻里广场棋桌",
        city: "海口市",
        latitude: 20.0348,
        longitude: 110.3064,
      },
      {
        id: "river",
        name: "清水河公共垂钓区",
        city: "海口市",
        latitude: 20.0305,
        longitude: 110.3165,
      },
      {
        id: "center",
        name: "邻里中心树荫下",
        city: "海口市",
        latitude: 20.029,
        longitude: 110.309,
      },
      {
        id: "tea",
        name: "老街公共茶亭",
        city: "海口市",
        latitude: 20.042,
        longitude: 110.341,
      },
      {
        id: "walk",
        name: "椰风步道东入口",
        city: "海口市",
        latitude: 20.038,
        longitude: 110.3,
      },
      {
        id: "start",
        name: "邻里中心",
        city: "海口市",
        latitude: 20.03,
        longitude: 110.309,
      },
      {
        id: "coast",
        name: "海湾观景台",
        city: "海口市",
        latitude: 20.047,
        longitude: 110.263,
      },
      {
        id: "park",
        name: "万绿园北门长椅",
        city: "海口市",
        latitude: 20.036,
        longitude: 110.312,
      },
    ];
    await client.mutationLock.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: {},
    });
    await locked(client, async (tx) => {
      const before = await readState(tx, userId("zhang")),
        after: Database = structuredClone(before),
        source = createSeed();
      const now = Date.now(),
        ago = (days: number) => new Date(now - days * 86400000).toISOString();
      for (const item of [...source.teams, ...source.activities]) {
        const snapshot = (name: string) => {
          const v = seedVenues.find(v => v.name === name);
          return v ? {...v, address: v.name, adcode: "000000", coordinateSystem: "wgs84" as const} : undefined;
        };
        item.placeLocation = snapshot(item.place);
        if ("destination" in item && item.destination) item.destinationLocation = snapshot(item.destination);
      }
      for (const team of source.teams) {
        if (after.teams.some((t) => t.id === team.id)) continue;
        team.creatorId = Object.keys(team.members)[0];
        team.members = Object.fromEntries(
          Object.keys(team.members).map((id) => [
            id,
            ago(id === userId("newcomer") ? 1 : 14),
          ]),
        );
        after.teams.push(team);
      }
      for (const [index, activity] of source.activities.entries()) {
        if (after.activities.some((a) => a.id === activity.id)) continue;
        activity.date = localDate(
          new Date(
            now + (index < 2 ? index + 1 : -(index - 1)) * 86400000,
          ).toISOString(),
        );
        after.activities.push(activity);
      }
      if (!after.activities.some((a) => a.id === activityId("today-garden"))) {
        const current = new Date(now - 3600000).toLocaleTimeString("en-GB", {
          timeZone: "Asia/Shanghai",
          hour: "2-digit",
          minute: "2-digit",
        });
        after.activities.push({
          ...structuredClone(source.activities[2]),
          id: activityId("today-garden"),
          title: "今天在公园认认花草",
          date: localDate(new Date(now - 3600000).toISOString()),
          time: current,
          status: "open",
          registrations: {
            [userId("lin")]: {
              meeting: "origin",
              attendance: "pending",
            },
            [userId("chen")]: {
              meeting: "origin",
              attendance: "pending",
            },
          },
        });
      }
      for (const p of source.proposals)
        if (!after.proposals.some((x) => x.id === p.id))
          after.proposals.push(p);
      for (const n of source.notices)
        if (!after.notices.some((x) => x.id === n.id))
          after.notices.push({ ...n, at: after.now });
      await writeState(tx, before, after);
    });
    console.log(
      "数据库种子已就绪：管理员读取 .env；客户端可使用短信登录或两个演示快捷入口。重复执行保留业务数据。",
    );
  } finally {
    await database.onModuleDestroy();
  }
}
void seed().catch((e) => {
  console.error(e instanceof Error ? e.message : "Seed failed");
  process.exitCode = 1;
});

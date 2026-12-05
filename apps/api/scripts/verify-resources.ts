import { registrationFixture } from "./auth-fixtures";
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { DatabaseService } from "../src/database.service";
import { migrateResourceIds } from "../src/migrate-resource-ids";
import { seedIds } from "../src/resource-identities";
import { localDate } from "@meetpal/domain";

async function main() {
  const database = new DatabaseService(),
    db = database.client;
  const ids: string[] = [],
    owned: string[] = [],
    checks: string[] = [];
  const base = "http://127.0.0.1:4310/api/v1";
  const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const check = (name: string, value: unknown) => {
    assert(value, name);
    checks.push(name);
    console.log("PASS", name);
  };
  async function call(
    path: string,
    method = "GET",
    body?: unknown,
    cookie = "",
    key?: string,
  ) {
    const r = await fetch(base + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Meetpal-Request": "1",
        Cookie: cookie,
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: r.status,
      body: (await r.json()) as any,
      cookie: r.headers.getSetCookie().at(-1)?.split(";")[0] || "",
      location: r.headers.get("Location"),
    };
  }
  async function migrationSnapshot() {
    return JSON.stringify(
      await Promise.all([
        db.user.findMany({
          select: { id: true, username: true, passwordHash: true },
          orderBy: { id: "asc" },
        }),
        db.membership.findMany({
          orderBy: [{ teamId: "asc" }, { userId: "asc" }],
        }),
        db.registration.findMany({
          orderBy: [{ activityId: "asc" }, { userId: "asc" }],
        }),
        db.session.findMany({ orderBy: { token: "asc" } }),
        db.team.findMany({ orderBy: { id: "asc" } }),
        db.activity.findMany({ orderBy: { id: "asc" } }),
        db.proposal.findMany({ orderBy: { id: "asc" } }),
        db.notice.findMany({ orderBy: { id: "asc" } }),
      ]),
    );
  }
  try {
    const users = await db.user.findMany(),
      teams = await db.team.findMany(),
      activities = await db.activity.findMany();
    check(
      "all persisted users, teams and activities have canonical UUIDs",
      [...users, ...teams, ...activities].every((x) => uuid.test(x.id)),
    );
    const before = await migrationSnapshot();
    await migrateResourceIds(db);
    check(
      "repeat ID migration preserves IDs, passwords, sessions and business state",
      before === (await migrationSnapshot()),
    );
    const missing = await call(`/teams/${randomUUID()}`),
      invalid = await call("/teams/chess");
    check(
      "missing ID is 404; descriptive slug is rejected",
      missing.status === 404 && invalid.status === 400,
    );
    check(
      "errors share a structured contract",
      invalid.body.error.code === "VALIDATION_ERROR" &&
        missing.body.error.code === "NOT_FOUND",
    );
    const first = await call("/teams?pageSize=2"),
      second = await call("/teams?pageSize=2&page=2");
    check(
      "resource lists paginate without duplicates",
      first.body.data.length === 2 &&
        second.body.data.length === 2 &&
        first.body.pagination.totalItems ===
          teams.filter((t) => !t.hidden).length &&
        !first.body.data.some((t: any) =>
          second.body.data.some((s: any) => s.id === t.id),
        ),
    );
    check(
      "invalid pagination is rejected",
      (await call("/teams?pageSize=101")).status === 400 &&
        (await call("/activities?page=0")).status === 400,
    );
    const publicTeam = await call(`/teams/${seedIds.team.chess}`);
    check(
      "team detail uses UUID and keeps members private",
      publicTeam.body.data.id === seedIds.team.chess &&
        Object.keys(publicTeam.body.data.members).length === 0,
    );
    const publicUser = await call(`/users/${seedIds.user.lin}`);
    check(
      "user resource exposes only immutable ID and display name",
      Object.keys(publicUser.body.data).sort().join() === "id,name",
    );
    check(
      "personal resources require authentication",
      (await call("/users/me")).status === 401 &&
        (await call("/activities?scope=mine")).status === 401,
    );
    const registration = await registrationFixture(db);
    const account = await call("/auth/register", "POST", {
      registrationTicket: registration.ticket,
      name: "接口验证居民",
    });
    assert.equal(account.status, 201);
    ids.push(account.body.id);
    await db.smsChallenge.delete({where:{id:registration.id}});
    const cookie = account.cookie;
    check(
      "registration creates UUID and session points to that user",
      uuid.test(account.body.id) &&
        (await call("/users/me", "GET", undefined, cookie)).body.data.id ===
          account.body.id,
    );
    const body = {
        title: "资源契约测试小队",
        description: "测试后清理",
        place: "邻里中心",
      placeLocation: { id: "test-poi", name: "邻里中心", address: "海口测试地址", city: "海口市", adcode: "460105", latitude:20.03, longitude:110.309, coordinateSystem:"gcj02" as const },
        time: "09:00",
        cycle: { kind: "weekly", calendar: "solar", days: [2, 6] },
      },
      key = randomUUID();
    const race = await Promise.all(
      Array.from({ length: 4 }, () =>
        call("/teams", "POST", body, cookie, key),
      ),
    );
    for (const r of race) if (r.body.data?.id) owned.push(r.body.data.id);
    check(
      "concurrent create retries return exactly one resource",
      race.every(
        (r) => r.status === 201 && r.body.data.id === race[0].body.data.id,
      ) && (await db.team.count({ where: { creatorId: ids[0] } })) === 1,
    );
    const team = race[0].body.data.id;
    check(
      "creation returns canonical resource Location",
      race[0].location === `/api/v1/teams/${team}` && uuid.test(team),
    );
    const changed = await call(
      "/teams",
      "POST",
      { ...body, title: "不能用同一键创建另一小队" },
      cookie,
      key,
    );
    check(
      "same idempotency key with changed payload fails loudly",
      changed.status === 422 &&
        changed.body.error.code === "IDEMPOTENCY_KEY_REUSED",
    );
    check(
      "creation rejects client-owned IDs and missing idempotency keys",
      (
        await call(
          "/teams",
          "POST",
          { ...body, id: randomUUID() },
          cookie,
          randomUUID(),
        )
      ).status === 400 &&
        (await call("/teams", "POST", body, cookie)).status === 400,
    );
    check(
      "team patch enforces seven-day membership",
      (
        await call(
          `/teams/${team}`,
          "PATCH",
          { version: 1, title: "新名称" },
          cookie,
        )
      ).status === 403,
    );
    await db.membership.update({
      where: { teamId_userId: { teamId: team, userId: ids[0] } },
      data: { joinedAt: new Date(Date.now() - 8 * 86400000) },
    });
    const update = await call(
        `/teams/${team}`,
        "PATCH",
        { version: 1, title: "新名称" },
        cookie,
      ),
      detail = await call(`/teams/${team}`, "GET", undefined, cookie);
    check(
      "partial patch changes title without changing ID or other fields",
      update.status === 200 &&
        detail.body.data.id === team &&
        detail.body.data.title === "新名称" &&
        detail.body.data.time === body.time &&
        detail.body.data.place === body.place,
    );
    check(
      "stale version is a 409 conflict",
      (
        await call(
          `/teams/${team}`,
          "PATCH",
          { version: 1, title: "旧版本" },
          cookie,
        )
      ).status === 409,
    );
    const activityBody = {
      title: "活动资源验证",
      description: "测试后清理",
      place: "邻里中心",
      placeLocation: { id: "test-poi", name: "邻里中心", address: "海口测试地址", city: "海口市", adcode: "460105", latitude:20.03, longitude:110.309, coordinateSystem:"gcj02" as const },
      date: localDate(new Date(Date.now() + 2 * 86400000).toISOString()),
      time: "09:00",
      recognition: "入口等候",
      capacity: 3,
      effort: "慢走",
      cost: "免费",
    };
    const created = await call(
      "/activities",
      "POST",
      activityBody,
      cookie,
      randomUUID(),
    );
    assert.equal(created.status, 201);
    owned.push(created.body.data.id);
    const activity = await call(`/activities/${created.body.data.id}`);
    check(
      "activity resource uses UUID and has no end time or forced duration",
      uuid.test(activity.body.data.id) &&
        activity.body.data.durationHours === undefined &&
        !Object.keys(activity.body.data).some((k) => /end(time|at)/i.test(k)),
    );
    check(
      "activity lists and own records return typed pagination",
      Array.isArray((await call("/activities")).body.data) &&
        (
          await call("/activities?scope=mine", "GET", undefined, cookie)
        ).body.data.some((a: any) => a.id === created.body.data.id),
    );
    console.log(`Resource contract: ${checks.length} checks passed`);
  } finally {
    await db.notice.deleteMany({ where: { userId: { in: ids } } });
    await db.feedback.deleteMany({ where: { userId: { in: ids } } });
    await db.audit.deleteMany({ where: { actorId: { in: ids } } });
    for (const id of ids)
      await db.publication.deleteMany({
        where: { key: { startsWith: `${id}:` } },
      });
    await db.activity.deleteMany({ where: { hostId: { in: ids } } });
    await db.team.deleteMany({ where: { creatorId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await database.onModuleDestroy();
  }
}
void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

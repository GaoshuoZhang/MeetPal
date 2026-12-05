import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { localDate, timestamp, type Activity } from "@meetpal/domain";
import { DatabaseService } from "../src/database.service";
import { sessionFixture } from "./auth-fixtures";
import { canReadContact } from "../src/activity-contact";

test("contact exact one-hour boundary excludes strangers, cancelled registrations, hidden/ended/opt-out activities", () => {
  const a = {
    date: "2026-12-06",
    time: "09:00",
    status: "open",
    contactByPhone: true,
    registrations: { member: { meeting: "origin", attendance: "pending" } },
  } as Activity;
  const start = timestamp(a.date, a.time);
  assert(!canReadContact(a, "member", start - 3600001));
  assert(canReadContact(a, "member", start - 3600000));
  assert(canReadContact(a, "member", start));
  assert(!canReadContact(a, "stranger", start));
  for (const status of ["ended", "cancelled", "not-held"] as const)
    assert(!canReadContact({ ...a, status }, "member", start));
  assert(!canReadContact({ ...a, hidden: true }, "member", start));
  assert(!canReadContact({ ...a, contactByPhone: false }, "member", start));
  assert(
    !canReadContact(
      {
        ...a,
        registrations: {
          member: { meeting: "origin", attendance: "unavailable" },
        },
      },
      "member",
      start,
    ),
  );
});
test("HTTP cloud draft ownership, revision conflicts, publication cleanup and phone disclosure", async () => {
  const database = new DatabaseService(),
    c = database.client;
  const ids = [randomUUID(), randomUUID()],
    entities: string[] = [];
  const phone = `196${String(randomBytes(4).readUInt32BE() % 100000000).padStart(8, "0")}`;
  const base = "http://127.0.0.1:4310/api/v1";
  let cookies: string[] = [];
  async function call(
    path: string,
    method = "GET",
    body?: unknown,
    cookie = cookies[0],
    key?: string,
  ) {
    const r = await fetch(base + path, {
      method,
      headers: {
        cookie: cookie || "",
        "Content-Type": "application/json",
        "X-Meetpal-Request": "1",
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: r.status,
      data: (await r.json()) as any,
      cache: r.headers.get("cache-control"),
    };
  }
  try {
    for (const [i, id] of ids.entries())
      await c.user.create({
        data: {
          id,
          username: id,
          name: "地点流程验证",
          ...(i === 0 ? { phone } : {}),
        },
      });
    cookies = await Promise.all(ids.map((id) => sessionFixture(c, id)));
    const draft = {
      id: randomUUID(),
      kind: "activity",
      step: 1,
      title: "未完成草稿",
      description: "",
      place: "",
      date: "",
      time: "",
      cycle: { kind: "daily", calendar: "solar", days: [] },
      recognition: "",
      capacity: "8",
      duration: "",
      effort: "",
      cost: "",
      trip: false,
      destination: "",
      arrival: "",
      destinationRecognition: "",
      allowDestination: false,
    };
    assert.equal(
      (await call("/me/drafts/activity", "GET", undefined, "")).status,
      401,
    );
    const save = await call("/me/drafts/activity", "PUT", {
      data: draft,
      updatedAt: null,
    });
    assert.equal(save.status, 200, JSON.stringify(save.data));
    assert.equal((await call("/me/drafts/activity")).data.data.id, draft.id);
    assert.equal(
      (await call("/me/drafts/activity", "GET", undefined, cookies[1])).data
        .data,
      null,
    );
    assert.equal(
      (
        await call("/me/drafts/activity", "PUT", {
          data: draft,
          updatedAt: null,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await call("/me/drafts/../system", "PUT", {
          data: draft,
          updatedAt: null,
        })
      ).status,
      404,
    );
    const v = {
      id: "fixture-poi",
      name: "测试公园",
      address: "海口市测试地址",
      city: "海口市",
      adcode: "460105",
      latitude: 20.03,
      longitude: 110.2,
      coordinateSystem: "gcj02",
    };
    const body = {
      title: draft.title,
      description: "真实接口测试后清理",
      place: v.name,
      placeLocation: v,
      date: localDate(new Date(Date.now() + 86400000).toISOString()),
      time: "09:00",
      recognition: "",
      contactByPhone: true,
      capacity: 8,
      effort: "轻松慢走",
      cost: "免费",
    };
    const created = await call(
      "/activities",
      "POST",
      body,
      cookies[0],
      draft.id,
    );
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = created.data.data.id;
    entities.push(id);
    assert.equal((await call("/me/drafts/activity")).data.data, null);
    assert.equal(
      (
        await call("/me/drafts/activity", "PUT", {
          data: draft,
          updatedAt: null,
        })
      ).status,
      409,
    );
    assert.equal(
      (await call(`/activities/${id}/contact`, "GET", undefined, "")).status,
      401,
    );
    assert.equal(
      (await call(`/activities/${id}/contact`, "GET", undefined, cookies[1]))
        .data.phone,
      null,
    );
    await call(
      `/activities/${id}/registration`,
      "PUT",
      { meeting: "origin" },
      cookies[1],
    );
    assert.equal(
      (await call(`/activities/${id}/contact`, "GET", undefined, cookies[1]))
        .data.phone,
      null,
    );
    const row = await c.activity.findUniqueOrThrow({ where: { id } }),
      data = row.data as unknown as Activity;
    const near = new Date(Date.now() + 30 * 60000);
    const patch = {
      ...data,
      date: localDate(near.toISOString()),
      time: near.toLocaleTimeString("en-GB", {
        timeZone: "Asia/Shanghai",
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    await c.activity.update({
      where: { id },
      data: { data: JSON.parse(JSON.stringify(patch)) },
    });
    const contact = await call(
      `/activities/${id}/contact`,
      "GET",
      undefined,
      cookies[1],
    );
    assert.equal(contact.data.phone, phone);
    assert.equal(contact.cache, "no-store");
    const publicData = await call(`/activities/${id}`, "GET", undefined, "");
    assert(!JSON.stringify(publicData.data).includes(phone));
    await call(
      `/activities/${id}/registration`,
      "DELETE",
      undefined,
      cookies[1],
    );
    assert.equal(
      (await call(`/activities/${id}/contact`, "GET", undefined, cookies[1]))
        .data.phone,
      null,
    );
    assert.equal(
      (await call("/activities", "POST", body, cookies[1], randomUUID()))
        .status,
      400,
    );
  } finally {
    await c.activity.deleteMany({ where: { id: { in: entities } } });
    await c.publication.deleteMany({ where: { entityId: { in: entities } } });
    await c.notice.deleteMany({ where: { userId: { in: ids } } });
    await c.audit.deleteMany({ where: { actorId: { in: ids } } });
    await c.user.deleteMany({ where: { id: { in: ids } } });
    await database.onModuleDestroy();
  }
});

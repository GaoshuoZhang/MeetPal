import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import type { Response } from "express";
import { DatabaseService } from "../src/database.service";
import { changeResidentPhone, maskPhone } from "../src/resident-accounts";
import { newSession } from "../src/auth";
import { PhoneAuth } from "../src/phone-auth";
import { sessionFixture } from "./auth-fixtures";

test("resident recovery: authorization, privacy, conflicts, records and session invalidation", async () => {
  const db = new DatabaseService(),
    c = db.client;
  const id = randomUUID(),
    otherId = randomUUID(),
    activityId = randomUUID();
  const numbers = Array.from(
    { length: 4 },
    () =>
      `197${String(randomBytes(4).readUInt32BE() % 100000000).padStart(8, "0")}`,
  );
  let adminCookie = "";
  try {
    const admin = await c.user.findFirstOrThrow({ where: { role: "admin" } });
    adminCookie = (await sessionFixture(c, admin.id)).replace(
      "meetpal_session=",
      "meetpal_ops=",
    );
    await c.user.create({
      data: {
        id,
        name: "恢复验证居民",
        phone: numbers[0],
        username: numbers[0],
      },
    });
    await c.user.create({
      data: {
        id: otherId,
        name: "冲突验证居民",
        phone: numbers[1],
        username: numbers[1],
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
    const residentCookie = await sessionFixture(c, id);
    const url = `http://127.0.0.1:4310/api/v1/ops/residents/${id}`;
    const request = (suffix = "", cookie = adminCookie, body?: unknown) =>
      fetch(url + suffix, {
        method: body ? "PATCH" : "GET",
        headers: {
          cookie,
          "Content-Type": "application/json",
          "X-Meetpal-Request": "1",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    assert.equal((await request("", "")).status, 401);
    assert.equal((await request("", residentCookie)).status, 401);
    assert.equal(
      (
        await request("/phone", residentCookie, {
          phone: numbers[2],
          reason: "本人核实",
          expectedAuthVersion: 0,
        })
      ).status,
      401,
    );
    const detail = await (await request()).json();
    assert.equal(detail.user.phoneMasked, maskPhone(numbers[0]));
    assert(!JSON.stringify(detail).includes(numbers[0]));
    assert(detail.activities.some((a: { id: string }) => a.id === activityId));
    assert(detail.teams.some((t: { id: string }) => t.id === team.id));
    const revealed = await request("/phone");
    assert.equal(revealed.headers.get("cache-control"), "no-store");
    assert.equal((await revealed.json()).phone, numbers[0]);
    const state = await (
      await fetch("http://127.0.0.1:4310/api/v1/ops/state", {
        headers: { cookie: adminCookie },
      })
    ).json();
    assert(!JSON.stringify(state.users).includes(numbers[0]));
    assert.equal(
      (
        await request("/phone", adminCookie, {
          phone: numbers[1],
          reason: "本人核实",
          expectedAuthVersion: 0,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await request("/phone", adminCookie, {
          phone: "123",
          reason: "本人核实",
          expectedAuthVersion: 0,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request("/phone", adminCookie, {
          phone: numbers[2],
          reason: "",
          expectedAuthVersion: 0,
        })
      ).status,
      400,
    );
    // Provider verification starts before admin recovery and completes afterwards.
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>((r) => (release = r)),
      checking = new Promise<void>((r) => (entered = r));
    const auth = new PhoneAuth(c, {
      send: async () => {},
      check: async () => {
        entered();
        await gate;
        return true;
      },
    });
    const challenge = await auth.send(numbers[0], "login");
    const inFlight = auth.login(challenge.challengeId, "123456");
    await checking;
    const changed = await request("/phone", adminCookie, {
      phone: numbers[2],
      reason: "居民原号码停用，已核实本人",
      expectedAuthVersion: 0,
    });
    assert.equal(changed.status, 200);
    release();
    await assert.rejects(inFlight);
    const updated = await c.user.findUniqueOrThrow({ where: { id } });
    assert.equal(updated.phone, numbers[2]);
    assert.equal(updated.authVersion, 1);
    assert.equal(await c.session.count({ where: { userId: id } }), 0);
    assert.equal(await c.membership.count({ where: { userId: id } }), 1);
    assert(await c.activity.findUnique({ where: { id: activityId } }));
    await assert.rejects(() =>
      newSession(c, { cookie: () => {} } as unknown as Response, id, false, 0),
    );
    assert.equal(
      (
        await request("/phone", adminCookie, {
          phone: numbers[3],
          reason: "重复请求",
          expectedAuthVersion: 0,
        })
      ).status,
      409,
    );
    const demo = await c.user.findFirstOrThrow({ where: { isDemo: true } });
    await assert.rejects(() =>
      changeResidentPhone(c, admin.id, demo.id, {
        phone: numbers[3],
        reason: "禁止演示账号改绑",
        expectedAuthVersion: demo.authVersion,
      }),
    );
    const audits = await c.audit.findMany({ where: { targetId: id } });
    assert(audits.some((a) => a.action === "ops.phoneView"));
    assert(audits.some((a) => a.action === "ops.phoneChange"));
    assert(!JSON.stringify(audits).includes(numbers[0]));
    assert(!JSON.stringify(audits).includes(numbers[2]));
    const freshAuth = new PhoneAuth(c, {
      send: async () => {},
      check: async () => true,
    });
    const fresh = await freshAuth.send(numbers[2], "login");
    const login = await freshAuth.login(fresh.challengeId, "123456");
    assert.equal(login.status, "authenticated");
    if (login.status === "authenticated") {
      assert.equal(login.userId, id);
      assert.equal(login.authVersion, 1);
    }
    // A migrated username may already be the phone being bound to this user.
    await c.user.update({ where: { id }, data: { phone: null } });
    await changeResidentPhone(c, admin.id, id, {
      phone: numbers[2],
      reason: "核实历史账号手机号",
      expectedAuthVersion: 1,
    });
    assert.equal(
      (await c.user.findUniqueOrThrow({ where: { id } })).phone,
      numbers[2],
    );
  } finally {
    await c.smsChallenge.deleteMany({ where: { phone: { in: numbers } } });
    await c.audit.deleteMany({ where: { targetId: id } });
    await c.activity.deleteMany({ where: { id: activityId } });
    await c.user.deleteMany({ where: { id: { in: [id, otherId] } } });
    if (adminCookie)
      await c.session.deleteMany({
        where: {
          token: createHash("sha256")
            .update(adminCookie.split("=")[1])
            .digest("hex"),
        },
      });
    await db.onModuleDestroy();
  }
});

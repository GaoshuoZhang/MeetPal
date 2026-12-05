import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { DatabaseService } from "../src/database.service";
import { PhoneAuth } from "../src/phone-auth";
import { smsPassed, type SmsProvider } from "../src/sms-provider";
import {
  settings,
  adminSettings,
  saveSettings,
  smsSettings,
  amapKey,
} from "../src/settings";
test("SMS account lifecycle, replay protection, binding and settings encryption", async () => {
  const db = new DatabaseService(),
    client = db.client;
  const phones: string[] = [],
    users: string[] = [];
  const phone = () => {
    const p = `198${String(randomBytes(4).readUInt32BE() % 100000000).padStart(8, "0")}`;
    phones.push(p);
    return p;
  };
  const old = await client.systemSetting.findUnique({
    where: { key: "system" },
  });
  const auditId = randomUUID();
  let sendCount = 0,
    checkCount = 0,
    passed = true;
  const provider: SmsProvider = {
    send: async () => {
      sendCount++;
    },
    check: async () => {
      checkCount++;
      return passed;
    },
  };
  const auth = new PhoneAuth(client, provider);
  try {
    const {
      credentialsConfigured: configured,
      amapConfigured: _mapConfigured,
      ...initial
    } = await adminSettings(client);
    await saveSettings(
      client,
      { ...initial, registrationEnabled: true },
      auditId,
    );
    assert.equal(
      smsPassed({
        code: "OK",
        success: true,
        model: { verifyResult: "UNKNOWN" },
      }),
      false,
    );
    assert.equal(
      smsPassed({ code: "OK", success: true, model: { verifyResult: "PASS" } }),
      true,
    );
    const number = phone(),
      c = await auth.send(number, "login");
    await assert.rejects(() => auth.send(number, "login"));
    passed = false;
    await assert.rejects(() => auth.login(c.challengeId, "000000"));
    passed = true;
    const verified = await auth.login(c.challengeId, "123456");
    assert.equal(verified.status, "nickname_required");
    if (verified.status !== "nickname_required")
      throw Error("expected nickname");
    const created = await auth.register(
      verified.registrationTicket,
      "短信测试居民",
    );
    users.push(created.userId);
    assert.match(created.userId, /^[a-f0-9-]{36}$/);
    const u = await client.user.findUniqueOrThrow({
      where: { id: created.userId },
    });
    assert.equal(u.phone, number);
    assert.equal(u.username, number);
    assert.equal(u.passwordHash, null);
    await assert.rejects(() =>
      auth.register(verified.registrationTicket, "重放"),
    );
    await assert.rejects(() => auth.login(c.challengeId, "123456"));
    await client.smsChallenge.updateMany({
      where: { phone: number },
      data: { createdAt: new Date(Date.now() - 61_000) },
    });
    const existing = await auth.send(number, "login");
    const login = await auth.login(existing.challengeId, "123456");
    assert.equal(login.status, "authenticated");
    const dest = phone(),
      binding = await auth.send(dest, "bind", u.id);
    await assert.rejects(() => auth.login(binding.challengeId, "123456"));
    await assert.rejects(() =>
      auth.bind(randomUUID(), binding.challengeId, "123456"),
    );
    await client.session.create({
      data: {
        token: randomBytes(32).toString("hex"),
        userId: u.id,
        expiresAt: new Date(Date.now() + 10000),
      },
    });
    await auth.bind(u.id, binding.challengeId, "123456");
    assert.equal(
      (await client.user.findUniqueOrThrow({ where: { id: u.id } })).phone,
      dest,
    );
    assert.equal(await client.session.count({ where: { userId: u.id } }), 0);
    assert.equal(
      await client.user.findUnique({ where: { phone: number } }),
      null,
    );
    const conflict = phone();
    const other = await client.user.create({
      data: {
        id: randomUUID(),
        username: conflict,
        phone: conflict,
        name: "另一居民",
      },
    });
    users.push(other.id);
    await assert.rejects(() => auth.send(conflict, "bind", u.id));
    const legacyPhone = phone();
    const legacy = await client.user.create({
      data: { id: randomUUID(), username: legacyPhone, name: "历史居民" },
    });
    users.push(legacy.id);
    const legacyChallenge = await auth.send(legacyPhone, "login");
    const legacyVerified = await auth.login(
      legacyChallenge.challengeId,
      "123456",
    );
    if (legacyVerified.status !== "nickname_required")
      throw Error("expected nickname");
    await assert.rejects(
      () => auth.register(legacyVerified.registrationTicket, "重复账号"),
      /历史账号/,
    );
    await client.smsChallenge.updateMany({
      where: { phone: legacyPhone },
      data: { createdAt: new Date(Date.now() - 61_000) },
    });
    const legacyBinding = await auth.send(legacyPhone, "bind", legacy.id);
    await auth.bind(legacy.id, legacyBinding.challengeId, "123456");
    assert.equal(
      (await client.user.findUniqueOrThrow({ where: { id: legacy.id } })).phone,
      legacyPhone,
    );
    const expired = await auth.send(phone(), "login");
    await client.smsChallenge.update({
      where: { id: expired.challengeId },
      data: { expiresAt: new Date(0) },
    });
    await assert.rejects(() => auth.login(expired.challengeId, "123456"));
    const limited = await auth.send(phone(), "login");
    passed = false;
    for (let i = 0; i < 5; i++)
      await assert.rejects(() => auth.login(limited.challengeId, "000000"));
    passed = true;
    const checks = checkCount;
    await assert.rejects(() => auth.login(limited.challengeId, "123456"));
    assert.equal(checkCount, checks);
    const race = await auth.send(phone(), "login");
    const results = await Promise.allSettled([
      auth.login(race.challengeId, "123456"),
      auth.login(race.challengeId, "123456"),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    const raceSend = phone();
    const sends = await Promise.allSettled([
      auth.send(raceSend, "login"),
      auth.send(raceSend, "login"),
    ]);
    assert.equal(sends.filter((r) => r.status === "fulfilled").length, 1);
    await client.user.update({ where: { id: u.id }, data: { isDemo: true } });
    await assert.rejects(() => auth.send(phone(), "bind", u.id));
    const {
      credentialsConfigured,
      amapConfigured: _map,
      ...safe
    } = await adminSettings(client);
    await saveSettings(
      client,
      {
        ...safe,
        accessKeyId: "test-key-id",
        accessKeySecret: "test-key-secret",
        smsEnabled: true,
      },
      auditId,
    );
    const stored = await settings(client);
    assert(!JSON.stringify(stored).includes("test-key-secret"));
    assert.equal(
      (await smsSettings(client)).accessKeySecret,
      "test-key-secret",
    );
    const view = await adminSettings(client);
    assert.equal(view.credentialsConfigured, true);
    assert(!JSON.stringify(view).includes("test-key"));
    assert(!("credentials" in view));
    await saveSettings(
      client,
      { ...safe, smsEnabled: true, accessKeyId: "", accessKeySecret: "" },
      auditId,
    );
    assert.equal((await settings(client)).credentials, stored.credentials);
    await Promise.all([
      saveSettings(
        client,
        {
          ...safe,
          accessKeyId: "concurrent-id",
          accessKeySecret: "concurrent-secret",
        },
        auditId,
      ),
      saveSettings(client, { ...safe, amapKey: "concurrent-map" }, auditId),
    ]);
    // Blank credential fields preserve the latest committed value, even when
    // independent administrators update the SMS and map credentials together.
    const retained = await settings(client);
    await saveSettings(client, { ...safe, smsEnabled: true }, auditId);
    assert.equal(
      (await smsSettings(client)).accessKeySecret,
      "concurrent-secret",
    );
    assert.equal(await amapKey(client), "concurrent-map");
    assert.equal((await settings(client)).credentials, retained.credentials);
    const audit = await client.audit.findMany({ where: { actorId: auditId } });
    assert(!JSON.stringify(audit).includes("test-key"));
    assert(sendCount > 0);
    console.log(
      "PASS new/existing residents, stable UID, phone rebind, expired/invalid/replayed codes, concurrency, demo guard, encrypted settings",
    );
  } finally {
    await client.smsChallenge.deleteMany({ where: { phone: { in: phones } } });
    await client.user.deleteMany({ where: { id: { in: users } } });
    await client.audit.deleteMany({ where: { actorId: auditId } });
    if (old)
      await client.systemSetting.upsert({
        where: { key: "system" },
        create: { key: "system", value: old.value! },
        update: { value: old.value! },
      });
    else await client.systemSetting.deleteMany({ where: { key: "system" } });
    await db.onModuleDestroy();
  }
});

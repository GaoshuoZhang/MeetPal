import { sessionFixture } from "./auth-fixtures";
import { teamId, activityId } from "../src/resource-identities";
import "reflect-metadata";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { DatabaseService } from "../src/database.service";
import { hashPassword } from "../src/auth";
import { distance, publicIp, locate } from "../src/location";
import {
  localDate,
  type Draft,
  type Database,
  type Team,
} from "@meetpal/domain";
async function main() {
  const db = new DatabaseService(),
    client = db.client,
    base = "http://127.0.0.1:4310/api/v1";
  const prefix = `api_${Date.now()}`,
    password = randomBytes(12).toString("hex"),
    users = Array.from({ length: 15 }, (_, i) => `${prefix}_${i}`);
  const entities: string[] = [],
    cookies: string[] = [],
    checks: string[] = [];
  const ok = (name: string, condition: unknown) => {
    assert(condition, name);
    checks.push(name);
    console.log("PASS", name);
  };
  async function call(path: string, body?: unknown, cookie = "") {
    const res = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Meetpal-Request": "1",
        Cookie: cookie,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return {
      status: res.status,
      data: (await res.json()) as any,
      cookie: res.headers.getSetCookie().at(-1)?.split(";")[0] || "",
    };
  }
  async function command(
    cookie: string,
    action: string,
    args: unknown[],
    status = 201,
  ) {
    const r = await call("/commands", { action, args }, cookie);
    assert.equal(r.status, status, `${action}: ${JSON.stringify(r.data)}`);
    return r.data.result;
  }
  const snapshot = async (cookie = "", location: unknown = {}) =>
    (await call("/snapshot", location, cookie)).data as Database;
  function draft(kind: "team" | "activity"): Draft {
    return {
      id: crypto.randomUUID(),
      kind,
      step: 0,
      title: `测试${prefix}`,
      description: "集成验证专用，验证后清理",
      place: "邻里中心",
      placeLocation: { id: "test-poi", name: "邻里中心", address: "海口测试地址", city: "海口市", adcode: "460105", latitude:20.03, longitude:110.309, coordinateSystem:"gcj02" as const },
      time: "09:00",
      date: localDate(new Date(Date.now() + 2 * 86400000).toISOString()),
      cycle: { kind: "weekly", calendar: "solar", days: [2, 6] },
      recognition: "测试用",
      capacity: "1",
      duration: "1.5",
      effort: "慢走",
      cost: "免费",
      trip: false,
      destination: "",
      arrival: "10:00",
      destinationRecognition: "",
      allowDestination: false,
    };
  }
  async function team(cookie: string, id: string) {
    return (await snapshot(cookie)).teams.find((t) => t.id === id)!;
  }
  try {
    for (const id of users)
      await client.user.create({
        data: {
          id,
          username: id,
          name: "验证居民",
          passwordHash: await hashPassword(password),
        },
      });
    for (const id of users.slice(0, 6)) {
      cookies.push(await sessionFixture(client, id));
    }
    const admin = await call("/ops/auth/login", {
      username: process.env.ADMIN_USERNAME,
      password: process.env.ADMIN_PASSWORD,
    });
    assert.equal(admin.status, 201);
    const adminCookie = admin.cookie;
    ok(
      "unauthenticated commands reject",
      (
        await call("/commands", {
          action: "joinTeam",
          args: [teamId("chess"), true],
        })
      ).status === 401,
    );
    ok(
      "resident cannot access operations",
      (await call("/ops/state", undefined, cookies[0])).status === 401,
    );
    const badOrigin = await fetch(base + "/commands", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Meetpal-Request": "1",
        Origin: "https://untrusted.invalid",
        Cookie: cookies[0],
      },
      body: "{}",
    });
    ok("cross-origin writes reject", badOrigin.status === 403);
    const pub = await snapshot();
    ok(
      "public responses hide rosters and membership identities",
      pub.activities.every((a) => Object.keys(a.registrations).length === 0) &&
        pub.teams.every((t) => Object.keys(t.members).length === 0) &&
        !pub.proposals.length &&
        !pub.notices.length,
    );
    ok(
      "public responses contain no credentials",
      !JSON.stringify(pub).includes("passwordHash"),
    );
    const created = draft("activity");
    const aid = await command(cookies[0], "publish", [created]);
    entities.push(aid);
    ok(
      "publish idempotency survives independent requests",
      aid === (await command(cookies[0], "publish", [created])),
    );
    const race = await Promise.all([
      call(
        "/commands",
        { action: "register", args: [aid, "origin"] },
        cookies[1],
      ),
      call(
        "/commands",
        { action: "register", args: [aid, "origin"] },
        cookies[2],
      ),
    ]);
    ok(
      "concurrent final-seat requests admit exactly one",
      race.filter((r) => r.status === 201).length === 1 &&
        race.filter((r) => r.status === 409).length === 1,
    );
    const winning = race[0].status === 201 ? 1 : 2;
    const winner = cookies[winning];
    ok(
      "only host can mark arrival",
      (
        await call(
          "/commands",
          { action: "markAttendance", args: [aid, users[winning], true] },
          cookies[3],
        )
      ).status === 403,
    );
    ok(
      "arrival unavailable before start",
      (
        await call(
          "/commands",
          { action: "markAttendance", args: [aid, users[winning], true] },
          cookies[0],
        )
      ).status === 409,
    );
    const privateView = await snapshot(cookies[3]);
    ok(
      "other residents cannot read attendee identity",
      Object.keys(
        privateView.activities.find((a) => a.id === aid)!.registrations,
      ).length === 0,
    );
    const row = await client.activity.findUniqueOrThrow({ where: { id: aid } });
    const started = new Date(Date.now() - 3600000);
    const state = {
      ...(row.data as any),
      date: localDate(started.toISOString()),
      time: started.toLocaleTimeString("en-GB", {
        timeZone: "Asia/Shanghai",
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    await client.activity.update({ where: { id: aid }, data: { data: state } });
    await command(cookies[0], "markAttendance", [aid, users[winning], true]);
    await command(cookies[0], "finishActivity", [aid, true, true]);
    const ended = (await snapshot(winner)).activities.find(
      (a) => a.id === aid,
    )!;
    ok(
      "host closure persists participant snapshot and arrival",
      ended.status === "ended" &&
        ended.registrations[users[winning]].attendance === "present" &&
        !("endTime" in ended),
    );
    const tid = await command(cookies[0], "publish", [draft("team")]);
    entities.push(tid);
    ok(
      "creator automatically joins public team",
      !!(await team(cookies[0], tid)).members[users[0]],
    );
    const plan = (t: Team) => ({
      title: t.title,
      place: t.place,
      placeLocation: t.placeLocation,
      time: t.time,
      description: t.description,
      cycle: t.cycle,
    });
    let t = await team(cookies[0], tid);
    await command(cookies[0], "editTeam", [
      tid,
      { ...plan(t), time: "08:00" },
      t.version,
    ]);
    ok(
      "small team change applies without voting",
      (await team(cookies[0], tid)).time === "08:00",
    );
    for (const id of users.slice(1, 4))
      await client.membership.create({
        data: {
          teamId: tid,
          userId: id,
          joinedAt: new Date(Date.now() - 8 * 86400000),
        },
      });
    t = await team(cookies[0], tid);
    ok(
      "new member in a four-person team cannot edit before seven days",
      (await call("/commands", {
        action: "editTeam",
        args: [tid, { ...plan(t), title: "尚未满七天" }, t.version],
      }, cookies[0])).status === 403,
    );
    await client.membership.update({
      where: { teamId_userId: { teamId: tid, userId: users[0] } },
      data: { joinedAt: new Date(Date.now() - 8 * 86400000) },
    });
    t = await team(cookies[0], tid);
    await command(cookies[0], "editTeam", [
      tid,
      { ...plan(t), title: "四人提议" },
      t.version,
    ]);
    let proposal = (await snapshot(cookies[1])).proposals.find(
      (p) => p.teamId === tid && p.status === "pending",
    )!;
    ok("four members require exactly one other vote", proposal.threshold === 1);
    const blockedEdits = await Promise.all(cookies.slice(0, 2).map((cookie) =>
      call("/commands", { action: "editTeam", args: [tid, { ...plan(t), time: "10:00" }, t.version] }, cookie),
    ));
    ok("pending proposal blocks author and other member edits", blockedEdits.every((r) => r.status === 409));
    ok(
      "author cannot approve own proposal",
      (
        await call(
          "/commands",
          { action: "vote", args: [proposal.id, "yes"] },
          cookies[0],
        )
      ).status === 403,
    );
    await command(cookies[1], "vote", [proposal.id, "unsure"]);
    ok(
      "unsure does not complete proposal",
      (await snapshot(cookies[1])).proposals.find((p) => p.id === proposal.id)!
        .status === "pending",
    );
    await command(cookies[1], "vote", [proposal.id, "yes"]);
    ok(
      "reaching threshold applies proposal",
      (await team(cookies[0], tid)).title === "四人提议",
    );
    for (const id of users.slice(4))
      await client.membership.create({
        data: {
          teamId: tid,
          userId: id,
          joinedAt: new Date(Date.now() - 8 * 86400000),
        },
      });
    t = await team(cookies[0], tid);
    await command(cookies[0], "editTeam", [
      tid,
      {
        ...plan(t),
        cycle: { kind: "monthly", calendar: "lunar", days: [8, 22] },
      },
      t.version,
    ]);
    proposal = (await snapshot(cookies[1])).proposals.find(
      (p) => p.teamId === tid && p.status === "pending",
    )!;
    ok("fifteen members require five votes", proposal.threshold === 5);
    await Promise.all(
      cookies.slice(1, 6).map((c) => command(c, "vote", [proposal.id, "no"])),
    );
    ok(
      "concurrent no votes reject without changing plan",
      (await snapshot(cookies[1])).proposals.find((p) => p.id === proposal.id)!
        .status === "rejected" &&
        (await team(cookies[0], tid)).cycle.kind === "weekly",
    );
    ok(
      "settled vote cannot be changed",
      (
        await call(
          "/commands",
          { action: "vote", args: [proposal.id, "yes"] },
          cookies[1],
        )
      ).status === 409,
    );
    await command(winner, "feedback", [aid, "核对到场记录"]);
    const ticket = await client.feedback.findFirstOrThrow({
      where: { activityId: aid },
    });
    entities.push(ticket.id);
    const reply = await call(
      "/ops/actions",
      {
        action: "resolveFeedback",
        id: ticket.id,
        response: "已核对，到场记录正确。",
      },
      adminCookie,
    );
    ok(
      "operator reply reaches participant inbox",
      reply.status === 201 &&
        (await snapshot(winner)).notices.some(
          (n) => n.body === "已核对，到场记录正确。",
        ),
    );
    await call(
      "/ops/actions",
      {
        action: "visibility",
        kind: "team",
        id: tid,
        hidden: true,
        reason: "验证隐藏",
      },
      adminCookie,
    );
    ok(
      "hidden content disappears publicly but stays for members",
      !(await snapshot()).teams.some((t) => t.id === tid) &&
        (await snapshot(cookies[0])).teams.some((t) => t.id === tid),
    );
    ok(
      "hidden team cannot be edited",
      (
        await call(
          "/commands",
          {
            action: "editTeam",
            args: [tid, { ...plan(t), time: "07:00" }, t.version],
          },
          cookies[0],
        )
      ).status === 403,
    );
    let trip = (await snapshot("", {city:"海口市"})).activities.find(a =>
      a.allowDestination && a.placeLocation && a.destinationLocation &&
      distance(a.placeLocation,a.destinationLocation)>1000,
    );
    if (!trip) {
      // Historical sample trips can expire; create a scoped fixture instead of
      // requiring developers to reset their existing database.
      const fixture = draft("activity");
      fixture.trip = true;
      fixture.destination = "测试目的地";
      fixture.destinationLocation = { id: "test-destination", name: "测试目的地", address: "海口测试目的地", city: "海口市", adcode: "460105", latitude: 20.05, longitude: 110.34, coordinateSystem: "gcj02" };
      fixture.destinationRecognition = "入口集合";
      fixture.allowDestination = true;
      const id = await command(cookies[0], "publish", [fixture]);
      entities.push(id);
      trip = (await snapshot("", {city:"海口市"})).activities.find(a => a.id === id);
    }
    assert(trip?.placeLocation && trip.destinationLocation, "Trip fixture with distinct endpoints");
    const origin = await snapshot("", {
        coordinates: { latitude: trip.placeLocation.latitude, longitude: trip.placeLocation.longitude },
      }),
      destination = await snapshot("", {
        coordinates: { latitude: trip.destinationLocation.latitude, longitude: trip.destinationLocation.longitude },
      });
    ok(
      "trip labels follow nearest real endpoint",
      origin.activities.find((a) => a.id === trip.id)?.nearby ===
        "origin" &&
        destination.activities.find((a) => a.id === trip.id)
          ?.nearby === "destination",
    );
    const ids = origin.discoveryIds!,
      get = (id: string) =>
        [...origin.teams, ...origin.activities].find((x) => x.id === id)!
          .distance;
    ok(
      "precise discovery sorts actual distance",
      ids.every((id, i) => i === 0 || get(ids[i - 1]) <= get(id)),
    );
    const city = await snapshot("", { city: "海口市" });
    ok(
      "city discovery hides distance",
      city.location === "ip" &&
        city.geo?.mode === "manual" &&
        !!city.discoveryIds?.length,
    );
    ok(
      "loopback IP never fabricates a city",
      (await snapshot()).geo?.mode === "none",
    );
    ok(
      "geodesic helper and private IP guard",
      distance({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 0 }) ===
        0 &&
        !publicIp("127.0.0.1") &&
        !publicIp("10.0.0.1"),
    );
    await call(
      "/ops/actions",
      {
        action: "userStatus",
        id: users[0],
        disabled: true,
        reason: "验证会话撤销",
      },
      adminCookie,
    );
    ok(
      "suspension revokes existing sessions",
      (
        await call(
          "/commands",
          { action: "joinTeam", args: [teamId("chess"), true] },
          cookies[0],
        )
      ).status === 401,
    );
    await call("/ops/auth/logout", {}, adminCookie);
    const ipView = await snapshot();
    await locate(ipView, {locatedCity:"海口市"});
    ok(
      "IP provider city fallback has no precise distance",
      ipView.geo?.mode === "ip" &&
        ipView.geo.city === "海口市" &&
        ipView.location === "ip" &&
        !!ipView.discoveryIds?.length,
    );
    console.log(`API integration: ${checks.length} checks passed`);
  } finally {
    // Only this run's explicitly tracked objects are removed.
    await client.$transaction(async (tx) => {
      await tx.notice.deleteMany({ where: { userId: { in: users } } });
      await tx.feedback.deleteMany({ where: { userId: { in: users } } });
      await tx.publication.deleteMany({
        where: { entityId: { in: entities } },
      });
      await tx.audit.deleteMany({
        where: {
          OR: [
            { actorId: { in: users } },
            { targetId: { in: [...entities, ...users] } },
          ],
        },
      });
      await tx.team.deleteMany({ where: { id: { in: entities } } });
      await tx.activity.deleteMany({ where: { id: { in: entities } } });
      await tx.user.deleteMany({ where: { id: { in: users } } });
    });
    await db.onModuleDestroy();
  }
}
void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

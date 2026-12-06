import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultRecordTab } from "./record-tabs.ts";
import { createSeed, residents } from "../../tests/fixture.ts";

test("record default tab compares absolute activity distance and favors hosted ties", () => {
  const db = createSeed(), identity = "viewer";
  const joined = { ...db.activities[0], hostId: "other", date: "2026-12-05", time: "11:30", registrations: { [identity]: { meeting: "origin" as const, attendance: "pending" as const } } };
  const hosted = { ...joined, hostId: identity, time: "13:00" };
  const now = "2026-12-05T12:00:00+08:00";
  assert.equal(defaultRecordTab([joined, hosted], identity, now), "joined");
  hosted.time = "12:10";
  assert.equal(defaultRecordTab([joined, hosted], identity, now), "hosted");
  hosted.time = "12:30";
  assert.equal(defaultRecordTab([joined, hosted], identity, now), "hosted");
  hosted.time = joined.time;
  assert.equal(defaultRecordTab([joined, hosted], identity, now), "hosted");
  assert.equal(defaultRecordTab([joined], identity, now), "joined");
  assert.equal(defaultRecordTab([hosted], identity, now), "hosted");
  assert.equal(defaultRecordTab([], identity, now), "hosted");
});

test("repeating an unchanged pending team edit creates only one proposal", () => {
  const db = createSeed(),
    team = db.teams.find((t) => t.id === "fishing")!;
  const plan = { ...teamPlan(team), title: "周末钓鱼小队" };
  db.proposals = [];
  editTeam(db, team.id, plan, team.version);
  editTeam(db, team.id, plan, team.version);
  assert.equal(
    db.proposals.filter(
      (p) =>
        p.teamId === team.id &&
        p.author === db.identity &&
        p.after.title === plan.title,
    ).length,
    1,
  );
});
import { nextDates, localDate, timestamp } from "./calendar.ts";
import {
  activityState,
  cancelRegistration,
  cannotAttend,
  editTeam,
  eligible,
  canEditTeam,
  finishActivity,
  joinTeam,
  markAttendance,
  parseDuration,
  publish,
  records,
  register,
  reschedule,
  teamPlan,
  vote,
  voteReason,
} from "@meetpal/domain";
import type { Draft } from "./types.ts";

test("unlimited activity accepts registrations beyond the former capacity", () => {
  const db = createSeed(), activity = db.activities[0];
  activity.capacity = 0;
  activity.date = "2099-01-01";
  activity.registrations = {};
  for (const user of Object.keys(residents).filter(id => id !== activity.hostId)) {
    db.identity = user;
    register(db, activity.id, "origin");
    assert(activity.registrations[user]);
  }
});

test("registration changes notify only the host once per actual transition", () => {
  const db = createSeed(), activity = db.activities[0];
  activity.date = "2099-01-01";
  activity.registrations = {};
  activity.destination = "公园南门";
  activity.allowDestination = true;
  db.identity = Object.keys(residents).find(id => id !== activity.hostId)!;
  db.names = { [db.identity]: "王阿姨" };
  db.notices = [];
  register(db, activity.id, "origin");
  assert.equal(db.notices.length, 1);
  assert.equal(db.notices[0].userId, activity.hostId);
  assert.equal(db.notices[0].href, `/manage/activities/${activity.id}`);
  assert(db.notices[0].body.includes("王阿姨"));
  assert(db.notices[0].body.includes(activity.title));
  assert.equal(db.notices[0].readAt, undefined);
  register(db, activity.id, "origin");
  register(db, activity.id, "destination");
  assert.equal(db.notices.length, 1, "retry and meeting changes are not new registrations");
  cancelRegistration(db, activity.id);
  assert.equal(db.notices.length, 2);
  assert.equal(db.notices[0].userId, activity.hostId);
  assert(db.notices[0].body.includes("取消"));
  cancelRegistration(db, activity.id);
  assert.equal(db.notices.length, 2, "duplicate cancellation does not notify again");
  register(db, activity.id, "origin");
  assert.equal(db.notices.length, 3, "joining again is a new transition");
});

test("failed registrations and cancellations do not send notifications", () => {
  const db = createSeed(), activity = db.activities[0];
  activity.date = "2099-01-01";
  db.identity = activity.hostId;
  db.notices = [];
  assert.throws(() => register(db, activity.id, "origin"));
  db.identity = "new-participant";
  activity.capacity = 1;
  activity.registrations = { existing: { meeting: "origin", attendance: "pending" } };
  assert.throws(() => register(db, activity.id, "origin"));
  activity.status = "cancelled";
  assert.throws(() => cancelRegistration(db, activity.id));
  assert.equal(db.notices.length, 0);
});

test("unchanged venue JSON key order does not propose a location edit", () => {
  const db = createSeed(),
    team = db.teams.find((t) => t.id === "fishing")!;
  team.placeLocation = {
    id: "poi",
    name: team.place,
    address: "地址",
    city: "海口市",
    adcode: "460105",
    latitude: 20,
    longitude: 110,
    coordinateSystem: "gcj02",
  };
  const plan = teamPlan(team);
  db.proposals = [];
  plan.placeLocation = Object.fromEntries(
    Object.entries(plan.placeLocation!).reverse(),
  ) as typeof team.placeLocation;
  assert.throws(
    () => editTeam(db, team.id, plan, team.version),
    /资料没有变化/,
  );
  plan.title = "只改队名";
  editTeam(db, team.id, plan, team.version);
  const proposal = db.proposals.find((p) => p.after.title === plan.title)!;
  assert.deepEqual(Object.keys(proposal.after), ["title"]);
});

test("calendar uses Shanghai dates and skips nonexistent Gregorian dates", () => {
  assert.equal(localDate("2026-12-04T17:00:00Z"), "2026-12-05");
  assert.deepEqual(
    nextDates(
      { kind: "monthly", calendar: "solar", days: [31] },
      "09:00",
      "2026-01-30T00:00:00+08:00",
      3,
    ),
    ["2026-01-31", "2026-03-31", "2026-05-31"],
  );
  assert.deepEqual(
    nextDates(
      { kind: "weekly", calendar: "solar", days: [2, 6, 6] },
      "08:30",
      "2026-12-05T08:31:00+08:00",
      2,
    ),
    ["2026-12-08", "2026-12-12"],
  );
});
test("lunar dates include leap months and only real day 30s", () => {
  assert.deepEqual(
    nextDates(
      { kind: "monthly", calendar: "lunar", days: [1] },
      "09:00",
      "2023-02-19T00:00:00+08:00",
      3,
    ),
    ["2023-02-20", "2023-03-22", "2023-04-20"],
  );
  const days = nextDates(
    { kind: "monthly", calendar: "lunar", days: [30] },
    "09:00",
    "2023-03-22T00:00:00+08:00",
    2,
  );
  assert.deepEqual(days, ["2023-06-17", "2023-07-17"]);
});
test("seven day boundary is exact and leaving/rejoining resets it", () => {
  const s = createSeed(),
    t = s.teams[1];
  t.members.zhang = "2026-11-28T07:00:00+08:00";
  assert.equal(eligible(t, "zhang", "2026-12-05T06:59:00+08:00"), false);
  assert.equal(eligible(t, "zhang", s.now), true);
  joinTeam(s, t.id, false);
  joinTeam(s, t.id, true);
  assert.equal(eligible(t, "zhang", s.now), false);
});
test("three member edits apply immediately; stale versions reject", () => {
  const s = createSeed(),
    t = s.teams.find((t) => t.id === "morning")!;
  assert.equal(
    editTeam(s, t.id, { ...teamPlan(t), time: "08:00" }, 1),
    "updated",
  );
  assert.equal(t.time, "08:00");
  assert.throws(
    () => editTeam(s, t.id, { ...teamPlan(t), time: "08:30" }, 1),
    /刚刚更新/,
  );
});
test("four member threshold is one; candidate eligibility is evaluated at vote time", () => {
  const s = createSeed(),
    t = s.teams.find((t) => t.id === "lunar")!;
  editTeam(s, t.id, { ...teamPlan(t), time: "10:00" }, t.version);
  const p = s.proposals[0];
  assert.equal(p.threshold, 1);
  assert.equal(t.time, "09:00");
  s.identity = "newcomer";
  assert.match(voteReason(s, p), /7天/);
  s.now = "2026-12-11T07:00:00+08:00";
  vote(s, p.id, "yes");
  assert.equal(t.time, "10:00");
  assert.equal(p.status, "approved");
});
test("pending proposal blocks larger teams; small teams update directly", () => {
  const s = createSeed(), t = s.teams.find((t) => t.id === "fishing")!;
  for (const identity of ["zhang", "li"]) {
    s.identity = identity;
    assert.throws(() => editTeam(s, t.id, { ...teamPlan(t), time: "09:00" }, t.version), /待当前提议完成/);
  }
  t.members = Object.fromEntries(Object.entries(t.members).filter(([id]) => ["zhang", "lin", "li"].includes(id)));
  assert.equal(editTeam(s, t.id, { ...teamPlan(t), time: "09:00" }, t.version), "updated");
  assert.equal(s.proposals[0].status, "stale");
});

test("15 member votes freeze at five and invalidate legacy conflicting proposals", () => {
  const s = createSeed(),
    p = s.proposals[0],
    t = s.teams[1];
  const conflicting = { ...structuredClone(p), id: "legacy-proposal", after: { time: "09:00" } };
  s.proposals.push(conflicting);
  vote(s, p.id, "unsure");
  assert.equal(p.status, "pending");
  vote(s, p.id, "yes");
  assert.equal(p.status, "approved");
  assert.equal(t.time, "08:00");
  assert.equal(conflicting.status, "stale");
  assert.throws(() => vote(s, p.id, "no"), /已有结果/);
});
test("author and new members cannot vote, fixed threshold survives membership changes", () => {
  const s = createSeed(),
    p = s.proposals[0];
  s.identity = "li";
  assert.match(voteReason(s, p), /您的提议/);
  s.identity = "newcomer";
  joinTeam(s, p.teamId, true);
  assert.match(voteReason(s, p), /提议发起后/);
  assert.equal(p.threshold, 5);
});
test("last seat and duplicate registration cannot overbook", () => {
  const s = createSeed(),
    a = s.activities[0];
  a.capacity = 6;
  register(s, a.id, "origin");
  register(s, a.id, "origin");
  assert.equal(Object.keys(a.registrations).length, 6);
  s.identity = "newcomer";
  assert.throws(() => register(s, a.id, "origin"), /名额/);
  s.identity = "zhang";
  cancelRegistration(s, a.id);
  assert.equal(Object.keys(a.registrations).length, 5);
});
test("meeting changes share capacity and are reflected in the personal registration", () => {
  const s = createSeed(),
    a = s.activities[1];
  a.capacity = 7;
  register(s, a.id, "origin");
  register(s, a.id, "destination");
  assert.equal(Object.keys(a.registrations).length, 7);
  assert.equal(a.registrations.zhang.meeting, "destination");
});
test("guest and non-host actions are guarded in the shared domain layer", () => {
  const s = createSeed();
  s.identity = "";
  assert.throws(() => joinTeam(s, "chess", true), /登录/);
  s.identity = "zhang";
  assert.throws(() => finishActivity(s, "walk", true, true), /发起人/);
});
test("duration is optional and does not end an activity before midnight", () => {
  assert.equal(parseDuration(""), undefined);
  assert.equal(parseDuration("1.5"), 1.5);
  for (const input of ["0", "-1", "NaN", "Infinity"])
    assert.throws(() => parseDuration(input));
  const s = createSeed();
  s.now = `${s.activities[0].date}T23:59:59+08:00`;
  assert.equal(activityState(s.activities[0], s.now), "started");
});
test("attendance is unavailable before start and complete closure marks only unaccounted absences", () => {
  const s = createSeed(),
    a = s.activities[0];
  register(s, a.id, "origin");
  s.identity = "lin";
  assert.throws(() => markAttendance(s, a.id, "zhang", true), /开始后/);
  assert.throws(() => finishActivity(s, a.id, true, true), /开始后/);
  s.now = "2026-12-05T09:00:00+08:00";
  s.identity = "zhang";
  cannotAttend(s, a.id);
  s.identity = "lin";
  markAttendance(s, a.id, "chen", true);
  finishActivity(s, a.id, true, true);
  assert.equal(a.registrations.chen.attendance, "present");
  assert.equal(a.registrations.zhang.attendance, "unavailable");
  assert.equal(a.registrations.li.attendance, "absent");
});
test("incomplete attendance stays pending after closure", () => {
  const s = createSeed(),
    a = s.activities[0];
  s.identity = "lin";
  s.now = "2026-12-05T10:00:00+08:00";
  finishActivity(s, a.id, true, false);
  assert.equal(a.registrations.li.attendance, "pending");
});

test("cannot attend notifies only the host once and host can confirm actual arrival", () => {
  const s = createSeed(), a = s.activities[0];
  register(s, a.id, "origin");
  s.names = { ...s.names, zhang: "张叔" };
  s.now = "2026-12-05T09:00:00+08:00";
  s.notices = [];
  cannotAttend(s, a.id);
  cannotAttend(s, a.id);
  assert.equal(s.notices.length, 1);
  assert.equal(s.notices[0].userId, a.hostId);
  assert.equal(s.notices[0].href, `/manage/activities/${a.id}`);
  assert(s.notices[0].body.includes("张叔"));
  assert(s.notices[0].body.includes(a.title));
  assert.equal(s.notices[0].readAt, undefined);
  s.identity = a.hostId;
  markAttendance(s, a.id, "zhang", true);
  assert.equal(a.registrations.zhang.attendance, "present");
});
test("reschedule updates personal meeting, preserves history and creates notices", () => {
  const s = createSeed(),
    a = s.activities[0];
  s.identity = "lin";
  reschedule(s, a.id, "2026-12-06", "10:00", "新入口", "天气变化", "", "");
  assert.equal(a.place, "新入口");
  assert.equal(a.durationHours, undefined);
  assert.match(a.changes[0], /椰风步道东入口/);
  assert(s.notices.some((n) => n.userId === "chen"));
});
test("publishing the same draft is idempotent and team creation automatically joins", () => {
  const s = createSeed(),
    d: Draft = {
      id: "draft-test",
      step: 4,
      kind: "team",
      title: "周末新小队",
      description: "一起玩",
      place: "公共广场",
      time: "09:00",
      date: "2026-12-06",
      cycle: { kind: "monthly", calendar: "solar", days: [15, 25] },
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
  const id = publish(s, d);
  assert.equal(publish(s, d), id);
  assert.equal(s.teams.filter((t) => t.id === id).length, 1);
  assert.equal(s.teams.find((t) => t.id === id)!.members.zhang, s.now);
});
test("records exclude team dates, deduplicate host participation and sort nearest first", () => {
  const s = createSeed(),
    a = s.activities[0];
  s.identity = "lin";
  a.registrations.lin = {
    meeting: "origin",
    attendance: "pending",
  };
  const list = records(s);
  assert.equal(list.filter((x) => x.id === "walk").length, 1);
  const gaps = list.map((x) =>
    Math.abs(timestamp(x.date, x.time) - Date.parse(s.now)),
  );
  assert.deepEqual(
    gaps,
    [...gaps].sort((a, b) => a - b),
  );
  assert(!list.some((x) => x.id === "chess"));
});

test("new members of teams with one to three members can edit immediately", () => {
  for (const size of [1, 2, 3, 4]) {
    const s = createSeed(), t = s.teams[0];
    t.members = Object.fromEntries([s.identity, ...Array.from({length: size - 1}, (_, i) => `other-${i}`)].map(id => [id, s.now]));
    s.proposals = [];
    assert.equal(canEditTeam(t, s.identity, s.now), size <= 3);
    assert.equal(canEditTeam(t, "outsider", s.now), false);
    if (size <= 3) assert.equal(editTeam(s, t.id, {...teamPlan(t), title: "直接更正"}, t.version), "updated");
    else assert.throws(() => editTeam(s, t.id, {...teamPlan(t), title: "禁止越权"}, t.version), /7天/);
  }
});
test("last member leaving removes team, proposals and linked notices", () => {
  const s = createSeed(), t = s.teams[1];
  t.members = {[s.identity]: s.now};
  joinTeam(s, t.id, false);
  assert(!s.teams.some(x => x.id === t.id));
  assert(!s.proposals.some(x => x.teamId === t.id));
  assert(!s.notices.some(x => x.href === `/teams/${t.id}`));
  assert.throws(() => joinTeam(s, t.id, true), /找不到/);
});


test("activities end at Shanghai midnight without changing attendance", async () => {
  const { activityState, endPastActivities } = await import("@meetpal/domain");
  const db = createSeed();
  const a = db.activities[0];
  a.date = "2026-12-05"; a.time = "23:59"; a.status = "open";
  db.activities = [a];
  db.now = "2026-12-05T15:59:59.999Z";
  assert.equal(activityState(a, db.now), "started");
  assert.equal(endPastActivities(db), 0);
  const registrations = structuredClone(a.registrations), version = a.version;
  db.now = "2026-12-05T16:00:00.000Z";
  assert.equal(activityState(a, db.now), "ended");
  assert.equal(endPastActivities(db), 1);
  assert.equal(a.version, version + 1);
  assert.deepEqual(a.registrations, registrations);
  assert.equal(endPastActivities(db), 0);
  a.status = "cancelled";
  assert.equal(endPastActivities(db), 0);
  assert.equal(a.status, "cancelled");
  a.status = "open"; a.date = "2026-12-06";
  assert.equal(endPastActivities(db), 0);
});


test("invitation names require four characters counting each Han character as two", async () => {
 const {validInvitationTitle,validatePlan}=await import("@meetpal/domain");
 for(const title of ["", "   ", "123", "a中", "茶", " 茶 "]) assert.equal(validInvitationTitle(title),false);
 for(const title of ["喝茶", "散步", "abcd", "1234", "ab中", "喝茶A", " 喝茶 "]) assert.equal(validInvitationTitle(title),true);
 const db=createSeed(); assert.throws(()=>validatePlan({...teamPlan(db.teams[0]), title:"茶"}),/2个汉字/);
 assert.doesNotThrow(()=>validatePlan({...teamPlan(db.teams[0]), title:"喝茶"}));
});
test("upcoming meetings merge teams and personal activity meeting times", async () => {
 const {upcomingMeetings}=await import("./upcoming.ts");
 const db=createSeed(); db.now="2026-12-05T08:00:00+08:00";db.identity="viewer";
 const a=db.activities[0];a.status="open";a.date="2026-12-05";a.time="07:00";a.destination="目的地";a.arrival="10:00";a.registrations={viewer:{meeting:"destination",attendance:"pending"}};
 db.activities=[a]; const t=db.teams[0];t.members={viewer:db.now};t.cycle={kind:"daily",calendar:"solar",days:[]};t.time="09:00";db.teams=[t];
 let items=upcomingMeetings(db);assert.deepEqual(items.map(x=>x.time),["09:00","10:00"]);assert.equal(items[1].place,"目的地");
 a.registrations.viewer.attendance="unavailable";assert.equal(upcomingMeetings(db).length,1);
 db.identity="";assert.deepEqual(upcomingMeetings(db),[]);
});

import { daysUntil } from "./calendar.ts";
test("relative dates use tomorrow and the day after across month and year boundaries", () => {
  const now="2026-12-31T15:59:00Z";
  assert.equal(daysUntil("2026-12-31",now),"今天");
  assert.equal(daysUntil("2027-01-01",now),"明天");
  assert.equal(daysUntil("2027-01-02",now),"后天");
  assert.equal(daysUntil("2027-01-03",now),"3天后");
  assert.equal(daysUntil("2026-12-30",now),"1天前");
});

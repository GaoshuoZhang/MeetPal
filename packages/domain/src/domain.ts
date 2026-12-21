import { cycleLabel, nextDates, timestamp, validDate, localDate } from "./calendar";
import type {
  Activity,
  Database,
  Draft,
  Meeting,
  Proposal,
  Team,
  TeamPlan,
  Vote,
  Venue,
} from "./types";

export class DomainError extends Error {
  constructor(
    readonly code: "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT",
    message: string,
  ) {
    super(message);
  }
}

const WEEK = 7 * 24 * 60 * 60 * 1000;
// MySQL JSON and validated request objects need not preserve the same key order.
function sameValue(a: unknown, b: unknown) {
  const stable = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(stable)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([key, value]) => [key, stable(value)]),
          )
        : value;
  return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
}
export const activityState = (a: Activity, now: string) =>
  a.status !== "open"
    ? a.status
    : a.date < localDate(now)
      ? "ended"
    : timestamp(a.date, a.time) <= Date.parse(now)
      ? "started"
      : "upcoming";
// Close elapsed dates without guessing whether an unmarked resident attended.
export function endPastActivities(db: Database) {
  let count = 0;
  for (const activity of db.activities) {
    if (activity.status === "open" && activity.date < localDate(db.now)) {
      activity.status = "ended";
      activity.version++;
      count++;
    }
  }
  return count;
}
export const statusLabel = (a: Activity, now: string) =>
  ({
    open: "尚未开始",
    upcoming: "尚未开始",
    started: "已开始",
    ended: "已结束",
    cancelled: "已取消",
    "not-held": "未举办",
  })[activityState(a, now)];
export const eligible = (team: Team, user: string, now: string) =>
  Boolean(team.members[user]) &&
  Date.parse(now) - Date.parse(team.members[user]) >= WEEK;
export const canEditTeam = (team: Team, user: string, now: string) =>
  Boolean(team.members[user]) &&
  ((team.memberCount ?? Object.keys(team.members).length) <= 3 || eligible(team, user, now));
export const eligibleAt = (team: Team, user: string) =>
  new Date(Date.parse(team.members[user]) + WEEK).toISOString();
export const teamPlan = ({
  title,
  description,
  cover,
  place,
  placeLocation,
  time,
  cycle,
}: Team): TeamPlan => ({
  title,
  description,
  cover,
  place,
  placeLocation,
  time,
  cycle: structuredClone(cycle),
});
export const changeValue = (key: string, value: unknown) =>
  key === "cover"
    ? value ? "已上传照片" : "示意图"
    : key === "placeLocation"
    ? (value as Venue | undefined)?.address || "未填写"
    : key === "cycle"
      ? cycleLabel(value as TeamPlan["cycle"])
      : String(value || "未填写");
export const fieldNames: Record<string, string> = {
  title: "小队名",
  description: "介绍",
  cover: "封面图",
  place: "集合点",
  placeLocation: "地点地址",
  time: "开始时间",
  cycle: "周期",
};
function requireUser(db: Database) {
  if (!db.identity)
    throw new DomainError("UNAUTHENTICATED", "请先登录，再继续操作。");
  return db.identity;
}
function requireTeam(db: Database, id: string) {
  const t = db.teams.find((t) => t.id === id);
  if (!t) throw new DomainError("NOT_FOUND", "这个小队暂时找不到了。");
  return t;
}
function requireActivity(db: Database, id: string) {
  const a = db.activities.find((a) => a.id === id);
  if (!a) throw new DomainError("NOT_FOUND", "这个活动暂时找不到了。");
  return a;
}
function requireHost(db: Database, id: string) {
  const a = requireActivity(db, id);
  if (a.hostId !== requireUser(db))
    throw new DomainError("FORBIDDEN", "只有本场发起人可以管理活动。");
  return a;
}
function announce(
  db: Database,
  users: string[],
  title: string,
  body: string,
  href: string,
) {
  for (const userId of new Set(users))
    db.notices.unshift({
      id: crypto.randomUUID(),
      userId,
      title,
      body,
      href,
      at: db.now,
    });
}
export function joinTeam(db: Database, id: string, join: boolean) {
  const user = requireUser(db),
    team = requireTeam(db, id);
  if (join) team.members[user] ??= db.now;
  else {
    delete team.members[user];
    if (!Object.keys(team.members).length) {
      db.teams = db.teams.filter((t) => t.id !== id);
      db.proposals = db.proposals.filter((p) => p.teamId !== id);
      db.notices = db.notices.filter((n) => n.href !== `/teams/${id}` && n.href !== `/teams/${id}/edit`);
    }
  }
}
function applyPlan(db: Database, team: Team, patch: Partial<TeamPlan>) {
  Object.assign(team, structuredClone(patch));
  team.version++;
  for (const p of db.proposals.filter(
    (p) => p.teamId === team.id && p.status === "pending",
  )) {
    if (
      Object.entries(p.before).some(
        ([key, value]) => !sameValue(team[key as keyof TeamPlan], value),
      )
    )
      p.status = "stale";
  }
  announce(
    db,
    Object.keys(team.members),
    `${team.title}的计划更新了`,
    `下次 ${nextDates(team.cycle, team.time, db.now, 1)[0]} ${team.time}，在${team.place}见。`,
    `/teams/${team.id}`,
  );
}
export function editTeam(
  db: Database,
  id: string,
  plan: TeamPlan,
  version: number,
) {
  const team = requireTeam(db, id),
    user = requireUser(db);
  if (!canEditTeam(team, user, db.now))
    throw new DomainError("FORBIDDEN", "本次加入满7天后，才可以修改小队资料。");
  if (team.version !== version)
    throw new DomainError(
      "CONFLICT",
      "小队资料刚刚更新了。已保留您的输入，请返回详情核对后再修改。",
    );
  validatePlan(plan);
  const before: Partial<TeamPlan> = {},
    after: Partial<TeamPlan> = {};
  for (const key of Object.keys(plan) as (keyof TeamPlan)[]) {
    if (!sameValue(key === "cover" ? team.cover || "" : team[key], key === "cover" ? plan.cover || "" : plan[key])) {
      Object.assign(before, { [key]: team[key] });
      Object.assign(after, { [key]: plan[key] });
    }
  }
  if (!Object.keys(after).length)
    throw new Error("资料没有变化，可以返回计划继续查看。");
  if (Object.keys(team.members).length <= 3) {
    for (const proposal of db.proposals.filter((p) => p.teamId === id && p.status === "pending")) proposal.status = "stale";
    applyPlan(db, team, after);
    return "updated";
  }
  if (
    db.proposals.some(
      (p) =>
        p.teamId === id &&
        p.author === user &&
        p.status === "pending" &&
        sameValue(p.before, before) &&
        sameValue(p.after, after),
    )
  )
    return "proposed";
  if (db.proposals.some((p) => p.teamId === id && p.status === "pending"))
    throw new DomainError("CONFLICT", "待当前提议完成后，再提议更正小队信息。");
  const total = Object.keys(team.members).length;
  db.proposals.unshift({
    id: crypto.randomUUID(),
    teamId: id,
    author: user,
    before,
    after,
    candidates: Object.keys(team.members).filter((x) => x !== user),
    total,
    threshold: Math.round((total - 1) / 3),
    votes: {},
    status: "pending",
  });
  return "proposed";
}
export function voteReason(db: Database, p: Proposal) {
  if (p.status !== "pending") return "这项提议已有结果，不能再修改表态。";
  if (!db.identity) return "请先登录，查看是否可以表态。";
  if (p.author === db.identity) return "这是您的提议，等待其他成员表态。";
  if (!p.candidates.includes(db.identity))
    return "您在这项提议发起后加入，本次不能表态。";
  const team = requireTeam(db, p.teamId);
  if (!team.members[db.identity]) return "您已离开这个小队。";
  if (!eligible(team, db.identity, db.now)) return "本次加入满7天后可表态。";
  return "";
}
export function vote(db: Database, id: string, choice: Vote) {
  requireUser(db);
  const p = db.proposals.find((p) => p.id === id);
  if (!p) throw new DomainError("NOT_FOUND", "这项提议不存在。");
  const reason = voteReason(db, p);
  if (reason)
    throw new DomainError(
      p.status === "pending" ? "FORBIDDEN" : "CONFLICT",
      reason,
    );
  p.votes[db.identity] = choice;
  const counts = Object.values(p.votes);
  if (counts.filter((v) => v === "yes").length >= p.threshold) {
    p.status = "approved";
    applyPlan(db, requireTeam(db, p.teamId), p.after);
  } else if (counts.filter((v) => v === "no").length >= p.threshold)
    p.status = "rejected";
}
export function register(db: Database, id: string, meeting: Meeting) {
  const user = requireUser(db),
    a = requireActivity(db, id);
  if (activityState(a, db.now) !== "upcoming")
    throw new DomainError("CONFLICT", "这场活动已不能报名或更换会合点。");
  if (user === a.hostId)
    throw new DomainError(
      "FORBIDDEN",
      "您是本场发起人，请从本场管理查看名单。",
    );
  if (meeting === "destination" && (!a.destination || !a.allowDestination))
    throw new Error("这场活动只在出发点集合。");
  if (
    !a.registrations[user] && a.capacity !== 0 &&
    Object.keys(a.registrations).length >= a.capacity
  )
    throw new DomainError("CONFLICT", "最后一个名额已被报走，请看看其他邀约。");
  const newlyRegistered = !a.registrations[user];
  a.registrations[user] = { meeting, attendance: "pending" };
  if (newlyRegistered)
    announce(
      db,
      [a.hostId],
      "您的活动有新报名",
      `${db.names?.[user] || "一位参与者"}报名了「${a.title}」。请查看报名名单。`,
      `/manage/activities/${a.id}`,
    );
}
export function cancelRegistration(db: Database, id: string) {
  const user = requireUser(db),
    a = requireActivity(db, id);
  if (activityState(a, db.now) !== "upcoming")
    throw new DomainError(
      "CONFLICT",
      "活动已开始，不能取消报名。未到场时可以告知今天来不了。",
    );
  if (!a.registrations[user]) return;
  delete a.registrations[user];
  announce(
    db,
    [a.hostId],
    "有参与者取消报名",
    `${db.names?.[user] || "一位参与者"}取消了「${a.title}」的报名。请查看最新名单。`,
    `/manage/activities/${a.id}`,
  );
}
export function cannotAttend(db: Database, id: string) {
  const user = requireUser(db),
    a = requireActivity(db, id),
    r = a.registrations[user];
  if (
    activityState(a, db.now) !== "started" ||
    !r ||
    r.attendance === "present"
  )
    throw new DomainError(
      "CONFLICT",
      "暂时不能更改参加情况，请核对活动安排和到场记录。",
    );
  if (r.attendance === "unavailable") return;
  r.attendance = "unavailable";
  announce(
    db,
    [a.hostId],
    "有参与者告知今天来不了",
    `${db.names?.[user] || "一位参与者"}告知今天无法参加「${a.title}」。请查看报名与到场名单。`,
    `/manage/activities/${a.id}`,
  );
}
export function markAttendance(
  db: Database,
  id: string,
  user: string,
  present: boolean,
) {
  const a = requireHost(db, id);
  if (activityState(a, db.now) !== "started")
    throw new DomainError("CONFLICT", "活动开始后、结束前才能核对到场。");
  if (!a.registrations[user])
    throw new DomainError("NOT_FOUND", "这位居民未报名。");
  a.registrations[user].attendance = present ? "present" : "pending";
}
export function finishActivity(
  db: Database,
  id: string,
  held: boolean,
  checked: boolean,
) {
  const a = requireHost(db, id);
  if (activityState(a, db.now) !== "started")
    throw new DomainError("CONFLICT", "活动开始后，才能确认结束。");
  a.status = held ? "ended" : "not-held";
  if (held && checked)
    for (const r of Object.values(a.registrations))
      if (r.attendance === "pending") r.attendance = "absent";
  announce(
    db,
    Object.keys(a.registrations),
    `${a.title}${held ? "已结束" : "未举办"}`,
    held
      ? "本场参加结果已保存，可在活动记录中查看。"
      : "发起人确认本场未举办。",
    `/me/records/${a.id}`,
  );
}
export function cancelActivity(db: Database, id: string, reason: string) {
  const a = requireHost(db, id);
  if (activityState(a, db.now) !== "upcoming")
    throw new DomainError("CONFLICT", "仅开始前可以取消活动。");
  if (!reason.trim())
    throw new Error("请写明取消原因，方便已报名的邻居安排时间。");
  a.status = "cancelled";
  a.changes.unshift(`活动取消：${reason.trim()}`);
  announce(
    db,
    Object.keys(a.registrations),
    `${a.title}已取消`,
    reason.trim(),
    `/me/records/${a.id}`,
  );
}
export function reschedule(
  db: Database,
  id: string,
  date: string,
  time: string,
  place: string,
  reason: string,
  duration: string,
  arrival: string,
  placeLocation?: Venue,
) {
  const a = requireHost(db, id);
  if (activityState(a, db.now) !== "upcoming")
    throw new DomainError("CONFLICT", "开始后不能改期。");
  validateTime(date, time, db.now);
  if (!place.trim() || !reason.trim())
    throw new Error("请填写集合点和调整原因。");
  const hours = parseDuration(duration);
  if (a.destination && (!validTime(arrival) || arrival < time))
    throw new Error("预计到达时间不能早于出发时间。");
  const previous = `${a.date} ${a.time}，${a.place}`;
  a.date = date;
  a.time = time;
  a.place = place.trim();
  if (placeLocation) a.placeLocation = placeLocation;
  a.durationHours = hours;
  if (a.destination) a.arrival = arrival;
  a.version++;
  a.changes.unshift(
    `原安排：${previous}。现安排：${date} ${time}，${place}。原因：${reason.trim()}`,
  );
  announce(
    db,
    Object.keys(a.registrations),
    `${a.title}的安排有变化`,
    a.changes[0],
    `/me/records/${a.id}`,
  );
}
export function feedback(db: Database, id: string, reason: string) {
  const user = requireUser(db),
    a = requireActivity(db, id);
  if (a.hostId !== user && !a.registrations[user])
    throw new DomainError(
      "FORBIDDEN",
      "参加过这场活动后才可以提交活动记录反馈。",
    );
  if (!reason.trim()) throw new Error("请写下需要我们核对的情况。");
  const ticket = {
    id: crypto.randomUUID(),
    userId: user,
    activityId: id,
    reason: reason.trim(),
    at: db.now,
  };
  db.feedback.unshift(ticket);
  announce(
    db,
    [user],
    "您的反馈已收到",
    `关于「${a.title}」：${reason.trim()}。回执 ${ticket.id.slice(0, 8)}，等待核对。`,
    `/me/records/${id}`,
  );
  return ticket.id.slice(0, 8);
}
export function parseDuration(value: string) {
  if (!value.trim()) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0)
    throw new Error("预计时长请填写大于0的小时数，或留空。");
  return n;
}
export const validTime = (time: string) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
export function validateTime(date: string, time: string, now: string) {
  if (
    !validDate(date) ||
    !validTime(time) ||
    timestamp(date, time) <= Date.parse(now)
  )
    throw new Error("请选择未来的日期和开始时间。");
}
export const validInvitationTitle = (title: string) =>
  Array.from(title.trim()).reduce((length, character) =>
    length + (/\p{Script=Han}/u.test(character) ? 2 : 1), 0) >= 4;
export function validatePlan(p: TeamPlan) {
  if (!validInvitationTitle(p.title)) throw new Error("名称至少2个汉字");
  if (!p.title.trim() || !p.place.trim())
    throw new Error("请填写小队名和集合地点。");
  if (!validTime(p.time)) throw new Error("请选择开始时间。");
  const max =
    p.cycle.kind === "weekly" ? 6 : p.cycle.calendar === "lunar" ? 30 : 31;
  const min = p.cycle.kind === "weekly" ? 0 : 1;
  if (
    p.cycle.kind !== "daily" &&
    (!p.cycle.days.length ||
      p.cycle.days.some((d) => !Number.isInteger(d) || d < min || d > max))
  )
    throw new Error("请至少选一个见面的日子。");
}
export function publish(db: Database, d: Draft) {
  const user = requireUser(db);
  const key = `${user}:${d.id}`;
  if (db.published[key]) return db.published[key];
  if (!validInvitationTitle(d.title)) throw new Error("名称至少2个汉字");
  const id = crypto.randomUUID();
  if (d.kind === "team") {
    const plan = {
      title: d.title.trim(),
      description: d.description.trim(),
      cover: d.cover,
      place: d.place.trim(),
      placeLocation: d.placeLocation,
      time: d.time,
      cycle: d.cycle,
    };
    validatePlan(plan);
    db.teams.push({
      ...structuredClone(plan),
      id,
      art: "chess",
      distance: 0,
      creatorId: user,
      members: { [user]: db.now },
      version: 1,
    });
  } else {
    validateTime(d.date, d.time, db.now);
    if (
      !d.title.trim() ||
      !d.description.trim() ||
      !d.place.trim() ||
      (!d.recognition.trim() && !d.contactByPhone)
    )
      throw new Error("请补齐名称、内容、集合点和辨认方式。");
    if (!d.capacity.trim() || !Number.isInteger(+d.capacity) || +d.capacity < 0 || +d.capacity > 99)
      throw new Error("名额请填写1至99之间的整数。");
    if (!d.cost.trim() || !d.effort.trim())
      throw new Error("请填写费用和体力说明。");
    if (
      d.trip &&
      (!d.destination.trim() ||
        !validTime(d.arrival) ||
        d.arrival < d.time ||
        (d.allowDestination && !d.destinationRecognition.trim()))
    )
      throw new Error("请补齐目的地和有效的到达时间、会合说明。");
    db.activities.push({
      id,
      title: d.title.trim(),
      description: d.description.trim(),
      cover: d.cover,
      date: d.date,
      time: d.time,
      place: d.place.trim(),
      placeLocation: d.placeLocation,
      recognition: d.recognition.trim(),
      recognitionAudio: d.recognitionAudio,
      messageAudio: d.messageAudio,
      contactByPhone: !!d.contactByPhone,
      art: d.trip ? "coast" : "walk",
      distance: 0,
      hostId: user,
      capacity: +d.capacity,
      durationHours: parseDuration(d.duration),
      cost: d.cost.trim(),
      costAudio: d.costAudio,
      accessibility: d.accessibility,
      effort: d.effort.trim(),
      allowDestination: d.trip && d.allowDestination,
      destination: d.trip ? d.destination.trim() : undefined,
      destinationLocation: d.trip ? d.destinationLocation : undefined,
      arrival: d.trip ? d.arrival : undefined,
      destinationRecognition: d.trip
        ? d.destinationRecognition.trim()
        : undefined,
      destinationRecognitionAudio: d.trip ? d.destinationRecognitionAudio : undefined,
      registrations: {},
      status: "open",
      version: 1,
      changes: [],
    });
  }
  db.published[key] = id;
  return id;
}
export function records(db: Database) {
  return db.activities
    .filter((a) => a.hostId === db.identity || a.registrations[db.identity])
    .sort((a, b) => {
      const ta = timestamp(a.date, a.time),
        tb = timestamp(b.date, b.time),
        now = Date.parse(db.now);
      return (
        Math.abs(ta - now) - Math.abs(tb - now) ||
        tb - ta ||
        a.id.localeCompare(b.id)
      );
    });
}

export function updateActivityCover(db: Database, id: string, cover: string) {
  const activity = requireHost(db, id);
  activity.cover = cover;
  activity.version++;
}

export function readNotices(db: Database, ids: string[]) {
  const user = db.identity;
  if (!user) throw new DomainError("UNAUTHENTICATED", "请先登录。");
  for (const notice of db.notices) {
    if (notice.userId === user && ids.includes(notice.id) && !notice.readAt) notice.readAt = db.now;
  }
}

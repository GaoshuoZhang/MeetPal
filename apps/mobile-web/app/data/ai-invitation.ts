import { cycleLabel, dateLabel, timestamp, validDate, validInvitationTitle, validTime } from "@meetpal/domain";
import type { Draft, InvitationIntent, InvitationPlaceOptions as PlaceOptions, InvitationPoint as Point, VoiceInvitation, Venue } from "@meetpal/domain";
import { newDraftId } from "./id";
import { isVenue, record } from "./draft-storage";

export type { VoiceInvitation } from "@meetpal/domain";
export type Question = {
  id: keyof InvitationIntent | "review";
  text: string;
  point?: Point;
};

const storageKey = (identity: string) => `meetpal-voice-invitation:${identity || "guest"}`;
const revisionKey = (identity: string) => `meetpal-voice-invitation-revision:${identity}`;
export function readVoiceRevision(identity: string, draftId: string): string | null | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(revisionKey(identity)) || "null");
    if (record(value) && value.id === draftId && (typeof value.updatedAt === "string" || value.updatedAt === null))
      return value.updatedAt;
  } catch {}
}
export function saveVoiceRevision(identity: string, draftId: string, updatedAt: string | null) {
  localStorage.setItem(revisionKey(identity), JSON.stringify({ id: draftId, updatedAt }));
}
let openWithVoice = false;
export function requestVoiceInvitationStart() { openWithVoice = true; }
export function consumeVoiceInvitationStart() {
  const requested = openWithVoice;
  openWithVoice = false;
  return requested;
}
export function newVoiceInvitation(): VoiceInvitation {
  return { id: newDraftId(), intent: {}, lastReply: "", pendingReply: "" };
}
export function readVoiceInvitation(identity: string): VoiceInvitation | undefined {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey(identity)) || "null");
    if (!record(value) || typeof value.id !== "string" || !record(value.intent) ||
      typeof value.lastReply !== "string" || typeof value.pendingReply !== "string" ||
      (value.ambiguousTime !== undefined && (typeof value.ambiguousTime !== "string" || value.ambiguousTime.length > 30)) ||
      !isVenue(value.place) || !isVenue(value.destination)) return;
    const intent = value.intent;
    for (const field of ["title", "description", "date", "time", "placeQuery", "capacity", "effort", "cost", "recognition", "duration", "destinationQuery", "arrival", "destinationRecognition"]) {
      if (intent[field] !== undefined && typeof intent[field] !== "string") return;
    }
    for (const field of ["contactByPhone", "trip", "allowDestination"]) {
      if (intent[field] !== undefined && typeof intent[field] !== "boolean") return;
    }
    if (intent.kind !== undefined && intent.kind !== "activity" && intent.kind !== "team") return;
    if (intent.cycle !== undefined) {
      const cycle = intent.cycle;
      if (!record(cycle) || !["daily", "weekly", "monthly"].includes(String(cycle.kind)) ||
        !["solar", "lunar"].includes(String(cycle.calendar)) || !Array.isArray(cycle.days) ||
        cycle.days.length > 31 || !cycle.days.every(day => Number.isInteger(day) && day >= 0 && day <= 31)) return;
    }
    if (intent.accessibility !== undefined && (!Array.isArray(intent.accessibility) ||
      !intent.accessibility.every(item => typeof item === "string"))) return;
    if (value.options !== undefined) {
      const options = value.options;
      if (!record(options) || !["place", "destination"].includes(String(options.point)) ||
        typeof options.query !== "string" || !Array.isArray(options.values) ||
        options.values.length > 5 || !options.values.every(item => item !== undefined && isVenue(item))) return;
    }
    return value as VoiceInvitation;
  } catch {}
}
export function pendingVoiceInvitations(identity: string) {
  const prefix = storageKey(`pending:${identity}:`);
  const items: { storage: string; draft: VoiceInvitation }[] = [];
  try {
    const legacy = readVoiceInvitation(`pending:${identity}`);
    if (legacy) items.push({ storage: `pending:${identity}`, draft: legacy });
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(prefix)) continue;
      const storage = key.slice("meetpal-voice-invitation:".length);
      const draft = readVoiceInvitation(storage);
      if (draft && !items.some(item => item.draft.id === draft.id)) items.push({ storage, draft });
    }
  } catch {}
  return items;
}
export function saveVoiceInvitation(identity: string, session: VoiceInvitation) {
  localStorage.setItem(storageKey(identity), JSON.stringify(session));
}
export function clearVoiceInvitation(identity: string, draftId?: string) {
  try {
    if (draftId && readVoiceInvitation(identity)?.id !== draftId) return;
    localStorage.removeItem(storageKey(identity));
    if (identity) localStorage.removeItem(revisionKey(identity));
  } catch {}
}

function hasValidCycle(cycle: InvitationIntent["cycle"]) {
  if (!cycle) return false;
  if (cycle.kind === "daily") return true;
  const min = cycle.kind === "weekly" ? 0 : 1;
  const max = cycle.kind === "weekly" ? 6 : cycle.calendar === "lunar" ? 30 : 31;
  return cycle.days.length > 0 && cycle.days.every(day => Number.isInteger(day) && day >= min && day <= max);
}
function pointQuestion(session: VoiceInvitation, point: Point): Question {
  const field = point === "place" ? "placeQuery" : "destinationQuery";
  const label = point === "place" ? "集合地点" : "目的地";
  const options = session.options?.point === point ? session.options.values : [];
  const query = session.intent[field];
  return {
    id: field, point,
    text: options.length
      ? `找到了${options.length}个相关地点，您说的${label}是哪一个？可以说第几个或地点名称。`
      : query ? `您说的是“${query}”，请确认具体的${label}，我可以再帮您搜索。`
      : point === "place" ? "您想在哪里集合呢？" : "这次出游的最终目的地在哪里？",
  };
}
export function nextQuestion(session: VoiceInvitation, now: string): Question {
  const i = session.intent;
  if (!i.title || !validInvitationTitle(i.title)) return { id: "title", text: "您想约大家一起做什么？" };
  if (!i.kind) return { id: "kind", text: "您想只约这一次，还是以后固定相聚？" };
  if (i.kind === "team" && !hasValidCycle(i.cycle))
    return { id: "cycle", text: "您想每天、每周哪几天，还是每月固定哪几天见面？" };
  if (i.kind === "activity" && (!i.date || !validDate(i.date)))
    return { id: "date", text: i.time ? "您想约哪一天？" : "您想约哪一天，几点开始呢？" };
  if (!i.time || !validTime(i.time)) {
    return { id: "time", text: session.ambiguousTime
      ? `您刚才说“${session.ambiguousTime}”，是早上还是晚上呢？` : "您想几点集合？请告诉我是上午还是下午。" };
  }
  if (i.kind === "activity" && timestamp(i.date!, i.time) <= Date.parse(now))
    return { id: "date", text: "这个开始时间已经过去了，您想改到哪一天几点？" };
  if (!session.place) return pointQuestion(session, "place");
  if (i.kind === "activity") {
    if (i.trip) {
      if (!session.destination) return pointQuestion(session, "destination");
      if (!i.arrival || !validTime(i.arrival) || i.arrival < i.time)
        return { id: "arrival", text: "预计什么时候到达目的地？" };
      if (i.allowDestination === undefined)
        return { id: "allowDestination", text: "可以让报名者直接在目的地等候吗？" };
      if (i.allowDestination && !i.destinationRecognition)
        return { id: "destinationRecognition", text: "直接在目的地会合时，在哪里碰头？" };
    }
    if (i.capacity === undefined || !/^(?:0|[1-9]\d?)$/.test(i.capacity))
      return { id: "capacity", text: "大约能约几位老友？人数也可以不限。" };
    if (!i.cost) return { id: "cost", text: "参加这次活动需要花钱吗？" };
    if (!i.effort) return { id: "effort", text: "这次活动比较轻松、中等，还是比较费体力？" };
    if (i.duration && (!(Number(i.duration) > 0) || Number(i.duration) > 999))
      return { id: "duration", text: "预计活动持续几个小时？如果不确定，也可以说不填写时长。" };
    if (!i.recognition && !i.contactByPhone)
      return { id: "recognition", text: "到时候老友们怎么认出您呢？您也可以明确同意让报名者在规定时段查看电话。" };
  }
  return { id: "review", text: "信息都齐了。我念给您听，觉得合适就说确认发布，也可以直接说要修改的内容。" };
}

export function mergeIntent(session: VoiceInvitation, patch: InvitationIntent, reply: string, clear: (keyof InvitationIntent)[] = []): VoiceInvitation {
  const intent = { ...session.intent };
  for (const field of clear) delete intent[field];
  const next = { ...session, intent: { ...intent, ...patch }, lastReply: reply, pendingReply: "" };
  const timeSource = reply.split(/改成|改为|改到|换成|调整到|定在/).at(-1) || reply;
  const timeMention = [...timeSource.matchAll(/[零一二两三四五六七八九十\d]{1,3}点[^，。！？；,!?;]{0,20}/g)].at(-1);
  const withdrawnTime = /不行|不定|取消|不要|不合适|不是|算了/.test(reply) &&
    !/改成|改为|改到|换成|调整到|定在/.test(reply);
  if (patch.time || clear.includes("time")) next.ambiguousTime = undefined;
  if (!patch.time && timeMention && !withdrawnTime && !/早|上午|下午|晚|中午|凌晨|清晨/.test(timeSource))
    next.ambiguousTime = timeMention[0];
  if (clear.includes("placeQuery") || (patch.placeQuery && patch.placeQuery !== session.intent.placeQuery)) {
    next.place = undefined;
    if (next.options?.point === "place") next.options = undefined;
  }
  if (clear.includes("destinationQuery") || (patch.destinationQuery && patch.destinationQuery !== session.intent.destinationQuery)) {
    next.destination = undefined;
    if (next.options?.point === "destination") next.options = undefined;
  }
  if (patch.kind && patch.kind !== session.intent.kind && patch.kind === "activity" && !patch.date)
    next.intent.date = undefined;
  return next;
}
export function choosePlace(session: VoiceInvitation, venue: Venue, point: Point): VoiceInvitation {
  return {
    ...session,
    [point]: venue,
    intent: { ...session.intent, [point === "place" ? "placeQuery" : "destinationQuery"]: venue.name },
    options: undefined, pendingReply: "", lastReply: venue.name,
  };
}
export function spokenPlace(options: PlaceOptions | undefined, text: string) {
  if (!options?.values.length) return undefined;
  const normalized = text.trim().replace(/[，。！？\s]/g, "").replace(/^(?:我选|选择|就是|就选)/, "").replace(/吧$/, "");
  const ordinal = normalized.match(/^第?([一二两三四五12345])(?:个|号)?$/);
  if (ordinal) {
    const index = "一二三四五".indexOf(ordinal[1]) + 1 || Number(ordinal[1] === "两" ? 2 : ordinal[1]);
    return options.values[index - 1];
  }
  const matches = options.values.filter(venue => venue.name === normalized || (normalized.length >= 2 && venue.name.endsWith(normalized)));
  return matches.length === 1 ? matches[0] : undefined;
}

export function invitationSummary(session: VoiceInvitation) {
  const i = session.intent;
  const rows: [string, string][] = [];
  if (i.title) rows.push(["活动内容", i.title]);
  if (i.description) rows.push(["介绍", i.description]);
  if (i.kind) rows.push(["相聚方式", i.kind === "team" ? "固定相聚" : "单次活动"]);
  if (i.kind === "team" && hasValidCycle(i.cycle)) rows.push(["相聚周期", cycleLabel(i.cycle!)]);
  if (i.kind === "activity" && i.date && validDate(i.date)) rows.push(["日期", dateLabel(i.date)]);
  if (i.time) rows.push(["时间", i.time]);
  if (session.place) rows.push(["集合地点", session.place.name]);
  else if (i.placeQuery) rows.push(["地点线索", i.placeQuery + "（待确认）"]);
  if (i.kind === "activity") {
    if (i.trip) {
      if (session.destination) rows.push(["目的地", session.destination.name]);
      if (i.arrival) rows.push(["预计到达", i.arrival]);
      if (i.allowDestination !== undefined) rows.push(["允许目的地会合", i.allowDestination ? "允许" : "不允许"]);
      if (i.destinationRecognition && i.allowDestination) rows.push(["目的地碰头", i.destinationRecognition]);
    }
    if (i.capacity !== undefined) rows.push(["报名人数", i.capacity === "0" ? "不限" : i.capacity + "人"]);
    if (i.cost) rows.push(["费用", i.cost]);
    if (i.effort) rows.push(["体力消耗", i.effort]);
    if (i.recognition) rows.push(["碰头方式", i.recognition]);
    if (i.contactByPhone) rows.push(["电话授权", "报名者在规定时段可以查看电话"]);
    if (i.duration) rows.push(["预计时长", i.duration + "小时"]);
    if (i.accessibility?.length) rows.push(["无障碍", i.accessibility.join("、")]);
  }
  return rows;
}

export function invitationDraft(session: VoiceInvitation): Draft {
  const i = session.intent;
  return {
    id: session.id, step: 0,
    kind: i.kind || "activity",
    title: i.title || "", description: i.description || (i.title ? `约上附近老友，${i.title}。` : ""),
    date: i.date || "", time: i.time || "",
    place: session.place?.name || "", placeLocation: session.place,
    cycle: i.cycle || { kind: "daily", calendar: "solar", days: [] },
    recognition: i.recognition || "", contactByPhone: i.contactByPhone === true,
    capacity: i.capacity ?? "", duration: i.duration || "",
    effort: i.effort || "", cost: i.cost || "", accessibility: i.accessibility,
    trip: i.trip === true, destination: session.destination?.name || "", destinationLocation: session.destination,
    arrival: i.arrival || "", destinationRecognition: i.destinationRecognition || "",
    allowDestination: i.allowDestination === true,
  };
}

export function isPublishConfirmation(text: string) {
  return /^(?:好[的]?[，,。\s]*)?(?:我)?(?:确认发布|确认创建|同意发布|发布吧|发出去吧?|就这么发|就这样发|可以发布了?|创建吧|发吧)[。！!\s]*$/.test(text.trim());
}
export const isSaveRequest = (text: string) => /^(?:先)?(?:保存|存)(?:一下)?草稿[。！]?$/u.test(text.trim());
export const isRepeatRequest = (text: string) => /^(?:请)?(?:再说一遍|再念一遍|重复一遍)[。！]?$/u.test(text.trim());

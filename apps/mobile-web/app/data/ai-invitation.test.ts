import assert from "node:assert/strict";
import { test } from "node:test";
import { invitationDraft, invitationSummary, nextQuestion } from "./ai-invitation";
import type { VoiceInvitation, Venue } from "@meetpal/domain";

const place = { id: "p", name: "社区活动室", address: "海口", city: "海口市", adcode: "460100", latitude: 20, longitude: 110, coordinateSystem: "gcj02" } as Venue;
const base: VoiceInvitation = { id: "draft", lastReply: "", pendingReply: "", place, intent: { kind: "activity", title: "一起打牌", date: "2099-01-01", time: "15:00", placeQuery: place.name } };

test("语音邀约只追问必要信息，并在确认页明确展示默认值", () => {
  assert.equal(nextQuestion(base, "2098-01-01T00:00:00Z").id, "review");
  const draft = invitationDraft(base);
  assert.equal(draft.capacity, "0"); assert.equal(draft.cost, "待商议");
  assert.match(draft.effort, /轻松.*估计/); assert.equal(draft.recognition, "在集合地点碰面");
  assert(invitationSummary(base).some(([key, value]) => key === "报名人数" && value.includes("默认")));
  assert.equal(draft.contactByPhone, false);
});

test("明确提供的信息优先，重要要素和出游安排仍需追问", () => {
  const explicit = { ...base, intent: { ...base.intent, capacity: "6", cost: "每人20元", effort: "中等", recognition: "穿红衣" } };
  const draft = invitationDraft(explicit);
  assert.equal(draft.capacity, "6"); assert.equal(draft.cost, "每人20元"); assert.equal(draft.effort, "中等");
  assert.equal(nextQuestion({ ...base, place: undefined }, "2098-01-01T00:00:00Z").id, "placeQuery");
  assert.equal(nextQuestion({ ...base, intent: { ...base.intent, trip: true } }, "2098-01-01T00:00:00Z").id, "destinationQuery");
  assert.equal(nextQuestion({ ...base, intent: { ...base.intent, kind: "team" } }, "2098-01-01T00:00:00Z").id, "cycle");
});

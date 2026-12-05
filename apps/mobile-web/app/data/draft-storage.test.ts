import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDrafts } from "./draft-storage.ts";

test("damaged and cross-account draft storage cannot break a form", () => {
  for (const raw of [null, "null", "[]", "42", "{", '{"guest:team":{}}']) {
    assert.deepEqual(parseDrafts(raw, ""), {});
  }
  const draft = {
    id: "test-draft",
    step: 1,
    kind: "team",
    title: "未完成计划",
    description: "",
    place: "",
    time: "09:00",
    date: "2026-12-06",
    recognition: "",
    capacity: "8",
    duration: "",
    effort: "",
    cost: "",
    destination: "",
    arrival: "",
    destinationRecognition: "",
    trip: false,
    allowDestination: true,
    cycle: { kind: "weekly", calendar: "solar", days: [] },
  };
  const raw = JSON.stringify({ "guest:team": draft, "someone:team": draft });
  assert.deepEqual(parseDrafts(raw, ""), { "guest:team": draft });
  for (const extra of [
    { placeLocation: { name: { unexpected: true } } },
    { destinationLocation: null },
    { contactByPhone: "true" },
  ]) {
    assert.deepEqual(
      parseDrafts(JSON.stringify({ "guest:team": { ...draft, ...extra } }), ""),
      {},
    );
  }
  for (const cycle of [
    null,
    {},
    { ...draft.cycle, days: "2" },
    { ...draft.cycle, days: [31] },
    { kind: "monthly", calendar: "solar", days: [0] },
    { kind: "monthly", calendar: "lunar", days: [31] },
  ]) {
    assert.deepEqual(
      parseDrafts(JSON.stringify({ "guest:team": { ...draft, cycle } }), ""),
      {},
    );
  }
});

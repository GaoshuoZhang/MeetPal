import type { Draft } from "./types";
import { validDate, timestamp, localDate } from "./calendar";
import { validTime } from "@meetpal/domain";

export type FieldErrors = Partial<Record<keyof Draft, string>>;
export const fieldSteps: Partial<Record<keyof Draft, string>> = {
  title: "content",
  description: "content",
  date: "time",
  time: "time",
  duration: "time",
  place: "meeting",
  placeLocation: "meeting",
  contactByPhone: "meeting",
  recognition: "meeting",
  cycle: "cycle",
  destination: "destination",
  destinationLocation: "destination",
  arrival: "destination",
  destinationRecognition: "destination-meeting",
  capacity: "participation",
  effort: "participation",
  cost: "participation",
};
export function draftSteps(draft: Draft) {
  return draft.kind === "team"
    ? [
        "intro",
        "content",
        "meeting",
        "cycle",
        ...(draft.cycle.kind === "monthly" ? ["cycle-days"] : []),
        "preview",
      ]
    : [
        "intro",
        "content",
        "time",
        "meeting",
        ...(draft.trip ? ["destination", "destination-meeting"] : []),
        "participation",
        "preview",
      ];
}
export function validateDraft(draft: Draft, now: string): FieldErrors {
  const errors: FieldErrors = {};
  function text(
    name: keyof Draft,
    label: string,
    max: number,
    required = true,
  ) {
    const value = String(draft[name] ?? "").trim();
    if (required && !value) errors[name] = `请填写${label}。`;
    else if (value.length > max) errors[name] = `${label}最多${max}字。`;
  }
  text("title", draft.kind === "team" ? "小队名" : "活动名", 60);
  text("description", "简短介绍", 500, draft.kind === "activity");
  text("place", "集合地点", 120);
  if (!draft.placeLocation || draft.placeLocation.name !== draft.place) errors.place = "请搜索并选择地点。";
  if (!validTime(draft.time)) errors.time = "请选择有效的开始时间。";
  if (draft.kind === "team") {
    const max =
      draft.cycle.kind === "weekly"
        ? 6
        : draft.cycle.calendar === "lunar"
          ? 30
          : 31;
    const min = draft.cycle.kind === "weekly" ? 0 : 1;
    if (
      draft.cycle.kind !== "daily" &&
      (!draft.cycle.days.length ||
        draft.cycle.days.some(
          (n) => !Number.isInteger(n) || n < min || n > max,
        ))
    )
      errors.cycle = "请至少选择一个有效日期。";
  } else {
    if (!validDate(draft.date) || draft.date < localDate(now))
      errors.date = "请选择今天或之后的有效日期。";
    else if (
      validTime(draft.time) &&
      timestamp(draft.date, draft.time) <= Date.parse(now)
    )
      errors.time = "开始时间已过去，请选择未来时间。";
    if (
      draft.duration.trim() &&
      (!Number.isFinite(Number(draft.duration)) ||
        Number(draft.duration) <= 0 ||
        Number(draft.duration) > 999)
    )
      errors.duration = "预计时长需大于0且不超过999小时，也可以留空。";
    text("recognition", "辨认方式", 120, !draft.contactByPhone);
    text("cost", "费用说明", 120);
    text("effort", "体力说明", 120);
    if (
      !Number.isInteger(Number(draft.capacity)) ||
      Number(draft.capacity) < 1 ||
      Number(draft.capacity) > 99
    )
      errors.capacity = "请填写1至99的整数人数。";
    if (draft.trip) {
      text("destination", "目的地", 120);
      if (!draft.destinationLocation || draft.destinationLocation.name !== draft.destination) errors.destination = "请搜索并选择目的地。";
      if (!validTime(draft.arrival) || draft.arrival < draft.time)
        errors.arrival = "预计到达时间不能早于出发时间。";
      text(
        "destinationRecognition",
        "目的地会合方式",
        120,
        draft.allowDestination,
      );
    }
  }
  return errors;
}
export function stepForField(draft: Draft, name: keyof Draft) {
  if (draft.kind === "team" && name === "time") return "meeting";
  if (name === "cycle" && draft.cycle.kind === "monthly") return "cycle-days";
  return fieldSteps[name];
}
export function errorsForStep(draft: Draft, step: string, now: string) {
  return Object.fromEntries(
    Object.entries(validateDraft(draft, now)).filter(
      ([key]) => stepForField(draft, key as keyof Draft) === step,
    ),
  ) as FieldErrors;
}

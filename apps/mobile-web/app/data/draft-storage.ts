import type { Draft } from "./types";

const strings = [
  "id",
  "title",
  "description",
  "place",
  "time",
  "date",
  "recognition",
  "capacity",
  "duration",
  "effort",
  "cost",
  "destination",
  "arrival",
  "destinationRecognition",
] as const;
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function isDraft(value: unknown): value is Draft {
  if (!record(value) || !strings.every((key) => typeof value[key] === "string"))
    return false;
  if (value.kind !== "team" && value.kind !== "activity") return false;
  if (
    !Number.isInteger(value.step) ||
    Number(value.step) < 0 ||
    Number(value.step) > 20
  )
    return false;
  if (
    typeof value.trip !== "boolean" ||
    typeof value.allowDestination !== "boolean"
  )
    return false;
  if (
    value.version !== undefined &&
    (!Number.isInteger(value.version) || Number(value.version) < 1)
  )
    return false;
  const cycle = value.cycle;
  return (
    record(cycle) &&
    ["daily", "weekly", "monthly"].includes(String(cycle.kind)) &&
    ["solar", "lunar"].includes(String(cycle.calendar)) &&
    Array.isArray(cycle.days) &&
    cycle.days.length <= 31 &&
    cycle.days.every(
      (day) =>
        Number.isInteger(day) &&
        day >= (cycle.kind === "monthly" ? 1 : 0) &&
        day <=
          (cycle.kind === "weekly" ? 6 : cycle.calendar === "lunar" ? 30 : 31),
    )
  );
}
export function parseDrafts(
  raw: string | null,
  identity: string,
): Record<string, Draft> {
  try {
    const value: unknown = JSON.parse(raw || "{}");
    if (!record(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(
        ([key, draft]) =>
          key.startsWith(`${identity || "guest"}:`) && isDraft(draft),
      ),
    ) as Record<string, Draft>;
  } catch {
    return {};
  }
}

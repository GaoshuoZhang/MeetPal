import { timestamp } from "./calendar";
import type { Activity } from "./types";

export function defaultRecordTab(activities: Activity[], identity: string, now: string): "joined" | "hosted" {
  let joined = Infinity, hosted = Infinity;
  const current = Date.parse(now);
  for (const activity of activities) {
    const distance = Math.abs(timestamp(activity.date, activity.time) - current);
    if (activity.hostId === identity) hosted = Math.min(hosted, distance);
    else if (activity.registrations[identity]) joined = Math.min(joined, distance);
  }
  return joined < hosted ? "joined" : "hosted";
}

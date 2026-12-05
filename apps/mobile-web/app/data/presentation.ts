import type { Activity, Meeting } from "./types";
import { activityState, statusLabel } from "@meetpal/domain";

export function meetingDetails(
  activity: Activity,
  meeting: Meeting = "origin",
) {
  const destination = meeting === "destination" && !!activity.destination;
  return {
    time: destination ? activity.arrival : activity.time,
    place: destination ? activity.destination : activity.place,
    recognition: destination
      ? activity.destinationRecognition
      : activity.recognition,
    destination,
  };
}

export function registrationLabel(activity: Activity, now: string) {
  if (activity.hidden) return "暂停报名";
  const state = activityState(activity, now);
  if (state !== "upcoming")
    return state === "started" ? "报名已关闭" : statusLabel(activity, now);
  if (activity.capacity === 0) return "人数不限";
  const available =
    activity.capacity -
    (activity.registrationCount ?? Object.keys(activity.registrations).length);
  return available > 0 ? `还可报名${available}人` : "名额已满";
}

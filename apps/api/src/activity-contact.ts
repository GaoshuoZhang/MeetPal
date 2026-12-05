import { timestamp, type Activity } from "@meetpal/domain";
export function canReadContact(
  activity: Activity,
  userId: string,
  now: number,
) {
  const registration = activity.registrations[userId];
  return (
    !!activity.contactByPhone &&
    !activity.hidden &&
    activity.status === "open" &&
    !!registration &&
    registration.attendance !== "unavailable" &&
    now >= timestamp(activity.date, activity.time) - 3600000
  );
}

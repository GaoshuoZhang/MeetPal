import { nextDates } from "./calendar";
import { compareStartTimes, timestamp } from "@meetpal/domain";
import type { Activity, Database, Team } from "./types";
export type Invitation =
  | { kind: "team"; item: Team; date: string; distance: number }
  | { kind: "activity"; item: Activity; date: string; distance: number };
export function discover(
  db: Pick<Database, "teams" | "activities" | "discoveryIds" | "now">,
): Invitation[] {
  if (!db.discoveryIds?.length) return [];
  const teams = new Map(db.teams.map((item) => [item.id, item]));
  const activities = new Map(db.activities.map((item) => [item.id, item]));
  return db.discoveryIds.flatMap<Invitation>((id) => {
    const activity = activities.get(id);
    if (activity)
      return [
        {
          kind: "activity",
          item: activity,
          date: activity.date,
          distance: activity.distance,
        },
      ];
    const team = teams.get(id);
    if (!team) return [];
    return [
      {
        kind: "team",
        item: team,
        date: nextDates(team.cycle, team.time, db.now, 1)[0],
        distance: team.distance,
      },
    ];
  });
}
export const distanceLabel = (meters: number) =>
  meters < 1000 ? `${meters}米` : `${Math.round(meters / 100) / 10}公里`;

export function sortInvitations(
  items: Invitation[],
  mode: "time" | "distance",
  now: string,
) {
  return [...items].sort(
    (a, b) =>
      (mode === "distance" ? a.distance - b.distance : 0) ||
      compareStartTimes(
        timestamp(a.date, a.item.time),
        timestamp(b.date, b.item.time),
        Date.parse(now),
      ) ||
      a.item.id.localeCompare(b.item.id),
  );
}

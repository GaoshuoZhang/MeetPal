import type { Database } from "./types";
import { nextDates, timestamp, cycleLabel } from "./calendar";
import { meetingDetails } from "./presentation";
export type UpcomingMeeting = { key: string; title: string; cover?: string; date: string; time: string; place: string; kind: "活动" | "小队"; frequency?: string; href: string; at: number; context: string; placeLabel: string; action: string };
export function upcomingMeetings(db: Database): UpcomingMeeting[] {
  if (!db.identity) return [];
  const now = Date.parse(db.now);
  const activities: UpcomingMeeting[] = db.activities.flatMap(a => {
    const registration = a.registrations[db.identity];
    if (a.status !== "open" || (a.hostId !== db.identity && (!registration || registration.attendance === "unavailable"))) return [];
    const meeting = meetingDetails(a, registration?.meeting);
    const time = meeting.time || a.time, at = timestamp(a.date, time);
    if (at < now) return [];
    return [{key:`activity-${a.id}`, title:a.title, cover:a.cover || `/images/${a.art}.webp`, date:a.date, time, place:meeting.place || a.place, kind:"活动", context:a.hostId === db.identity ? "我发起的" : "已报名", placeLabel:meeting.destination ? "目的地会合" : "集合点", action:a.hostId === db.identity ? "本场管理" : "查看详情", href:a.hostId === db.identity ? `/manage/activities/${a.id}` : `/activities/${a.id}`, at}];
  });
  const teams: UpcomingMeeting[] = db.teams.flatMap(t => {
    if (!t.members[db.identity]) return [];
    const date = nextDates(t.cycle,t.time,db.now,1)[0];
    return date ? [{key:`team-${t.id}`, title:t.title,cover:t.cover || `/images/${t.art}.webp`,date,time:t.time,place:t.place,kind:"小队",frequency:{daily:"每天",weekly:"每周",monthly:"每月"}[t.cycle.kind],context:cycleLabel(t.cycle),placeLabel:"集合点",action:"查看小队",href:`/teams/${t.id}`,at:timestamp(date,t.time)}] : [];
  });
  return [...activities,...teams].sort((a,b)=>a.at-b.at || a.key.localeCompare(b.key));
}

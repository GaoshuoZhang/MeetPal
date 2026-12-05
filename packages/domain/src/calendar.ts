import type { Cycle } from "./types";

const DAY = 86_400_000;
export function compareStartTimes(a: number, b: number, now: number) {
  const pastA = a < now,
    pastB = b < now;
  return Number(pastA) - Number(pastB) || (pastA ? b - a : a - b);
}
const lunar = new Intl.DateTimeFormat("en-u-ca-chinese", {
  timeZone: "Asia/Shanghai",
  day: "numeric",
});
export const weekdays = [
  "周日",
  "周一",
  "周二",
  "周三",
  "周四",
  "周五",
  "周六",
];
export function localDate(iso: string) {
  return new Date(new Date(iso).getTime() + 8 * 3_600_000)
    .toISOString()
    .slice(0, 10);
}
export function timestamp(date: string, time: string) {
  return Date.parse(`${date}T${time}:00+08:00`);
}
export function dateLabel(date: string) {
  const d = new Date(`${date.slice(0, 10)}T12:00:00+08:00`);
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日 ${weekdays[d.getUTCDay()]}`;
}
export function lunarDay(day: number) {
  const digits = [
    "",
    "一",
    "二",
    "三",
    "四",
    "五",
    "六",
    "七",
    "八",
    "九",
    "十",
  ];
  if (day <= 10) return `初${digits[day]}`;
  if (day < 20) return `十${digits[day - 10]}`;
  if (day === 20) return "二十";
  if (day < 30) return `廿${digits[day - 20]}`;
  return "三十";
}
export function cycleLabel(cycle: Cycle) {
  if (cycle.kind === "daily") return "每天";
  const days = [...new Set(cycle.days)].sort((a, b) => a - b);
  if (cycle.kind === "weekly")
    return `每周${days.map((d) => weekdays[d].slice(1)).join("、")}`;
  return `${cycle.calendar === "lunar" ? "农历" : "公历"}每月${days.map((d) => (cycle.calendar === "lunar" ? lunarDay(d) : `${d}日`)).join("、")}`;
}
export function nextDates(cycle: Cycle, time: string, now: string, count = 4) {
  const result: string[] = [];
  const start = timestamp(localDate(now), "12:00");
  for (let offset = 0; offset < 800 && result.length < count; offset++) {
    const instant = new Date(start + offset * DAY);
    const date = localDate(instant.toISOString());
    if (timestamp(date, time) < Date.parse(now)) continue;
    const day =
      cycle.kind === "weekly"
        ? instant.getUTCDay()
        : cycle.calendar === "lunar"
          ? Number(lunar.format(instant))
          : Number(date.slice(8, 10));
    if (cycle.kind === "daily" || cycle.days.includes(day)) result.push(date);
  }
  return result;
}
export function validDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T12:00:00+08:00`);
  return (
    Number.isFinite(parsed.getTime()) &&
    localDate(parsed.toISOString()) === date
  );
}

export {
  cycleLabel,
  dateLabel,
  localDate,
  lunarDay,
  nextDates,
  timestamp,
  validDate,
  weekdays,
} from "@meetpal/domain";

import { localDate, lunarDay } from "@meetpal/domain";
const chineseCalendar = new Intl.DateTimeFormat("zh-CN-u-ca-chinese", {
  timeZone: "Asia/Shanghai",
  month: "long",
  day: "numeric",
});
export function todayLabels(now: string) {
  const date = localDate(now);
  const parts = chineseCalendar.formatToParts(new Date(now));
  return {
    date,
    solar: `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}号`,
    lunar: `${parts.find((p) => p.type === "month")?.value || ""}${lunarDay(Number(parts.find((p) => p.type === "day")?.value))}`,
    weekday: new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      weekday: "short",
    }).format(new Date(now)),
  };
}
export function daysUntil(date: string, now: string) {
  const days = Math.round(
    (Date.parse(date) - Date.parse(localDate(now))) / 86400000,
  );
  return days === 0 ? "今天" : days === 1 ? "明天" : days === 2 ? "后天" : days > 0 ? `${days}天后` : `${-days}天前`;
}

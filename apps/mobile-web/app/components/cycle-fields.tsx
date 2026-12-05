import { useId } from "react";
import type { Cycle } from "../data/types";
import { lunarDay, weekdays } from "../data/calendar";

export function CycleFields({
  value,
  change,
  stage = "all",
  error,
}: {
  value: Cycle;
  change: (v: Cycle) => void;
  stage?: "all" | "schedule" | "days";
  error?: string;
}) {
  const calendarId = useId();
  function selectCalendar(calendar: Cycle["calendar"]) {
    change({ ...value, calendar, days: value.days.filter(day => calendar === "solar" || day <= 30) });
  }
  function toggle(day: number) {
    change({
      ...value,
      days: value.days.includes(day)
        ? value.days.filter((d) => d !== day)
        : [...value.days, day].sort((a, b) => a - b),
    });
  }
  return (
    <>
      {stage !== "days" && (
        <div className="field cycle-option">
          <span id={`${calendarId}-kind-label`}>多久见一次</span>
          <div className="calendar-tabs" role="tablist" aria-labelledby={`${calendarId}-kind-label`}>
            {(["daily", "weekly", "monthly"] as const).map((kind, index, kinds) => {
              const select = (next: Cycle["kind"]) => {
                if (next !== value.kind) change({kind: next, calendar: "solar", days: next === "weekly" ? [2,6] : next === "monthly" ? [15] : []});
              };
              return <button key={kind} id={`${calendarId}-${kind}`} type="button" role="tab"
                aria-selected={value.kind === kind} tabIndex={value.kind === kind ? 0 : -1}
                onClick={() => select(kind)}
                onKeyDown={event => {
                  if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
                  event.preventDefault();
                  const next = kinds[event.key === "Home" ? 0 : event.key === "End" ? 2 : (index + (event.key === "ArrowRight" ? 1 : 2)) % 3];
                  select(next); document.getElementById(`${calendarId}-${next}`)?.focus();
                }}>{["每天","每周","每月"][index]}</button>;
            })}
          </div>
        </div>
      )}
      {value.kind === "monthly" && stage !== "days" ? (
        <div className="field cycle-option">
          <span id={`${calendarId}-label`}>按哪种日历</span>
          <div className="calendar-tabs" role="tablist" aria-labelledby={`${calendarId}-label`}>
            {(["solar", "lunar"] as const).map(calendar => (
              <button type="button" role="tab" key={calendar}
                id={`${calendarId}-${calendar}`} aria-selected={value.calendar === calendar}
                aria-controls={stage === "all" ? `${calendarId}-days` : undefined}
                tabIndex={value.calendar === calendar ? 0 : -1}
                onClick={() => selectCalendar(calendar)}
                onKeyDown={event => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === "Home" ? "solar" : event.key === "End" ? "lunar" : calendar === "solar" ? "lunar" : "solar";
                  selectCalendar(next);
                  document.getElementById(`${calendarId}-${next}`)?.focus();
                }}>
                {calendar === "solar" ? "公历" : "农历"}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {value.kind !== "daily" && stage !== "schedule" ? (
        <fieldset
          className="cycle-group cycle-dates"
          id={`${calendarId}-days`}
          role={value.kind === "monthly" && stage === "all" ? "tabpanel" : undefined}
          aria-labelledby={value.kind === "monthly" && stage === "all" ? `${calendarId}-${value.calendar}` : undefined}
          tabIndex={-1}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "cycle-error" : undefined}
        >
          <legend>
            {value.kind === "weekly"
              ? "选择星期几（可多选）"
              : "选择日期（可多选）"}
          </legend>
          <div className="date-grid">
            {(value.kind === "weekly"
              ? [1, 2, 3, 4, 5, 6, 0]
              : Array.from(
                  { length: value.calendar === "lunar" ? 30 : 31 },
                  (_, i) => i + 1,
                )
            ).map((day) => (
              <button
                type="button"
                key={day}
                aria-pressed={value.days.includes(day)}
                onClick={() => toggle(day)}
              >
                {value.kind === "weekly"
                  ? weekdays[day]
                  : value.calendar === "lunar"
                    ? lunarDay(day)
                    : `${day}日`}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
      {error && (
        <p id="cycle-error" className="field-error">
          {error}
        </p>
      )}

    </>
  );
}

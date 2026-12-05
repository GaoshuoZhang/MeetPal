import type { Cycle } from "../data/types";
import { cycleLabel, lunarDay, weekdays } from "../data/calendar";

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
        <label className="field">
          多久见一次
          <select
            name="cycleKind"
            autoComplete="off"
            value={value.kind}
            onChange={(e) =>
              change({
                kind: e.target.value as Cycle["kind"],
                calendar: "solar",
                days:
                  e.target.value === "weekly"
                    ? [2, 6]
                    : e.target.value === "monthly"
                      ? [15]
                      : [],
              })
            }
          >
            <option value="daily">每天</option>
            <option value="weekly">每周</option>
            <option value="monthly">每月</option>
          </select>
        </label>
      )}
      {value.kind === "monthly" && stage !== "days" ? (
        <label className="field">
          按哪种日历
          <select
            name="cycleCalendar"
            autoComplete="off"
            value={value.calendar}
            onChange={(e) =>
              change({
                ...value,
                calendar: e.target.value as Cycle["calendar"],
                days: value.days.filter((d) => d <= 30),
              })
            }
          >
            <option value="solar">公历</option>
            <option value="lunar">农历</option>
          </select>
        </label>
      ) : null}
      {value.kind !== "daily" && stage !== "schedule" ? (
        <fieldset
          className="cycle-group"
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
      <p className="notice">
        已选：
        {value.days.length || value.kind === "daily"
          ? cycleLabel(value)
          : "请至少选一天"}
      </p>
      {value.kind === "monthly" && stage !== "schedule" ? (
        <details className="muted">
          <summary>遇到小月或闰月怎么办？</summary>
          <p>
            {value.calendar === "lunar"
              ? "农历小月没有三十时跳过当月，闰月也按相同日期见面。"
              : "当月没有所选日期时，会跳过该月。"}
          </p>
        </details>
      ) : null}
    </>
  );
}

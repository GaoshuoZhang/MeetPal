import { VenuePicker } from "./venue-picker";
import type { Venue } from "@meetpal/domain";
import { useRef, useState, type ReactNode } from "react";
import { Field, focusInvalid } from "./field";
import { useApp } from "../data/store";
import { localDate, dateLabel, timestamp, validDate } from "../data/calendar";
import { validTime } from "../data/domain";
import type { Activity } from "../data/types";

export function ReasonForm({
  label,
  submitLabel,
  busy,
  blocked,
  feedback,
  onSubmit,
  children,
}: {
  label: string;
  submitLabel: string;
  busy: boolean;
  blocked: boolean;
  feedback: ReactNode;
  onSubmit: (reason: string) => void;
  children?: ReactNode;
}) {
  const [reason, setReason] = useState(""),
    [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!reason.trim()) {
          setError("请写下具体情况。");
          focusInvalid(form.current);
          return;
        }
        onSubmit(reason.trim());
      }}
    >
      {children}
      <Field name="reason" label={label} error={error}>
        {(attributes) => (
          <textarea
            {...attributes}
            required
            maxLength={500}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(e.target.value.trim() ? "" : "请写下具体情况。");
            }}
          />
        )}
      </Field>
      {feedback}
      <button className="btn" disabled={blocked}>
        {busy ? "正在保存…" : submitLabel}
      </button>
    </form>
  );
}

export type ScheduleValues = {
  date: string;
  time: string;
  duration: string;
  place: string;
  placeLocation?: Venue;
  arrival: string;
  reason: string;
};
export function ScheduleForm({
  activity: a,
  busy,
  blocked,
  feedback,
  onSubmit,
}: {
  activity: Activity;
  busy: boolean;
  blocked: boolean;
  feedback: ReactNode;
  onSubmit: (values: ScheduleValues) => void;
}) {
  const db = useApp(),
    form = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<ScheduleValues>({
    date: a.date,
    time: a.time,
    place: a.place,
    placeLocation: a.placeLocation,
    duration: a.durationHours?.toString() || "",
    arrival: a.arrival || "",
    reason: "",
  });
  const [errors, setErrors] = useState<
    Partial<Record<keyof ScheduleValues, string>>
  >({});
  function validate(v: ScheduleValues) {
    const result: typeof errors = {};
    if (!validDate(v.date) || v.date < localDate(db.now))
      result.date = "请选择今天或之后的有效日期。";
    if (!validTime(v.time) || timestamp(v.date, v.time) <= Date.parse(db.now))
      result.time = "请选择未来的开始时间。";
    if (
      v.duration.trim() &&
      (!Number.isFinite(+v.duration) || +v.duration <= 0 || +v.duration > 999)
    )
      result.duration = "请填写大于0且不超过999的小时数，或留空。";
    if (!v.place) result.place = "请选择集合地点。";
    if (a.destination && (!validTime(v.arrival) || v.arrival < v.time))
      result.arrival = "预计到达时间不能早于开始时间。";
    if (!v.reason.trim()) result.reason = "请写明调整原因，方便邻居重新安排。";
    return result;
  }
  function update(name: keyof ScheduleValues, value: string) {
    const next = { ...values, [name]: value };
    setValues(next);
    if (errors[name])
      setErrors((old) => ({ ...old, [name]: validate(next)[name] }));
  }
  function field(
    name: keyof ScheduleValues,
    label: string,
    type = "text",
    hint?: string,
  ) {
    if (name === "place") return <VenuePicker name="place" label={label} value={values.placeLocation} error={errors.place} onChange={v => {setValues(old => ({...old, place:v.name, placeLocation:v})); setErrors(old => ({...old, place:undefined}));}} />;
    return (
      <Field name={name} label={label} hint={hint} error={errors[name]}>
        {(attrs) =>
          name === "reason" ? (
            <textarea
              {...attrs}
              required
              maxLength={500}
              value={String(values[name] ?? "")}
              onChange={(e) => update(name, e.target.value)}
            />
          ) : (
            <input
              {...attrs}
              type={type}
              required={name !== "duration"}
              min={
                name === "date"
                  ? localDate(db.now)
                  : name === "duration"
                    ? 0.01
                    : undefined
              }
              max={name === "duration" ? 999 : undefined}
              step={name === "duration" ? "any" : undefined}
              value={String(values[name] ?? "")}
              onChange={(e) => update(name, e.target.value)}
            />
          )
        }
      </Field>
    );
  }
  return (
    <form
      ref={form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const all = validate(values),
          fields =
            step === 0
              ? ["date", "time", "duration"]
              : step === 1
                ? ["place", "arrival"]
                : Object.keys(values);
        const selected = Object.fromEntries(
          Object.entries(all).filter(([key]) => fields.includes(key)),
        );
        setErrors(selected);
        if (Object.keys(selected).length) {
          if (step === 2)
            setStep(
              all.date || all.time || all.duration
                ? 0
                : all.place || all.arrival
                  ? 1
                  : 2,
            );
          focusInvalid(form.current);
          return;
        }
        if (step < 2) {
          setStep(step + 1);
          form.current?.closest("dialog")?.scrollTo({ top: 0 });
        } else onSubmit(values);
      }}
    >
      <p className="form-step">
        调整安排 · {step + 1}/3 ·{" "}
        {step === 0 ? "时间" : step === 1 ? "集合地点" : "说明与核对"}
      </p>
      {step === 0 && (
        <>
          {field("date", "活动日期", "date")}
          {field("time", "开始时间", "time")}
          {field(
            "duration",
            "预计时长（选填，小时）",
            "number",
            "不确定可以留空。",
          )}
        </>
      )}
      {step === 1 && (
        <>
          {field("place", "集合地点")}
          {a.destination && field("arrival", "预计到达时间", "time")}
        </>
      )}
      {step === 2 && (
        <>
          {field("reason", "调整原因")}
          <p className="notice">
            {dateLabel(values.date)} {values.time}
            <br />
            {values.place}
            {a.destination && (
              <>
                <br />
                {values.arrival} 到达{a.destination}
              </>
            )}
            <br />
            确认后会通知已报名的邻居。
          </p>
        </>
      )}
      {feedback}
      <div className="actions">
        <button className="btn" disabled={blocked}>
          {busy ? "正在保存…" : step === 2 ? "确认调整并告知大家" : "下一步"}
        </button>
        {step > 0 && (
          <button
            className="btn secondary"
            type="button"
            disabled={busy}
            onClick={() => {
              setStep(step - 1);
              setErrors({});
            }}
          >
            上一步
          </button>
        )}
      </div>
    </form>
  );
}

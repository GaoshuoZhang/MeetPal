import { useId, useState } from "react";
import { Field } from "./field";
export function QuickChoice({
  name,
  label,
  value,
  options,
  onChange,
  error,
  numeric = false,
  optional = false,
}: {
  name: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  error?: string;
  numeric?: boolean;
  optional?: boolean;
}) {
  const errorId = `${useId()}-error`;
  const [custom, setCustom] = useState(
    () => !!value && !options.some((o) => o.value === value),
  );
  return (
    <fieldset
      className={`quick-choice${name === "duration" ? " duration-choice" : name === "capacity" ? " capacity-choice" : ""}`}
      aria-invalid={!custom && error ? true : undefined}
      aria-describedby={!custom && error ? errorId : undefined}
      tabIndex={!custom && error ? -1 : undefined}
    >
      <legend>{label}</legend>
      <div className="quick-options" role="group" aria-label={label}>
        {[
          ...(optional ? [{ value: "", label: "不确定" }] : []),
          ...options,
        ].map((o) => (
          <button
            type="button"
            key={o.value}
            aria-pressed={!custom && value === o.value}
            onClick={() => {
              setCustom(false);
              onChange(o.value);
            }}
          >
            {o.label}
          </button>
        ))}
        {numeric ? (
          <label className="capacity-custom">
            <input aria-label={name === "capacity" ? "自定报名人数" : "自定预计时长"} aria-invalid={custom && error ? true : undefined} aria-describedby={error ? errorId : undefined} name={name} type="number" inputMode={name === "duration" ? "decimal" : "numeric"} min={name === "duration" ? "0.01" : "1"} max={name === "duration" ? "999" : "99"} step={name === "duration" ? "any" : "1"} placeholder="___"
              value={custom ? value : ""}
              onFocus={() => { if (!custom) { setCustom(true); onChange(""); } }}
              onChange={(e) => { setCustom(true); onChange(name === "capacity" && e.target.value === "0" ? "" : e.target.value); }} />
            {name === "duration" ? "小时" : "人"}
          </label>
        ) : <button
          type="button"
          aria-pressed={custom}
          onClick={() => {
            setCustom(true);
            if (options.some((o) => o.value === value)) onChange("");
          }}
        >
          另行说明
        </button>}
      </div>
      {custom && !numeric && (
        <Field name={name} label={`${label}（另行说明）`} error={error}>
          {(attrs) => (
            <input
              {...attrs}
              type={numeric ? "number" : "text"}
              inputMode={numeric ? "decimal" : undefined}
              value={value}
              maxLength={120}
              onChange={(e) => onChange(e.target.value)}
            />
          )}
        </Field>
      )}
      {(!custom || numeric) && error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

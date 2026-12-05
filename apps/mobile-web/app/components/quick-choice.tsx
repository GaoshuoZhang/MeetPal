import { useState } from "react";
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
  const [custom, setCustom] = useState(
    () => !!value && !options.some((o) => o.value === value),
  );
  return (
    <fieldset
      className="quick-choice"
      aria-invalid={!custom && error ? true : undefined}
      tabIndex={!custom && error ? -1 : undefined}
    >
      <legend>{label}</legend>
      <div className="quick-options" role="group" aria-label={label}>
        {[
          ...(optional ? [{ value: "", label: "暂不确定" }] : []),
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
        <button
          type="button"
          aria-pressed={custom}
          onClick={() => {
            setCustom(true);
            if (options.some((o) => o.value === value)) onChange("");
          }}
        >
          另行说明
        </button>
      </div>
      {custom && (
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
      {!custom && error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

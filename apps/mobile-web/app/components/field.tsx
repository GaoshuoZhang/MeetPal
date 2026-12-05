import { useId, type ReactNode } from "react";

export type FieldAttributes = {
  id: string;
  name: string;
  autoComplete: "off";
  "aria-describedby"?: string;
  "aria-invalid"?: true;
};
export function Field({
  name,
  label,
  hideLabel = false,
  hint,
  error,
  children,
}: {
  name: string;
  label: string;
  hideLabel?: boolean;
  hint?: string;
  error?: string;
  children: (attributes: FieldAttributes) => ReactNode;
}) {
  const id = useId();
  const description =
    [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className="field">
      <label htmlFor={id} className={hideLabel ? "sr-only" : undefined}>{label}</label>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
      {children({
        id,
        name,
        autoComplete: "off",
        "aria-describedby": description,
        "aria-invalid": error ? true : undefined,
      })}
      {error && (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      )}
    </div>
  );
}

export function shakeInvalid(container: HTMLElement | null) {
  if (!container) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const titles = new Set<HTMLElement>();
  container.querySelectorAll<HTMLElement>('[aria-invalid="true"], :invalid').forEach(element => {
    const group = element.closest('.field, fieldset');
    let title = group?.querySelector<HTMLElement>(':scope > label, :scope > legend');
    if (title?.classList.contains('sr-only')) title = container.querySelector<HTMLElement>('h1');
    if (title) titles.add(title);
  });
  titles.forEach(title => {
    title.getAnimations().filter(a=>a.id==='invalid-reminder').forEach(a=>a.cancel());
    if(reduced) return;
    const original = getComputedStyle(title).color;
    const animation = title.animate([
      {color:original,transform:'translateX(0)'},
      {color:'#9c3110',transform:'translateX(-3px)',offset:.2},
      {color:'#9c3110',transform:'translateX(3px)',offset:.4},
      {color:original,transform:'translateX(-2px)',offset:.65},
      {color:'#9c3110',transform:'translateX(0)',offset:.8},
      {color:original,transform:'translateX(0)'}
    ],{duration:650,easing:'ease-out'});
    animation.id='invalid-reminder';
  });
}
export function focusInvalid(container: HTMLElement | null) {
  requestAnimationFrame(() => {
    shakeInvalid(container);
    const invalid = container?.querySelector<HTMLElement>('[aria-invalid="true"]');
    // A compound field may mark both its group and its editable control.
    // Focus the control so typing can start immediately; preset groups keep focus.
    const control = invalid?.querySelector<HTMLElement>(
      'input[aria-invalid="true"]:not([disabled]):not([type="hidden"]), textarea[aria-invalid="true"]:not([disabled]), select[aria-invalid="true"]:not([disabled])',
    );
    (control || invalid)?.focus();
  });
}

import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
export function FormFooter({ children, stacked = false }: { children: ReactNode; stacked?: boolean }) {
  // Mount in the navigation commit, before View Transition takes its snapshot.
  // A passive effect inserts the actions after capture, causing an end-frame pop.
  const [target, setTarget] = useState<HTMLElement | null>(() =>
    typeof document === "undefined" ? null : document.getElementById("form-footer"),
  );
  useLayoutEffect(() => { if (!target) setTarget(document.getElementById("form-footer")); }, [target]);
  return target
    ? createPortal(<div className={`wizard-actions${stacked ? " wizard-actions-review" : ""}`}>{children}</div>, target)
    : null;
}

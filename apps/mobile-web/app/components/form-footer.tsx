import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
export function FormFooter({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => setTarget(document.getElementById("form-footer")), []);
  return target
    ? createPortal(<div className="wizard-actions">{children}</div>, target)
    : null;
}

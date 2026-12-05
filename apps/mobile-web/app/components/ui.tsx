import { Icon } from "./icons";
import {
  startTransition,
  ViewTransition,
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LoginForm } from "./login-form";
export { LoginForm } from "./login-form";
import { createPortal } from "react-dom";
import { apiRepository, useApp } from "../data/store";
import type { Database } from "../data/types";
import { AppLink, SharedImage } from "./transitions";

export function Modal({
  title,
  children,
  close,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);
  const outsideDialog = (dialog: HTMLDialogElement, x: number, y: number) => {
    const bounds = dialog.getBoundingClientRect();
    return (
      x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom
    );
  };
  const titleId = useId();
  useLayoutEffect(() => {
    const el = ref.current!;
    const trigger = document.activeElement as HTMLElement | null;
    el.showModal();
    el.querySelector<HTMLElement>(".modal-heading h2")?.focus({
      preventScroll: true,
    });
    return () => {
      el.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onPointerDown={(event) => {
        backdropPress.current =
          event.isPrimary &&
          event.button === 0 &&
          event.target === event.currentTarget &&
          outsideDialog(event.currentTarget, event.clientX, event.clientY);
      }}
      onPointerCancel={() => {
        backdropPress.current = false;
      }}
      onClick={(event) => {
        const dismiss =
          backdropPress.current &&
          event.target === event.currentTarget &&
          outsideDialog(event.currentTarget, event.clientX, event.clientY);
        backdropPress.current = false;
        if (dismiss && !busy) close();
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) close();
      }}
    >
      <div className="modal-heading">
        <h2 id={titleId} tabIndex={-1} autoFocus>
          {title}
        </h2>
        <button
          type="button"
          className="close-button"
          aria-label="关闭弹窗"
          disabled={busy}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>,
    document.body,
  );
}
export function Notice({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return children ? (
    <p className={error ? "error" : "notice"} role={error ? "alert" : "status"}>
      {children}
    </p>
  ) : null;
}
export function Empty({
  title,
  children,
  level = 1,
  login = false,
}: {
  title: string;
  children?: ReactNode;
  level?: 1 | 2;
  login?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const Heading = level === 1 ? "h1" : "h2";
  return (
    <section className="empty">
      <Heading className="form-title">
        {apiRepository.needsSync ? "已保存，最新安排暂时没能显示" : title}
      </Heading>
      {apiRepository.needsSync ? (
        <p>重新加载即可，填写内容还在。</p>
      ) : (
        children
      )}
      {login && (
        <button className="btn" onClick={() => setOpen(true)}>
          登录后查看
        </button>
      )}
      <AppLink className="btn secondary" to="/">
        看看附近的邀约
      </AppLink>
      {open && (
        <Modal title="登录/注册" close={() => setOpen(false)}>
          <LoginForm done={() => setOpen(false)} />
        </Modal>
      )}
    </section>
  );
}
export function Art({
  art,
  cover,
  detail = false,
  id,
}: {
  art: string;
  cover?: string;
  detail?: boolean;
  id?: string;
}) {
  return (
    <div className={`${detail ? "detail-art" : "thumb"}${cover ? " uploaded-cover" : ""}`}>
      {id ? (
        <SharedImage
          id={id}
          src={cover || `/images/${art}.webp`}
          alt=""
          loading="eager"
        />
      ) : (
        <img
          src={cover || `/images/${art}.webp`}
          alt=""
          width={art === "coast" ? 1536 : 510}
          height={art === "coast" ? 456 : 564}
        />
      )}

    </div>
  );
}
export function useAction(onError?: (error: unknown) => boolean | void) {
  const db = useApp();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<null | (() => void)>(null);
  const busy = useRef(false);
  const [working, setWorking] = useState(false);
  async function execute(
    action: (next: Database) => unknown,
    success: string,
    after?: () => void,
  ) {
    if (busy.current) return;
    if (apiRepository.needsSync) {
      setError("已保存，重新加载后即可继续。");
      return;
    }
    busy.current = true;
    setWorking(true);
    setError("");
    setMessage("");
    try {
      await action(apiRepository.snapshot());
      setError("");
      startTransition(() => setMessage(success));
      after?.();
    } catch (e) {
      const handled = onError?.(e);
      setError(
        handled
          ? ""
          : e instanceof Error
            ? e.message
            : "没能完成，请再试一次。",
      );
      setMessage("");
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }
  function run(
    action: (next: Database) => unknown,
    success = "",
    after?: () => void,
  ) {
    if (!db.identity) {
      setPending(() => () => execute(action, success, after));
      return;
    }
    execute(action, success, after);
  }
  const dialog = pending && (
    <Modal title="登录/注册" close={() => setPending(null)}>
      <LoginForm
        done={() => {
          pending();
          setPending(null);
        }}
      />
    </Modal>
  );
  return {
    run,
    message,
    error,
    dialog,
    working,
    blocked: working || apiRepository.needsSync,
    clear: () => {
      setError("");
      setMessage("");
    },
    feedback: (
      <>
        <Notice error>{error}</Notice>
        {message && <ViewTransition default="none" enter="feedback-enter" exit="fade-out"><div className="action-success"><Notice>{message}</Notice></div></ViewTransition>}
        {working && <Notice>正在保存…</Notice>}
        {dialog}
      </>
    ),
  };
}

import {
  useLayoutEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { apiRepository, useApp } from "../data/store";
import type { Database } from "../data/types";
import { AppLink, SharedImage } from "./transitions";

export function Icon({
  name,
}: {
  name: "activities" | "start" | "me" | "back";
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      {name === "activities" ? (
        <>
          <rect x="4" y="5" width="16" height="16" rx="2" />
          <path d="M8 3v4m8-4v4M4 11h16m-11 5h2m3 0h2" />
        </>
      ) : name === "start" ? (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v10M7 12h10" />
        </>
      ) : name === "me" ? (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 22v-3a8 8 0 0 1 16 0v3" />
        </>
      ) : (
        <path d="m15 5-7 7 7 7" />
      )}
    </svg>
  );
}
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
  const titleId = useId();
  useLayoutEffect(() => {
    const el = ref.current!;
    const trigger = document.activeElement as HTMLElement | null;
    el.showModal();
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
          ×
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
        <p>请点上方的“重新加载”查看，不用再填一次。</p>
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
        <Modal title="登录后继续查看" close={() => setOpen(false)}>
          <LoginForm done={() => setOpen(false)} />
        </Modal>
      )}
    </section>
  );
}
export function Art({
  art,
  detail = false,
  id,
}: {
  art: string;
  detail?: boolean;
  id?: string;
}) {
  return (
    <div className={detail ? "detail-art" : "thumb"}>
      {id ? (
        <SharedImage
          id={id}
          src={`/images/${art}.webp`}
          alt=""
          loading="eager"
        />
      ) : (
        <img
          src={`/images/${art}.webp`}
          alt=""
          width={art === "coast" ? 1536 : 510}
          height={art === "coast" ? 456 : 564}
        />
      )}
      <span className="art-label">示意图</span>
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
      setError("已保存。请先点“重新加载”，再继续。");
      return;
    }
    busy.current = true;
    setWorking(true);
    setError("");
    setMessage("");
    try {
      await action(apiRepository.snapshot());
      setError("");
      setMessage(success);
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
    <Modal title="先认识一下您" close={() => setPending(null)}>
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
        <Notice>{message}</Notice>
        {working && <Notice>正在保存，请稍等…</Notice>}
        {dialog}
      </>
    ),
  };
}

export function LoginForm({ done }: { done: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [visible, setVisible] = useState(false);
  const passwordId = useId(),
    usernameHint = useId();
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (busy) return;
        setBusy(true);
        setError("");
        try {
          await apiRepository.login(
            username,
            password,
            mode === "register" ? name : undefined,
          );
          done();
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="form-intro">
        {mode === "login"
          ? "登录后可以加入小队、报名活动，找回自己的安排。"
          : "留一个称呼，之后邻居就知道怎么叫您了。"}
      </p>
      {mode === "register" && (
        <label className="field">
          您的称呼
          <input
            name="nickname"
            autoComplete="nickname"
            value={name}
            maxLength={30}
            required
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      <label className="field">
        账号
        <small id={usernameHint}>3–64位，可用字母、数字、下划线及 . @ -</small>
        <input
          name="username"
          aria-describedby={usernameHint}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="username"
          inputMode="text"
          value={username}
          pattern={"[a-zA-Z0-9_.@\\-]{3,64}"}
          required
          onChange={(e) => setUsername(e.target.value)}
        />
      </label>
      <label className="field">
        密码<small>至少8位，请不要与其他网站共用</small>
        <input
          id={passwordId}
          name="password"
          type={visible ? "text" : "password"}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          minLength={8}
          maxLength={128}
          value={password}
          required
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <button
        className="inline-control"
        type="button"
        aria-controls={passwordId}
        aria-pressed={visible}
        onClick={() => setVisible(!visible)}
      >
        {visible ? "隐藏输入内容" : "显示输入内容"}
      </button>
      <details className="account-help">
        <summary>账号使用说明</summary>
        <p>
          请使用注册时设置的账号登录。账号与显示的称呼可能不同；目前不支持短信或邮箱找回，请妥善保存账号信息。
        </p>
      </details>
      <Notice error>{error}</Notice>
      <div className="actions">
        <button className="btn" disabled={busy}>
          {busy
            ? "请稍等…"
            : mode === "login"
              ? "登录并继续"
              : "创建账号并继续"}
        </button>
        <button
          className="btn quiet"
          type="button"
          disabled={busy}
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setError("");
          }}
        >
          {mode === "login" ? "第一次来，创建账号" : "已有账号，去登录"}
        </button>
      </div>
    </form>
  );
}

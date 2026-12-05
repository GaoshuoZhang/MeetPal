import { Field } from "./field";
import { Icon } from "./icons";
import { useEffect, useRef, useState } from "react";
import { request } from "../data/api";
import { apiRepository, useApp } from "../data/store";
import { Notice } from "./ui";

type Challenge = { challengeId: string; retryAfter: number; expiresIn: number };
type LoginResult =
  | { status: "authenticated"; id: string }
  | { status: "nickname_required"; registrationTicket: string };
export function LoginForm({
  done,
  binding = false,
}: {
  done: () => void;
  binding?: boolean;
}) {
  const [step, setStep] = useState<"phone" | "code" | "name" | "complete">(
    "phone",
  );
  const [phone, setPhone] = useState(""),
    [code, setCode] = useState(""),
    [name, setName] = useState("");
  const [challenge, setChallenge] = useState<Challenge>(),
    [ticket, setTicket] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [deadline, setDeadline] = useState(0),
    [now, setNow] = useState(Date.now());
  const demos = useApp().settings?.demoAccounts || [];
  const working = useRef(false);
  const phoneInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));
  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  async function finish() {
    setStep("complete");
    await apiRepository.refresh();
    done();
  }
  async function send() {
    const result = await request<Challenge>(
      binding ? "/me/phone/challenges" : "/auth/sms/challenges",
      { phone },
    );
    setChallenge(result);
    setCode("");
    setNow(Date.now());
    setDeadline(Date.now() + result.retryAfter * 1000);
    setStep("code");
  }
  async function submit() {
    if (step === "complete") return finish();
    if (step === "phone") return send();
    if (step === "name") {
      await request("/auth/register", {
        registrationTicket: ticket,
        name: name.trim(),
      });
      return finish();
    }
    if (binding) {
      await request("/me/phone", { challengeId: challenge!.challengeId, code });
      return finish();
    }
    const result = await request<LoginResult>("/auth/sms/verify", {
      challengeId: challenge!.challengeId,
      code,
    });
    if (result.status === "nickname_required") {
      setTicket(result.registrationTicket);
      setStep("name");
    } else await finish();
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void run(submit);
      }}
    >
      <p className="form-intro">
        {step === "name"
          ? "起个昵称，让邻居知道怎么称呼您。"
          : step === "code"
            ? `验证码已发送到 ${phone}`
            : step === "complete"
              ? binding
                ? "手机号已更新。"
                : "已登录，正在打开您的安排。"
              : binding
                ? "输入新手机号，验证后即可更换。"
                : "用手机号登录，新朋友验证后就能注册。"}
      </p>
      {step === "phone" && (
        <Field name="phone" label={binding ? "新手机号" : "手机号"}>
          {(attributes) => (
            <div className="phone-input">
              <input
                {...attributes}
                ref={phoneInput}
                type="tel"
                autoComplete="tel-national"
                inputMode="tel"
                pattern="1[3-9][0-9]{9}"
                maxLength={11}
                required
                value={phone}
                onChange={(e) =>
                  setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))
                }
                disabled={busy}
              />
              {phone && (
                <button
                  className="phone-clear"
                  type="button"
                  aria-label={binding ? "清除新手机号" : "清除手机号"}
                  disabled={busy}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setPhone("");
                    setError("");
                    phoneInput.current?.focus({ preventScroll: true });
                  }}
                >
                  <Icon name="clear" />
                </button>
              )}
            </div>
          )}
        </Field>
      )}
      {step === "code" && (
        <>
          <label className="field">
            验证码
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              disabled={busy}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <button
            type="button"
            className="inline-control sms-resend"
            disabled={busy || remaining > 0}
            onClick={() => void run(send)}
          >
            {remaining > 0 ? `${remaining}秒后重新发送` : "重新发送验证码"}
          </button>
        </>
      )}
      {step === "name" && (
        <label className="field">
          昵称
          <input
            name="nickname"
            autoComplete="nickname"
            maxLength={30}
            required
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
      )}
      <Notice error>{error}</Notice>
      <div className="actions">
        <button
          className="btn"
          disabled={busy || (step === "name" && !name.trim())}
        >
          {busy
            ? step === "phone" ? "正在发送…" : "正在验证…"
            : step === "phone"
              ? "发送验证码"
              : step === "name"
                ? "完成注册"
                : step === "code"
                  ? binding
                    ? "确认更换手机号"
                    : "验证并继续"
                  : "继续"}
        </button>
        {(step === "code" || step === "name") && (
          <button
            className="btn quiet"
            type="button"
            disabled={busy}
            onClick={() => {
              setStep("phone");
              setError("");
              setTicket("");
            }}
          >
            重新输入手机号
          </button>
        )}
      </div>
      {!binding && step === "phone" && demos.length > 0 && (
        <div className="demo-logins">
          <p className="muted">演示账户</p>
          {demos.map((d) => (
            <button
              type="button"
              key={d.id}
              className="btn secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await request("/auth/demo-login", { id: d.id });
                  await finish();
                })
              }
            >
              <span>{d.name}</span> <span>· 演示</span>
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

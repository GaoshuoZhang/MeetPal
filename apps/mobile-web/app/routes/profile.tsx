import { useState } from "react";
import { apiRepository, useApp } from "../data/store";
import { request } from "../data/api";
import { Empty, LoginForm, Modal, Notice } from "../components/ui";
import { Avatar, avatarChoices } from "../components/avatar";
import { PageTransition } from "../components/transitions";
export default function Profile() {
  const db = useApp();
  return (
    <PageTransition>
      {db.profile ? (
        <Editor key={db.identity} profile={db.profile} />
      ) : (
        <Empty title="登录后修改个人资料" login />
      )}
    </PageTransition>
  );
}
function Editor({
  profile,
}: {
  profile: NonNullable<ReturnType<typeof useApp>["profile"]>;
}) {
  const [name, setName] = useState(profile.name),
    [avatar, setAvatar] = useState(profile.avatar);
  const [binding, setBinding] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  return (
    <div className="content-pad">
      <h1 className="sr-only">个人资料</h1>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          setMessage("");
          try {
            await request(
              "/me/profile",
              { name: name.trim(), avatar },
              { method: "PATCH" },
            );
            await apiRepository.refresh();
            setMessage("个人资料已保存。");
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Avatar value={avatar} />
        <fieldset className="avatar-picker">
          <legend>选择头像</legend>
          {avatarChoices.map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="avatar"
                value={value}
                checked={avatar === value}
                onChange={() => setAvatar(value)}
                disabled={busy}
              />
              <Avatar value={value} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          昵称
          <input
            name="nickname"
            autoComplete="nickname"
            value={name}
            maxLength={30}
            required
            onChange={(e) => setName(e.target.value)}
            disabled={busy}
          />
        </label>
        <Notice error>{error}</Notice>
        <Notice>{message}</Notice>
        <button className="btn" disabled={busy || !name.trim()}>
          {busy ? "正在保存…" : "保存资料"}
        </button>
      </form>
      <div className="profile-phone">
        <h2 className="section-heading">手机号</h2>
        <p>{profile.phone || (profile.isDemo ? "演示账号" : "尚未绑定")}</p>
        {!profile.isDemo && (
          <button className="btn secondary" onClick={() => setBinding(true)}>
            {profile.phone ? "更换手机号" : "绑定手机号"}
          </button>
        )}
      </div>
      {binding && (
        <Modal title="更换手机号" close={() => setBinding(false)}>
          <LoginForm
            binding
            done={() => {
              setBinding(false);
              setMessage("手机号已更新。");
            }}
          />
        </Modal>
      )}
    </div>
  );
}

import { UnreadBadge } from "../components/unread-badge";
import { UpcomingMeetings } from "../components/upcoming-meetings";
import { useApp, apiRepository } from "../data/store";
import { useState } from "react";
import { LoginForm, Modal, Notice } from "../components/ui";
import { residentName } from "../data/store";
import { AppLink, PageTransition } from "../components/transitions";
import { Avatar } from "../components/avatar";
import { BellOutlined } from "@ant-design/icons";
import { MyTeamsContent } from "./my-teams";
import { RecordsContent } from "./records";
export default function Me() {
  const db = useApp();
  const [login, setLogin] = useState(false),
    [loggingOut, setLoggingOut] = useState(false),
    [error, setError] = useState("");
  return (
    <PageTransition>
      <div className="content-pad me-hub">
        <div className="person">
          {db.identity ? (
            <AppLink className="person-profile" to="/me/profile" aria-label={`${residentName(db.identity)}，编辑个人资料`}>
              <Avatar value={db.profile?.avatar} />
              <h1>{residentName(db.identity)}</h1>
            </AppLink>
          ) : (
            <div className="person-copy">
              <h1>先看看附近的邀约</h1>
              <p className="muted">登录后，找回您的活动和小队。</p>
            </div>
          )}
          <AppLink className="person-notices" to="/me/notices" aria-label="通知">
            <BellOutlined aria-hidden="true" /><UnreadBadge />
          </AppLink>
        </div>
        {!db.identity && (
          <button className="btn" onClick={() => setLogin(true)}>
            登录/注册
          </button>
        )}
        {db.identity && (
          <>
            <UpcomingMeetings />
            <section className="me-section" aria-labelledby="me-teams-title">
              <h2 id="me-teams-title">我的小队</h2>
              <MyTeamsContent embedded />
            </section>
            <section className="me-section" aria-labelledby="me-records-title">
              <h2 id="me-records-title">活动记录</h2>
              <RecordsContent embedded />
            </section>
          </>
        )}
        <Notice error>{error}</Notice>
        {db.identity && (
          <button
            className="btn secondary logout-action"
            disabled={loggingOut}
            onClick={async () => {
              setLoggingOut(true); setError("");
              try { await apiRepository.logout(); }
              catch (e) { setError(e instanceof Error ? e.message : "退出未完成，请重试。"); }
              finally { setLoggingOut(false); }
            }}
          >
            {loggingOut ? "正在退出…" : "退出登录"}
          </button>
        )}
        {login && (
          <Modal title="登录/注册" close={() => setLogin(false)}>
            <LoginForm done={() => setLogin(false)} />
          </Modal>
        )}
      </div>
    </PageTransition>
  );
}

import { UnreadBadge } from "../components/unread-badge";
import { UpcomingMeetings } from "../components/upcoming-meetings";
import { Icon } from "../components/icons";
import { useApp, apiRepository } from "../data/store";
import { useState } from "react";
import { LoginForm, Modal, Notice } from "../components/ui";
import { residentName } from "../data/store";
import { records } from "../data/domain";
import { AppLink, PageTransition } from "../components/transitions";
import { Avatar } from "../components/avatar";
import { CalendarOutlined, TeamOutlined, BellOutlined } from "@ant-design/icons";
export default function Me() {
  const db = useApp(),
    teams = db.teams.filter((t) => t.members[db.identity]);
  const [login, setLogin] = useState(false),
    [loggingOut, setLoggingOut] = useState(false),
    [error, setError] = useState("");
  const activityCount = records(db).length;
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
        <AppLink className="nav-card hub-card" to="/me/teams">
          <span className="hub-icon" aria-hidden="true"><TeamOutlined /></span>
          <span className="hub-copy">
            <b>我的小队</b><span>{db.identity ? `已加入 ${teams.length} 个小队` : "固定伙伴，按计划相聚"}</span>
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>
        <AppLink className="nav-card hub-card" to="/me/records">
          <span className="hub-icon" aria-hidden="true"><CalendarOutlined /></span>
          <span className="hub-copy">
            <b>活动记录</b><span>{db.identity ? `已报名或发起 ${activityCount} 场活动` : "报名和发起的活动"}</span>
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>
        <UpcomingMeetings />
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

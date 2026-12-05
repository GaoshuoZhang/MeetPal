import { Icon } from "../components/icons";
import { useApp, apiRepository } from "../data/store";
import { useState } from "react";
import { LoginForm, Modal, Notice } from "../components/ui";
import { residentName } from "../data/store";
import { records } from "../data/domain";
import { AppLink, PageTransition } from "../components/transitions";
import { Avatar } from "../components/avatar";
export default function Me() {
  const db = useApp(),
    teams = db.teams.filter((t) => t.members[db.identity]);
  const [login, setLogin] = useState(false),
    [error, setError] = useState("");
  return (
    <PageTransition>
      <div className="content-pad">
        <div className="person">
          {db.identity && <Avatar value={db.profile?.avatar} />}
          <h1>
            {db.identity ? residentName(db.identity) : "先看看附近的邀约"}
          </h1>
          <p className="muted">
            {db.identity
              ? "下次见面，在这里找回。"
              : "公开计划不用登录也能查看。"}
          </p>
        </div>
        {db.identity && (
          <AppLink className="btn secondary" to="/me/profile">
            编辑个人资料
          </AppLink>
        )}
        {!db.identity && (
          <button className="btn" onClick={() => setLogin(true)}>
            登录/注册
          </button>
        )}
        <AppLink className="nav-card" to="/me/teams">
          <span>
            <b>我的小队</b>固定伙伴，下次照常见
            {teams.length ? ` · ${teams.length}个小队` : ""}
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>
        <AppLink className="nav-card" to="/me/records">
          <span>
            <b>活动记录</b>我报名或发起的单次活动
            {records(db).length ? ` · ${records(db).length}场` : ""}
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>
        <h2 className="section-heading">需要时，在这里找</h2>
        <AppLink className="nav-card" to="/me/notices">
          <span>
            <b>消息与反馈</b>安排变化、反馈回执和处理进展
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>
        <Notice error>{error}</Notice>
        {db.identity && (
          <button
            className="btn quiet"
            onClick={() =>
              void apiRepository.logout().catch((e) => setError(e.message))
            }
          >
            退出登录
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

import { Icon } from "../components/icons";
import { CalendarOutlined, TeamOutlined } from "@ant-design/icons";
import { PageTransition, AppLink } from "../components/transitions";
export default function Start() {
  return (
    <PageTransition>
      <div className="content-pad start-hub">
        <h1 className="form-title">约大家一起</h1>
        <p className="form-intro">想偶尔约一次，还是固定相聚？</p>
        <AppLink className="nav-card hub-card" to="/start/activity">
          <span className="hub-icon" aria-hidden="true"><CalendarOutlined /></span>
          <span className="hub-copy">
            <b>发起一次活动</b><span>约好一天，大家报名参加</span>
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>
        <AppLink className="nav-card hub-card" to="/start/team">
          <span className="hub-icon" aria-hidden="true"><TeamOutlined /></span>
          <span className="hub-copy">
            <b>建一个长期小队</b><span>固定相聚，按计划见面</span>
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>

      </div>
    </PageTransition>
  );
}

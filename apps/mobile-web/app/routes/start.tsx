import { Icon } from "../components/icons";
import { PageTransition, AppLink } from "../components/transitions";
export default function Start() {
  return (
    <PageTransition>
      <div className="content-pad">
        <h1 className="form-title">约大家一起</h1>
        <p className="form-intro">想偶尔约一次，还是固定相聚？</p>
        <AppLink className="nav-card" to="/start/activity">
          <span>
            <b>发起一次活动</b>约好一天，大家报名参加
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>
        <AppLink className="nav-card" to="/start/team">
          <span>
            <b>建一个长期小队</b>固定时间和地点，按计划相聚
          </span>
          <span className="chevron" aria-hidden="true">
            <Icon name="next" />
          </span>
        </AppLink>
        <p className="muted" style={{ marginTop: 28 }}>
          选好后，分几步填写。发布前还可以核对和修改。
        </p>
      </div>
    </PageTransition>
  );
}

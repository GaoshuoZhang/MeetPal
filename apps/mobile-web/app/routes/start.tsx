import { ArrowRightOutlined, AudioOutlined } from "@ant-design/icons";
import { PageTransition, AppLink } from "../components/transitions";
import { useApp } from "../data/store";
import { FormFooter } from "../components/form-footer";

const invitations = [
  { href: "/start/activity", image: "/images/start-outing.webp", title: "发起一次活动", description: "选个日子，约大家一起做点事", action: "发起活动", tone: "outing" },
  { href: "/start/team", image: "/images/start-neighbors.webp", title: "建一个小队", description: "约好固定时间，让相聚成为习惯", action: "创建小队", tone: "neighbors" },
];

export default function Start() {
  const db = useApp();
  return <PageTransition>
    <div className="content-pad start-hub">
      <h1 className="form-title">约大家一起</h1>
      <p className="form-intro">想偶尔约一次，还是固定相聚？</p>
      <div className="start-invitations">
        {invitations.map(item => <AppLink key={item.href} className={`start-invitation start-${item.tone}`} to={item.href} aria-label={item.title}>
          <img className="start-scene" src={item.image} alt="" width={1200} height={400}/>
          <div className="start-invitation-body">
            <h2>{item.title}</h2>
            <p className="start-description">{item.description}</p>
            <div className="start-invitation-foot">
              <span className="start-action">{item.action}<ArrowRightOutlined aria-hidden="true"/></span>
            </div>
          </div>
        </AppLink>)}
      </div>
    </div>
    {db.settings?.aiInvitation?.enabled && <FormFooter><AppLink className="btn voice-start-button" to="/start/voice"><AudioOutlined aria-hidden="true" /> 用语音发起活动</AppLink></FormFooter>}
  </PageTransition>;
}

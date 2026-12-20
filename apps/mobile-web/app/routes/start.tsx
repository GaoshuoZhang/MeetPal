import { ArrowRightOutlined, AudioOutlined } from "@ant-design/icons";
import { PageTransition, AppLink } from "../components/transitions";
import { useApp } from "../data/store";
import { requestVoiceInvitationStart } from "../data/ai-invitation";

const invitations = [
  { href: "/start/activity", image: "/images/start-outing.webp", kind: "约一次", title: "发起一次活动", description: "选个日子，约大家一起做点事", examples: "散步 · 看展 · 一起出游", action: "发起活动", tone: "outing" },
  { href: "/start/team", image: "/images/start-neighbors.webp", kind: "常相聚", title: "建一个小队", description: "约好固定时间，让相聚成为习惯", examples: "喝茶 · 下棋 · 每周锻炼", action: "创建小队", tone: "neighbors" },
];

export default function Start() {
  const db = useApp();
  return <PageTransition>
    <div className="content-pad start-hub">
      <h1 className="form-title">约大家一起</h1>
      <p className="form-intro">想偶尔约一次，还是固定相聚？</p>
      {db.settings?.aiInvitation?.enabled && <section className="voice-start-panel">
        <h2>跟老友帮说话，就能发邀约</h2>
        <p>告诉我您的想法，缺什么我会继续问您。</p>
        <AppLink className="btn" to="/start/voice" onClick={event => {
          if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
            requestVoiceInvitationStart();
        }}><AudioOutlined aria-hidden /> 开始语音对话</AppLink>
      </section>}
      <div className="start-invitations">
        {invitations.map(item => <AppLink key={item.href} className={`start-invitation start-${item.tone}`} to={item.href} aria-label={item.title}>
          <img className="start-scene" src={item.image} alt="" width={1200} height={400}/>
          <div className="start-invitation-body">
            <span className="start-kind">{item.kind}</span>
            <h2>{item.title}</h2>
            <p className="start-description">{item.description}</p>
            <div className="start-invitation-foot">
              <span className="start-examples">{item.examples}</span>
              <span className="start-action">{item.action}<ArrowRightOutlined aria-hidden="true"/></span>
            </div>
          </div>
        </AppLink>)}
      </div>
    </div>
  </PageTransition>;
}

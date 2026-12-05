import { useApp, apiRepository } from "../data/store";
import { useEffect, useRef, useState } from "react";

import { PageTransition, AppLink } from "../components/transitions";
import { Empty } from "../components/ui";
import { readNotices } from "../data/domain";
import { BellOutlined, RightOutlined } from "@ant-design/icons";
export default function Notices() {
  useEffect(()=>{void apiRepository.refreshInBackground();},[]);
  const db=useApp(), attempted=useRef(""), [error,setError]=useState("");
  const notices=db.notices.filter(n=>n.userId===db.identity).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  const unread=notices.filter(n=>!n.readAt);
  const unreadKey=db.identity+":"+unread.map(n=>n.id).sort().join(",");
  useEffect(()=>{
    if(!db.identity || !unread.length || attempted.current===unreadKey) return;
    attempted.current=unreadKey;
    void readNotices(db,unread.map(n=>n.id)).catch(()=>setError("未能同步已读状态，请稍后重新进入通知页面。"));
  },[unreadKey]);
  return <PageTransition><div className="content-pad notifications-page">
    <div className="notifications-heading"><h1>通知</h1></div>
    {error && <p role="alert">{error}</p>}
    {!db.identity?<Empty level={2} login title="登录后查看通知"/>:!notices.length?<Empty level={2} title="暂无通知"/>:
    <ul className="notification-cards">{notices.map(n=><li key={n.id} className={n.readAt?'':'is-unread'}>
      <div className="notification-meta"><BellOutlined aria-hidden="true"/><time dateTime={n.at}>{new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(n.at))}</time>{!n.readAt&&<span className="notification-unread">未读</span>}</div>
      <h2>{n.title}</h2><p className="notification-body">{n.body}</p>
      <AppLink className="notification-open" to={n.href}>查看详情<RightOutlined aria-hidden="true"/></AppLink>
    </li>)}</ul>}
  </div></PageTransition>;
}

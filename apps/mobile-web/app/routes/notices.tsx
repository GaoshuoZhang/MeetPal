import { useApp, apiRepository } from "../data/store";
import { useEffect } from "react";
import { AppLink, PageTransition } from "../components/transitions";
import { Empty } from "../components/ui";
export default function Notices() {
  useEffect(() => {
    void apiRepository.refreshInBackground();
  }, []);
  const db = useApp(),
    notices = db.notices
      .filter((n) => n.userId === db.identity)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return (
    <PageTransition>
      <div className="content-pad">
        <h1 className="form-title">消息与反馈</h1>
        {!db.identity ? (
          <Empty level={2} login title="登录后查看消息与反馈">
            <p>安排变化和反馈回执会保存在您的账号中。</p>
          </Empty>
        ) : notices.length ? (
          <ul className="notice-list">
            {notices.map((n) => (
              <li key={n.id}>
                <p className="muted">
                  <time dateTime={n.at}>
                    {new Intl.DateTimeFormat("zh-CN", {
                      timeZone: "Asia/Shanghai",
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false,
                    }).format(new Date(n.at))}
                  </time>
                </p>
                <h2>{n.title}</h2>
                <p>{n.body}</p>
                <AppLink to={n.href} className="inline-link">
                  查看相关安排
                </AppLink>
              </li>
            ))}
          </ul>
        ) : (
          <Empty level={2} title="暂时没有新消息">
            <p>安排有变化或反馈有回复时，会在这里告诉您。</p>
          </Empty>
        )}
      </div>
    </PageTransition>
  );
}

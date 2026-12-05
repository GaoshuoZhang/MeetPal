import { useApp, apiRepository } from "../data/store";
import { useEffect } from "react";
import { records } from "../data/domain";
import { RecordCard } from "../components/cards";
import { Empty } from "../components/ui";
import { PageTransition } from "../components/transitions";
export default function Records() {
  useEffect(() => {
    void apiRepository.refreshInBackground();
  }, []);
  const db = useApp(),
    list = records(db);
  return (
    <PageTransition>
      <div className="content-pad">
        <h1 className="sr-only">活动记录</h1>
        <p className="muted" style={{ marginBottom: 18 }}>
          已经参加和即将参加的活动，都在这里。
        </p>
        {!db.identity ? (
          <Empty level={2} login title="登录后查看活动记录">
            <p>登录报名或发起活动时使用的账号，即可找回安排。</p>
          </Empty>
        ) : list.length ? (
          list.map((a) => <RecordCard key={a.id} activity={a} />)
        ) : (
          <Empty level={2} title="还没有活动记录">
            <p>报名或发起一次活动后，会合安排会保存在这里。</p>
          </Empty>
        )}
      </div>
    </PageTransition>
  );
}

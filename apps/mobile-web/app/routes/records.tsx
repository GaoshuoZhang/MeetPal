import { useApp, apiRepository } from "../data/store";
import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { records } from "../data/domain";
import { defaultRecordTab } from "../data/record-tabs";
import { RecordCard } from "../components/cards";
import { Empty } from "../components/ui";
import { PageTransition } from "../components/transitions";
export function RecordsContent({ embedded = false }: { embedded?: boolean }) {
  useEffect(() => {
    void apiRepository.refreshInBackground();
  }, []);
  const [params, setParams] = useSearchParams();
  const db = useApp(), allRecords = records(db);
  const requested = params.get("tab");
  const selected = requested === "hosted" || requested === "joined"
    ? requested : defaultRecordTab(allRecords, db.identity, db.now);
  const tabs = [{ key: "joined", label: "我参加的" }, { key: "hosted", label: "我发起的" }] as const;
  function selectTab(key: string) {
    setParams(previous => { const next = new URLSearchParams(previous); next.set("tab", key); return next; }, { replace: true, preventScrollReset: true });
  }
  const list = allRecords.filter(a => selected === "hosted" ? a.hostId === db.identity : a.hostId !== db.identity && !!a.registrations[db.identity]);
  return (
      <div className={embedded ? "records-page" : "content-pad records-page"}>
        {!embedded && <h1 className="sr-only">活动记录</h1>}
        <div className="calendar-tabs records-tabs" role="tablist" aria-label="活动记录分类">
          {tabs.map((tab, index) => <button key={tab.key} type="button" role="tab" id={`records-${tab.key}`}
            aria-selected={selected === tab.key} aria-controls="records-panel" tabIndex={selected === tab.key ? 0 : -1}
            onClick={() => selectTab(tab.key)} onKeyDown={event => {
              if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
              event.preventDefault();
              const next = tabs[event.key === "Home" ? 0 : event.key === "End" ? 1 : 1-index];
              selectTab(next.key); document.getElementById(`records-${next.key}`)?.focus();
            }}>{tab.label}</button>)}
        </div>
        <div role="tabpanel" id="records-panel" aria-labelledby={`records-${selected}`} tabIndex={0}>
        {!db.identity ? (
          <Empty level={2} login title="登录后查看活动记录" />
        ) : list.length ? (
          list.map((a) => <RecordCard key={a.id} activity={a} />)
        ) : (
          <Empty level={2} title={selected === "hosted" ? "还没有发起活动" : "还没有参加活动"} />
        )}
        </div>
      </div>
  );
}

export default function Records() {
  return <PageTransition><RecordsContent /></PageTransition>;
}

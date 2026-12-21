import { useApp, apiRepository } from "../data/store";
import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { records } from "../data/domain";
import { defaultRecordTab } from "../data/record-tabs";
import { RecordCard } from "../components/cards";
import { Empty } from "../components/ui";
import { PageTransition } from "../components/transitions";
export default function Records() {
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
    setParams(previous => { const next = new URLSearchParams(previous); next.set("tab", key); next.delete("page"); return next; }, { replace: true, preventScrollReset: true });
  }
  const list = allRecords.filter(a => selected === "hosted" ? a.hostId === db.identity : a.hostId !== db.identity && !!a.registrations[db.identity]);
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize));
  const requestedPage = Number(params.get("page"));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, pageCount) : 1;
  function selectPage(value: number) {
    setParams(previous => { const next = new URLSearchParams(previous); next.set("tab", selected); next.set("page", String(value)); return next; }, { replace: true, preventScrollReset: true });
    document.querySelector(".screen-content")?.scrollTo({ top: 0, behavior: "auto" });
  }
  return (
    <PageTransition>
      <div className="content-pad records-page">
        <h1 className="sr-only">活动记录</h1>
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
          list.slice((page - 1) * pageSize, page * pageSize).map((a) => <RecordCard key={a.id} activity={a} />)
        ) : (
          <Empty level={2} title={selected === "hosted" ? "还没有发起活动" : "还没有参加活动"} />
        )}
        </div>
        {db.identity && pageCount > 1 && <nav className="records-pagination" aria-label="活动记录分页">
          <button type="button" className="btn secondary" disabled={page === 1} onClick={() => selectPage(page - 1)}>上一页</button>
          <span aria-live="polite">{page} / {pageCount}</span>
          <button type="button" className="btn secondary" disabled={page === pageCount} onClick={() => selectPage(page + 1)}>下一页</button>
        </nav>}
      </div>
    </PageTransition>
  );
}

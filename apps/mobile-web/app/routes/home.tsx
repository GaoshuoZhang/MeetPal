import { useMemo, useState } from "react";
import { todayLabels } from "../data/calendar";
import { useApp } from "../data/store";
import { discover, sortInvitations } from "../data/discovery";
import { SwapOutlined } from "@ant-design/icons";
import { DateCard } from "../components/cards";
import { PageTransition } from "../components/transitions";

const shortPlaceName = (name: string) =>
  name.replace(/(?:特别行政区|[市县区])$/, "");

export default function Home() {
  const db = useApp();
  const { teams, activities, discoveryIds, now } = db;
  const precise = db.geo?.mode === "precise";
  const scopeKey = `${db.identity}:${db.geo?.mode}:${db.geo?.city}:${db.discoveryCity}:${!!db.discoveryFallback}`;
  const [sorting, setSorting] = useState<{
    key: string;
    mode: "time" | "distance";
  }>({ key: "", mode: "time" });
  const mode = precise
    ? sorting.key === scopeKey
      ? sorting.mode
      : db.discoveryFallback
        ? "distance"
        : "time"
    : "time";
  const list = useMemo(
    () =>
      sortInvitations(
        discover({ teams, activities, discoveryIds, now }).filter(
          (item) => item.kind !== "team" || !item.item.members[db.identity],
        ),
        mode,
        now,
      ),
    [teams, activities, discoveryIds, now, db.identity, mode],
  );
  const today = todayLabels(now);
  const currentPlace = shortPlaceName(db.geo?.city || "附近");
  const invitationPlace = shortPlaceName(
    db.discoveryCity || db.geo?.city || "附近",
  );
  const pageKey = `${scopeKey}:${mode}`;
  const [paging, setPaging] = useState({ key: pageKey, page: 1 });
  const pages = Math.max(1, Math.ceil(list.length / 20));
  const page = Math.min(paging.key === pageKey ? paging.page : 1, pages);
  function changePage(next: number) {
    setPaging({ key: pageKey, page: next });
    document.querySelector(".screen-content")?.scrollTo({ top: 0 });
  }
  return (
    <PageTransition>
      <div className="discovery-feed">
        <h1 className="sr-only">活动</h1>
        {list.length > 0 && (
          <div className="content-pad discovery-heading">
            <time className="today-calendar" dateTime={today.date}>
              <span>{today.solar}</span>
              {" · "}
              <span>{today.lunar}</span>
              {" · "}
              <span>{today.weekday}</span>
            </time>
            <div className="discovery-title-row">
              <h2 className="form-title discovery-title">
                {db.discoveryFallback
                  ? `${currentPlace}清宁，不妨看看${invitationPlace}`
                  : `在${invitationPlace}，邀请您来`}
              </h2>
              {precise && (
                <button
                  className="sort-toggle"
                  type="button"
                  aria-label={`当前按${mode === "time" ? "即将发生" : "离我最近"}排序，切换为${mode === "time" ? "离我最近" : "即将发生"}`}
                  onClick={() => {
                    setSorting({
                      key: scopeKey,
                      mode: mode === "time" ? "distance" : "time",
                    });
                    document
                      .querySelector(".screen-content")
                      ?.scrollTo({ top: 0 });
                  }}
                >
                  <SwapOutlined aria-hidden />
                  {mode === "time" ? "即将发生" : "离我最近"}
                </button>
              )}
            </div>
          </div>
        )}
        {list.length ? (
          list
            .slice((page - 1) * 20, page * 20)
            .map((item) => <DateCard key={item.item.id} invitation={item} />)
        ) : (
          <section className="content-pad">
            <h2 className="form-title">
              {db.location === "none"
                ? "先选择您所在的城市"
                : "这里还没有新的邀约"}
            </h2>
            <p className="form-intro">
              {db.location === "none"
                ? "点右上角的城市入口，定位附近或选择城市，就能看到当地的邀约。"
                : "可以从右上角换个城市看看，也可以从「发起」约邻居一起。"}
            </p>
          </section>
        )}
        {pages > 1 && (
          <nav className="feed-pagination" aria-label="邀约分页">
            <button
              className="btn secondary"
              disabled={page === 1}
              onClick={() => changePage(page - 1)}
            >
              上一页
            </button>
            <span aria-live="polite">
              {page} / {pages}
            </span>
            <button
              className="btn secondary"
              disabled={page === pages}
              onClick={() => changePage(page + 1)}
            >
              下一页
            </button>
          </nav>
        )}
      </div>
    </PageTransition>
  );
}

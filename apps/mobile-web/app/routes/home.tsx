import { HeaderControls } from "../components/header-controls";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router";
import { todayLabels } from "../data/calendar";
import { useApp, apiRepository } from "../data/store";
import { discover, sortInvitations } from "../data/discovery";
import { SwapOutlined, LoadingOutlined } from "@ant-design/icons";
import { DateCard } from "../components/cards";
import { PageTransition } from "../components/transitions";

const shortPlaceName = (name: string) =>
  name.replace(/(?:特别行政区|[市县区])$/, "");
const PAGE_SIZE = 10;
type FeedView = {
  sorting: { key: string; mode: "time" | "distance" };
  paging: { key: string; page: number };
};
// Restore the same cards before the return snapshot is captured. A new visit
// has a different history key and starts from page one.
const historyViews = new Map<string, FeedView>();

export default function Home() {
  const location = useLocation();
  const savedView = historyViews.get(location.key);
  const db = useApp();
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const locationStatus = apiRepository.locationStatus;
  const locationBusy = ["locating", "retrying", "loading"].includes(locationStatus);
  const { teams, activities, discoveryIds, now } = db;
  const precise = db.geo?.mode === "precise";
  const scopeKey = `${db.identity}:${db.geo?.mode}:${db.geo?.city}:${db.discoveryCity}:${!!db.discoveryFallback}`;
  const [sorting, setSorting] = useState<{
    key: string;
    mode: "time" | "distance";
  }>(() => savedView?.sorting || { key: "", mode: "time" });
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
  const [paging, setPaging] = useState(() => savedView?.paging || { key: pageKey, page: 1 });
  useEffect(() => {
    historyViews.set(location.key, { sorting, paging });
    if (historyViews.size > 40) historyViews.delete(historyViews.keys().next().value!);
  }, [location.key, sorting, paging]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(paging.key === pageKey ? paging.page : 1, pages);
  function changePage(next: number) {
    setPaging({ key: pageKey, page: next });
    document.querySelector(".screen-content")?.scrollTo({ top: 0 });
  }
  return (
    <PageTransition>
      <div className="discovery-feed">
        <h1 className="sr-only">活动</h1>
        {(
          <div className="content-pad discovery-heading">
            <div className="discovery-date-row"><time className="today-calendar" dateTime={today.date}>
              <span>{today.solar}</span>
              {" · "}
              <span>{today.lunar}</span>
              {" · "}
              <span>{today.weekday}</span>
            </time><HeaderControls cityOnly /></div>
            {list.length > 0 && <div className="discovery-title-row">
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
            </div>}
          </div>
        )}
        {list.length ? (
          list
            .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
            .map((item) => <DateCard key={item.item.id} invitation={item} />)
        ) : (
          <section className={`content-pad${db.location === "none" ? " location-guidance" : ""}`}>
            {db.location === "none" && locationBusy && <LoadingOutlined className="location-loading-icon" aria-hidden spin />}
            <h2 className="form-title">
              {db.location === "none"
                ? locationStatus === "loading" ? "正在加载附近邀约" : locationBusy ? "正在确认城市" : "选择城市，查看邀约"
                : "这里还没有新的邀约"}
            </h2>
            <p className="form-intro" role={db.location === "none" ? "status" : undefined}>
              {db.location === "none"
                ? locationStatus === "loading" ? "位置已确认，邀约加载好后会自动显示。"
                  : locationStatus === "retrying" ? "还未确定位置，正在重试。您也可以先选择城市。"
                  : locationBusy ? "请稍候，找到后会自动展示邀约。您也可以先选择城市。"
                  : "暂时未能定位。请在上方选择城市，或重新定位。"
                : "换个城市看看，或发起一次邀约。"}
            </p>
          </section>
        )}
        {!list.length && db.location === "none" && (
          <div className="location-retry">
            <button type="button" className="btn secondary" disabled={locating || locationBusy} onClick={async () => {
              setLocating(true); setLocationError("");
              try { await apiRepository.locate(2); }
              catch (error) { setLocationError(error instanceof Error ? error.message : "暂时无法获取位置，请重试。"); }
              finally { setLocating(false); }
            }}>{locating || locationBusy ? "正在加载…" : "重新定位"}</button>
            {locationError && <p role="alert">{locationError}</p>}
          </div>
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

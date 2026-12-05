import {
  startTransition,
  addTransitionType,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router";
import { Icon, Notice } from "./ui";
import { apiRepository, useApp } from "../data/store";
import { HeaderControls } from "./header-controls";

const positions = new Map<string, number>();
function pageTitle(path: string) {
  if (path === "/start") return "发起一个邀约";
  if (path === "/me") return "我的";
  if (path === "/me/teams") return "我的小队";
  if (path === "/me/records") return "活动记录";
  if (path === "/me/notices") return "消息与反馈";
  if (path.startsWith("/manage/")) return "本场管理";
  if (path.startsWith("/me/records/")) return "本场记录";
  if (path.endsWith("/edit")) return "修改小队资料";
  if (path.startsWith("/teams/")) return "小队计划";
  if (path.startsWith("/activities/")) return "活动详情";
  if (path === "/start/team") return "创建小队";
  if (path === "/start/activity") return "发起活动";
  return "老友来";
}
export default function Shell() {
  const location = useLocation(),
    navigate = useNavigate(),
    navigationType = useNavigationType();
  const content = useRef<HTMLElement>(null),
    db = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [result, setResult] = useState<{ key: string; message: string } | null>(
    null,
  );
  const home = location.pathname === "/",
    top = ["/", "/start", "/me"].includes(location.pathname);
  const composing =
    /^\/start\/(team|activity)$/.test(location.pathname) ||
    location.pathname.endsWith("/edit");
  useLayoutEffect(() => {
    const el = content.current!;
    el.scrollTop =
      navigationType === "POP" ? positions.get(location.key) || 0 : 0;
    const title = el.querySelector<HTMLElement>("h1");
    title?.setAttribute("tabindex", "-1");
    title?.focus({ preventScroll: true });
    document.title = `${pageTitle(location.pathname)} · 老友来`;
  }, [location.key, location.pathname, navigationType]);
  useEffect(() => {
    setResult(
      location.state?.result
        ? { key: location.key, message: location.state.result }
        : null,
    );
  }, [location.key]);
  const selectedTab =
    location.pathname.startsWith("/me") ||
    location.pathname.startsWith("/manage")
      ? "/me"
      : location.pathname.startsWith("/start")
        ? "/start"
        : "/";
  function back() {
    startTransition(() => {
      if (window.history.state?.idx > 0) void navigate(-1);
      else {
        addTransitionType("nav-back");
        return navigate(
          location.pathname.startsWith("/me") ||
            location.pathname.startsWith("/manage")
            ? "/me"
            : "/",
        );
      }
    });
  }
  return (
    <div className="app">
      <a className="skip-link" href="#page-content">
        跳到主要内容
      </a>
      <header
        className="app-header"
        style={{ viewTransitionName: "app-header" }}
      >
        {home ? (
          <Link to="/" className="brand" aria-label="老友来首页">
            <img src="/images/logo.svg" alt="" width={34} height={34} />
            老友来
          </Link>
        ) : (
          <>
            {!top && (
              <button
                className="back"
                onClick={back}
                aria-label={composing ? "退出填写" : "返回"}
              >
                <Icon name="back" />
                <span className="back-label">
                  {composing ? "退出填写" : "返回"}
                </span>
              </button>
            )}
            <span className="page-name">{pageTitle(location.pathname)}</span>
          </>
        )}
        <HeaderControls />
      </header>
      <main
        ref={content}
        id="page-content"
        tabIndex={-1}
        className="screen-content"
        onScroll={(e) => positions.set(location.key, e.currentTarget.scrollTop)}
      >
        {apiRepository.warning && (
          <div className="sync-status">
            <Notice>{apiRepository.warning}</Notice>
            <button
              className="btn secondary"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await apiRepository.refresh();
                } catch {
                } finally {
                  setRefreshing(false);
                }
              }}
            >
              {refreshing ? "正在更新…" : "重新加载"}
            </button>
          </div>
        )}
        {result?.key === location.key && (
          <div className="result-status">
            <Notice>{result.message}</Notice>
            <button className="inline-control" onClick={() => setResult(null)}>
              知道了
            </button>
          </div>
        )}
        <Outlet />
      </main>
      <nav
        className="tabbar"
        aria-label="主要导航"
        style={{ viewTransitionName: "app-nav" }}
      >
        {[
          ["/", "活动", "activities"],
          ["/start", "发起", "start"],
          ["/me", "我的", "me"],
        ].map(([to, label, icon]) => (
          <Link
            key={to}
            aria-current={selectedTab === to ? "page" : undefined}
            onClick={(event) => {
              if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              startTransition(() => {
                addTransitionType("lateral");
                return navigate(to);
              });
            }}
            className={selectedTab === to ? "active" : ""}
            to={to}
          >
            <Icon name={icon as "activities" | "start" | "me"} />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

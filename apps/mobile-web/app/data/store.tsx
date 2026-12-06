import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { Database, Draft } from "./types";
import { request } from "./api";
import { currentPosition, type LocatedPosition } from "./location";
import { supportedCity } from "@meetpal/domain";
import { parseDrafts } from "./draft-storage";
const empty: Database = {
  schema: 1,
  identity: "",
  now: new Date().toISOString(),
  location: "none",
  largeText: false,
  teams: [],
  activities: [],
  proposals: [],
  notices: [],
  feedback: [],
  drafts: {},
  published: {},
};
let current = empty;
let drafts: Record<string, Draft> = {};
const draftRevisions = new Map<string, string | null>();
let draftWarning = "",
  needsSync = false;
let input: LocatedPosition & { city?: string } = {};
let activeRefreshes = 0;
let backgroundLoad: Promise<void> | undefined;
let resumeLoad: Promise<void> | undefined;
let selectingCity = 0;
let locationRequest = 0;
let locationStatus: "idle" | "locating" | "retrying" | "loading" | "failed" = "idle";
function setLocationStatus(status: typeof locationStatus) {
  locationStatus = status;
  current = { ...current };
  notify();
}
let sequence = 0,
  warning = "",
  load: Promise<void> | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
const draftKey = (identity: string) =>
  `meetpal-drafts-v2:${identity || "guest"}`;
function readDrafts(identity: string): Record<string, Draft> {
  try {
    return parseDrafts(localStorage.getItem(draftKey(identity)), identity);
  } catch {
    return {};
  }
}
export const residentName = (id: string) => current.names?.[id] || "邻居";
export const apiRepository = {
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
  snapshot: () => current,
  serverSnapshot: () => empty,
  get warning() {
    return needsSync
      ? "已保存，最新安排暂未加载。请重新加载。"
      : warning || draftWarning;
  },
  get needsSync() {
    return needsSync;
  },
  get locationStatus() { return locationStatus; },
  markCommitted() {
    needsSync = true;
    current = { ...current };
    notify();
  },
  getDraft: (key: string) => drafts[key],
  async refresh(nextInput = input, reportError = true) {
    const ticket = ++sequence;
    activeRefreshes++;
    try {
      let next: Database;
      try {
        next = await request<Database>("/snapshot", nextInput);
      } catch (error) {
        if (ticket === sequence && reportError) {
          warning = (error as Error).message;
          current = { ...current };
          notify();
        }
        throw error;
      }
      if (ticket !== sequence) return false;
      input = nextInput;
      if (current.identity !== next.identity)
        drafts = readDrafts(next.identity);
      current = {
        ...next,
        drafts: {},
        largeText: current.largeText,
      };
      if (!nextInput.city) {
        const city = next.geo?.city === "海外" ? "海外" : supportedCity(next.geo?.city);
        try {
          if (city) localStorage.setItem("meetpal-last-located-city", city);
          else if (nextInput.coordinates) localStorage.removeItem("meetpal-last-located-city");
        } catch { /* Storage may be unavailable in private browsing. */ }
      }
      warning = "";
      needsSync = false;
      notify();
      return true;
    } finally {
      activeRefreshes--;
    }
  },
  refreshInBackground(): Promise<void> {
    if (backgroundLoad) return backgroundLoad;
    if (activeRefreshes) return Promise.resolve();
    backgroundLoad = this.refresh().then(() => {})
      .catch(() => {})
      .finally(() => {
        backgroundLoad = undefined;
      });
    return backgroundLoad;
  },
  refreshOnReturn(): Promise<void> {
    if (selectingCity) return Promise.resolve();
    if (input.city) return this.refreshInBackground();
    if (resumeLoad) return resumeLoad;
    // Refresh cached-city activities without waiting for GPS/provider latency.
    void this.refreshInBackground();
    if (["locating", "retrying", "loading"].includes(locationStatus))
      return Promise.resolve();
    resumeLoad = this.locate(current.location === "none" ? 2 : 0)
      .catch(() => {})
      .finally(() => {
        resumeLoad = undefined;
      });
    return resumeLoad;
  },
  async initialize() {
    if (load) return load;
    drafts = readDrafts("");
    try {
      current.largeText = localStorage.getItem("meetpal-large-text") === "1";
      input.city = supportedCity(localStorage.getItem("meetpal-city"));
      if (!input.city) {
        const saved = localStorage.getItem("meetpal-last-located-city");
        input.locatedCity = saved === "海外" ? "海外" : supportedCity(saved);
      }
    } catch {}
    load = this.refresh().then(() => {});
    try {
      await load;
    } finally {
      load = undefined;
    }
  },
  async locate(retries = 0) {
    const ticket = ++locationRequest;
    setLocationStatus("locating");
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const position = await currentPosition();
        if (ticket !== locationRequest) return;
        // A transient GPS/IP failure must not replace the last usable location.
        if (!position.coordinates && position.locatedCity !== "海外" && !supportedCity(position.locatedCity))
          throw new Error("暂时无法更新位置，请稍后重试。");
        setLocationStatus("loading");
        const applied = await this.refresh(position, false);
        if (ticket !== locationRequest) return;
        if (applied) {
          try { localStorage.removeItem("meetpal-city"); } catch {}
        }
        setLocationStatus("idle");
        return;
      } catch (error) {
        if (ticket !== locationRequest) return;
        if (attempt === retries) {
          setLocationStatus("failed");
          throw error;
        }
        setLocationStatus("retrying");
        await new Promise(resolve => setTimeout(resolve, (attempt + 1) * 1200));
        if (ticket !== locationRequest) return;
      }
    }
  },
  async chooseCity(city: string) {
    const selected = supportedCity(city);
    if (!selected) throw new Error("请选择列表中的城市。");
    const ticket = ++locationRequest;
    setLocationStatus("idle");
    selectingCity++;
    try {
      const applied = await this.refresh({ city: selected }, false);
      if (!applied || ticket !== locationRequest) return;
      try {
        localStorage.setItem("meetpal-city", selected);
      } catch {}
    } finally {
      selectingCity--;
    }
  },
  async loadCloudDraft(key: string) {
    if (!current.identity || !key.startsWith(`${current.identity}:`)) return;
    const slot = key.slice(key.indexOf(":") + 1);
    const result = await request<{
      data: Draft | null;
      updatedAt: string | null;
    }>(`/me/drafts/${slot}`);
    if (!key.startsWith(`${current.identity}:`)) return;
    draftRevisions.set(key, result.updatedAt);
    if (result.data && !drafts[key]) this.saveDraft(key, result.data);
    return drafts[key];
  },
  async saveCloudDraft(key: string, draft: Draft) {
    if (!current.identity || !key.startsWith(`${current.identity}:`))
      throw new Error("请先登录再保存草稿。");
    if (!draftRevisions.has(key)) await this.loadCloudDraft(key);
    if (!current.identity || !key.startsWith(`${current.identity}:`))
      throw new Error("登录账号已变化，请重新打开草稿后再保存。");
    const slot = key.slice(key.indexOf(":") + 1);
    const result = await request<{ updatedAt: string }>(
      `/me/drafts/${slot}`,
      { data: draft, updatedAt: draftRevisions.get(key) ?? null },
      { method: "PUT" },
    );
    draftRevisions.set(key, result.updatedAt);
    this.saveDraft(key, draft);
  },
  async removeCloudDraft(key: string, id: string) {
    if (!current.identity || !key.startsWith(`${current.identity}:`)) return;
    await request(
      `/me/drafts/${key.slice(key.indexOf(":") + 1)}?id=${encodeURIComponent(id)}`,
      undefined,
      { method: "DELETE" },
    );
    draftRevisions.delete(key);
  },
  saveDraft(key: string, draft?: Draft) {
    if (!key.startsWith(`${current.identity || "guest"}:`)) return;
    drafts = { ...drafts };
    if (draft) drafts[key] = draft;
    else delete drafts[key];
    const previousWarning = draftWarning;
    try {
      localStorage.setItem(draftKey(current.identity), JSON.stringify(drafts));
      draftWarning = "";
    } catch {
      draftWarning = "草稿暂时无法保存，请保持页面打开。";
    }
    if (previousWarning !== draftWarning) {
      current = { ...current };
      notify();
    }
  },
  setLargeText(value: boolean) {
    current = { ...current, largeText: value };
    try {
      localStorage.setItem("meetpal-large-text", value ? "1" : "0");
    } catch {}
    notify();
  },
  async logout() {
    await request("/auth/logout", {});
    current = { ...empty, largeText: current.largeText };
    drafts = readDrafts("");
    needsSync = false;
    notify();
    await this.refresh();
  },
};
const Context = createContext<Database>(empty);
export function ApiProvider({ children }: { children: ReactNode }) {
  const db = useSyncExternalStore(
    apiRepository.subscribe,
    apiRepository.snapshot,
    apiRepository.serverSnapshot,
  );
  const [ready, setReady] = useState(false),
    [error, setError] = useState("");
  const [openingAttempt, setOpeningAttempt] = useState(0);
  const opening = useRef(false);
  async function open() {
    if (opening.current) return;
    opening.current = true;
    try {
      setError("");
      for (let attempt = 0; attempt < 3; attempt++) {
        setOpeningAttempt(attempt);
        try {
          await apiRepository.initialize();
          setReady(true);
          return;
        } catch (e) {
          if (attempt === 2) setError((e as Error).message);
          else await new Promise(resolve => setTimeout(resolve, 1200));
        }
      }
    } finally {
      opening.current = false;
    }
  }
  useEffect(() => {
    void open();
  }, []);
  useEffect(() => {
    const reconnect = () => {
      if (!ready) void open();
      else if (document.visibilityState === "visible")
        void apiRepository.refreshOnReturn();
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [ready]);
  useEffect(() => {
    document.documentElement.classList.toggle("large-text", db.largeText);
  }, [db.largeText]);
  useEffect(() => {
    if (!ready) return;
    const refresh = () => {
      if (navigator.onLine && document.visibilityState === "visible")
        void apiRepository.refreshInBackground();
    };
    const timer = setInterval(refresh, 5000);
    const resume = () => {
      if (document.visibilityState === "visible")
        void apiRepository.refreshOnReturn();
    };
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [ready]);
  if (!ready)
    return (
      <div className="loading-screen" role={error ? "alert" : "status"}>
        {!error && <span className="opening-spinner" aria-hidden="true" />}
        {error || (openingAttempt ? "正在重新连接…" : "正在加载邀约…")}
        {!error && <p className="opening-hint">请稍候，加载完成后自动显示。</p>}
        {error && (
          <button className="btn" onClick={() => void open()}>
            重新加载
          </button>
        )}
      </div>
    );
  return <Context.Provider value={db}>{children}</Context.Provider>;
}
export const useApp = () => useContext(Context);

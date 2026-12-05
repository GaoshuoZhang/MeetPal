import {
  createContext,
  useContext,
  useEffect,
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
let draftWarning = "",
  needsSync = false;
let input: LocatedPosition & { city?: string } = {};
let activeRefreshes = 0;
let backgroundLoad: Promise<void> | undefined;
let resumeLoad: Promise<void> | undefined;
let selectingCity = 0;
let locationRequest = 0;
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
      ? "已保存。暂时没能显示最新安排，请点“重新加载”查看。"
      : warning || draftWarning;
  },
  get needsSync() {
    return needsSync;
  },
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
      if (ticket !== sequence) return;
      input = nextInput;
      if (current.identity !== next.identity)
        drafts = readDrafts(next.identity);
      current = {
        ...next,
        drafts: {},
        largeText: current.largeText,
      };
      warning = "";
      needsSync = false;
      notify();
    } finally {
      activeRefreshes--;
    }
  },
  refreshInBackground(): Promise<void> {
    if (backgroundLoad) return backgroundLoad;
    if (activeRefreshes) return Promise.resolve();
    backgroundLoad = this.refresh()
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
    resumeLoad = this.locate()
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
    } catch {}
    load = this.refresh();
    try {
      await load;
    } finally {
      load = undefined;
    }
  },
  async locate() {
    const ticket = ++locationRequest;
    const position = await currentPosition();
    if (ticket !== locationRequest) return;
    await this.refresh(position, false);
    if (ticket !== locationRequest) return;
    try {
      localStorage.removeItem("meetpal-city");
    } catch {}
  },
  async chooseCity(city: string) {
    const selected = supportedCity(city);
    if (!selected) throw new Error("请选择列表中的城市。");
    const ticket = ++locationRequest;
    selectingCity++;
    try {
      await this.refresh({ city: selected }, false);
      if (ticket !== locationRequest) return;
      try {
        localStorage.setItem("meetpal-city", selected);
      } catch {}
    } finally {
      selectingCity--;
    }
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
  async login(username: string, password: string, name?: string) {
    await request(name ? "/auth/register" : "/auth/login", {
      username,
      password,
      ...(name ? { name } : {}),
    });
    await this.refresh();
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
  async function open() {
    setError("");
    try {
      await apiRepository.initialize();
      setReady(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void open();
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("large-text", db.largeText);
  }, [db.largeText]);
  useEffect(() => {
    if (!ready) return;
    const refresh = () => {
      if (document.visibilityState === "visible")
        void apiRepository.refreshInBackground();
    };
    const timer = setInterval(refresh, 30000);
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
        {error || "正在打开附近的邀约…"}
        {error && (
          <button className="btn" onClick={() => void open()}>
            重新连接
          </button>
        )}
      </div>
    );
  return <Context.Provider value={db}>{children}</Context.Provider>;
}
export const useApp = () => useContext(Context);

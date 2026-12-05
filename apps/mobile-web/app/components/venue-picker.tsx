import { useEffect, useRef, useState } from "react";
import {
  DownOutlined,
  EnvironmentOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import type { Region, Venue } from "@meetpal/domain";
import { request } from "../data/api";
import { currentPosition } from "../data/location";
import { cachedGeo, readGeoCache } from "../data/geo-cache";
import { useApp } from "../data/store";
import { Modal } from "./ui";
import { Field } from "./field";

export function VenuePicker({
  name,
  label,
  value,
  onChange,
  error,
}: {
  name: string;
  label: string;
  value?: Venue;
  onChange: (value: Venue) => void;
  error?: string;
}) {
  const db = useApp();
  const [open, setOpen] = useState(false),
    [scope, setScope] = useState<Region[]>([]),
    [keywords, setKeywords] = useState("");
  const [results, setResults] = useState<Venue[]>([]),
    [nextPage, setNextPage] = useState<number | null>(null);
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [searched, setSearched] = useState(false);
  const [districts, setDistricts] = useState<Record<string, Region[]>>({});
  const [regionsLoading, setRegionsLoading] = useState(false);
  const [regionError, setRegionError] = useState("");
  const [regionRetry, setRegionRetry] = useState(0);
  const generation = useRef(0);
  const levels: Region["level"][] = ["province", "city", "district", "street"];
  const province = scope.find((r) => r.level === "province");
  const city = scope.find((r) => r.level === "city");
  const district = scope.find((r) => r.level === "district");
  useEffect(() => {
    if (!open) return;
    let active = true;
    const parents = [
      ...new Set([
        "100000",
        ...scope.filter((r) => r.level !== "street").map((r) => r.adcode),
      ]),
    ];
    const cached = parents.flatMap((parent) => {
      const value = readGeoCache<Region[]>(`district:${parent}`);
      return value ? [[parent, value] as const] : [];
    });
    setDistricts((old) => ({ ...old, ...Object.fromEntries(cached) }));
    setRegionsLoading(cached.length !== parents.length);
    setRegionError("");
    void Promise.allSettled(
      parents.map(async (parent) => {
        const pending = cachedGeo(`district:${parent}`, 24 * 60 * 60 * 1000, () =>
          request<{ data: Region[] }>(`/geo/districts?parent=${parent}`).then((result) => result.data));
        return [parent, await pending] as const;
      }),
    ).then((results) => {
      if (!active) return;
      const loaded = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      setDistricts((old) => ({ ...old, ...Object.fromEntries(loaded) }));
      if (results.some((result) => result.status === "rejected"))
        setRegionError("区域暂时没能加载，请重试。");
      setRegionsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [open, scope, regionRetry]);
  function scopeControl(level: Region["level"], label: string) {
    const selected = scope.find((r) => r.level === level);
    const index = scope.filter(
      (r) => levels.indexOf(r.level) < levels.indexOf(level),
    ).length;
    const parent =
      level === "province"
        ? "100000"
        : level === "city"
          ? province?.adcode
          : level === "district"
            ? city?.adcode || province?.adcode
            : district?.adcode;
    const options = (parent ? districts[parent] || [] : []).filter(
      (r) => r.level === level,
    );
    const choices =
      selected &&
      !options.some(
        (r) => r.name === selected.name && r.adcode === selected.adcode,
      )
        ? [selected, ...options]
        : options;
    const regionValue = (r: Region) => `${r.adcode}:${r.name}`;
    const enabled = !!parent && (level === "province" || choices.length > 0);
    return (
      <div className="region-select" key={level}>
        <select
          className="region-select-value"
          aria-label={label}
          disabled={!enabled || regionsLoading || busy}
          aria-busy={regionsLoading}
          value={selected ? regionValue(selected) : ""}
          onChange={(event) => {
            const next = choices.find(
              (r) => regionValue(r) === event.target.value,
            );
            changeScope(
              next ? [...scope.slice(0, index), next] : scope.slice(0, index),
            );
          }}
        >
          <option value="">{label}</option>
          <option value="unlimited">不限</option>
          {choices.map((r) => (
            <option key={regionValue(r)} value={regionValue(r)}>
              {r.name}
            </option>
          ))}
        </select>
        <DownOutlined aria-hidden />
      </div>
    );
  }
  async function show() {
    setOpen(true);
    setMessage("");
    setResults([]);
    setSearched(false);
    setNextPage(null);
    const ticket = ++generation.current;
    if (db.geo) {
      setScope(db.geo.scope || []);
      return;
    }
    setScope([]);
    setBusy(true);
    try {
      const position = await cachedGeo("picker-position", 5 * 60 * 1000, currentPosition);
      if (generation.current === ticket) setScope(position.scope || []);
    } catch {
      if (generation.current === ticket)
        setMessage("暂时没能确定位置，请选择搜索区域。");
    } finally {
      if (generation.current === ticket) setBusy(false);
    }
  }
  function changeScope(next: Region[]) {
    generation.current++;
    setBusy(false);
    setScope(next);
    setResults([]);
    setNextPage(null);
    setSearched(false);
    setMessage("");
  }
  async function search(page = 1) {
    if (!keywords.trim()) {
      setMessage("请输入地点名称。");
      return;
    }
    const ticket = ++generation.current;
    setBusy(true);
    setMessage("");
    if (page === 1) {
      setResults([]);
      setNextPage(null);
      setSearched(false);
    }
    try {
      const query = { keywords: keywords.trim(), scope, page };
      const result = await cachedGeo(`search:${JSON.stringify(query)}`, 5 * 60 * 1000, () => request<{ data: Venue[]; nextPage: number | null }>("/geo/search", query));
      if (ticket !== generation.current) return;
      setResults((old) =>
        page === 1
          ? result.data
          : [
              ...old,
              ...result.data.filter((v) => !old.some((p) => p.id === v.id)),
            ],
      );
      setNextPage(result.nextPage);
      setSearched(true);
    } catch (e) {
      if (ticket === generation.current) setMessage((e as Error).message);
    } finally {
      if (ticket === generation.current) setBusy(false);
    }
  }
  return (
    <>
      <Field name={name} label={label} error={error}>
        {(attrs) => (
          <button
            {...attrs}
            className="venue-trigger"
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => void show()}
          >
            <EnvironmentOutlined aria-hidden />
            <span>
              {value?.name || "搜索并选择地点"}
              {value?.address && value.address !== value.name && (
                <small>{value.address}</small>
              )}
            </span>
            <SearchOutlined aria-hidden />
          </button>
        )}
      </Field>
      {open && (
        <Modal
          title={`选择${label}`}
          close={() => {
            generation.current++;
            setOpen(false);
            setBusy(false);
          }}
        >
          <div className="venue-search">
            <p className="muted">选“不限”可扩大搜索范围。</p>
            <div className="region-scope" aria-label="搜索范围">
              {scopeControl("province", "省")}
              {scopeControl("city", "市")}
              {scopeControl("district", "区/县")}
            </div>
            {scope.some((r) => r.level === "district") && (
              <div className="region-town">
                {scopeControl("street", "乡镇/街道（可选）")}
              </div>
            )}
            {regionError && (
              <div>
                <p role="alert">{regionError}</p>
                <button
                  className="inline-control"
                  type="button"
                  onClick={() => setRegionRetry((value) => value + 1)}
                >
                  重新加载区域
                </button>
              </div>
            )}
            <Field name="venueKeywords" label="地点名称">
              {(attrs) => (
                <div className="venue-query">
                  <input
                    {...attrs}
                    value={keywords}
                    maxLength={80}
                    placeholder="例如：公园、茶馆、广场"
                    onChange={(e) => {
                      generation.current++;
                      setBusy(false);
                      setKeywords(e.target.value);
                      setResults([]);
                      setNextPage(null);
                      setSearched(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void search();
                      }
                    }}
                  />
                  <button
                    className="btn"
                    type="button"
                    disabled={busy}
                    onClick={() => void search()}
                  >
                    搜索
                  </button>
                </div>
              )}
            </Field>
            {message && <p role="alert">{message}</p>}
            {busy && <p role="status">正在查找…</p>}
            {!busy && searched && !results.length && (
              <p>没有找到匹配地点，试试换个名称或扩大范围。</p>
            )}
            <div className="venue-results">
              {results.map((v) => (
                <button
                  type="button"
                  key={v.id}
                  onClick={() => {
                    generation.current++;
                    onChange(v);
                    setOpen(false);
                  }}
                >
                  <strong>{v.name}</strong>
                  <small>{v.address}</small>
                </button>
              ))}
            </div>
            {nextPage && (
              <button
                className="btn secondary"
                disabled={busy}
                type="button"
                onClick={() => void search(nextPage)}
              >
                继续查找
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

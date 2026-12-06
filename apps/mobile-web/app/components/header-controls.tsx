import { Icon } from "./icons";
import { useEffect, useRef, useState } from "react";
import { apiRepository, useApp } from "../data/store";
import { Field } from "./field";
import { Modal, Notice } from "./ui";

let attempted = false;

export function HeaderControls({ hideCity = false, cityOnly = false }: { hideCity?: boolean; cityOnly?: boolean }) {
  const db = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const locationAttempt = useRef(0);
  const [city, setCity] = useState("");
  const [locatedCity, setLocatedCity] = useState(
    db.geo?.mode === "manual" ? "" : db.geo?.city || "",
  );
  const cities = db.availableCities || [];
  const selectedCity = cities.includes(city) ? city : cities[0] || "";

  async function locate(closeOnSuccess = false, retries = 0) {
    const attempt = ++locationAttempt.current;
    setLocating(true);
    setError("");
    try {
      await apiRepository.locate(retries);
      if (attempt !== locationAttempt.current) return;
      const geo = apiRepository.snapshot().geo;
      const currentCity = geo?.city || "";
      setLocatedCity(currentCity);
      setCity(currentCity);
      if ((currentCity || geo?.mode === "precise") && closeOnSuccess)
        setOpen(false);
      if (!currentCity && geo?.mode !== "precise")
        setError("暂时无法确定所在城市，请在下方选择。");
    } catch (error) {
      if (attempt === locationAttempt.current) setError((error as Error).message);
    } finally {
      if (attempt === locationAttempt.current) setLocating(false);
    }
  }

  useEffect(() => {
    if (!attempted) {
      attempted = true;
      if (db.geo?.mode !== "manual") void locate(false, db.location === "none" ? 2 : 0);
    }
  }, []);

  useEffect(() => {
    if (hideCity) setOpen(false);
  }, [hideCity]);

  useEffect(() => {
    if (db.geo?.mode !== "manual" && db.geo?.city) setLocatedCity(db.geo.city);
  }, [db.geo?.mode, db.geo?.city]);

  return (
    <div className={cityOnly ? "location-control" : "header-controls"}>
      {!hideCity && (
        <button
          className="city-trigger"
          aria-label={
            db.geo?.city ? `当前城市：${db.geo.city}，切换城市` : "选择所在城市"
          }
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-busy={busy}
          onClick={() => {
            setCity(
              cities.includes(db.geo?.city || "")
                ? db.geo!.city!
                : cities[0] || "",
            );
            setError("");
            setOpen(true);
          }}
        >
          <Icon name="location" />
          <span className="city-name">
            {db.geo?.city || (busy ? "定位中…" : "选择城市")}
          </span>
        </button>
      )}
      {!cityOnly && <button
        className="settings-trigger"
        aria-label={db.largeText ? "使用标准字号" : "使用大字号"}
        aria-pressed={db.largeText}
        onClick={() => apiRepository.setLargeText(!db.largeText)}
      >
        大字
      </button>}
      {!hideCity && open && (
        <Modal title="选择所在城市" close={() => setOpen(false)}>
          <div className="city-panel">
            {locatedCity && <p className="muted">上次定位城市：{locatedCity}</p>}
            <button
              className="btn secondary"
              disabled={busy || locating}
              onClick={() => void locate(true)}
            >
              {locating
                ? "正在确认位置…"
                : locatedCity
                  ? "重新定位"
                  : "自动定位"}
            </button>
            {locating && <p className="muted" role="status">定位需要一点时间，您也可以直接选择城市。</p>}
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
                locationAttempt.current++;
                setLocating(false);
                setBusy(true);
                setError("");
                try {
                  await apiRepository.chooseCity(selectedCity);
                  setOpen(false);
                } catch (error) {
                  setError((error as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field name="city" label="或者看看其他城市">
                {(attributes) => (
                  <select
                    {...attributes}
                    value={selectedCity}
                    required
                    disabled={busy}
                    onChange={(event) => {
                      setCity(event.target.value);
                      setError("");
                    }}
                  >
                    <option value="" disabled>
                      请选择城市
                    </option>
                    {cities.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Notice error>{error}</Notice>
              {!cities.length && <p className="muted">还没有人发布邀约。</p>}
              <button className="btn" disabled={busy || !selectedCity}>
                {busy ? "正在更新…" : "查看这个城市"}
              </button>
            </form>
          </div>
        </Modal>
      )}
    </div>
  );
}

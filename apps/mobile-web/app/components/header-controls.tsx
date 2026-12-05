import { useEffect, useState } from "react";
import { apiRepository, useApp } from "../data/store";
import { Field } from "./field";
import { Modal, Notice } from "./ui";

let attempted = false;

export function HeaderControls() {
  const db = useApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [city, setCity] = useState("");
  const cities = db.availableCities || [];
  const selectedCity = cities.includes(city) ? city : cities[0] || "";

  async function locate(closeOnSuccess = false) {
    setBusy(true);
    setLocating(true);
    setError("");
    try {
      await apiRepository.locate();
      const geo = apiRepository.snapshot().geo;
      const locatedCity = geo?.city || "";
      setCity(locatedCity);
      if ((locatedCity || geo?.mode === "precise") && closeOnSuccess)
        setOpen(false);
      if (!locatedCity && geo?.mode !== "precise")
        setError("暂时无法确定所在城市，请在下方选择。");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
      setLocating(false);
    }
  }

  useEffect(() => {
    if (!attempted) {
      attempted = true;
      void locate();
    }
  }, []);

  return (
    <div className="header-controls">
      <button
        className="settings-trigger"
        aria-label={db.largeText ? "使用标准字号" : "使用大字号"}
        aria-pressed={db.largeText}
        onClick={() => apiRepository.setLargeText(!db.largeText)}
      >
        大字
      </button>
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
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        <span className="city-name">
          {db.geo?.city || (busy ? "定位中…" : "定位失败")}
        </span>
      </button>
      {open && (
        <Modal title="选择所在城市" close={() => setOpen(false)}>
          <div className="city-panel">
            <p className="muted">
              {db.geo?.city
                ? `当前位置：${db.geo.city}。也可以换个城市看看。`
                : "找到您所在的城市，看看大家的邀约。"}
            </p>
            <button
              className="btn secondary"
              disabled={busy}
              onClick={() => void locate(true)}
            >
              {locating ? "正在定位…" : "定位附近"}
            </button>
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (busy) return;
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
              <Field name="city" label="选择城市">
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

import { LoadingOutlined } from "@ant-design/icons";
import { useEffect, useRef, useState, type RefObject } from "react";
import { apiRepository } from "../data/store";

export function PullRefresh({ target, enabled }: { target: RefObject<HTMLElement | null>; enabled: boolean }) {
  const [distance, setDistance] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const loading = useRef(false);
  useEffect(() => {
    const el = target.current;
    if (!enabled || !el) return;
    let start: { x: number; y: number } | null = null, pull = 0, alive = true;
    const reset = () => { start = null; pull = 0; setDistance(0); };
    const down = (e: TouchEvent) => {
      if (loading.current || el.scrollTop > 0 || e.touches.length !== 1 || (e.target as HTMLElement).closest('input,textarea,select,audio,button')) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1 || el.scrollTop > 0) { reset(); return; }
      const dy = e.touches[0].clientY - start.y, dx = Math.abs(e.touches[0].clientX - start.x);
      if (dy < 0 || dx > Math.abs(dy)) { reset(); return; }
      if (dy > 8) { e.preventDefault(); pull = Math.min(90, dy * .5); setDistance(pull); setMessage(""); }
    };
    const up = async () => {
      const refresh = pull >= 60;
      reset();
      if (!refresh || loading.current) return;
      loading.current = true; setBusy(true);
      const started = performance.now();
      try {
        await apiRepository.refresh();
        if (alive && performance.now() - started < 500)
          await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000));
        if (alive) setMessage("已刷新");
      }
      catch { if (alive) setMessage("刷新失败，请再试一次"); }
      finally { loading.current = false; if (alive) setBusy(false); }
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', reset);
    return () => { alive = false; el.removeEventListener('touchstart', down); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', up); el.removeEventListener('touchcancel', reset); };
  }, [enabled, target]);
  useEffect(() => { if (!message) return; const timer = setTimeout(() => setMessage(""), message === "已刷新" ? 400 : 2500); return () => clearTimeout(timer); }, [message]);
  if (!enabled) return null;
  return <div className="pull-refresh" data-pulling={distance > 0 || undefined} role="status" style={{ height: busy || message ? 48 : distance }}>{busy ? <><LoadingOutlined spin aria-hidden="true"/><span>加载中</span></> : message || (distance >= 60 ? "松手刷新" : distance > 0 ? "下拉刷新" : "")}</div>;
}

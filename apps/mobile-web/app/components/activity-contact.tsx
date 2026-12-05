import { useEffect, useState } from "react";
import { PhoneOutlined } from "@ant-design/icons";
import type { Activity } from "@meetpal/domain";
import { useApp } from "../data/store";
import { request } from "../data/api";
export function ActivityContact({ activity }: { activity: Activity }) {
  const db = useApp();
  const [phone, setPhone] = useState<string | null>(null),
    [error, setError] = useState("");
  const registration = activity.registrations[db.identity];
  const enabled =
    !!db.identity &&
    !!registration &&
    registration.attendance !== "unavailable" &&
    !!activity.contactByPhone &&
    !activity.hidden &&
    activity.status === "open";
  useEffect(() => {
    setPhone(null);
    setError("");
    if (!enabled) return;
    let active = true;
    async function load() {
      try {
        const result = await request<{ phone: string | null }>(
          `/activities/${activity.id}/contact`,
        );
        if (active) {
          setPhone(result.phone);
          setError("");
        }
      } catch {
        if (active) {
          setPhone(null);
          setError("暂时无法查看电话，请稍后再试。");
        }
      }
    }
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [enabled, activity.id, activity.date, activity.time, db.identity]);
  if (!enabled) return null;
  return (
    <div className="activity-contact">
      {phone ? (
        <a className="btn secondary" href={`tel:${phone}`}>
          <PhoneOutlined aria-hidden /> 联系发起人 · {phone}
        </a>
      ) : (
        <p className="muted">
          {error || "活动开始前1小时，可在这里查看发起人的联系电话。"}
        </p>
      )}
    </div>
  );
}

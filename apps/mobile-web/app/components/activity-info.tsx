import { ActivityContact } from "./activity-contact";
import { dateLabel } from "../data/calendar";
import { residentName } from "../data/store";
import type { Activity, Meeting } from "../data/types";
import { meetingDetails } from "../data/presentation";

export function MeetingInfo({
  activity: a,
  meeting = "origin",
  personal = false,
}: {
  activity: Activity;
  meeting?: Meeting;
  personal?: boolean;
}) {
  const { destination, time, place, recognition } = meetingDetails(a, meeting);
  const address = (destination ? a.destinationLocation : a.placeLocation)?.address;
  return (
    <div className="meet-info">
      <p className="meet-date">
        {personal ? "您的会合安排 · " : ""}
        {dateLabel(a.date)}
        {a.destination && !destination ? " · 从这里出发" : ""}
      </p>
      <p className="meet-time">{time}</p>
      <p className="meet-place">{place}</p>
      {address && address !== place && <p className="meet-address">{address}</p>}
      <p className="muted">
        找{residentName(a.hostId)}{recognition ? ` · ${recognition}` : ""}
      </p>
      <ActivityContact activity={a} />
    </div>
  );
}
export function MeetingChoices({
  activity: a,
  value,
  onChange,
  disabled = false,
}: {
  activity: Activity;
  value: Meeting;
  onChange: (m: Meeting) => void;
  disabled?: boolean;
}) {
  if (!a.destination || !a.allowDestination) return null;
  return (
    <fieldset className="cycle-group">
      <legend>您想在哪里会合</legend>
      {(["origin", "destination"] as const).map((m) => (
        <label className="choice" key={m}>
          <input
            type="radio"
            name="meeting"
            value={m}
            checked={value === m}
            disabled={disabled}
            onChange={() => onChange(m)}
          />
          <span>
            <b>
              {m === "origin"
                ? `${a.time} · ${a.place}`
                : `${a.arrival} · ${a.destination}`}
            </b>
            {m === "origin" ? "一起出发" : "直接在目的地会合"}
          </span>
        </label>
      ))}
      <p className="muted">活动开始前，您还可以更换会合点。</p>
    </fieldset>
  );
}
export function ActivityDescription({ activity: a }: { activity: Activity }) {
  return (
    <>
      <h2 className="section-heading">一起怎么活动</h2>
      <p className="detail-desc">{a.description}</p>
      <dl className="facts">
        <div>
          <dt>体力安排</dt>
          <dd>{a.effort}</dd>
        </div>
        <div>
          <dt>费用</dt>
          <dd>{a.cost}</dd>
        </div>
        {a.durationHours ? (
          <div>
            <dt>预计时长</dt>
            <dd>{a.durationHours}小时</dd>
          </div>
        ) : null}
        {a.destination ? (
          <div>
            <dt>目的地</dt>
            <dd>
              {a.destination} · 预计{a.arrival}到达
              {a.allowDestination ? "，可在这里会合" : "，请从出发点同行"}
            </dd>
          </div>
        ) : null}
      </dl>
      {a.changes.map((change, i) => (
        <p className="notice" key={i}>
          {change}
        </p>
      ))}
    </>
  );
}

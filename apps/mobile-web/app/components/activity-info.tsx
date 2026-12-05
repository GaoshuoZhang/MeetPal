import { DetailCover } from "./detail-cover";
import { InvitationDate } from "./invitation-date";
import { InvitationText, InvitationPanel, InvitationPanelContent } from "./transitions";
import { PlanChanges } from "./plan-changes";
import { ActivityContact } from "./activity-contact";
import { dateLabel } from "../data/calendar";
import { residentName } from "../data/store";
import type { Activity, Meeting } from "../data/types";
import { meetingDetails } from "../data/presentation";

export function MeetingInfo({
  activity: a,
  meeting = "origin",
  showCover = false,
}: {
  activity: Activity;
  meeting?: Meeting;
  showCover?: boolean;
}) {
  const { destination, time, place, recognition } = meetingDetails(a, meeting);
  const address = (destination ? a.destinationLocation : a.placeLocation)?.address;
  return (
    <InvitationPanelContent resource={`/activities/${a.id}`} enabled={showCover}><div className="meet-info">
      {showCover && <InvitationPanel resource={`/activities/${a.id}`} />}
      <div className={showCover ? "meeting-top" : undefined}><div>
      <p className="meet-date">
        <InvitationDate resource={`/activities/${a.id}`} date={a.date} enabled={showCover} />
      </p>
      <InvitationText resource={`/activities/${a.id}`} part="time" enabled={showCover}><p className="meet-time">{time}</p></InvitationText>
      </div>{showCover && <DetailCover resource={`/activities/${a.id}`} cover={a.cover} art={a.art} title={a.title} />}</div>
      <div className="meet-location">
      <p className="meet-place">{a.destination ? destination ? "目的地：" : "出发地：" : ""}<InvitationText resource={`/activities/${a.id}`} part={destination ? "place-destination" : "place-origin"} enabled={showCover}><span className="invitation-place-name">{place}</span></InvitationText></p>
      {address && address !== place && <p className="meet-address">{address}</p>}
      <p className="muted">
        找{residentName(a.hostId)}{recognition ? ` · ${recognition}` : ""}
      </p>
      {(destination ? a.destinationRecognitionAudio : a.recognitionAudio) && <audio className="activity-voice" controls preload="metadata" aria-label="碰头点语音说明" src={destination ? a.destinationRecognitionAudio : a.recognitionAudio}/> }
      <ActivityContact activity={a} />
      </div>
      {a.destination && !destination && <div className="meet-destination">
        <p>目的地：{a.destination}{a.arrival ? ` · 计划 ${a.arrival} 到达` : ""}</p>
        {a.destinationRecognition && <p className="muted">{a.destinationRecognition}</p>}
        {a.destinationRecognitionAudio && <audio className="activity-voice" controls preload="metadata" aria-label="目的地碰头点语音说明" src={a.destinationRecognitionAudio}/>}
      </div>}
    </div></InvitationPanelContent>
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
export function ActivityDescription({ activity: a, showParticipation = true, showDescription = true, showDestination = true, showChanges = true }: { activity: Activity; showParticipation?: boolean; showDescription?: boolean; showDestination?: boolean; showChanges?: boolean }) {
  return (
    <>
      {showDescription && <><h2 className="section-heading">一起怎么活动</h2>
      <p className="detail-desc">{a.description}</p></>}
      {(showParticipation || (showDestination && a.destination)) && <dl className="facts">
        {showParticipation && <>
        <div>
          <dt>体力安排</dt>
          <dd>{a.effort}</dd>
        </div>
        <div>
          <dt>费用</dt>
          <dd>{a.cost}{a.costAudio && <audio className="activity-voice" controls preload="metadata" aria-label="费用语音说明" src={a.costAudio}/>}</dd>
        </div>
        {a.accessibility?.length ? <div><dt>无障碍友好</dt><dd>{a.accessibility.join("、")}</dd></div> : null}
        {a.durationHours ? (
          <div>
            <dt>预计时长</dt>
            <dd>{a.durationHours}小时</dd>
          </div>
        ) : null}
        </>}
        {showDestination && a.destination ? (
          <div>
            <dt>目的地</dt>
            <dd>
              {a.destination} · 预计{a.arrival}到达
              {a.allowDestination ? "，可在这里会合" : "，请从出发点同行"}
            </dd>
          </div>
        ) : null}
      </dl>}
      {showChanges && <PlanChanges changes={a.changes} />}
    </>
  );
}

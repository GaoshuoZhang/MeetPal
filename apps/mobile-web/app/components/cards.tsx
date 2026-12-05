import { Icon } from "./icons";
import { ViewTransition } from "react";
import { useApp } from "../data/store";
import { cycleLabel, dateLabel, daysUntil, nextDates } from "../data/calendar";
import { statusLabel } from "../data/domain";
import { residentName } from "../data/store";
import { distanceLabel, type Invitation } from "../data/discovery";
import type { Activity, Team } from "../data/types";
import { AppLink, SharedImage } from "./transitions";
import { meetingDetails, registrationLabel } from "../data/presentation";

export function DateCard({ invitation }: { invitation: Invitation }) {
  const db = useApp(),
    { item, date, distance } = invitation;
  const isTeam = invitation.kind === "team",
    team = isTeam ? invitation.item : undefined,
    activity = !isTeam ? invitation.item : undefined;
  const dateParts = dateLabel(date).split(" ");
  const joined = team?.members[db.identity],
    registered = activity?.registrations[db.identity];
  const full =
    activity && activity.capacity !== 0 &&
    (activity.registrationCount ??
      Object.keys(activity.registrations).length) >= activity.capacity;
  const corner = registered ? "registered" : full ? "full" : undefined;
  const nearDestination =
    activity?.destination && activity.nearby === "destination";
  const destination = nearDestination && activity?.allowDestination;
  const hideDistance = db.location !== "normal";
  const placeLabel = (name: string) => {
    const city =
      db.discoveryFallback &&
      (name === item.place
        ? item.placeLocation?.city
        : activity?.destinationLocation?.city);
    return city ? `${city} · ${name}` : name;
  };
  return (
    <ViewTransition update="auto" default="none">
      <AppLink
        to={`/${isTeam ? "teams" : "activities"}/${item.id}`}
        className={`invitation date-invitation${corner ? " has-corner" : ""}`}
        aria-label={`查看${item.title}`}
        aria-describedby={`schedule-${item.id}`}
      >
        {corner && (
          <span className={`card-corner ${corner}`}>
            <span>{registered ? "已报名" : "已满员"}</span>
          </span>
        )}
        <span className="sr-only" id={`schedule-${item.id}`}>
          {dateLabel(date)} {destination ? activity?.arrival : item.time}，
          {placeLabel(destination ? activity!.destination! : item.place)}
        </span>
        <span className="date-index">
          <span>{Number(date.slice(5, 7))}月</span>
          <b className="date-number">{Number(date.slice(8, 10))}</b>
          <span>{dateParts[1]}</span>
          <span className="date-countdown">{daysUntil(date, db.now)}</span>
        </span>
        <div className="date-card-body">
          <div className="date-card-heading">
            <span className="date-kind">
              {isTeam
                ? "小队 · 长期计划"
                : activity?.destination
                  ? "单次活动 · 出游"
                  : "单次活动"}
              {joined ? " · 已加入" : ""}
            </span>
          </div>
          <h2 className="card-title">{item.title}</h2>
          <p className="indexed-time">
            {destination ? activity?.arrival : item.time}
            {activity?.destination ? (
              <small>{destination ? "会合" : "出发"}</small>
            ) : null}
          </p>
          <p className="where">
            {placeLabel(destination ? activity!.destination! : item.place)}
          </p>
          {activity?.destination ? (
            <p className="indexed-meta">
              {destination
                ? `${item.time} 从${placeLabel(item.place)}出发，也可自行前往`
                : `${activity.allowDestination ? "或 " : "预计 "}${activity.arrival} 在${placeLabel(activity.destination)}${activity.allowDestination ? "会合" : "到达，需在出发点集合"}`}
            </p>
          ) : null}
          <p className="indexed-meta">
            {team ? (
              <>
                {cycleLabel(team.cycle)}
                <br />
                按计划直接参加
              </>
            ) : (
              `${residentName(activity!.hostId)}发起${corner ? "" : ` · ${registrationLabel(activity!, db.now)}`}`
            )}
          </p>
          <div className="card-foot">
            {!hideDistance ? (
              <span className="distance">
                距
                {nearDestination
                  ? "目的地"
                  : activity?.destination
                    ? "出发点"
                    : "集合点"}{" "}
                {distanceLabel(distance)}
              </span>
            ) : null}
            <span className="look">
              查看{isTeam ? "计划" : "详情"} <Icon name="next" />
            </span>
          </div>
        </div>
      </AppLink>
    </ViewTransition>
  );
}
export function TeamCard({ team }: { team: Team }) {
  const db = useApp(),
    date = nextDates(team.cycle, team.time, db.now, 1)[0];
  return (
    <AppLink
      className="team-summary"
      to={`/teams/${team.id}`}
      aria-label={`查看${team.title}`}
      aria-describedby={`schedule-${team.id}`}
    >
      <SharedImage
        id={team.id}
        className="team-mini"
        src={team.cover || `/images/${team.art}.webp`}
        alt=""
      />
      <p className="detail-tag">
        {team.hidden ? "已加入 · 暂停公开展示" : "已加入的小队"}
      </p>
      <h2>{team.title}</h2>
      <p className="when" id={`schedule-${team.id}`}>
        {dateLabel(date)} {team.time}
      </p>
      <p className="where">{team.place}</p>
      <div className="card-foot">
        <span>{cycleLabel(team.cycle)}</span>
        <span className="look">查看计划</span>
      </div>
    </AppLink>
  );
}
export function RecordCard({ activity }: { activity: Activity }) {
  const db = useApp(),
    host = activity.hostId === db.identity;
  const meeting = meetingDetails(
    activity,
    host ? "origin" : activity.registrations[db.identity]?.meeting,
  );
  return (
    <AppLink
      className="invitation"
      to={
        host
          ? `/manage/activities/${activity.id}`
          : `/me/records/${activity.id}`
      }
      aria-label={`查看${activity.title}`}
      aria-describedby={`schedule-${activity.id}`}
    >
      <div className="thumb">
        <SharedImage
          id={activity.id}
          src={activity.cover || `/images/${activity.art}.webp`}
          alt=""
        />
        {!activity.cover && <span className="art-label">示意图</span>}
      </div>
      <div className="card-copy">
        <p className="detail-tag">
          {host ? "我发起的" : "我参加的"} · {statusLabel(activity, db.now)}
        </p>
        <h2 className="card-title">{activity.title}</h2>
        <p className="when" id={`schedule-${activity.id}`}>
          {dateLabel(activity.date)} {meeting.time} · {meeting.place}
        </p>
        <p className="where">
          {meeting.destination
            ? "您的目的地会合安排"
            : host
              ? "出发集合安排"
              : "您的会合安排"}
        </p>
        <div className="card-foot">
          <span>
            {activity.durationHours
              ? `预计${activity.durationHours}小时`
              : "单次活动"}
          </span>
          <span className="look">{host ? "本场管理" : "查看记录"}</span>
        </div>
      </div>
    </AppLink>
  );
}

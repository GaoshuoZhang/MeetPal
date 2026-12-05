import { Icon } from "./icons";
import { ViewTransition } from "react";
import { useApp } from "../data/store";
import { cycleLabel, dateLabel, daysUntil, nextDates } from "../data/calendar";
import { statusLabel } from "../data/domain";
import { residentName } from "../data/store";
import { distanceLabel, type Invitation } from "../data/discovery";
import type { Activity, Team } from "../data/types";
import { AppLink, SharedImage, CoverTransition, invitationName, InvitationTitle, InvitationText, InvitationBadge, InvitationPanel, InvitationPanelContent } from "./transitions";
import { meetingDetails, registrationLabel } from "../data/presentation";

export function DateCard({ invitation }: { invitation: Invitation }) {
  const db = useApp(),
    { item, date, distance } = invitation;
  const isTeam = invitation.kind === "team",
    team = isTeam ? invitation.item : undefined,
    activity = !isTeam ? invitation.item : undefined;
  const resource = `/${isTeam ? "teams" : "activities"}/${item.id}`;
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
    <ViewTransition name={invitationName(`/${isTeam ? "teams" : "activities"}/${item.id}`)} share="invitation-sheet" default="none">
      <AppLink
        invitation
        to={`/${isTeam ? "teams" : "activities"}/${item.id}`}
        className={`invitation date-invitation${corner ? " has-corner" : ""}`}
        aria-label={`查看${item.title}`}
        aria-describedby={`schedule-${item.id}`}
      >
        {corner && (
          <InvitationBadge resource={resource}><span className={`card-corner ${corner}`}>
            <span>{registered ? "已报名" : "已满员"}</span>
          </span></InvitationBadge>
        )}
        <span className="sr-only" id={`schedule-${item.id}`}>
          {dateLabel(date)} {destination ? activity?.arrival : item.time}，
          {placeLabel(destination ? activity!.destination! : item.place)}
        </span>
        <InvitationPanelContent resource={resource}><span className="date-index">
          <InvitationPanel resource={resource} rail />
          <InvitationText resource={resource} part="month"><span className="date-month">{Number(date.slice(5, 7))}月</span></InvitationText>
          <InvitationText resource={resource} part="day"><b className="date-number">{Number(date.slice(8, 10))}</b></InvitationText>
          <InvitationText resource={resource} part="weekday"><span className="date-weekday">{dateParts[1]}</span></InvitationText>
          <span className="date-countdown">{daysUntil(date, db.now)}</span>
        </span></InvitationPanelContent>
        <div className="date-card-body">
          <div className="feed-cover-row"><div>
          <div className="date-card-heading">
            <InvitationText resource={resource} part="kind"><span className="date-kind">
              {isTeam
                ? `小队 · ${{ daily: "每天", weekly: "每周", monthly: "每月" }[team!.cycle.kind]}`
                : activity?.destination
                  ? "活动 · 单次 · 出游"
                  : "活动 · 单次"}
              {joined ? " · 已加入" : ""}
            </span></InvitationText>
          </div>
          <InvitationText resource={resource} part="time"><p className="indexed-time">
            {destination ? activity?.arrival : item.time}
            {activity?.destination ? (
              <small>{destination ? "会合" : "出发"}</small>
            ) : null}
          </p></InvitationText>
          <InvitationTitle resource={`/${isTeam ? "teams" : "activities"}/${item.id}`}><h2 className="card-title">{item.title}</h2></InvitationTitle>
          </div><CoverTransition resource={`/${isTeam ? "teams" : "activities"}/${item.id}`}><img className="feed-cover" src={item.cover || `/images/${item.art}.webp`} alt="" loading="lazy" /></CoverTransition></div>
          <p className="where">
            {db.discoveryFallback && (destination ? activity?.destinationLocation?.city : item.placeLocation?.city) ? <>{destination ? activity?.destinationLocation?.city : item.placeLocation?.city} · </> : null}
            <InvitationText resource={resource} part={isTeam ? "place" : destination ? "place-destination" : "place-origin"}><span className="invitation-place-name">{destination ? activity!.destination! : item.place}</span></InvitationText>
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
              <InvitationText resource={resource} part="cycle"><span className="invitation-inline">{cycleLabel(team.cycle)}</span></InvitationText>
            ) : (
              <><InvitationText resource={resource} part="host"><span className="invitation-inline">{residentName(activity!.hostId)}发起</span></InvitationText>{!corner && <> · <InvitationText resource={resource} part="capacity"><span className="invitation-inline">{registrationLabel(activity!, db.now)}</span></InvitationText></>}</>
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
      <CoverTransition resource={`/teams/${team.id}`}><SharedImage
        id={team.id}
        className="team-mini"
        src={team.cover || `/images/${team.art}.webp`}
        alt=""
      /></CoverTransition>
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
              : "活动 · 单次"}
          </span>
          <span className="look">{host ? "本场管理" : "查看记录"}</span>
        </div>
      </div>
    </AppLink>
  );
}

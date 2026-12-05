import { useState } from "react";
import { useParams, useNavigate } from "react-router";
import { useApp } from "../data/store";
import { cycleLabel, dateLabel, localDate, nextDates } from "../data/calendar";
import { canEditTeam, joinTeam } from "../data/domain";
import { distanceLabel } from "../data/discovery";
import { Art, Empty, Modal, useAction } from "../components/ui";
import { AppLink, PageTransition } from "../components/transitions";

export default function TeamDetail() {
  const navigate = useNavigate();
  const { id } = useParams(),
    db = useApp(),
    action = useAction(),
    [leave, setLeave] = useState(false);
  const team = db.teams.find((t) => t.id === id);
  if (!team)
    return (
      <div className="content-pad">
        <Empty title="这个小队暂时找不到了" />
      </div>
    );
  const member = team.members[db.identity],
    pendingProposal = (team.memberCount ?? Object.keys(team.members).length) > 3 && db.proposals.some((p) => p.teamId === team.id && p.status === "pending"),
    canEdit = canEditTeam(team, db.identity, db.now),
    smallTeam = (team.memberCount ?? Object.keys(team.members).length) <= 3,
    dates = nextDates(team.cycle, team.time, db.now);
  const date = dates[0];
  return (
    <PageTransition>
      <div className="invitation-detail team-detail">
        <div className="detail-body">
          <p className="detail-tag">
            公开小队 · {team.memberCount ?? Object.keys(team.members).length}
            位成员{member ? " · 已加入" : ""}
          </p>
          <h1 className="detail-title">{team.title}</h1>
          {team.hidden && (
            <p className="notice">
              小队已暂停展示，暂不能更正。原计划保留。
            </p>
          )}
          <div className="meet-info">
            <p className="meet-date">
              下次：{date === localDate(db.now) ? "今日 " : ""}
              {dateLabel(date)}
            </p>
            <p className="meet-time">{team.time}</p>
            <p className="meet-place">{team.place}</p>
            {team.placeLocation?.address && team.placeLocation.address !== team.place && <p className="meet-address">{team.placeLocation.address}</p>}
            <p className="muted">
              {cycleLabel(team.cycle)}
              {db.location !== "ip" && db.location !== "none"
                ? ` · 距集合点${distanceLabel(team.distance)}`
                : ""}
            </p>
          </div>
          {!leave && action.feedback}
          {!member ? (
            <div className="actions">
              <button className="btn" disabled={action.blocked || team.hidden}
                onClick={() => action.run((s) => joinTeam(s, team.id, true), "已加入，可在“我的小队”查看。")}
              >加入小队，保存计划</button>
              <p className="muted">加入后按计划见面，不用每次报名。</p>
            </div>
          ) : canEdit ? (
            <div className="actions">
              {!team.hidden && !pendingProposal ? (
                <AppLink className="btn secondary" to={`/teams/${team.id}/edit`}>{smallTeam ? "更正小队信息" : "提议更正小队信息"}</AppLink>
              ) : (
                <button className="btn secondary" disabled>
                  {pendingProposal ? "待当前提议完成" : "提议更正小队信息"}
                </button>
              )}
              {team.hidden ? <p className="muted">恢复展示后可继续修改。</p> : pendingProposal ? (
                <p className="muted">当前提议结束后可再次更正。</p>
              ) : null}
            </div>
          ) : null}
          <Art cover={team.cover} art={team.art} id={team.id} detail />
          {team.description && <section className="detail-section"><h2 className="section-heading">小队介绍</h2><p className="detail-desc">{team.description}</p></section>}
          <h2 className="section-heading">后续安排</h2>
          <ul className="dates">
            {dates.slice(1).map((d) => (
              <li key={d}>
                <span>{dateLabel(d)}</span>
                <b>{team.time}</b>
              </li>
            ))}
          </ul>
          {member && (
            <div className="team-leave-action">
              <button className="btn secondary" disabled={action.blocked}
                onClick={() => { action.clear(); setLeave(true); }}
              >离开小队</button>
            </div>
          )}
        </div>
        {leave ? (
          <Modal
            title="离开这个小队？"
            busy={action.working}
            close={() => setLeave(false)}
          >
            <p>
              {(team.memberCount ?? Object.keys(team.members).length) === 1
                ? "您是最后一位成员。离开后，小队及其提议记录将永久删除，无法恢复。"
                : "离开后仍可查看公开计划。再次加入时，入队时间重新计算。"}
            </p>
            {action.feedback}
            <div className="actions">
              <button
                className="btn danger"
                disabled={action.blocked}
                onClick={() =>
                  action.run(
                    (s) => joinTeam(s, team.id, false),
                    "已离开小队。",
                    () => { setLeave(false); void navigate("/me/teams", { replace: true }); },
                  )
                }
              >
                {action.working ? "正在保存…" : "确认离开"}
              </button>
              <button
                className="btn secondary"
                disabled={action.working}
                onClick={() => setLeave(false)}
              >
                继续留在小队
              </button>
            </div>
          </Modal>
        ) : null}
      </div>
    </PageTransition>
  );
}

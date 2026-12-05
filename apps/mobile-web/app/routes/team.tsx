import { DetailCover } from "../components/detail-cover";
import { InvitationDate } from "../components/invitation-date";
import { FormFooter } from "../components/form-footer";
import { startTransition, addTransitionType, useState } from "react";
import { useParams, useNavigate } from "react-router";
import { useApp } from "../data/store";
import { cycleLabel, dateLabel, localDate, nextDates } from "../data/calendar";
import { canEditTeam, joinTeam } from "../data/domain";
import { distanceLabel } from "../data/discovery";
import { Empty, Modal, useAction } from "../components/ui";
import { AppLink, PageTransition, InvitationTitle, InvitationText, InvitationPanel, InvitationPanelContent } from "../components/transitions";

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
            <InvitationText resource={`/teams/${team.id}`} part="kind"><span>公开小队</span></InvitationText> · {team.memberCount ?? Object.keys(team.members).length}
            位成员{member ? " · 已加入" : ""}
          </p>
          <InvitationTitle resource={`/teams/${team.id}`}><h1 className="detail-title">{team.title}</h1></InvitationTitle>
          {team.description && <p className="detail-desc detail-intro">{team.description}</p>}
          {team.hidden && (
            <p className="notice">
              小队已暂停展示，暂不能更正。原计划保留。
            </p>
          )}
          <InvitationPanelContent resource={`/teams/${team.id}`}><div className="meet-info">
            <InvitationPanel resource={`/teams/${team.id}`} />
            <div className="meeting-top"><div>
            <p className="meet-date">
              下次：{date === localDate(db.now) ? "今日 " : ""}
              <InvitationDate resource={`/teams/${team.id}`} date={date} />
            </p>
            <InvitationText resource={`/teams/${team.id}`} part="time"><p className="meet-time">{team.time}</p></InvitationText>
            </div><DetailCover resource={`/teams/${team.id}`} cover={team.cover} art={team.art} title={team.title} /></div>
            <div className="meet-location">
            <p className="meet-place"><InvitationText resource={`/teams/${team.id}`} part="place"><span className="invitation-place-name">{team.place}</span></InvitationText></p>
            {team.placeLocation?.address && team.placeLocation.address !== team.place && <p className="meet-address">{team.placeLocation.address}</p>}
            <p className="muted">
              <InvitationText resource={`/teams/${team.id}`} part="cycle"><span className="invitation-inline">{cycleLabel(team.cycle)}</span></InvitationText>
              {db.location !== "ip" && db.location !== "none"
                ? ` · 距集合点${distanceLabel(team.distance)}`
                : ""}
            </p>
            </div>
          </div></InvitationPanelContent>
          {!leave && action.feedback}
          {!member ? (
            <FormFooter>
              <button className="btn participation-button" aria-busy={action.working} disabled={action.blocked || team.hidden}
                onClick={() => action.run((s) => joinTeam(s, team.id, true), "已加入，可在“我的小队”查看。")}
              >{action.working ? "正在加入…" : "加入小队，保存计划"}</button>
            </FormFooter>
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
          <section className="team-schedule" aria-labelledby="team-schedule-title">
          <h2 className="section-heading" id="team-schedule-title">后续安排</h2>
          <ul className="dates">
            {dates.slice(1).map((d) => (
              <li key={d}>
                <span>{dateLabel(d)}</span>
                <b>{team.time}</b>
              </li>
            ))}
          </ul>
          </section>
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
                    () => { setLeave(false); startTransition(() => { addTransitionType("nav-back"); void navigate("/me/teams", { replace: true }); }); },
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

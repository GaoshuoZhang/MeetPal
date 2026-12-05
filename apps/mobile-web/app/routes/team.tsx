import { useState } from "react";
import { useParams } from "react-router";
import { useApp } from "../data/store";
import { cycleLabel, dateLabel, localDate, nextDates } from "../data/calendar";
import { eligible, eligibleAt, joinTeam } from "../data/domain";
import { distanceLabel } from "../data/discovery";
import { Art, Empty, Modal, useAction } from "../components/ui";
import { AppLink, PageTransition } from "../components/transitions";
import { ShareButton } from "../components/share";

export default function TeamDetail() {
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
    pendingProposal = db.proposals.some((p) => p.teamId === team.id && p.status === "pending"),
    canEdit = eligible(team, db.identity, db.now),
    dates = nextDates(team.cycle, team.time, db.now);
  const date = dates[0];
  return (
    <PageTransition>
      <div>
        <Art art={team.art} id={team.id} detail />
        <div className="detail-body">
          <p className="detail-tag">
            公开小队 · {team.memberCount ?? Object.keys(team.members).length}
            位成员
          </p>
          <h1 className="detail-title">{team.title}</h1>
          {team.hidden && (
            <p className="notice">
              这个小队已暂停公开展示，已有计划保留。恢复前暂不能编辑。
            </p>
          )}
          <div className="meet-info">
            <p className="meet-date">
              下次：{date === localDate(db.now) ? "今日 " : ""}
              {dateLabel(date)}
            </p>
            <p className="meet-time">{team.time}</p>
            <p className="meet-place">{team.place}</p>
            <p className="muted">
              {cycleLabel(team.cycle)}
              {db.location !== "ip" && db.location !== "none"
                ? ` · 距集合点${distanceLabel(team.distance)}`
                : ""}
            </p>
          </div>
          <p className="detail-desc">{team.description}</p>
          {!leave && action.feedback}
          <div className="actions">
            <button
              className={`btn ${member ? "secondary" : ""}`}
              disabled={action.blocked || (!member && team.hidden)}
              onClick={() =>
                member
                  ? (action.clear(), setLeave(true))
                  : action.run(
                      (s) => joinTeam(s, team.id, true),
                      "已加入。计划已放入「我的小队」，下次按约直接参加。",
                    )
              }
            >
              {member ? "已加入 · 离开小队" : "加入小队，保存计划"}
            </button>
            {member ? (
              <>
                {canEdit && !team.hidden && !pendingProposal ? (
                  <AppLink
                    className="btn secondary"
                    to={`/teams/${team.id}/edit`}
                  >
                    提议更正小队信息
                  </AppLink>
                ) : (
                  <button className="btn secondary" disabled>
                    {pendingProposal ? "待当前提议完成" : "提议更正小队信息"}
                  </button>
                )}
                <p className="muted">
                  {team.hidden
                    ? "恢复展示后可继续修改。"
                    : pendingProposal
                      ? "当前提议完成后，可以再次提议更正小队信息。"
                    : canEdit
                      ? "您已加入满7天，可以提出修改。"
                      : `加入满7天后可修改，${dateLabel(localDate(eligibleAt(team, db.identity)))} ${new Date(Date.parse(eligibleAt(team, db.identity)) + 28_800_000).toISOString().slice(11, 16)}起可用。`}
                </p>
              </>
            ) : (
              <p className="muted">
                加入后可在「我的小队」找回。按计划直接参加，不用逐次报名。
              </p>
            )}
          </div>
          <h2 className="section-heading">后续安排</h2>
          <ul className="dates">
            {dates.slice(1).map((d) => (
              <li key={d}>
                <span>{dateLabel(d)}</span>
                <b>{team.time}</b>
              </li>
            ))}
          </ul>
          <div className="actions">
            {!team.hidden && (
              <ShareButton href={`/teams/${team.id}`} title={team.title} />
            )}
          </div>
        </div>
        {leave ? (
          <Modal
            title="离开这个小队？"
            busy={action.working}
            close={() => setLeave(false)}
          >
            <p>
              离开后仍能查看公开计划。再次加入时，修改和表态的7天资格会重新计算。
            </p>
            {action.feedback}
            <div className="actions">
              <button
                className="btn danger"
                disabled={action.blocked}
                onClick={() =>
                  action.run(
                    (s) => joinTeam(s, team.id, false),
                    "已离开小队，公开计划仍可查看。",
                    () => setLeave(false),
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

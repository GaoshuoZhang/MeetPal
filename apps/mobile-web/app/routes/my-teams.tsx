import { useApp, apiRepository } from "../data/store";
import { useEffect, useId, useRef, useState } from "react";
import { CaretDownFilled, CaretUpFilled } from "@ant-design/icons";
import { changeValue, fieldNames, vote, voteReason } from "../data/domain";
import { residentName } from "../data/store";
import type { Proposal, Vote } from "../data/types";
import { TeamCard } from "../components/cards";
import { Empty, useAction } from "../components/ui";
import { PageTransition } from "../components/transitions";

function ProposalCard({ proposal: p }: { proposal: Proposal }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const db = useApp(),
    action = useAction(),
    reason = db.teams.find((t) => t.id === p.teamId)?.hidden
      ? "小队暂停公开展示，恢复后可继续表态。"
      : voteReason(db, p);
  const states = {
    pending: "等待成员表态",
    approved: "提议已通过",
    rejected: "提议未通过",
    stale: "安排已更新，这项提议不再适用",
  };
  const count = (v: Vote) =>
    p.counts?.[v] ?? Object.values(p.votes).filter((x) => x === v).length;
  const choice = p.votes[db.identity];
  const open = !choice || expanded;
  return (
    <section className="proposal">
      {choice && (
        <button
          ref={toggleRef}
          type="button"
          className="proposal-toggle"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setExpanded((value) => !value)}
        >
          <span>{p.status === "pending" ? "待完成提议，您已表态" : states[p.status]}</span>
          {open ? <CaretUpFilled aria-hidden="true" /> : <CaretDownFilled aria-hidden="true" />}
        </button>
      )}
      <div className="proposal-body" id={detailsId} hidden={!open}>
      <p className="proposal-author">
        {residentName(p.author)}提议 · {states[p.status]}
      </p>
      <h3>
        {p.status === "pending"
          ? "把见面安排调整一下，您赞成吗？"
          : "这次调整的结果"}
      </h3>
      {Object.entries(p.after).map(([key, value]) => (
        <div className="proposal-values" key={key}>
          <h4>{fieldNames[key]}</h4>
          <div className="proposal-comparison">
            <div><span className="proposal-value-label">原安排</span>{key === "cover" && p.before.cover ? <img className="cover-preview" src={p.before.cover} alt="原封面" /> : <del>{key === "cover" ? "默认封面" : changeValue(key, p.before[key as keyof typeof p.before])}</del>}</div>
            <div><span className="proposal-value-label">提议改为</span>{key === "cover" && value ? <img className="cover-preview" src={String(value)} alt="提议封面" /> : <strong>{key === "cover" ? "默认封面" : changeValue(key, value)}</strong>}</div>
          </div>
        </div>
      ))}
      {reason && !choice ? <p className="muted">{reason}</p> : null}
      <div className="votes">
        {(
          [
            ["yes", "赞成"],
            ["no", "反对"],
            ["unsure", "弃权"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            disabled={!!reason || action.blocked}
            aria-pressed={p.votes[db.identity] === value}
            className={p.votes[db.identity] === value ? "selected" : ""}
            onClick={() =>
              action.run((s) => vote(s, p.id, value), "", () => {
                setExpanded(false);
                requestAnimationFrame(() => toggleRef.current?.focus({ preventScroll: true }));
              })
            }
          >
            <span>{label}</span>{" "}<span>{count(value)} 票</span>
          </button>
        ))}
      </div>
      </div>
      {action.feedback}
    </section>
  );
}
export function MyTeamsContent({ embedded = false }: { embedded?: boolean }) {
  useEffect(() => {
    void apiRepository.refreshInBackground();
  }, []);
  const db = useApp(),
    teams = db.teams
      .filter((t) => t.members[db.identity])
      .sort(
        (a, b) =>
          Number(
            db.proposals.some(
              (p) => p.teamId === b.id && p.status === "pending",
            ),
          ) -
          Number(
            db.proposals.some(
              (p) => p.teamId === a.id && p.status === "pending",
            ),
          ),
      );
  return (
      <div className={embedded ? "teams-layout" : "content-pad teams-layout"}>
        {!embedded && <h1 className="sr-only">我的小队</h1>}
        <p className="muted">按计划直接参加，不用每次报名。</p>
        {!db.identity ? (
          <Empty level={2} login title="登录后查看我的小队">
            <p>登录后查看已加入的小队。</p>
          </Empty>
        ) : teams.length ? (
          teams.map((t) => (
            <section className="mine-plan" key={t.id}>
              <div className="team-plan-card">
              <TeamCard team={t} />
              {db.proposals
                .filter((p) => p.teamId === t.id && p.status === "pending")
                .map((p) => (
                  <ProposalCard key={`${p.id}:${db.identity}`} proposal={p} />
                ))}
              </div>
              {db.proposals.some(
                (p) => p.teamId === t.id && p.status !== "pending",
              ) && (
                <details className="proposal-history">
                  <summary>
                    查看已处理的提议（
                    {
                      db.proposals.filter(
                        (p) => p.teamId === t.id && p.status !== "pending",
                      ).length
                    }
                    ）
                  </summary>
                  {db.proposals
                    .filter((p) => p.teamId === t.id && p.status !== "pending")
                    .map((p) => (
                      <ProposalCard key={`${p.id}:${db.identity}`} proposal={p} />
                    ))}
                </details>
              )}
            </section>
          ))
        ) : (
          <Empty level={2} title="还没有加入小队">
            <p>去活动页看看，找个喜欢的小队。</p>
          </Empty>
        )}
      </div>
  );
}

export default function MyTeams() {
  return <PageTransition><MyTeamsContent /></PageTransition>;
}

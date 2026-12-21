import { VoicePlayer } from "../components/voice-player";
import { PlanChanges } from "../components/plan-changes";
import { FormFooter } from "../components/form-footer";
import { useState } from "react";
import { useParams } from "react-router";
import { useApp } from "../data/store";
import { residentName } from "../data/store";
import {
  activityState,
  cancelRegistration,
  cannotAttend,
  register,
  statusLabel,
} from "../data/domain";
import type { Activity, Meeting } from "../data/types";
import { Empty, Modal, useAction } from "../components/ui";
import { AppLink, PageTransition, InvitationTitle, InvitationText, InvitationBadge } from "../components/transitions";
import {
  MeetingChoices,
  MeetingInfo,
} from "../components/activity-info";
import { registrationLabel } from "../data/presentation";

function ActivityContent({ activity: a }: { activity: Activity }) {
  const db = useApp(),
    action = useAction(),
    r = a.registrations[db.identity];
  const [meeting, setMeeting] = useState<Meeting>(
    () =>
      r?.meeting ||
      (a.nearby === "destination" && a.allowDestination
        ? "destination"
        : "origin"),
  );
  const [cancel, setCancel] = useState(false);
  const count = a.registrationCount ?? Object.keys(a.registrations).length,
    available = a.capacity === 0 ? Infinity : a.capacity - count,
    status = activityState(a, db.now),
    host = a.hostId === db.identity;
  return (
    <PageTransition>
      <div className="invitation-detail activity-detail">
        <div className="detail-body">
          <div className="detail-heading-meta">
          <p className="detail-tag">
            <InvitationText resource={`/activities/${a.id}`} part="kind"><span>活动 · 单次{a.destination ? " · 出游" : ""}</span></InvitationText> · <InvitationText resource={`/activities/${a.id}`} part="host"><span className="invitation-inline">{residentName(a.hostId)}发起</span></InvitationText>
            {status !== "upcoming" ? ` · ${statusLabel(a, db.now)}` : ""}
          </p>
          {(r || available <= 0) && <InvitationBadge resource={`/activities/${a.id}`}><span className={`detail-status-badge ${r ? "registered" : "full"}`}>{r ? "已报名" : "已满员"}</span></InvitationBadge>}
          </div>
          <InvitationTitle resource={`/activities/${a.id}`}><h1 className="detail-title">{a.title}</h1></InvitationTitle>
          {a.description && <p className="detail-desc detail-intro">{a.description}</p>}
          {a.messageAudio && <VoicePlayer title="发起人想说的话" src={a.messageAudio} />}
          {a.hidden && (
            <p className="notice">这场活动已暂停公开展示。您的记录仍然保留。</p>
          )}
          <MeetingInfo
            activity={a}
            showCover
            meeting={r?.meeting || meeting}
          />
          {r && meeting !== r.meeting && (
            <p className="notice">
              会合点已更改，尚未保存。
            </p>
          )}
          {!host && status === "upcoming" ? (
            <MeetingChoices
              activity={a}
              value={meeting}
              onChange={setMeeting}
              disabled={a.hidden || action.blocked}
            />
          ) : null}
          <PlanChanges changes={a.changes} />
          <section className="activity-primary">
            <div className="capacity">
              <span>
                {count}人已报 / {a.capacity === 0 ? "人数不限" : `${a.capacity}人`}
              </span>
              <InvitationText resource={`/activities/${a.id}`} part="capacity"><b>{registrationLabel(a, db.now)}</b></InvitationText>
            </div>

            <dl className="participation-summary">
              <div><dt>费用</dt><dd>{a.cost}{a.costAudio && <VoicePlayer title="费用语音说明" src={a.costAudio}/>}</dd></div>
              <div><dt>体力消耗</dt><dd>{a.effort}</dd></div>
              {!!a.accessibility?.length && <div><dt>无障碍友好</dt><dd>{a.accessibility.join("、")}</dd></div>}
              {a.durationHours ? <div><dt>时长</dt><dd>预计{a.durationHours}小时</dd></div> : null}
            </dl>
            {!cancel && action.feedback}
            <div className="actions">
              {host ? (
                <AppLink className="btn" to={`/manage/activities/${a.id}`}>
                  管理本场活动
                </AppLink>
              ) : status === "upcoming" ? (
                <FormFooter>{r ? (
                  <>
                    <button
                      className="btn secondary"
                      disabled={action.blocked}
                      onClick={() => {
                        action.clear();
                        setCancel(true);
                      }}
                    >
                      取消报名
                    </button>
                    {a.allowDestination && meeting !== r.meeting ? (
                      <button
                        className="btn"
                        disabled={action.blocked || a.hidden}
                        onClick={() =>
                          action.run(
                            (s) => register(s, a.id, meeting),
                            "会合点已更新。",
                          )
                        }
                      >
                        保存新的会合点
                      </button>
                    ) : null}

                  </>
                ) : (
                  <>
                    <button
                      className="btn participation-button"
                      aria-busy={action.working}
                      disabled={available <= 0 || a.hidden || action.blocked}
                      onClick={() =>
                        action.run(
                          (s) => register(s, a.id, meeting),
                          "报名成功",
                        )
                      }
                    >
                      {action.working
                        ? "正在报名…"
                        : a.hidden
                          ? "暂停报名"
                          : available <= 0
                            ? "已满员，暂不能报名"
                            : "我要报名"}
                    </button>
                  </>
                )}</FormFooter>
              ) : (
                <>

                  {r && status === "started" && r.attendance === "pending" ? (
                    <button
                      className="btn secondary"
                      disabled={action.blocked}
                      onClick={() =>
                        action.run(
                          (s) => cannotAttend(s, a.id),
                          "已告知发起人今天来不了。",
                        )
                      }
                    >
                      今天来不了，告知发起人
                    </button>
                  ) : null}

                </>
              )}
            </div>
          </section>
        </div>
        {cancel ? (
          <Modal
            title="取消这次报名？"
            busy={action.working}
            close={() => setCancel(false)}
          >
            <p>取消后会释放名额，活动记录中不再显示本次未参加的安排。</p>
            {action.feedback}
            <div className="actions">
              <button
                className="btn danger"
                disabled={action.blocked}
                onClick={() =>
                  action.run(
                    (s) => cancelRegistration(s, a.id),
                    "已取消报名。",
                    () => setCancel(false),
                  )
                }
              >
                {action.working ? "正在保存…" : "确认取消报名"}
              </button>
              <button
                className="btn secondary"
                disabled={action.working}
                onClick={() => setCancel(false)}
              >
                保留报名
              </button>
            </div>
          </Modal>
        ) : null}
      </div>
    </PageTransition>
  );
}
export default function ActivityDetail() {
  const { id } = useParams(),
    db = useApp(),
    a = db.activities.find((a) => a.id === id);
  return a ? (
    <ActivityContent key={`${a.id}:${db.identity}`} activity={a} />
  ) : (
    <div className="content-pad">
      <Empty title="这个活动暂时找不到了" />
    </div>
  );
}

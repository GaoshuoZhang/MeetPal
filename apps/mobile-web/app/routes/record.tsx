import { VoicePlayer } from "../components/voice-player";
import { PlanChanges } from "../components/plan-changes";
import { useState } from "react";
import { ReasonForm } from "../components/management-forms";
import { useParams } from "react-router";
import { useApp } from "../data/store";
import {
  activityState,
  cannotAttend,
  feedback,
  statusLabel,
} from "../data/domain";
import { Empty, Modal, useAction } from "../components/ui";
import { AppLink, PageTransition } from "../components/transitions";
import { ActivityDescription, MeetingInfo } from "../components/activity-info";

export default function Record() {
  const { id } = useParams(),
    db = useApp(),
    action = useAction(),
    [report, setReport] = useState(false);
  const a = db.activities.find((a) => a.id === id),
    r = a?.registrations[db.identity];
  if (!a || (!r && a.hostId !== db.identity))
    return (
      <div className="content-pad">
        <Empty
          login={!db.identity}
          title={
            !db.identity
              ? "登录后查看活动记录"
              : !a
                ? "这个活动暂时找不到了"
                : "这不是您的活动记录"
          }
        >
          <p>请登录报名时使用的账号查看。</p>
        </Empty>
      </div>
    );
  const result =
    a.status === "not-held"
      ? "本场未举办"
      : a.status === "cancelled"
        ? "活动已取消"
        : r
          ? {
              present: "已到场",
              absent: "未到场",
              pending: "待核对",
              unavailable: "已告知今天来不了",
            }[r.attendance]
          : "本场发起人";
  return (
    <PageTransition>
      <div className="invitation-detail activity-record">
        <div className="detail-body">
          <p className="detail-tag">我的活动记录 · {statusLabel(a, db.now)}</p>
          <h1 className="detail-title">{a.title}</h1>
          {a.description && <p className="detail-desc detail-intro">{a.description}</p>}
          {a.messageAudio && <VoicePlayer title="发起人想说的话" src={a.messageAudio} />}
          <MeetingInfo activity={a} meeting={r?.meeting} showCover />
          <PlanChanges changes={a.changes} />
          {r?.attendance !== "pending" && <p className="record-status">{result}</p>}
          <ActivityDescription activity={a} showDescription={false} showDestination={false} showChanges={false} />
          {!report && action.feedback}
          <div className="actions">
            {a.hostId === db.identity ? (
              <AppLink className="btn" to={`/manage/activities/${a.id}`}>
                管理本场活动
              </AppLink>
            ) : activityState(a, db.now) === "upcoming" ? (
              <AppLink className="btn secondary" to={`/activities/${a.id}`}>
                修改会合点或取消报名
              </AppLink>
            ) : activityState(a, db.now) === "started" &&
              r?.attendance === "pending" ? (
              <button
                className="btn secondary"
                disabled={action.blocked}
                onClick={() =>
                  action.run((s) => cannotAttend(s, a.id), "已告知本场发起人。")
                }
              >
                今天来不了，告知发起人
              </button>
            ) : null}
            <button
              className="btn secondary"
              disabled={action.blocked}
              onClick={() => {
                action.clear();
                setReport(true);
              }}
            >
              {a.status === "ended"
                ? "到场结果有误，申请核对"
                : "找不到发起人或反馈问题"}
            </button>
          </div>
          {db.feedback
            .filter((f) => f.activityId === a.id && f.userId === db.identity)
            .map((f) => (
              <section className="feedback-receipt" key={f.id}>
                反馈 ·{" "}
                {f.status === "resolved" ? "已回复" : "待核对"}
                <br />
                {f.reason}
                {f.response && (
                  <>
                    <br />
                    回复：{f.response}
                  </>
                )}
              </section>
            ))}
        </div>
        {report ? (
          <Modal
            title="遇到了什么问题"
            busy={action.working}
            close={() => setReport(false)}
          >
            <ReasonForm
              label="需要核对什么"
              submitLabel="提交反馈"
              busy={action.working}
              blocked={action.blocked}
              feedback={action.feedback}
              onSubmit={(reason) =>
                action.run(
                  (s) => feedback(s, a.id, reason),
                  "已收到您的反馈，回复后会通知您。",
                  () => setReport(false),
                )
              }
            >
              <p className="muted">
                回复会显示在“通知”。
              </p>
            </ReasonForm>
          </Modal>
        ) : null}
      </div>
    </PageTransition>
  );
}

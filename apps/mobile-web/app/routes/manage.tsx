import { VoicePlayer } from "../components/voice-player";
import { PlanChanges } from "../components/plan-changes";
import { useState } from "react";
import { useParams } from "react-router";
import { useApp } from "../data/store";
import { residentName } from "../data/store";
import {
  activityState,
  cancelActivity,
  markAttendance,
  reschedule,
  statusLabel,
} from "../data/domain";
import { Art, Empty, Modal, useAction } from "../components/ui";
import { PageTransition } from "../components/transitions";
import { MeetingInfo } from "../components/activity-info";
import type { Activity } from "../data/types";
import { ReasonForm, ScheduleForm } from "../components/management-forms";

function Management({ activity: a }: { activity: Activity }) {
  const db = useApp(),
    action = useAction(),
    state = activityState(a, db.now);
  const [modal, setModal] = useState<"cancel" | "reschedule" | null>(
    null,
  );
  const entries = Object.entries(a.registrations);
  return (
    <PageTransition>
      <div>
        <Art cover={a.cover} art={a.art} id={a.id} detail />
        <div className="detail-body">
          <p className="detail-tag">我发起的 · {statusLabel(a, db.now)}</p>
          <h1 className="detail-title">{a.title}</h1>
          {a.messageAudio && <VoicePlayer title="您给大家的留言" src={a.messageAudio} />}
          <MeetingInfo activity={a} />
          {!modal && action.feedback}
          <h2 className="section-heading">报名与到场 · {entries.length}人</h2>
          <p className="muted">
            {state === "upcoming"
              ? `${a.date} ${a.time}开始后可确认到场。`
              : "请核对实际到场情况。"}
          </p>
          {entries.length ? (
            entries.map(([id, r]) => (
              <section className="private-person" key={id}>
                <div className="attendee-info"><h3>{residentName(id)}{db.attendeePhones?.[id] && <span className="attendee-phone"> · {db.attendeePhones[id]}</span>}</h3>
                <p className="muted">
                  {r.meeting === "destination"
                    ? `${a.arrival} · ${a.destination}`
                    : `${a.time} · ${a.place}`}
                </p>
                {r.attendance !== "pending" && <p className="record-status">
                  {
                    {
                      pending: "",
                      present: "已到场",
                      absent: "未到场",
                      unavailable: "已告知今天来不了",
                    }[r.attendance]
                  }
                </p>}
                </div>
                {state === "started" ? (
                  <div className="actions">
                    <button
                      className={`btn ${r.attendance === "present" ? "secondary" : ""}`}
                      disabled={action.blocked}
                      onClick={() =>
                        action.run(
                          (s) =>
                            markAttendance(
                              s,
                              a.id,
                              id,
                              r.attendance !== "present",
                            ),
                          r.attendance === "present"
                            ? "已撤回到场标记。"
                            : "已记为到场。",
                        )
                      }
                    >
                      {r.attendance === "present"
                        ? "撤回到场标记"
                        : r.attendance === "unavailable"
                          ? "实际已到场"
                          : "确认已到场"}
                    </button>
                  </div>
                ) : null}
              </section>
            ))
          ) : (
            <p className="empty">
              还没有人报名。
            </p>
          )}
          <PlanChanges changes={a.changes} />
          <div className="actions">
            {state === "upcoming" ? (
              <>
                <button
                  className="btn secondary"
                  disabled={a.hidden || action.blocked}
                  onClick={() => {
                    action.clear();
                    setModal("reschedule");
                  }}
                >
                  调整时间或集合点
                </button>
                <button
                  className="btn danger"
                  disabled={action.blocked}
                  onClick={() => {
                    action.clear();
                    setModal("cancel");
                  }}
                >
                  取消本场活动
                </button>
              </>
            ) : null}
          </div>
        </div>
        {modal ? (
          <Modal
            title={modal === "cancel" ? "取消本场活动" : "调整这次的安排"}
            busy={action.working}
            close={() => setModal(null)}
          >
            {modal === "reschedule" ? (
              <ScheduleForm
                activity={a}
                busy={action.working}
                blocked={action.blocked}
                feedback={action.feedback}
                onSubmit={(v) =>
                  action.run(
                    (s) =>
                      reschedule(
                        s,
                        a.id,
                        v.date,
                        v.time,
                        v.place,
                        v.reason,
                        v.duration,
                        v.arrival,
                        v.placeLocation,
                      ),
                    "安排已更新，已通知报名的邻居。",
                    () => setModal(null),
                  )
                }
              />
            ) : (
              <ReasonForm
                label="取消原因"
                submitLabel="确认取消活动"
                busy={action.working}
                blocked={action.blocked}
                feedback={action.feedback}
                onSubmit={(reason) =>
                  action.run(
                    (s) => cancelActivity(s, a.id, reason),
                    "活动已取消，已通知报名的邻居。",
                    () => setModal(null),
                  )
                }
              >
                <p>取消后会告知已报名的邻居，记录和原因仍可查看。</p>
              </ReasonForm>
            )}
          </Modal>
        ) : null}
      </div>
    </PageTransition>
  );
}
export default function Manage() {
  const { id } = useParams(),
    db = useApp(),
    a = db.activities.find((a) => a.id === id);
  if (!a || a.hostId !== db.identity)
    return (
      <div className="content-pad">
        <Empty
          login={!db.identity}
          title={
            !db.identity
              ? "登录后查看本场名单"
              : !a
                ? "这个活动暂时找不到了"
                : "只有本场发起人可查看名单"
          }
        >
          <p>请登录发起这场活动的账号。</p>
        </Empty>
      </div>
    );
  return <Management key={a.id} activity={a} />;
}

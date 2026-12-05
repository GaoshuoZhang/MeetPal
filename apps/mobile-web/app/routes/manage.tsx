import { CoverPicker } from "../components/cover-picker";
import { useState } from "react";
import { useParams } from "react-router";
import { useApp } from "../data/store";
import { residentName } from "../data/store";
import {
  activityState,
  updateActivityCover,
  cancelActivity,
  finishActivity,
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
  const [modal, setModal] = useState<"cancel" | "finish" | "reschedule" | null>(
    null,
  );
  const [held, setHeld] = useState(true),
    [checked, setChecked] = useState(false);
  const entries = Object.entries(a.registrations);
  return (
    <PageTransition>
      <div>
        <Art cover={a.cover} art={a.art} id={a.id} detail />
        <div className="detail-body">
          <p className="detail-tag">我发起的 · {statusLabel(a, db.now)}</p>
          <h1 className="detail-title">{a.title}</h1>
          <details className="cover-management"><summary>更换活动封面</summary><CoverPicker value={a.cover} onChange={(cover) => updateActivityCover(a.id, cover)} disabled={a.hidden || action.blocked} /></details>
          <MeetingInfo activity={a} />
          {!modal && action.feedback}
          <h2 className="section-heading">报名与到场 · {entries.length}人</h2>
          <p className="muted">
            {state === "upcoming"
              ? `${a.date} ${a.time}开始后可点名和确认结束。`
              : "请核对实际到场情况。"}
          </p>
          {entries.length ? (
            entries.map(([id, r]) => (
              <section className="private-person" key={id}>
                <h3>{residentName(id)}</h3>
                <p className="muted">
                  {r.meeting === "destination"
                    ? `${a.arrival} · ${a.destination}`
                    : `${a.time} · ${a.place}`}
                </p>
                <p className="record-status">
                  {
                    {
                      pending: "待核对",
                      present: "已到场",
                      absent: "未到场",
                      unavailable: "已告知今天来不了",
                    }[r.attendance]
                  }
                </p>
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
          {a.changes.map((c, i) => (
            <p className="notice" key={i}>
              {c}
            </p>
          ))}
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
            <button
              className="btn"
              disabled={state !== "started" || action.blocked}
              onClick={() => {
                action.clear();
                setModal("finish");
              }}
            >
              {state === "ended" || state === "not-held"
                ? "本场结果已保存"
                : "确认本场结束"}
            </button>
          </div>
        </div>
        {modal ? (
          <Modal
            title={
              modal === "finish"
                ? "确认本场结束"
                : modal === "cancel"
                  ? "取消本场活动"
                  : "调整这次的安排"
            }
            busy={action.working}
            close={() => setModal(null)}
          >
            {modal === "finish" ? (
              <>
                <p>结束后不能再修改本场点名，请先核对结果。</p>
                <label className="choice">
                  <input
                    type="checkbox"
                    name="held"
                    disabled={action.working}
                    checked={held}
                    onChange={(e) => setHeld(e.target.checked)}
                  />
                  <span>这场活动实际举办了</span>
                </label>
                {held ? (
                  <label className="choice">
                    <input
                      type="checkbox"
                      name="checked"
                      disabled={action.working}
                      checked={checked}
                      onChange={(e) => setChecked(e.target.checked)}
                    />
                    <span>
                      已核对完整名单，其他未告知、未点名的居民记为未到场
                    </span>
                  </label>
                ) : (
                  <p className="notice">
                    本场将记为「未举办」，不会把居民记为未到场。
                  </p>
                )}
                {action.feedback}
                <button
                  disabled={action.blocked}
                  className="btn"
                  onClick={() =>
                    action.run(
                      (s) => finishActivity(s, a.id, held, checked),
                      "本场已结束，参加结果已保存。",
                      () => setModal(null),
                    )
                  }
                >
                  {action.working ? "正在保存…" : "确认结束并保存结果"}
                </button>
              </>
            ) : modal === "reschedule" ? (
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

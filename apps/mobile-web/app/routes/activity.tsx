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
import { Art, Empty, Modal, useAction } from "../components/ui";
import { AppLink, PageTransition } from "../components/transitions";
import {
  ActivityDescription,
  MeetingChoices,
  MeetingInfo,
} from "../components/activity-info";
import { ShareButton } from "../components/share";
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
    available = a.capacity - count,
    status = activityState(a, db.now),
    host = a.hostId === db.identity;
  return (
    <PageTransition>
      <div>
        <Art art={a.art} id={a.id} detail />
        <div className="detail-body">
          <p className="detail-tag">
            单次活动 · {residentName(a.hostId)}发起
            {status !== "upcoming" ? ` · ${statusLabel(a, db.now)}` : ""}
          </p>
          <h1 className="detail-title">{a.title}</h1>
          {a.hidden && (
            <p className="notice">这场活动已暂停公开展示。您的记录仍然保留。</p>
          )}
          <MeetingInfo
            activity={a}
            meeting={r?.meeting || meeting}
            personal={!!r}
          />
          {r && meeting !== r.meeting && (
            <p className="notice">
              上方是已保存的会合安排。下方的新选择尚未保存，请点“保存新的会合点”确认。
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
          <section className="activity-primary">
            <div className="capacity">
              <span>
                {count}人已报 / {a.capacity}人
              </span>
              <b>{registrationLabel(a, db.now)}</b>
            </div>
            <p className="muted">
              {a.cost} · {a.effort}
              {a.durationHours ? ` · 预计${a.durationHours}小时` : ""}
            </p>
            {!cancel && action.feedback}
            <div className="actions">
              {host ? (
                <AppLink className="btn" to={`/manage/activities/${a.id}`}>
                  管理本场活动
                </AppLink>
              ) : status === "upcoming" ? (
                r ? (
                  <>
                    <button
                      className="btn secondary"
                      disabled={action.blocked}
                      onClick={() => {
                        action.clear();
                        setCancel(true);
                      }}
                    >
                      已报名 · 取消报名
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
                    <AppLink className="inline-link" to={`/me/records/${a.id}`}>
                      查看我的会合安排
                    </AppLink>
                  </>
                ) : (
                  <>
                    <button
                      className="btn"
                      disabled={available <= 0 || a.hidden || action.blocked}
                      onClick={() =>
                        action.run(
                          (s) => register(s, a.id, meeting),
                          "报名成功，集合安排已放入「活动记录」。",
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
                )
              ) : (
                <>
                  <p className="notice">
                    {statusLabel(a, db.now)}
                    {status === "started" ? "，报名已关闭。" : "。"}
                  </p>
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
                  {r ? (
                    <AppLink
                      className="btn secondary"
                      to={`/me/records/${a.id}`}
                    >
                      查看我的活动记录
                    </AppLink>
                  ) : null}
                </>
              )}
            </div>
          </section>
          <ActivityDescription activity={a} />
          <div className="actions">
            {!a.hidden && status === "upcoming" && (
              <ShareButton href={`/activities/${a.id}`} title={a.title} />
            )}
          </div>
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

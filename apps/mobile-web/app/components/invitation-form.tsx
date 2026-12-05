import {
  startTransition,
  addTransitionType,
  useEffect,
  useRef,
  useState,
  ViewTransition,
} from "react";
import { useNavigate } from "react-router";
import { newDraftId } from "../data/id";
import { apiRepository, useApp } from "../data/store";
import { cycleLabel, dateLabel, localDate, nextDates } from "../data/calendar";
import {
  changeValue,
  editTeam,
  eligible,
  fieldNames,
  publish,
  teamPlan,
} from "../data/domain";
import type { Draft, Team, TeamPlan } from "../data/types";
import { Empty, Notice, useAction } from "./ui";
import { PageTransition } from "./transitions";
import { CycleFields } from "./cycle-fields";
import { Field, focusInvalid } from "./field";
import { ApiError } from "../data/api";
import {
  draftSteps,
  errorsForStep,
  validateDraft,
  stepForField,
  type FieldErrors,
} from "../data/form-validation";
type FormDraft = Draft;

function newDraft(kind: Draft["kind"], now: string, team?: Team): FormDraft {
  return {
    id: newDraftId(),
    step: 0,
    kind,
    title: team?.title || "",
    description: team?.description || "",
    place: team?.place || "",
    time: team?.time || "09:00",
    date: localDate(new Date(Date.parse(now) + 86_400_000).toISOString()),
    cycle: team
      ? structuredClone(team.cycle)
      : { kind: "weekly", calendar: "solar", days: [2, 6] },
    recognition: "",
    capacity: "8",
    duration: "",
    effort: "",
    cost: "",
    trip: false,
    destination: "",
    arrival: "10:00",
    destinationRecognition: "",
    allowDestination: true,
    version: team?.version,
  };
}
export default function InvitationForm({
  kind,
  team,
}: {
  kind: Draft["kind"];
  team?: Team;
}) {
  const db = useApp(),
    navigate = useNavigate(),
    action = useAction(handleServerError);
  const key = `${db.identity || "guest"}:${team ? `edit-${team.id}` : kind}`;
  const [draft, setDraft] = useState<FormDraft>(
    () => apiRepository.getDraft(key) || newDraft(kind, db.now, team),
  );
  const latest = useRef(draft),
    completed = useRef(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [returnToPreview, setReturnToPreview] = useState(false);
  const [keepFields, setKeepFields] = useState<string[]>([]);
  const form = useRef<HTMLFormElement>(null);
  function save() {
    if (!completed.current) apiRepository.saveDraft(key, latest.current);
  }
  useEffect(() => {
    const timer = setTimeout(save, 250);
    return () => clearTimeout(timer);
  }, [draft, key]);
  useEffect(() => {
    const onExit = () => save();
    window.addEventListener("beforeunload", onExit);
    return () => {
      window.removeEventListener("beforeunload", onExit);
      save();
    };
  }, [key]);
  function update(patch: Partial<FormDraft>) {
    const next = { ...latest.current, ...patch };
    latest.current = next;
    setDraft(next);
    if (!Object.hasOwn(patch, "step")) {
      const revised = validateDraft(next, db.now);
      setFieldErrors((old) =>
        Object.fromEntries(
          Object.keys(old).flatMap((k) =>
            revised[k as keyof Draft] ? [[k, revised[k as keyof Draft]]] : [],
          ),
        ),
      );
      setError("");
      action.clear();
    }
  }
  const steps = draftSteps(draft);
  const step = Math.min(draft.step, steps.length - 1),
    current = steps[step];
  useEffect(() => {
    form.current?.closest("main")?.scrollTo({ top: 0 });
    if (form.current?.querySelector('[aria-invalid="true"]')) {
      focusInvalid(form.current);
      return;
    }
    const heading = form.current?.querySelector("h1");
    heading?.setAttribute("tabindex", "-1");
    heading?.focus({ preventScroll: true });
  }, [current]);
  const titles: Record<string, string> = {
    intro: team
      ? "一起把小队计划改好"
      : kind === "team"
        ? "固定见面的伙伴，从这里开始"
        : "这一次，您想约大家做什么",
    content: kind === "team" ? "给小队起个名字" : "说说这次活动",
    meeting: "在哪里，怎样见面",
    cycle: "选好以后见面的日子",
    "cycle-days": "每月哪几天一起见面",
    time: "什么时候出发",
    destination: "到哪里去，怎样会合",
    "destination-meeting": "可以在目的地会合吗",
    participation: "把参加的准备说清楚",
    preview: team ? "核对原安排与新安排" : "确认一下，就可以发布了",
  };
  function showErrors(errors: FieldErrors, jump = false) {
    setFieldErrors(errors);
    setError("请检查标出的内容，再继续。");
    const first = Object.keys(errors)[0] as keyof Draft;
    if (jump && first)
      update({ step: Math.max(0, steps.indexOf(stepForField(draft, first)!)) });
    focusInvalid(form.current);
  }
  function handleServerError(error: unknown) {
    if (!(error instanceof ApiError) || !error.details?.fields?.length) return;
    const fields: FieldErrors = {};
    const names: Record<string, keyof Draft> = {
      durationHours: "duration",
      "trip.recognition": "destinationRecognition",
      "trip.destination": "destination",
      "trip.arrival": "arrival",
    };
    for (const field of error.details.fields) {
      const name =
        names[field] ||
        (field.startsWith("cycle.") ? "cycle" : (field as keyof Draft));
      if (name in draft) fields[name] = "请检查这一项，再试一次。";
    }
    if (Object.keys(fields).length) {
      showErrors(fields, true);
      return true;
    }
  }
  function advance() {
    const errors = errorsForStep(draft, current, db.now);
    if (Object.keys(errors).length) {
      showErrors(errors);
      return;
    }
    setError("");
    setFieldErrors({});
    action.run(
      () => {},
      "",
      () =>
        startTransition(() => {
          addTransitionType("nav-forward");
          update({
            step: returnToPreview ? steps.indexOf("preview") : step + 1,
          });
          setReturnToPreview(false);
        }),
    );
  }
  function submit() {
    const errors = validateDraft(draft, db.now);
    if (Object.keys(errors).length) {
      showErrors(errors, true);
      return;
    }
    let id = team?.id,
      result: unknown;
    action.run(
      async (s) => {
        result = team
          ? await editTeam(
              s,
              team.id,
              {
                title: draft.title.trim(),
                description: draft.description.trim(),
                place: draft.place.trim(),
                time: draft.time,
                cycle: draft.cycle,
              },
              draft.version!,
            )
          : await publish(s, draft);
        if (!team) id = String(result);
        completed.current = true;
        apiRepository.saveDraft(key);
      },
      "",
      () => {
        const message = team
          ? result === "updated"
            ? "修改已生效，小队安排已更新。"
            : "提议已提交，等待其他成员表态；原安排继续有效。"
          : kind === "team"
            ? "小队创建成功，邻居现在可以加入这份计划。"
            : "活动发布成功，邻居现在可以报名。";
        startTransition(() => {
          addTransitionType("nav-forward");
          return navigate(
            team
              ? "/me/teams"
              : `/${kind === "team" ? "teams" : "activities"}/${id}`,
            { replace: true, state: { result: message } },
          );
        });
      },
    );
  }
  const field = (
    name: keyof Draft,
    label: string,
    type = "text",
    required = true,
    hint?: string,
  ) => (
    <Field name={name} label={label} hint={hint} error={fieldErrors[name]}>
      {(attributes) =>
        name === "place" || name === "destination" ? (
          <select
            {...attributes}
            required
            value={String(draft[name] || "")}
            onChange={(e) => update({ [name]: e.target.value })}
          >
            <option value="">选择公共地点</option>
            {db.places?.map((p) => (
              <option key={p.id} value={p.name}>
                {p.name} · {p.city}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...attributes}
            type={type}
            required={required}
            value={String(draft[name] ?? "")}
            step={name === "duration" ? "any" : undefined}
            min={
              name === "capacity"
                ? 1
                : name === "duration"
                  ? 0.01
                  : name === "date"
                    ? localDate(db.now)
                    : undefined
            }
            max={
              name === "capacity" ? 99 : name === "duration" ? 999 : undefined
            }
            maxLength={
              name === "title"
                ? 60
                : [
                      "recognition",
                      "destinationRecognition",
                      "effort",
                      "cost",
                    ].includes(name)
                  ? 120
                  : undefined
            }
            inputMode={
              type === "number"
                ? name === "capacity"
                  ? "numeric"
                  : "decimal"
                : undefined
            }
            onChange={(e) => update({ [name]: e.target.value })}
          />
        )
      }
    </Field>
  );
  const plan: TeamPlan = {
    title: draft.title,
    description: draft.description,
    place: draft.place,
    time: draft.time,
    cycle: draft.cycle,
  };
  const nextDate =
    draft.cycle.kind === "daily" || draft.cycle.days.length
      ? nextDates(draft.cycle, draft.time, db.now, 1)[0]
      : undefined;
  if (
    team &&
    (!db.identity || !eligible(team, db.identity, db.now) || team.hidden)
  )
    return (
      <div className="content-pad">
        <Empty
          login={!db.identity}
          title={
            !db.identity
              ? "登录后修改小队资料"
              : team.hidden
                ? "小队暂停展示，暂不能修改"
                : "加入满7天后可以修改"
          }
        >
          <p>已保留您的填写。请回小队详情查看何时可以修改。</p>
        </Empty>
      </div>
    );
  if (team && draft.version !== team.version) {
    const changed = (Object.keys(teamPlan(team)) as (keyof TeamPlan)[]).filter(
      (k) => JSON.stringify(team[k]) !== JSON.stringify(draft[k]),
    );
    return (
      <PageTransition>
        <div className="content-pad">
          <h1 className="form-title">小队资料已更新，请重新核对</h1>
          <p className="form-intro">
            其他成员刚修改了安排，您的草稿还在。勾选想保留的填写，其余使用最新安排。下一步可再次核对。
          </p>
          {changed.map((k) => (
            <section className="conflict-field" key={k}>
              <h2>{fieldNames[k]}</h2>
              <p>当前：{changeValue(k, team[k]) || "未填写"}</p>
              <p>草稿：{changeValue(k, draft[k]) || "未填写"}</p>
              <label className="choice">
                <input
                  type="checkbox"
                  name={`keep-${k}`}
                  checked={keepFields.includes(k)}
                  onChange={(e) =>
                    setKeepFields((old) =>
                      e.target.checked
                        ? [...old, k]
                        : old.filter((x) => x !== k),
                    )
                  }
                />
                <span>保留我的{fieldNames[k]}</span>
              </label>
            </section>
          ))}
          <div className="actions">
            <button
              className="btn"
              onClick={() => {
                const merged = {
                  ...draft,
                  ...teamPlan(team),
                  version: team.version,
                };
                for (const k of keepFields as (keyof TeamPlan)[])
                  Object.assign(merged, { [k]: draft[k] });
                merged.step = draftSteps(merged).indexOf("preview");
                update(merged);
                setKeepFields([]);
                action.clear();
              }}
            >
              按所选内容重新核对
            </button>
            <button
              className="btn secondary"
              onClick={() => {
                update(newDraft(kind, db.now, team));
                setKeepFields([]);
                action.clear();
              }}
            >
              放弃旧草稿，从当前安排重新填写
            </button>
          </div>
        </div>
      </PageTransition>
    );
  }
  return (
    <PageTransition>
      <div className="content-pad">
        <p className="form-step">
          {team ? "修改小队" : kind === "team" ? "创建小队" : "发起活动"} ·{" "}
          {step + 1}/{steps.length}
        </p>
        <div className="form-progress" aria-hidden="true">
          {steps.map((x, i) => (
            <span key={x} className={i <= step ? "done" : ""} />
          ))}
        </div>
        <ViewTransition
          key={current}
          default="none"
          enter={{
            "nav-forward": "nav-forward",
            "nav-back": "nav-back",
            default: "none",
          }}
          exit={{
            "nav-forward": "nav-forward",
            "nav-back": "nav-back",
            default: "none",
          }}
        >
          <form
            className="invitation-form"
            autoComplete="off"
            ref={form}
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              current === "preview" ? submit() : advance();
            }}
          >
            <h1 className="form-title">{titles[current]}</h1>
            {current === "intro" ? (
              <>
                <p className="form-intro">
                  {team
                    ? "修改前先核对安排。小队超过3人时，会请其他成员表态，原计划在提议通过前继续有效。"
                    : kind === "team"
                      ? "给小队起个名字，约好地点和见面的日子，大家以后按计划相聚。"
                      : "约好这次见面的时间和地点，告诉大家怎样找到您。"}
                </p>
                <p className="notice">
                  每一步只填几项，草稿会自动保存。中途退出后，也能回来接着填。
                </p>
              </>
            ) : null}
            {current === "content" ? (
              <>
                {field("title", kind === "team" ? "小队名" : "活动名")}
                <Field
                  name="description"
                  label={`简短介绍${kind === "team" ? "（选填）" : ""}`}
                  error={fieldErrors.description}
                >
                  {(attributes) => (
                    <textarea
                      {...attributes}
                      required={kind === "activity"}
                      maxLength={500}
                      value={draft.description}
                      onChange={(e) => update({ description: e.target.value })}
                    />
                  )}
                </Field>
              </>
            ) : null}
            {current === "time" ? (
              <>
                {field("date", "活动日期", "date")}
                {field("time", "开始时间", "time")}
                {field(
                  "duration",
                  "预计时长（选填，小时）",
                  "number",
                  false,
                  "例如1.5小时，不确定可以留空。",
                )}
              </>
            ) : null}
            {current === "meeting" ? (
              <>
                {field(
                  "place",
                  "公共集合点",
                  "text",
                  true,
                  "选择公共地点；具体入口可在介绍中补充。",
                )}
                <div className="settings-options" aria-label="常用集合点">
                  {(db.places || [])
                    .slice(0, 2)
                    .map((p) => p.name)
                    .map((place) => (
                      <button
                        type="button"
                        key={place}
                        onClick={() => update({ place })}
                      >
                        {place}
                      </button>
                    ))}
                </div>
                {kind === "team" ? (
                  field("time", "开始时间", "time")
                ) : (
                  <>
                    {field(
                      "recognition",
                      "怎样认出您",
                      "text",
                      true,
                      "例如：戴米色遮阳帽，在入口长椅旁等。",
                    )}
                    <label className="choice">
                      <input
                        type="checkbox"
                        name="trip"
                        checked={draft.trip}
                        onChange={(e) => update({ trip: e.target.checked })}
                      />
                      <span>这是一次出游，还要前往另一个目的地</span>
                    </label>
                  </>
                )}
              </>
            ) : null}
            {current === "cycle" || current === "cycle-days" ? (
              <>
                <CycleFields
                  stage={
                    current === "cycle-days"
                      ? "days"
                      : draft.cycle.kind === "monthly"
                        ? "schedule"
                        : "all"
                  }
                  error={fieldErrors.cycle}
                  value={draft.cycle}
                  change={(cycle) => update({ cycle })}
                />
                <p className="muted">
                  {nextDate
                    ? `下次：${dateLabel(nextDate)} ${draft.time}`
                    : "选好日期后，这里会显示下次安排。"}
                </p>
              </>
            ) : null}
            {current === "destination" ? (
              <>
                {field("destination", "目的地")}
                {field("arrival", "预计到达时间", "time")}
              </>
            ) : null}
            {current === "destination-meeting" ? (
              <>
                <label className="choice">
                  <input
                    type="checkbox"
                    name="allowDestination"
                    checked={draft.allowDestination}
                    onChange={(e) =>
                      update({ allowDestination: e.target.checked })
                    }
                  />
                  <span>也可以自行前往目的地会合</span>
                </label>
                {draft.allowDestination
                  ? field(
                      "destinationRecognition",
                      "目的地怎样会合",
                      "text",
                      true,
                      "写清具体位置和辨认方式。",
                    )
                  : null}
              </>
            ) : null}
            {current === "participation" ? (
              <>
                {field("capacity", "可报名人数", "number")}
                {field(
                  "effort",
                  "行走或体力说明",
                  "text",
                  true,
                  "例如：全程坐着下棋；或步行约2公里，有台阶。",
                )}
                {field(
                  "cost",
                  "费用说明",
                  "text",
                  true,
                  "请按实际填写，例如：免费；或门票30元、交通自理。",
                )}
              </>
            ) : null}
            {current === "preview" ? (
              <>
                <div className="preview-edit-links" aria-label="修改已填内容">
                  {steps
                    .filter((x) => !["intro", "preview"].includes(x))
                    .map((x) => (
                      <button
                        type="button"
                        className="inline-control"
                        key={x}
                        onClick={() => {
                          setReturnToPreview(true);
                          setError("");
                          setFieldErrors({});
                          update({ step: steps.indexOf(x) });
                        }}
                      >
                        修改：{titles[x]}
                      </button>
                    ))}
                </div>
                <div className="preview-table">
                  {team ? (
                    (Object.keys(plan) as (keyof TeamPlan)[])
                      .filter(
                        (k) =>
                          JSON.stringify(teamPlan(team)[k]) !==
                          JSON.stringify(plan[k]),
                      )
                      .map((k) => (
                        <p key={k}>
                          <small>{fieldNames[k]}</small>
                          <del>{changeValue(k, team[k])}</del>
                          <br />
                          <strong>{changeValue(k, plan[k])}</strong>
                        </p>
                      ))
                  ) : (
                    <>
                      <p>
                        <small>{kind === "team" ? "小队名" : "活动名"}</small>
                        <strong>{draft.title}</strong>
                      </p>
                      <p>
                        <small>活动内容</small>
                        {draft.description || "未填写介绍"}
                      </p>
                      <p>
                        <small>见面安排</small>
                        {kind === "team"
                          ? cycleLabel(draft.cycle)
                          : dateLabel(draft.date)}{" "}
                        {draft.time}
                        <br />
                        {draft.place}
                      </p>
                      {kind === "team" ? (
                        <p>
                          <small>接下来的日期</small>
                          {nextDates(draft.cycle, draft.time, db.now).map(
                            (d) => (
                              <span className="preview-date" key={d}>
                                {dateLabel(d)}
                                <br />
                              </span>
                            ),
                          )}
                        </p>
                      ) : (
                        <>
                          <p>
                            <small>认人方式</small>
                            {draft.recognition}
                          </p>
                          {draft.trip ? (
                            <p>
                              <small>目的地</small>
                              {draft.arrival} {draft.destination}
                              <br />
                              {draft.allowDestination
                                ? draft.destinationRecognition
                                : "请从出发点一起出发"}
                            </p>
                          ) : null}
                          <p>
                            <small>参加准备</small>
                            {draft.capacity}个名额 · {draft.cost}
                            <br />
                            {draft.effort}
                            {draft.duration ? (
                              <>
                                <br />
                                预计{draft.duration}小时
                              </>
                            ) : null}
                          </p>
                        </>
                      )}
                    </>
                  )}
                </div>
                <p className="notice">
                  {team
                    ? "请核对改动。需要表态时，会显示在成员的「我的小队」。"
                    : "确认后，邻居就能在活动列表中看到这份邀约。"}
                </p>
              </>
            ) : null}
            <Notice error>{error}</Notice>
            {action.feedback}
            {step > 0 ? (
              <button
                type="button"
                className="btn secondary step-back"
                disabled={action.working}
                onClick={() => {
                  setError("");
                  startTransition(() => {
                    addTransitionType("nav-back");
                    update({ step: step - 1 });
                  });
                }}
              >
                上一步，修改内容
              </button>
            ) : null}
            <div className="form-actions">
              <button type="submit" className="btn" disabled={action.blocked}>
                {action.working
                  ? "正在保存…"
                  : current === "preview"
                    ? team
                      ? "确认提交修改"
                      : kind === "team"
                        ? "确认创建小队"
                        : "确认发布活动"
                    : current === "intro"
                      ? "开始填写"
                      : returnToPreview
                        ? "保存并返回核对"
                        : "下一步"}
              </button>
            </div>
          </form>
        </ViewTransition>
      </div>
    </PageTransition>
  );
}

import { FormFooter } from "./form-footer";
import { VenuePicker } from "./venue-picker";
import { QuickChoice } from "./quick-choice";
import { RightOutlined } from "@ant-design/icons";
import {
  startTransition,
  addTransitionType,
  useEffect,
  useRef,
  useId,
  type ReactNode,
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
    placeLocation: team?.placeLocation,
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
  const formId = useId();
  const [cloudReady, setCloudReady] = useState(!db.identity);
  const cloudReadyRef = useRef(cloudReady);
  cloudReadyRef.current = cloudReady;
  const latest = useRef(draft),
    completed = useRef(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [returnToPreview, setReturnToPreview] = useState(false);
  const [keepFields, setKeepFields] = useState<string[]>([]);
  const form = useRef<HTMLFormElement>(null);
  function save() {
    if (cloudReadyRef.current && !completed.current)
      apiRepository.saveDraft(key, latest.current);
  }
  useEffect(() => {
    if (!db.identity) {
      setCloudReady(true);
      return;
    }
    let active = true;
    setCloudReady(false);
    void apiRepository
      .loadCloudDraft(key)
      .then((saved) => {
        if (active && saved) {
          latest.current = saved;
          setDraft(saved);
        }
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      })
      .finally(() => {
        if (active) setCloudReady(true);
      });
    return () => {
      active = false;
    };
  }, [key]);
  useEffect(() => {
    const timer = setTimeout(save, 250);
    return () => clearTimeout(timer);
  }, [draft, key, cloudReady]);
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
                placeLocation: draft.placeLocation,
                time: draft.time,
                cycle: draft.cycle,
              },
              draft.version!,
            )
          : await publish(s, draft);
        if (!team) id = String(result);
        completed.current = true;
        apiRepository.saveDraft(key);
        void apiRepository.removeCloudDraft(key, draft.id).catch(() => {});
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
      {(attributes) => (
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
          max={name === "capacity" ? 99 : name === "duration" ? 999 : undefined}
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
      )}
    </Field>
  );
  const plan: TeamPlan = {
    title: draft.title,
    description: draft.description,
    place: draft.place,
    placeLocation: draft.placeLocation,
    time: draft.time,
    cycle: draft.cycle,
  };
  const quick = (
    name:
      | "capacity"
      | "effort"
      | "cost"
      | "recognition"
      | "destinationRecognition"
      | "duration",
    label: string,
    values: string[],
    numeric = false,
    optional = false,
  ) => (
    <QuickChoice
      key={name}
      name={name}
      label={label}
      value={String(draft[name])}
      error={fieldErrors[name]}
      numeric={numeric}
      optional={optional}
      options={values.map((value) => ({
        value,
        label: numeric
          ? `${value}${name === "capacity" ? "人" : "小时"}`
          : value,
      }))}
      onChange={(value) => update({ [name]: value })}
    />
  );
  const review = (label: string, value: ReactNode, target: string) => (
    <button
      type="button"
      className="preview-row"
      onClick={() => {
        setReturnToPreview(true);
        setError("");
        setFieldErrors({});
        update({ step: steps.indexOf(target) });
      }}
    >
      <span>
        <small>{label}</small>
        {value}
      </span>
      <RightOutlined aria-hidden />
    </button>
  );
  function saveAndExit() {
    action.run(
      async () => {
        await apiRepository.saveCloudDraft(key, latest.current);
      },
      "",
      () =>
        navigate("/start", {
          replace: true,
          state: { result: "草稿已保存，下次可以接着填写。" },
        }),
    );
  }
  const nextDate =
    draft.cycle.kind === "daily" || draft.cycle.days.length
      ? nextDates(draft.cycle, draft.time, db.now, 1)[0]
      : undefined;
  const pendingTeamProposal = team && db.proposals.some((p) => p.teamId === team.id && p.status === "pending");
  if (
    team &&
    (!db.identity || !eligible(team, db.identity, db.now) || team.hidden || pendingTeamProposal)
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
                : pendingTeamProposal
                  ? "待当前提议完成"
                  : "加入满7天后可以修改"
          }
        >
          <p>已保留您的填写。请回小队详情查看何时可以修改。</p>
        </Empty>
      </div>
    );
  if (team && draft.version !== team.version) {
    const changed = (Object.keys(teamPlan(team)) as (keyof TeamPlan)[]).filter(
      (k) =>
        k !== "placeLocation" &&
        (k === "place"
          ? team.place !== draft.place ||
            JSON.stringify(team.placeLocation) !==
              JSON.stringify(draft.placeLocation)
          : JSON.stringify(team[k]) !== JSON.stringify(draft[k])),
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
              {k === "place" && (
                <p className="muted">
                  当前地址：{team.placeLocation?.address || "未填写"}
                  <br />
                  草稿地址：{draft.placeLocation?.address || "未填写"}
                </p>
              )}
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
                if (keepFields.includes("place"))
                  merged.placeLocation = draft.placeLocation;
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
            id={formId}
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
                  填写内容会暂存在这台设备。核对时也可以选择“先存草稿，不发布”，下次登录后继续。
                </p>
                {!team && !db.identity ? (
                  <p className="notice">
                    发布需要先登录。点「开始填写」后，会先请您登录或创建账号。
                  </p>
                ) : null}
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
                {quick(
                  "duration",
                  "预计时长（选填）",
                  ["1", "2", "3"],
                  true,
                  true,
                )}
              </>
            ) : null}
            {current === "meeting" ? (
              <>
                <VenuePicker
                  name="place"
                  label="集合地点"
                  value={draft.placeLocation}
                  error={fieldErrors.place}
                  onChange={(v) => update({ place: v.name, placeLocation: v })}
                />
                {kind === "team" ? (
                  field("time", "开始时间", "time")
                ) : (
                  <>
                    {quick(
                      "recognition",
                      "怎样认出您",
                      ["在入口处等候", "在服务台旁等候", "手持活动名称牌"],
                      false,
                      !!draft.contactByPhone,
                    )}
                    <label className="choice">
                      <input
                        type="checkbox"
                        name="contactByPhone"
                        checked={!!draft.contactByPhone}
                        onChange={(e) =>
                          update({ contactByPhone: e.target.checked })
                        }
                      />
                      <span>
                        与您电话联系
                        <small>报名者可在活动开始前1小时查看您的电话。</small>
                      </span>
                    </label>
                    {draft.contactByPhone && !db.profile?.phone && (
                      <p className="notice">
                        发布前，请先在“我的 → 个人资料”中绑定手机号。
                      </p>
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
                <VenuePicker
                  name="destination"
                  label="目的地"
                  value={draft.destinationLocation}
                  error={fieldErrors.destination}
                  onChange={(v) =>
                    update({ destination: v.name, destinationLocation: v })
                  }
                />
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
                  ? quick("destinationRecognition", "目的地怎样会合", [
                      "在入口处会合",
                      "在服务台旁会合",
                      "在停车场入口会合",
                    ])
                  : null}
              </>
            ) : null}
            {current === "participation" ? (
              <>
                {quick("capacity", "可报名人数", ["4", "8", "12", "20"], true)}
                {quick("effort", "行走或体力说明", [
                  "主要坐着活动",
                  "轻松慢走",
                  "需要一定体力",
                ])}
                {quick("cost", "费用说明", ["免费", "费用自理", "AA分摊"])}
              </>
            ) : null}
            {current === "preview" ? (
              <>
                <div
                  className="preview-table"
                  aria-label="核对内容，点击可修改"
                >
                  {review(
                    kind === "team" ? "小队名" : "活动名",
                    <strong>{draft.title}</strong>,
                    "content",
                  )}
                  {review(
                    "活动内容",
                    draft.description || "未填写介绍",
                    "content",
                  )}
                  {kind === "activity" &&
                    review(
                      "日期与时间",
                      `${dateLabel(draft.date)} ${draft.time}${draft.duration ? ` · 预计${draft.duration}小时` : ""}`,
                      "time",
                    )}
                  {review(
                    "集合地点",
                    <>
                      {draft.place}
                      <br />
                      <span className="muted">
                        {draft.placeLocation?.address}
                      </span>
                      {kind === "team" && (
                        <>
                          <br />
                          {draft.time}
                        </>
                      )}
                    </>,
                    "meeting",
                  )}
                  {kind === "team" ? (
                    <>
                      {review("周期", cycleLabel(draft.cycle), "cycle")}
                      {draft.cycle.kind === "monthly" &&
                        review(
                          "每月日期",
                          cycleLabel(draft.cycle),
                          "cycle-days",
                        )}
                      <p>
                        <small>接下来的日期</small>
                        {nextDates(draft.cycle, draft.time, db.now).map((d) => (
                          <span className="preview-date" key={d}>
                            {dateLabel(d)}
                            <br />
                          </span>
                        ))}
                      </p>
                    </>
                  ) : (
                    <>
                      {review(
                        "认人方式",
                        <>
                          {draft.recognition}
                          {draft.contactByPhone && (
                            <>
                              <br />
                              与您电话联系
                            </>
                          )}
                        </>,
                        "meeting",
                      )}
                      {draft.trip && (
                        <>
                          {review(
                            "目的地",
                            <>
                              {draft.arrival} {draft.destination}
                              <br />
                              {draft.destinationLocation?.address}
                            </>,
                            "destination",
                          )}
                          {review(
                            "目的地会合",
                            draft.allowDestination
                              ? draft.destinationRecognition
                              : "请从出发点一起出发",
                            "destination-meeting",
                          )}
                        </>
                      )}
                      {review(
                        "参加准备",
                        <>
                          {draft.capacity}个名额 · {draft.cost}
                          <br />
                          {draft.effort}
                        </>,
                        "participation",
                      )}
                    </>
                  )}
                  {team && (
                    <p>
                      <small>原安排</small>
                      {team.title}
                      <br />
                      {team.place} · {team.time}
                      <br />
                      {cycleLabel(team.cycle)}
                    </p>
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
            <FormFooter>
              {!returnToPreview && current === "preview" && (
                <button
                  type="button"
                  className="btn secondary"
                  disabled={action.blocked || !cloudReady}
                  onClick={saveAndExit}
                >
                  先存草稿，不发布
                </button>
              )}
              {!returnToPreview && current !== "preview" && step > 0 && (
                <button
                  type="button"
                  className="btn secondary"
                  disabled={action.working || !cloudReady}
                  onClick={() => {
                    setError("");
                    startTransition(() => {
                      addTransitionType("nav-back");
                      update({ step: step - 1 });
                    });
                  }}
                >
                  上一步
                </button>
              )}
              <button
                type="submit"
                form={formId}
                className="btn"
                disabled={action.blocked || !cloudReady}
              >
                {action.working
                  ? "正在保存…"
                  : !cloudReady
                    ? "正在读取草稿…"
                    : current === "preview"
                      ? team
                        ? "确认提交修改"
                        : kind === "team"
                          ? "确认创建小队"
                          : "确认发布活动"
                      : current === "intro"
                        ? "开始填写"
                        : returnToPreview
                          ? "保存并继续核对"
                          : "下一步"}
              </button>
            </FormFooter>
          </form>
        </ViewTransition>
      </div>
    </PageTransition>
  );
}

import { VoicePreview } from "./voice-preview";
import { VoiceRecorder } from "./voice-recorder";
import { ExplanationChoice } from "./explanation-choice";
import { CoverPicker } from "./cover-picker";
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
  canEditTeam,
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
    cover: team?.cover || "",
    place: team?.place || "",
    placeLocation: team?.placeLocation,
    time: team?.time || "09:00",
    date: localDate(new Date(Date.parse(now) + 86_400_000).toISOString()),
    cycle: team
      ? structuredClone(team.cycle)
      : { kind: "weekly", calendar: "solar", days: [2, 6] },
    recognition: "",
    capacity: "6",
    duration: "",
    effort: "",
    cost: "",
    trip: false,
    contactByPhone: true,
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
  const [uploadingCover, setUploadingCover] = useState(false);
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
          saved = { ...saved, contactByPhone: saved.contactByPhone ?? true };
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
    content: kind === "team" ? "小队介绍" : "活动介绍",
    meeting: "集合地点",
    cycle: "集合时间",
    time: "集合时间",
    destination: "最终目的地",
    participation: "报名条件",
    preview: team ? "核对原安排与新安排" : "确认一下，就可以发布了",
  };
  const stepLabels: Record<string, string> = { intro: "流程", cycle: "时间", content: "介绍", time: "时间", meeting: "集合点", destination: "目的地", participation: "条件", preview: "核对" };
  function showErrors(errors: FieldErrors, jump = false) {
    setFieldErrors(errors);
    setError("还有内容需要修改");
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
      if (name in draft) fields[name] = "修改这一项后重试";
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
                cover: draft.cover,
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
    cover: draft.cover,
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
          ? name === "capacity" && value === "0" ? "不限" : `${value}${name === "capacity" ? "人" : "小时"}`
          : value,
      }))}
      onChange={(value) => update({ [name]: value })}
    />
  );
  const reviewVoice = (label: string, src: string, target: string) => <VoicePreview key={src} title={label} src={src} onEdit={() => {setReturnToPreview(true);setError("");setFieldErrors({});update({step:steps.indexOf(target)});}}/>;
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
      () => startTransition(() => {
        addTransitionType("nav-back");
        return navigate("/start", {
          replace: true,
          state: { result: "草稿已保存，下次可以接着填写。" },
        });
      }),
    );
  }
  const nextDate =
    draft.cycle.kind === "daily" || draft.cycle.days.length
      ? nextDates(draft.cycle, draft.time, db.now, 1)[0]
      : undefined;
  const teamMemberCount = team ? team.memberCount ?? Object.keys(team.members).length : 0;
  const pendingTeamProposal = team && teamMemberCount > 3 && db.proposals.some((p) => p.teamId === team.id && p.status === "pending");
  if (
    team &&
    (!db.identity || !canEditTeam(team, db.identity, db.now) || team.hidden || pendingTeamProposal)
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
          <p>填写内容已保留</p>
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
          <h1 className="form-title">小队资料有更新</h1>
          <p className="form-intro">
            安排已更新。勾选要保留的填写，其余使用最新安排。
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
          {team ? "更正小队信息" : kind === "team" ? "创建小队" : "发起活动"} ·{" "}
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
            "nav-forward": "basic-page",
            "nav-back": "basic-page",
            default: "none",
          }}
          exit={{
            "nav-forward": "basic-page",
            "nav-back": "basic-page",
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
                {team ? <section className="team-edit-summary" aria-label="本次更正">
                  <div className="team-edit-summary-heading">
                    <h2>{team.title}</h2>
                    <span>{teamMemberCount} 人</span>
                  </div>
                  <p>{teamMemberCount <= 3 ? "修改后直接保存，无需投票。" : "修改后需成员投票，通过后生效。"}</p>
                </section> : <p className="form-intro">
                  {kind === "team"
                      ? "起个名字，约好见面的时间和地点。"
                      : "约好时间、地点和见面方式。"}
                </p>}
                {!team && kind === "activity" && <ol className="activity-flow">
                  <li><strong>活动介绍</strong><span>填写活动名、介绍，可添加封面。</span></li>
                  <li><strong>集合时间</strong><span>选好日期和时间。</span></li>
                  <li><strong>集合地点</strong><span>选好集合点，说明碰头点；集合后还要出发，可补充目的地。</span></li>
                  <li><strong>报名条件</strong><span>说明人数、体力消耗、费用和无障碍条件。</span></li>
                  <li><strong>核对发布</strong><span>确认安排后发布，等待大家报名。</span></li>
                </ol>}

                {kind === "team" && <ol className="activity-flow">
                  <li><strong>小队介绍</strong><span>填写小队名、介绍，可添加封面。</span></li>
                  <li><strong>集合时间</strong><span>约好几点见面，选择每天、每周或每月的固定日期。</span></li>
                  <li><strong>集合点</strong><span>搜索并选择大家见面的地点。</span></li>
                  <li><strong>核对安排</strong><span>确认时间和地点，让伙伴知道下次在哪里见面。</span></li>
                </ol>}
                {!team && !db.identity ? (
                  <p className="notice">
                    登录后即可填写。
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
                <CoverPicker value={draft.cover} onChange={(cover) => update({ cover })} onBusyChange={setUploadingCover} disabled={action.blocked} />
              </>
            ) : null}
            {current === "time" ? (
              <>
                {field("date", "活动日期", "date")}
                {field("time", "开始时间", "time")}
                {quick(
                  "duration",
                  "预计时长",
                  ["1", "2"],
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
                  hideLabel
                  value={draft.placeLocation}
                  error={fieldErrors.place}
                  onChange={(v) => update({ place: v.name, placeLocation: v })}
                />
                {kind === "activity" && (
                  <>
                    <ExplanationChoice name="recognition" label="碰头点" value={draft.recognition} audio={draft.recognitionAudio} options={["入口处","服务台","售票处","停车场"]} error={fieldErrors.recognition} onChange={(text,audio)=>update({recognition:text,recognitionAudio:audio})} onBusyChange={setUploadingCover}/>

                    <label className="choice">
                      <input
                        type="checkbox"
                        name="trip"
                        checked={draft.trip}
                        onChange={(e) => update({ trip: e.target.checked })}
                      />
                      <span>集合后，一同前往目的地</span>
                    </label>
                  </>
                )}
              </>
            ) : null}
            {current === "cycle" ? (
              <>
                {field("time", "集合时间", "time")}
                <CycleFields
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
                  label="目的地" hideLabel
                  value={draft.destinationLocation}
                  error={fieldErrors.destination}
                  onChange={(v) =>
                    update({ destination: v.name, destinationLocation: v })
                  }
                />
                {field("arrival", "预计到达时间", "time")}
                <label className="choice">
                  <input
                    type="checkbox"
                    name="allowDestination"
                    checked={draft.allowDestination}
                    onChange={(e) =>
                      update({ allowDestination: e.target.checked })
                    }
                  />
                  <span>允许报名者直接前往目的地再会合</span>
                </label>
                {draft.allowDestination && <ExplanationChoice name="destinationRecognition" label="碰头点" value={draft.destinationRecognition} audio={draft.destinationRecognitionAudio} options={["入口处","服务台","售票处","停车场"]} error={fieldErrors.destinationRecognition} onChange={(text,audio)=>update({destinationRecognition:text,destinationRecognitionAudio:audio})} onBusyChange={setUploadingCover}/>}
              </>
            ) : null}
            {current === "participation" ? (
              <>
                {quick("capacity", "可报名人数", ["3", "6", "0"], true)}
                <ExplanationChoice name="effort" label="体力消耗" value={draft.effort} options={["轻度","中度","重度"]} error={fieldErrors.effort} allowExplanation={false} onChange={effort=>update({effort})} onBusyChange={setUploadingCover}/>
                <ExplanationChoice name="cost" label="费用说明" value={draft.cost} audio={draft.costAudio} options={["免费","自理","平摊"]} error={fieldErrors.cost} onChange={(text,audio)=>update({cost:text,costAudio:audio})} onBusyChange={setUploadingCover}/>
                <fieldset className="quick-choice accessibility-choice"><legend>无障碍友好</legend><div className="quick-options">{["轮椅友好","拐杖友好","视障友好","听障友好","其它残障友好"].map(label=><button type="button" key={label} aria-pressed={draft.accessibility?.includes(label) || false} onClick={()=>update({accessibility:draft.accessibility?.includes(label)?draft.accessibility.filter(x=>x!==label):[...(draft.accessibility||[]),label]})}>{label}</button>)}</div></fieldset>
              </>
            ) : null}
            {current === "preview" ? (
              <>
                {kind === "activity" && <section className="invitation-message">
                  <h2>您想对大家说点什么？</h2>
                  <p className="muted">可以录一段语音，随活动一起发布；也可以直接发布。</p>
                  <VoiceRecorder value={draft.messageAudio} onChange={url => update({ messageAudio: url })} onBusyChange={setUploadingCover} />
                  {draft.messageAudio && <button type="button" className="voice-invite-link" disabled={uploadingCover} onClick={() => update({ messageAudio: undefined })}>删除这段留言</button>}
                </section>}
                {kind === "activity" && (                    <label className="choice">
                      <input
                        type="checkbox"
                        name="contactByPhone"
                        checked={!!draft.contactByPhone}
                        onChange={(e) =>
                          update({ contactByPhone: e.target.checked })
                        }
                      />
                      <span>
                        允许报名者看到您的电话
                        <small>报名者可在活动开始前1小时查看您的电话</small>
                      </span>
                    </label>) }
                <div
                  className="preview-table"
                  aria-label="核对内容，点击可修改"
                >
                  {review(kind === "team" ? "小队名" : "活动名", <strong>{draft.title}</strong>, "content")}
                  {review(kind === "team" ? "小队介绍" : "活动介绍", draft.description || "未填写介绍", "content")}
                  {draft.cover && review("封面照片", <img className="cover-preview" src={draft.cover} alt="待发布的封面" />, "content")}
                  {kind === "activity" ? <>
                    {review("集合时间", `${dateLabel(draft.date)} ${draft.time}`, "time")}
                    {review("预计时长", draft.duration ? `${draft.duration}小时` : "不确定", "time")}
                  </> : <>
                    {review("集合时间", draft.time, "cycle")}
                    {review("见面周期", cycleLabel(draft.cycle), "cycle")}
                    {review("接下来的日期", nextDates(draft.cycle, draft.time, db.now).map(d => dateLabel(d)).join("、"), "cycle")}
                  </>}
                  {review("集合点", <>{draft.place}<br/><span className="muted">{draft.placeLocation?.address}</span></>, "meeting")}
                  {kind === "activity" && <>
                    {draft.recognitionAudio ? reviewVoice("集合点 · 碰头点", draft.recognitionAudio, "meeting") : review("集合点 · 碰头点", draft.recognition || "未填写", "meeting")}
                    {draft.trip && <>
                      {review("最终目的地", <>{draft.destination}<br/><span className="muted">{draft.destinationLocation?.address}</span></>, "destination")}
                      {review("预计到达时间", draft.arrival, "destination")}
                      {review("直接前往目的地会合", draft.allowDestination ? "允许" : "不允许，请从集合点一起出发", "destination")}
                      {draft.allowDestination && (draft.destinationRecognitionAudio ? reviewVoice("目的地 · 碰头点", draft.destinationRecognitionAudio, "destination") : review("目的地 · 碰头点", draft.destinationRecognition, "destination"))}
                    </>}
                    {review("可报名人数", draft.capacity === "0" ? "不限" : `${draft.capacity}人`, "participation")}
                    {review("体力消耗", draft.effort, "participation")}
                    {draft.costAudio ? reviewVoice("费用说明", draft.costAudio, "participation") : review("费用说明", draft.cost, "participation")}
                    {review("无障碍友好", draft.accessibility?.length ? draft.accessibility.join("、") : "未选择", "participation")}
                  </>}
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

              </>
            ) : null}
            {current === "preview" && (
              <button type="button" className="btn secondary preview-back" disabled={action.blocked || !cloudReady || uploadingCover} onClick={() => { setError(""); setReturnToPreview(false); update({ step: step - 1 }); }}>上一页</button>
            )}
            <Notice error>{error}</Notice>
            {action.feedback}
            <FormFooter stacked={current === "preview"}>
              {!returnToPreview && current === "preview" && (
                <button
                  type="button"
                  className="btn secondary"
                  disabled={action.blocked || !cloudReady || uploadingCover}
                  onClick={saveAndExit}
                >
                  先存草稿，不发布
                </button>
              )}
              {!returnToPreview && current !== "preview" && step > 0 && (
                <button
                  type="button"
                  className="btn secondary"
                  disabled={action.working || !cloudReady || uploadingCover}
                  onClick={() => {
                    setError("");
                    startTransition(() => {
                      addTransitionType("nav-back");
                      update({ step: step - 1 });
                    });
                  }}
                >
                  {`上一步 · ${stepLabels[steps[step - 1]]}`}
                </button>
              )}
              <button
                type="submit"
                form={formId}
                className="btn"
                disabled={action.blocked || !cloudReady || uploadingCover}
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
                          : `下一步 · ${stepLabels[steps[step + 1]]}`}
              </button>
            </FormFooter>
          </form>
        </ViewTransition>
      </div>
    </PageTransition>
  );
}

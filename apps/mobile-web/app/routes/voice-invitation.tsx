import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AudioOutlined, CheckCircleOutlined, PauseCircleOutlined, SoundOutlined, StopOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router";
import type { InvitationTurnResult, Venue, VoiceDraftResponse } from "@meetpal/domain";
import { FormFooter } from "../components/form-footer";
import { AppLink, PageTransition } from "../components/transitions";
import { LoginForm, Modal, Notice } from "../components/ui";
import {
  choosePlace, clearVoiceInvitation, consumeVoiceInvitationStart, invitationDraft, invitationSummary, isPublishConfirmation,
  isRepeatRequest, isSaveRequest, mergeIntent, newVoiceInvitation, nextQuestion,
  pendingVoiceInvitations, readVoiceInvitation, readVoiceRevision, saveVoiceInvitation, saveVoiceRevision, spokenPlace, type VoiceInvitation,
} from "../data/ai-invitation";
import { ApiError, request } from "../data/api";
import { publish } from "../data/domain";
import { validateDraft } from "../data/form-validation";
import { apiRepository, useApp } from "../data/store";
import { useVoiceConversation } from "../data/voice-conversation";

const disabledAvailability = { enabled: false, transcription: false, speech: false };
type Publication = { id: string; kind: "activity" | "team" };

export default function VoiceInvitationPage() {
  const db = useApp();
  const navigate = useNavigate();
  const availability = db.settings?.aiInvitation ?? disabledAvailability;
  const [session, setSession] = useState<VoiceInvitation>();
  const sessionRef = useRef<VoiceInvitation | undefined>(undefined);
  const identity = useRef(db.identity);
  const storageIdentity = useRef(db.identity);
  const clock = useRef({ now: db.now, started: performance.now() });
  if (clock.current.now !== db.now) clock.current = { now: db.now, started: performance.now() };
  const pendingLogin = useRef(false);
  const busyRef = useRef(false);
  const generation = useRef(0);
  const cloud = useRef<{ identity: string; revision: string | null; id?: string } | undefined>(undefined);
  const [cloudReady, setCloudReady] = useState("");
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<Publication>();
  const [newPrompt, setNewPrompt] = useState(false);
  const [pendingChoice, setPendingChoice] = useState<{ storage: string; draft: VoiceInvitation }[]>();
  const [conflict, setConflict] = useState(false);
  const [localCopy, setLocalCopy] = useState<VoiceInvitation>();
  const voice = useVoiceConversation(availability, (answer) => void submitReply(answer, true), setError);

  function commit(value: VoiceInvitation) {
    sessionRef.current = value;
    setSession(value);
    try { saveVoiceInvitation(storageIdentity.current, value); setStorageError(""); return true; }
    catch { setStorageError("暂时无法保存对话，请保持此页面打开。"); return false; }
  }

  useEffect(() => {
    if (identity.current !== db.identity && !pendingLogin.current) {
      generation.current++;
      busyRef.current = false;
      setBusy(false);
      voice.stop();
      setResult(undefined);
      setConflict(false);
      setLocalCopy(undefined);
      sessionRef.current = undefined;
      cloud.current = undefined;
    }
    const changed = identity.current !== db.identity;
    identity.current = db.identity;
    if (changed && pendingLogin.current && sessionRef.current) {
      commit(sessionRef.current);
    } else if (!sessionRef.current) {
      storageIdentity.current = db.identity;
      const local = readVoiceInvitation(db.identity);
      const pending = db.identity ? pendingVoiceInvitations(db.identity) : [];
      if (pending.length && (local || pending.length > 1)) {
        setPendingChoice(pending);
        commit(local ?? newVoiceInvitation());
      } else if (pending.length) {
        storageIdentity.current = pending[0].storage;
        commit(pending[0].draft);
      } else {
        commit(local ?? newVoiceInvitation());
      }
    }
    if (!db.identity || pendingLogin.current) { setCloudReady(db.identity); return; }
    const account = db.identity;
    const ticket = generation.current;
    void request<VoiceDraftResponse>("/me/voice-draft").then(response => {
      if (generation.current !== ticket || identity.current !== account) return;
      const local = sessionRef.current;
      if (response.data && local && !Object.keys(local.intent).length && !local.pendingReply && !local.lastReply) {
        saveVoiceRevision(account, response.data.id, response.updatedAt);
        cloud.current = { identity: account, revision: response.updatedAt, id: response.data.id };
        commit(response.data);
      } else {
        cloud.current = {
          identity: account,
          revision: response.data ? readVoiceRevision(storageIdentity.current, local?.id || "") ?? null : response.updatedAt,
          id: response.data?.id,
        };
        if (response.data && local?.id === response.data.id &&
            readVoiceRevision(storageIdentity.current, local.id) !== response.updatedAt) {
          setConflict(true);
          setStorageError("账号草稿已在其他设备更新。当前设备保留了原内容，保存时会检查版本。");
        }
      }
      const current = sessionRef.current;
      if (current) setLocalCopy(readVoiceInvitation(`recovery:${account}:${current.id}`));
    }).catch(() => {
      if (generation.current === ticket) setStorageError("暂时未能读取账号草稿，当前设备的对话仍可继续。");
    }).finally(() => {
      if (generation.current === ticket && identity.current === account) setCloudReady(account);
    });
  }, [db.identity]);
  useEffect(() => () => { generation.current++; }, []);
  useLayoutEffect(() => {
    document.querySelector(".screen-content")?.scrollTo({ top: 0 });
  }, [session?.id, session?.lastReply, session?.options?.values.length, result]);
  useEffect(() => {
    if (session && !pendingChoice && availability.enabled && (!db.identity || cloudReady === db.identity) && consumeVoiceInvitationStart())
      readQuestion(session, true);
  }, [session, pendingChoice, availability.enabled, cloudReady, db.identity]);

  const serverNow = () => new Date(Date.parse(clock.current.now) + Math.max(0, performance.now() - clock.current.started)).toISOString();
  const currentQuestion = (value: VoiceInvitation) => nextQuestion(value, serverNow());
  function prompt(value: VoiceInvitation) {
    const q = currentQuestion(value);
    const options = value.options?.point === q.point ? value.options?.values : undefined;
    if (q.id === "review") {
      const summary = invitationSummary(value).map(([label, value]) => `${label}，${value}`).join("。");
      return `${summary}。${q.text}`;
    }
    return options?.length ? `${q.text}${options.map((item, index) => `第${index + 1}个，${item.name}`).join("。")}` : q.text;
  }
  function readQuestion(value: VoiceInvitation, continuous: boolean) {
    if (document.hidden) return;
    void voice.speak(prompt(value), continuous);
  }
  async function findPlaces(value: VoiceInvitation, ticket: number, force = false) {
    const q = currentQuestion(value);
    if (!q.point) return value;
    const query = value.intent[q.point === "place" ? "placeQuery" : "destinationQuery"];
    if (!query || (!force && value.options?.point === q.point && value.options.query === query)) return value;
    const geo = apiRepository.snapshot().geo;
    const scope = geo?.scope?.filter(region => region.level === "province" || region.level === "city") || [];
    const keywords = !scope.length && geo?.city && geo.city !== "海外" && !query.includes(geo.city)
      ? `${geo.city}${query}`.slice(0, 80) : query;
    const response = await request<{ data: Venue[] }>("/ai/invitation/places", { keywords, scope });
    if (ticket !== generation.current) return value;
    const next = { ...value, options: { point: q.point, query, values: response.data } };
    commit(next);
    return next;
  }
  async function advance(value: VoiceInvitation, ticket: number, continuous: boolean, resumeAfterSelection = false) {
    commit(value);
    let next = value;
    try {
      next = await findPlaces(value, ticket);
      if (ticket !== generation.current) return;
      if (next.options?.values.length === 0 && currentQuestion(next).point)
        setError("没有找到合适的地点，请再说具体名称或重新搜索。");
    } catch (e) {
      if (ticket === generation.current) setError((e as Error).message);
    }
    if (ticket === generation.current) readQuestion(next, continuous && (resumeAfterSelection || voice.isActive()));
  }
  async function submitReply(answer: string, fromVoice = false) {
    const value = sessionRef.current;
    if (!value || busyRef.current || result || !answer.trim()) return;
    const reply = answer.trim();
    const q = currentQuestion(value);
    if (isSaveRequest(reply)) { await saveAndExit(); return; }
    if (isRepeatRequest(reply)) { readQuestion(value, fromVoice && voice.isActive()); return; }
    if (isPublishConfirmation(reply)) {
      if (q.id === "review") await confirmPublish();
      else { setError("还有信息需要确认，请先回答当前问题。"); readQuestion(value, fromVoice && voice.isActive()); }
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setError("");
    setTyping(false);
    setText("");
    const ticket = generation.current;
    const pending = { ...value, pendingReply: reply };
    commit(pending);
    try {
      const option = value.options?.point === q.point ? spokenPlace(value.options, reply) : undefined;
      if (option && q.point) {
        await advance(choosePlace(pending, option, q.point), ticket, fromVoice);
      } else {
        const question = prompt(value).slice(0, 500);
        const response = await request<InvitationTurnResult>("/ai/invitation/turn", {
          intent: value.intent, text: reply, question, city: db.geo?.city,
        });
        if (ticket !== generation.current) return;
        if (!Object.keys(response.patch).length && !response.clear?.length && q.id !== "review")
          setError("刚才这句话还没完全听明白，可以再说具体一点。");
        await advance(mergeIntent(value, response.patch, reply, response.clear), ticket, fromVoice);
      }
    } catch (e) {
      if (ticket === generation.current) { voice.stop(); setError((e as Error).message); }
    } finally {
      if (ticket === generation.current) { busyRef.current = false; setBusy(false); }
    }
  }
  async function selectVenue(venue: Venue) {
    const value = sessionRef.current;
    const point = value?.options?.point;
    if (!value || !point || busyRef.current) return;
    const continuous = voice.isActive();
    voice.stop();
    setError("");
    busyRef.current = true; setBusy(true);
    const ticket = generation.current;
    try { await advance(choosePlace(value, venue, point), ticket, continuous, true); }
    finally { if (ticket === generation.current) { busyRef.current = false; setBusy(false); } }
  }
  async function retryPlaces() {
    const value = sessionRef.current;
    if (!value || busyRef.current) return;
    voice.stop(); setError(""); busyRef.current = true; setBusy(true);
    const ticket = generation.current;
    try {
      const next = await findPlaces(value, ticket, true);
      if (ticket === generation.current) readQuestion(next, false);
    } catch (e) { if (ticket === generation.current) setError((e as Error).message); }
    finally { if (ticket === generation.current) { busyRef.current = false; setBusy(false); } }
  }
  async function saveAndExit() {
    voice.stop();
    const value = sessionRef.current;
    if (!value || busyRef.current) return;
    const localSaved = commit(value);
    const account = identity.current;
    if (!account && !localSaved) { setError("草稿未能保存，请保持此页面打开。"); return; }
    if (account) {
      busyRef.current = true; setBusy(true); setError("");
      try {
        if (!cloud.current || cloud.current.identity !== account) {
          const existing = await request<VoiceDraftResponse>("/me/voice-draft");
          cloud.current = {
            identity: account,
            revision: existing.data ? readVoiceRevision(storageIdentity.current, value.id) ?? null : existing.updatedAt,
            id: existing.data?.id,
          };
        }
        if (cloud.current.id && cloud.current.id !== value.id) {
          void navigate("/start", { state: { result: "本次对话已保存在当前设备，账号中的另一份草稿仍保留。" } });
          return;
        }
        const saved = await request<{ updatedAt: string }>("/me/voice-draft", {
          data: value, updatedAt: cloud.current.revision,
        }, { method: "PUT" });
        cloud.current = { identity: account, revision: saved.updatedAt, id: value.id };
        saveVoiceRevision(storageIdentity.current, value.id, saved.updatedAt);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) setConflict(true);
        setError(`当前设备已暂存。账号草稿保存失败：${(e as Error).message}`);
        return;
      } finally { busyRef.current = false; setBusy(false); }
    }
    void navigate("/start", { state: { result: "语音邀约草稿已保存，可以下次继续对话。" } });
  }
  async function confirmPublish() {
    const value = sessionRef.current;
    if (!value || busyRef.current || result) return;
    voice.stop();
    if (value.pendingReply) { setError("刚才的话还未处理，请先重试，或明确放弃这句话。"); return; }
    const draft = invitationDraft(value);
    if (currentQuestion(value).id !== "review" || Object.keys(validateDraft(draft, serverNow())).length) {
      setError("还有内容需要确认，请核对或告诉我您要修改的地方。");
      return;
    }
    const account = apiRepository.snapshot();
    if (!account.identity) { pendingLogin.current = true; setLogin(true); return; }
    identity.current = account.identity;
    // Publish through the same idempotent entry point as manual invitations.
    busyRef.current = true; setBusy(true); setError("");
    const ticket = generation.current;
    try {
      const id = await publish(account, draft, readVoiceRevision(storageIdentity.current, value.id) ?? null);
      if (!id) throw new Error("暂时无法确认发布结果，请重试。");
      clearVoiceInvitation(account.identity, value.id);
      clearVoiceInvitation(`pending:${account.identity}:${value.id}`, value.id);
      clearVoiceInvitation(`pending:${account.identity}`, value.id);
      clearVoiceInvitation("", value.id);
      pendingLogin.current = false;
      if (ticket !== generation.current) return;
      setResult({ id: String(id), kind: draft.kind });
      void voice.speak(draft.kind === "team" ? "您的小队已创建。" : "您的活动已发布。", false);
    } catch (e) {
      if (ticket === generation.current) {
        if (e instanceof ApiError && e.status === 409) setConflict(true);
        setError((e as Error).message);
      }
    } finally {
      if (ticket === generation.current) { busyRef.current = false; setBusy(false); }
    }
  }
  function loginComplete() {
    setLogin(false);
    const account = apiRepository.snapshot();
    identity.current = account.identity;
    if (sessionRef.current) {
      storageIdentity.current = `pending:${account.identity}:${sessionRef.current.id}`;
      if (!commit(sessionRef.current)) {
        storageIdentity.current = "";
        setError("无法在本机保存登录前的草稿，请保持页面打开后重试。");
        return;
      }
    }
    void confirmPublish();
  }
  async function loadCloudDraft() {
    const value = sessionRef.current;
    const account = identity.current;
    if (!value || !account || busyRef.current) return;
    voice.stop(); busyRef.current = true; setBusy(true); setError("");
    try {
      const latest = await request<VoiceDraftResponse>("/me/voice-draft");
      if (!latest.data || latest.data.id !== value.id)
        throw new Error("账号中没有同一份草稿，请保留当前内容并重新发起。");
      const backupKey = `recovery:${account}:${value.id}`;
      const existing = readVoiceInvitation(backupKey);
      if (existing && JSON.stringify(existing) !== JSON.stringify(value))
        throw new Error("本机已有另一份保留的草稿，请先查看并处理。");
      saveVoiceInvitation(backupKey, value);
      const base = readVoiceRevision(storageIdentity.current, value.id);
      if (base !== undefined) saveVoiceRevision(backupKey, value.id, base);
      setLocalCopy(value);
      const accountDraft = readVoiceInvitation(account);
      const target = accountDraft && accountDraft.id !== value.id
        ? `pending:${account}:${value.id}` : account;
      const targetDraft = readVoiceInvitation(target);
      if (target !== storageIdentity.current && targetDraft &&
          JSON.stringify(targetDraft) !== JSON.stringify(latest.data))
        throw new Error("本机已有另一份草稿，请先查看并处理。");
      storageIdentity.current = target;
      saveVoiceRevision(target, latest.data.id, latest.updatedAt);
      cloud.current = { identity: account, revision: latest.updatedAt, id: latest.data.id };
      commit(latest.data);
      setConflict(false);
      setStorageError("已打开账号中的较新草稿，本机原稿已保留。");
    } catch (e) { setError((e as Error).message); }
    finally { busyRef.current = false; setBusy(false); }
  }
  function loadLocalCopy() {
    if (!localCopy) return;
    voice.stop();
    storageIdentity.current = `recovery:${identity.current}:${localCopy.id}`;
    cloud.current = undefined;
    commit(localCopy);
    setConflict(true);
    setStorageError("正在查看保留的本机原稿。账号草稿仍保持原样。");
  }
  async function startOver() {
    voice.stop(); setError(""); setNewPrompt(false);
    const previous = sessionRef.current;
    if (previous && identity.current && cloud.current?.id === previous.id) {
      busyRef.current = true; setBusy(true);
      try {
        const revision = cloud.current.revision;
        if (!revision) throw new Error("账号草稿已在其他设备更新，请先核对后再重新开始。");
        await request(`/me/voice-draft?id=${encodeURIComponent(previous.id)}&updatedAt=${encodeURIComponent(revision)}`, undefined, { method: "DELETE" });
        cloud.current = { identity: identity.current, revision: null };
      } catch (e) { setError((e as Error).message); return; }
      finally { busyRef.current = false; setBusy(false); }
    }
    const previousStorage = storageIdentity.current;
    const next = newVoiceInvitation();
    if (identity.current && (previousStorage.startsWith("pending:") || previousStorage.startsWith("recovery:")))
      storageIdentity.current = `pending:${identity.current}:${next.id}`;
    if (commit(next)) {
      if (previous && previousStorage !== storageIdentity.current)
        clearVoiceInvitation(previousStorage, previous.id);
      setConflict(false);
      setLocalCopy(undefined);
    } else {
      storageIdentity.current = previousStorage;
    }
  }

  if (!availability.enabled) return <PageTransition><section className="content-pad">
    <h1 className="form-title">语音邀约暂未开通</h1>
    <p className="form-intro">您还可以自己填写邀约。</p>
    <AppLink className="btn secondary" to="/start">返回发起</AppLink>
  </section></PageTransition>;
  if (!session || (db.identity && cloudReady !== db.identity)) return <PageTransition><div className="content-pad" role="status">正在准备语音对话…</div></PageTransition>;
  if (result) return <PageTransition><section className="content-pad voice-invite-success">
    <CheckCircleOutlined aria-hidden />
    <h1 className="form-title">{result.kind === "team" ? "小队已创建" : "活动已发布"}</h1>
    <p className="form-intro">附近的老友可以看到您的邀约了。</p>
    <AppLink className="btn" to={`/${result.kind === "team" ? "teams" : "activities"}/${result.id}`}>查看邀约</AppLink>
    <AppLink className="btn secondary" to="/start">返回发起</AppLink>
  </section></PageTransition>;

  const question = currentQuestion(session);
  const review = question.id === "review";
  const rows = invitationSummary(session);
  const options = session.options?.point === question.point ? session.options?.values : undefined;
  const searching = busy && !!question.point;
  const voiceLabel = busy || voice.phase === "processing" ? "正在理解您的话…" :
    voice.phase === "speaking" ? "老友帮正在说话" :
    voice.phase === "listening" ? "正在听您说…" : "开启语音对话";
  function primaryVoiceAction() {
    if (voice.phase === "speaking" && voice.active) voice.interrupt();
    else if (voice.phase === "listening") voice.finish();
    else { setTyping(false); setError(""); readQuestion(session!, true); }
  }
  return <PageTransition>
    <section className="content-pad voice-invite">
      <div className="voice-invite-heading">
        <div className="voice-invite-brand"><span className="voice-invite-avatar"><AudioOutlined aria-hidden /></span>
          <div><h1 className="form-title">老友帮</h1><p>语音发起邀约</p></div>
        </div>
        <button type="button" className="voice-invite-link" onClick={() => void saveAndExit()} disabled={busy}>先存草稿</button>
      </div>
      {session.lastReply && !review && <div className="voice-invite-reply"><span>您刚才说</span><p>{session.lastReply}</p></div>}
      <section className="voice-invite-question">
        <div className="voice-invite-question-top"><b>{review ? "准备发布" : "老友帮问您"}</b>
          <button type="button" className="voice-invite-link" disabled={busy}
            onClick={() => readQuestion(session, voice.isActive())}><SoundOutlined aria-hidden /> 再听一遍</button>
        </div>
        <h2 aria-live="polite">{review ? "信息都齐了，准备发布。" : question.text}</h2>
        {review ? <p>您说“确认发布”即可，也可以直接说要修改的内容。</p> :
          !session.lastReply && <p>您可以一次说完整安排，也可以一项项回答。我会记住已经说过的内容。</p>}
        {searching && <p role="status">正在查找地点…</p>}
        {options?.map((venue, index) => <button type="button" className="voice-invite-option" key={venue.id}
          disabled={busy} onClick={() => void selectVenue(venue)}>
          <b>{index + 1}. {venue.name}</b><span>{venue.address}</span>
        </button>)}
      </section>
      {rows.length > 0 && <section className="voice-invite-summary">
        <h2>{review ? session.intent.title : "已经记下"}</h2>
        <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </section>}
      <Notice error>{error}</Notice>
      <Notice error>{storageError}</Notice>
      {conflict && <button type="button" className="btn secondary" disabled={busy} onClick={() => void loadCloudDraft()}>查看账号中的较新草稿</button>}
      {localCopy && storageIdentity.current !== `recovery:${identity.current}:${localCopy.id}` &&
        <button type="button" className="btn secondary" disabled={busy} onClick={loadLocalCopy}>查看保留的本机原稿</button>}
      {session.pendingReply && !busy && <div className="voice-invite-extra">
        <button type="button" className="btn secondary" onClick={() => void submitReply(session.pendingReply)}>重新理解刚才的话</button>
        <button type="button" className="voice-invite-link" onClick={() => { commit({ ...session, pendingReply: "" }); setError(""); }}>放弃这句话</button>
      </div>}
      {question.point && session.intent[question.point === "place" ? "placeQuery" : "destinationQuery"] && !options?.length && !busy &&
        <button type="button" className="btn secondary" onClick={() => void retryPlaces()}>重新搜索地点</button>}
      {typing && <form className="voice-invite-text" onSubmit={event => { event.preventDefault(); void submitReply(text); }}>
        <label htmlFor="voice-answer">您想说的话</label>
        <textarea id="voice-answer" value={text} onChange={event => setText(event.target.value)} maxLength={1200}
          placeholder="说出需要补充或修改的信息" rows={3} autoFocus />
        <button className="btn" type="submit" disabled={busy || !text.trim()}>发送这句话</button>
      </form>}
      <div className="voice-invite-extra">
        <button type="button" className="voice-invite-link" disabled={busy} onClick={() => setNewPrompt(true)}>重新开始</button>
        <AppLink to="/start" className="voice-invite-link">返回手动填写</AppLink>
      </div>
    </section>
    <FormFooter stacked>
      <div className="voice-invite-actions">
        <button type="button" className="voice-invite-mic" disabled={busy || voice.phase === "processing"}
          onClick={primaryVoiceAction} aria-label={voice.phase === "listening" ? "说完了" :
            voice.phase === "speaking" && voice.active ? "现在就说" : "开启语音对话"}>
          <span>{voice.phase === "listening" ? <StopOutlined aria-hidden /> : <AudioOutlined aria-hidden />}</span>
          <span><b aria-live="polite">{voiceLabel}</b><small>{voice.phase === "listening" ? "说完自动进入下一轮，也可以点击结束" :
            voice.phase === "speaking" && voice.active ? "点击这里打断并回答" : "我会自动追问缺少的信息"}</small></span>
        </button>
        <div className="voice-invite-secondary">
          <button type="button" className="btn secondary" disabled={busy} onClick={() => { voice.stop(); setTyping(!typing); }}>
            {typing ? "收起文字输入" : "用文字回答"}
          </button>
          {review ? <button type="button" className="btn" disabled={busy} onClick={() => void confirmPublish()}>
            {busy ? "正在发布…" : "确认发布"}
          </button> : voice.active && <button type="button" className="btn secondary" onClick={() => voice.stop()}><PauseCircleOutlined aria-hidden /> 暂停</button>}
        </div>
      </div>
    </FormFooter>
    {login && <Modal title="登录后发布邀约" close={() => { pendingLogin.current = false; setLogin(false); }}>
      <p className="form-intro">邀约内容已经记下，登录后即可继续发布。</p>
      <LoginForm done={loginComplete} />
    </Modal>}
    {newPrompt && <Modal title="重新开始语音邀约？" close={() => setNewPrompt(false)}>
      <p>本次还没有发布的语音对话内容将被清除。</p>
      <button type="button" className="btn" onClick={() => void startOver()}>重新开始</button>
      <button type="button" className="btn secondary" onClick={() => setNewPrompt(false)}>继续这次对话</button>
    </Modal>}
    {pendingChoice && <Modal title="选择要继续的草稿" close={() => setPendingChoice(undefined)}>
      <p>您有登录前保存的语音邀约，请选择要继续的草稿。</p>
      {pendingChoice.map((item, index) => <button key={item.storage} type="button" className="btn" onClick={() => {
        storageIdentity.current = item.storage;
        commit(item.draft);
        setPendingChoice(undefined);
      }}>{pendingChoice.length === 1 ? "继续登录前草稿" : `继续草稿 ${index + 1}：${item.draft.intent.title || "未命名邀约"}`}</button>)}
      <button type="button" className="btn secondary" onClick={() => setPendingChoice(undefined)}>查看账号草稿</button>
    </Modal>}
  </PageTransition>;
}

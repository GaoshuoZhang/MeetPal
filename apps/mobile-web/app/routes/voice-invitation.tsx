import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AudioOutlined, CheckCircleOutlined, EditOutlined, SoundOutlined } from "@ant-design/icons";
import { createPortal } from "react-dom";
import { useBlocker, useNavigate } from "react-router";
import type { InvitationTurnResult, Venue, VoiceDraftResponse } from "@meetpal/domain";
import { FormFooter } from "../components/form-footer";
import { AppLink, PageTransition } from "../components/transitions";
import { LoginForm, Modal, Notice } from "../components/ui";
import {
  choosePlace, clearVoiceInvitation, invitationDraft, invitationSummary, isPublishConfirmation,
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
type ChatMessage = { role: "assistant" | "resident"; text: string; audio?: string; pending?: boolean };

function VoiceMessagePlayer({ src, onPlay, index }: { src: string; onPlay: () => void; index: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  return <>
    <audio ref={audio} className="voice-chat-audio" hidden preload="none" src={src}
      onPlay={() => {
        document.querySelectorAll<HTMLAudioElement>(".voice-chat-audio").forEach(other => { if (other !== audio.current) other.pause(); });
        onPlay(); setPlaying(true);
      }} onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)} onError={() => setFailed(true)} />
    <button type="button" className="voice-chat-bubble" onClick={() => {
      const player = audio.current;
      if (!player) return;
      if (!player.paused) player.pause();
      else void player.play().catch(() => setFailed(true));
    }} aria-label={`${playing ? "暂停" : "播放"}我的第${index + 1}条语音`}>
      <SoundOutlined aria-hidden /> {playing ? "暂停" : "听语音"}
    </button>
    {failed && <span role="alert">语音播放失败，请检查声音设置。</span>}
  </>;
}

function PendingRecording({ blob, reason, retry, discard, edit, retryLabel, busy, canRetry }: { blob: Blob; reason: string; retry: () => void; discard: () => void; edit: () => void; retryLabel: string; busy: boolean; canRetry: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => { const value = URL.createObjectURL(blob); setUrl(value); return () => URL.revokeObjectURL(value); }, [blob]);
  return <section className="voice-pending" aria-label="保留的录音">
    <h2>这段录音还没发送</h2><p>{reason}</p>
    {url && <audio controls src={url} aria-label="重听保留的录音" />}
    <div className="voice-pending-actions">{canRetry && <button type="button" className="btn" disabled={busy} onClick={retry}>{retryLabel}</button>}
      <button type="button" className={canRetry ? "btn secondary" : "btn"} disabled={busy} onClick={edit}>用文字回答</button></div>
    <button type="button" className="voice-pending-discard" disabled={busy} onClick={discard}>删除录音，重新说</button>
  </section>;
}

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
  const [publishPrompt, setPublishPrompt] = useState(false);
  const [saveRecordingPrompt, setSaveRecordingPrompt] = useState(false);
  const [discardRecordingPrompt, setDiscardRecordingPrompt] = useState(false);
  const [pendingChoice, setPendingChoice] = useState<{ storage: string; draft: VoiceInvitation }[]>();
  const [conflict, setConflict] = useState(false);
  const [localCopy, setLocalCopy] = useState<VoiceInvitation>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const audioUrls = useRef<string[]>([]);
  const provisionalAudio = useRef<string | undefined>(undefined);
  const pointer = useRef<number | null>(null);
  const pointerStart = useRef(0);
  const gestureRef = useRef<"send" | "cancel" | "text">("send");
  const [gesture, setGesture] = useState<"send" | "cancel" | "text">("send");
  const resultMode = useRef<"send" | "text">("send");
  const allowLeave = useRef(false);
  const voice = useVoiceConversation(availability, (answer, audio) => {
    if (resultMode.current === "text") {
      resultMode.current = "send";
      voice.stop(); setTyping(true); setText(answer);
      return;
    }
    const existing = provisionalAudio.current;
    const url = existing || URL.createObjectURL(audio);
    if (!existing) audioUrls.current.push(url);
    if (existing) setMessages(previous => previous.map(message => message.audio === existing ? { ...message, text: answer, pending: false } : message));
    provisionalAudio.current = undefined;
    void submitReply(answer, true, url, !!existing);
  }, setError, audio => {
    if (resultMode.current === "text") return;
    const url = URL.createObjectURL(audio);
    audioUrls.current.push(url); provisionalAudio.current = url;
    setMessages(previous => [...previous, { role: "resident", text: "正在识别…", audio: url, pending: true }]);
  });
  const blocker = useBlocker(() => !!voice.pendingAudio && !allowLeave.current);
  useEffect(() => {
    const url = provisionalAudio.current;
    if (url && voice.pendingAudio && voice.phase === "idle")
      setMessages(previous => previous.map(message => message.audio === url ? { ...message, text: "录音待处理", pending: true } : message));
  }, [voice.pendingAudio, voice.phase]);
  function clearProvisional() {
    const url = provisionalAudio.current;
    if (url) { setMessages(previous => previous.filter(message => message.audio !== url)); URL.revokeObjectURL(url); provisionalAudio.current = undefined; }
  }
  useEffect(() => {
    if (!voice.pendingAudio) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [voice.pendingAudio]);

  function commit(value: VoiceInvitation) {
    sessionRef.current = value;
    setSession(value);
    try { saveVoiceInvitation(storageIdentity.current, value); setStorageError(""); return true; }
    catch { setStorageError("暂时无法保存对话，请保持此页面打开。"); return false; }
  }

  useEffect(() => {
    if (!db.identity) {
      if (identity.current) generation.current++;
      identity.current = "";
      voice.stop();
      clearProvisional();
      voice.discardPending();
      busyRef.current = false;
      setBusy(false);
      setCloudReady("");
      sessionRef.current = undefined;
      cloud.current = undefined;
      setMessages([]);
      setSession(undefined);
      return;
    }
    if (identity.current && identity.current !== db.identity) pendingLogin.current = false;
    if (identity.current !== db.identity && !pendingLogin.current) {
      generation.current++;
      busyRef.current = false;
      setBusy(false);
      voice.stop();
      clearProvisional();
      voice.discardPending();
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
  useEffect(() => () => { generation.current++; audioUrls.current.forEach(URL.revokeObjectURL); }, []);
  useEffect(() => {
    if (session) setMessages([{ role: "assistant", text: prompt(session) }]);
  }, [session?.id]);
  useEffect(() => {
    if (session && db.identity && cloudReady === db.identity) readQuestion(session, true);
  }, [session?.id, cloudReady, db.identity]);
  useLayoutEffect(() => {
    const content = document.querySelector(".screen-content");
    content?.scrollTo({ top: content.scrollHeight, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [messages.length, session?.options?.values.length, result, busy]);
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
  function readQuestion(value: VoiceInvitation, automatic: boolean) {
    if (document.hidden) return;
    void voice.speak(prompt(value), automatic);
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
  async function advance(value: VoiceInvitation, ticket: number) {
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
    if (ticket === generation.current) { voice.stop(); setMessages(previous => [...previous, { role: "assistant", text: prompt(next) }]); readQuestion(next, true); }
  }
  async function submitReply(answer: string, fromVoice = false, audio?: string, alreadyShown = false) {
    const value = sessionRef.current;
    if (!value || busyRef.current || result || !answer.trim()) { if (fromVoice) voice.stop(); return; }
    const reply = answer.trim();
    if (voice.hasPending() && isPublishConfirmation(reply)) {
      if (fromVoice) voice.stop();
      setError("您还有一段保留的录音，请先重试识别、用文字回答或删除录音，再发布邀约。");
      return;
    }
    if (fromVoice) voice.stop();
    if (!alreadyShown) setMessages(previous => [...previous, { role: "resident", text: reply, audio }]);
    const q = currentQuestion(value);
    if (isSaveRequest(reply)) { await saveAndExit(); return; }
    if (isRepeatRequest(reply)) { readQuestion(value, false); return; }
    if (isPublishConfirmation(reply)) {
      if (q.id === "review") { if (fromVoice) { voice.stop(); setPublishPrompt(true); } else await confirmPublish(); }
      else { setError("还有信息需要确认，请先回答当前问题。"); readQuestion(value, false); }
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
        await advance(choosePlace(pending, option, q.point), ticket);
      } else {
        const question = prompt(value).slice(0, 500);
        const response = await request<InvitationTurnResult>("/ai/invitation/turn", {
          intent: value.intent, text: reply, question, city: db.geo?.city,
        });
        if (ticket !== generation.current) return;
        if (!Object.keys(response.patch).length && !response.clear?.length && q.id !== "review")
          setError("刚才这句话还没完全听明白，可以再说具体一点。");
        await advance(mergeIntent(value, response.patch, reply, response.clear), ticket);
      }
      if (!fromVoice && ticket === generation.current) { clearProvisional(); voice.discardPending(); }
    } catch (e) {
      if (ticket === generation.current) {
        voice.stop(); setError((e as Error).message);
        if (!fromVoice && voice.hasPending()) { setText(reply); setTyping(true); }
      }
    } finally {
      if (ticket === generation.current) { busyRef.current = false; setBusy(false); }
    }
  }
  async function selectVenue(venue: Venue) {
    const value = sessionRef.current;
    const point = value?.options?.point;
    if (!value || !point || busyRef.current) return;
    voice.stop(); voice.primePlayback();
    setMessages(previous => [...previous, { role: "resident", text: venue.name }]);
    setError("");
    busyRef.current = true; setBusy(true);
    const ticket = generation.current;
    try { await advance(choosePlace(value, venue, point), ticket); }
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
  async function saveAndExit(allowRecordingLoss = false) {
    if (voice.hasPending() && !allowRecordingLoss) { setSaveRecordingPrompt(true); return; }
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
          allowLeave.current = true;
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
    allowLeave.current = true;
    void navigate("/start", { state: { result: "语音邀约草稿已保存，可以下次继续对话。" } });
  }
  async function confirmPublish() {
    const value = sessionRef.current;
    if (!value || busyRef.current || result) return;
    if (voice.hasPending()) { setError("您还有一段保留的录音，请先重试识别、用文字回答或删除录音，再发布邀约。"); return; }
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
      void voice.speak(draft.kind === "team" ? "您的小队已创建。" : "您的活动已发布。");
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
      clearProvisional();
      voice.discardPending();
      if (previous && previousStorage !== storageIdentity.current)
        clearVoiceInvitation(previousStorage, previous.id);
      setConflict(false);
      setLocalCopy(undefined);
    } else {
      storageIdentity.current = previousStorage;
    }
  }

  if (!db.identity) return <PageTransition><section className="content-pad">
    <h1 className="form-title">登录后使用语音邀约</h1>
    <p className="form-intro">登录后，就可以和老友帮对话发起邀约。</p>
    <LoginForm done={() => {}} />
    <AppLink className="btn secondary voice-login-back" to="/start">返回发起</AppLink>
  </section></PageTransition>;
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
  const voiceLabel = voice.phase === "starting" ? "正在打开麦克风…" : voice.phase === "recording" ? "松开发送" :
    voice.phase === "processing" || busy ? "正在识别和理解…" : "按住说话";
  function startHolding() {
    if (busy || voice.phase === "processing") return false;
    document.querySelectorAll<HTMLAudioElement>(".voice-chat-audio").forEach(audio => audio.pause());
    voice.stop(); voice.primePlayback();
    resultMode.current = "send";
    gestureRef.current = "send"; setGesture("send");
    setTyping(false); setError("");
    const canStart = voice.canStart();
    void voice.start();
    return canStart;
  }
  return <PageTransition>
    <section className="content-pad voice-invite">
      <div className="voice-invite-heading">
        <h1 className="voice-chat-page-title">语音发起邀约</h1>
        <button type="button" className="voice-invite-link" onClick={() => void saveAndExit()} disabled={busy}>先存草稿</button>
      </div>
      <details className="voice-draft-notice">
        <summary>录音只保留在本页，最长 45 秒</summary>
        <p>对话文字和录音离开后不再保留；保存草稿会保存邀约信息。录音到时后可确认或取消。</p>
      </details>
      <div className="voice-chat" aria-label="语音对话记录">
        {messages.map((message, index) => <div key={index} className={`voice-chat-row ${message.role}`}>
          <span className="voice-chat-avatar" aria-hidden>{message.role === "assistant" ? "帮" : "我"}</span>
          <div className="voice-chat-content">
            <span className="voice-chat-name">{message.role === "assistant" ? "老友帮" : "我"}</span>
            {message.role === "assistant" ? <button type="button" className="voice-chat-bubble" onClick={() => {
              document.querySelectorAll<HTMLAudioElement>(".voice-chat-audio").forEach(audio => audio.pause());
              void voice.speak(message.text);
            }} aria-label={`播放老友帮第${messages.slice(0, index).filter(item => item.role === "assistant").length + 1}条语音：${message.text.slice(0, 30)}`}>
              <SoundOutlined aria-hidden /> 听语音
            </button> : message.audio ? <VoiceMessagePlayer src={message.audio} index={messages.slice(0, index).filter(item => item.role === "resident" && item.audio).length} onPlay={() => voice.stop()} /> :
              <span className="voice-chat-bubble">文字消息</span>}
            {message.role === "assistant" && index === messages.length - 1 &&
              <h2 className="voice-chat-current-question" aria-live="polite">{review ? "信息都齐了，准备发布。" : question.text}</h2>}
            <p className={`voice-chat-transcript${message.pending ? " pending" : ""}`}>{message.text}</p>
          </div>
        </div>)}
        {busy && <div className="voice-thinking" role="status"><span aria-hidden><i /><i /><i /></span>老友帮正在整理…</div>}
      </div>
      {searching && <p role="status">正在查找地点…</p>}
      {options?.map((venue, index) => <button type="button" className="voice-invite-option" key={venue.id}
        disabled={busy} onClick={() => void selectVenue(venue)}>
        <b>{index + 1}. {venue.name}</b><span>{venue.address}</span>
      </button>)}
      {rows.length > 0 && <details className="voice-invite-summary" open={review || undefined}>
        <summary>{review ? "核对邀约信息" : "查看已记下的信息"}</summary>
        <h2>{review ? session.intent.title : "已经记下"}</h2>
        <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      </details>}
      {voice.playbackBlocked && <p className="voice-playback-hint" role="status">点语音气泡可播放老友帮的回复</p>}
      {voice.pendingAudio && voice.phase !== "processing" && <PendingRecording blob={voice.pendingAudio.blob} reason={voice.pendingAudio.reason}
        retry={() => void voice.retryPending()} discard={() => setDiscardRecordingPrompt(true)}
        edit={() => { setTyping(true); setError(""); }} retryLabel={voice.pendingAudio.text ? "确认发送这段录音" : "重试识别"} busy={busy} canRetry={!!voice.pendingAudio.text || availability.transcription} />}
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
      <details className="voice-more"><summary>更多操作</summary><div className="voice-invite-extra">
        <button type="button" className="voice-invite-link" disabled={busy} onClick={() => setNewPrompt(true)}>重新开始</button>
        <AppLink to="/start" className="voice-invite-link">返回手动填写</AppLink>
      </div></details>
    </section>
    <FormFooter stacked>
      <div className="voice-invite-actions">
        <div className="voice-composer">
        <button type="button" className="voice-composer-toggle" disabled={busy}
          aria-label={typing ? "切换语音输入" : "用文字回答"} onClick={() => { voice.stop(); setTyping(!typing); }}>
          {typing ? <AudioOutlined aria-hidden /> : <EditOutlined aria-hidden />}
          <span className="voice-composer-label" aria-hidden>{typing ? "语音" : "文字"}</span>
        </button>
        {typing ? <form className="voice-composer-form" onSubmit={event => { event.preventDefault(); voice.primePlayback(); void submitReply(text); }}>
          <label className="voice-chat-current-question" htmlFor="voice-answer">您想说的话</label>
          <input id="voice-answer" value={text} onChange={event => setText(event.target.value)} maxLength={1200}
            placeholder="输入想说的话" autoFocus />
          <button type="submit" aria-label="发送这句话" disabled={busy || !text.trim()}>发送</button>
        </form> :
        <button type="button" className="voice-invite-mic" disabled={busy || voice.phase === "processing" || !!voice.pendingAudio}
          aria-label="按住说话，松开发送"
          onContextMenu={event => event.preventDefault()}
          onPointerDown={event => {
            if (event.button !== 0 || pointer.current !== null) return;
            event.preventDefault(); pointer.current = event.pointerId; pointerStart.current = event.clientY;
            event.currentTarget.setPointerCapture(event.pointerId); startHolding();
          }}
          onPointerMove={event => {
            if (pointer.current !== event.pointerId) return;
            const next = event.clientY < pointerStart.current - 55
              ? event.clientX < window.innerWidth * .38 ? "cancel" : event.clientX > window.innerWidth * .62 ? "text" : "send"
              : "send";
            gestureRef.current = next; setGesture(next);
          }}
          onPointerUp={event => {
            if (pointer.current !== event.pointerId) return;
            pointer.current = null;
            if (gestureRef.current === "cancel") voice.stop();
            else { resultMode.current = gestureRef.current; voice.release(); }
            setGesture("send");
          }}
          onPointerCancel={event => { if (pointer.current === event.pointerId) { pointer.current = null; voice.interrupt(); } }}
          onLostPointerCapture={() => { if (pointer.current !== null) { pointer.current = null; voice.interrupt(); } }}
          onKeyDown={event => { if ((event.key === " " || event.key === "Enter") && !event.repeat) { event.preventDefault(); startHolding(); } }}
          onKeyUp={event => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); voice.release(); } }}>
          <b aria-live="polite">{voiceLabel}</b>
        </button>}
        </div>
        <div className="voice-invite-secondary">
          {review ? <button type="button" className="btn" disabled={busy} onClick={() => void confirmPublish()}>
            {busy ? "正在发布…" : "确认发布"}
          </button> : null}
        </div>
      </div>
    </FormFooter>
    {(voice.phase === "starting" || voice.phase === "recording") && createPortal(<div className="voice-record-overlay" aria-live="polite">
      <div className={`voice-record-wave ${gesture}`}><AudioOutlined aria-hidden /><span className="voice-wave-bars" aria-hidden>{Array.from({ length: 9 }, (_, index) => <i key={index} />)}</span></div>
      <p>{voice.phase === "starting" ? "正在打开麦克风…" : gesture === "cancel" ? "松开取消" : gesture === "text" ? "松开转文字" : "松开发送语音"}</p>
      {voice.phase === "recording" && <span className="voice-record-countdown">还可录 {voice.secondsLeft} 秒</span>}
      <div className="voice-record-zones"><span className={gesture === "cancel" ? "selected" : ""}>↖ 滑到这里取消</span><span className={gesture === "text" ? "selected" : ""}>↗ 滑到这里转文字</span></div>
    </div>, document.body)}
    {saveRecordingPrompt && <Modal title="录音还未保存" close={() => setSaveRecordingPrompt(false)}>
      <p>草稿只保存邀约信息，不保存这段录音。离开后录音将丢失。</p>
      <div className="voice-modal-actions"><button type="button" className="btn" onClick={() => { setSaveRecordingPrompt(false); void saveAndExit(true); }}>继续保存草稿并离开</button>
        <button type="button" className="btn secondary" onClick={() => setSaveRecordingPrompt(false)}>继续处理录音</button></div>
    </Modal>}
    {discardRecordingPrompt && <Modal title="删除这段录音？" close={() => setDiscardRecordingPrompt(false)}>
      <p>删除后不能恢复，您可以重新录制。</p>
      <div className="voice-modal-actions"><button type="button" className="btn" onClick={() => { clearProvisional(); voice.discardPending(); setError(""); setDiscardRecordingPrompt(false); }}>确认删除</button>
        <button type="button" className="btn secondary" onClick={() => setDiscardRecordingPrompt(false)}>保留录音</button></div>
    </Modal>}
    {blocker.state === "blocked" && <Modal title="录音还未保存" close={() => blocker.reset()}>
      <p>这段录音只保留在本页，离开后将丢失。</p>
      <div className="voice-modal-actions"><button type="button" className="btn" onClick={() => blocker.proceed()}>离开并放弃录音</button>
        <button type="button" className="btn secondary" onClick={() => blocker.reset()}>继续处理录音</button></div>
    </Modal>}
    {publishPrompt && <Modal title="确认发布邀约？" close={() => setPublishPrompt(false)}>
      <p>听到您说“确认发布”。请核对邀约信息后，点击确认发布。</p>
      <div className="voice-modal-actions"><button type="button" className="btn" onClick={() => { setPublishPrompt(false); void confirmPublish(); }}>确认发布</button>
        <button type="button" className="btn secondary" onClick={() => setPublishPrompt(false)}>继续修改</button></div>
    </Modal>}
    {login && <Modal title="登录后发布邀约" close={() => { pendingLogin.current = false; setLogin(false); }}>
      <p className="form-intro">邀约内容已经记下，登录后即可继续发布。</p>
      <LoginForm done={loginComplete} />
    </Modal>}
    {newPrompt && <Modal title="重新开始语音邀约？" close={() => setNewPrompt(false)}>
      <p>本次还没有发布的语音对话内容{voice.pendingAudio ? "和保留的录音" : ""}将被清除。</p>
      <div className="voice-modal-actions">
        <button type="button" className="btn" onClick={() => void startOver()}>重新开始</button>
        <button type="button" className="btn secondary" onClick={() => setNewPrompt(false)}>继续这次对话</button>
      </div>
    </Modal>}
    {pendingChoice && <Modal title="选择要继续的草稿" close={() => setPendingChoice(undefined)}>
      <p>您有登录前保存的语音邀约，请选择要继续的草稿。</p>
      <div className="voice-modal-actions">{pendingChoice.map((item, index) => <button key={item.storage} type="button" className="btn" onClick={() => {
        storageIdentity.current = item.storage;
        commit(item.draft);
        setPendingChoice(undefined);
      }}>{pendingChoice.length === 1 ? "继续登录前草稿" : `继续草稿 ${index + 1}：${item.draft.intent.title || "未命名邀约"}`}</button>)}
      <button type="button" className="btn secondary" onClick={() => setPendingChoice(undefined)}>查看账号草稿</button></div>
    </Modal>}
  </PageTransition>;
}

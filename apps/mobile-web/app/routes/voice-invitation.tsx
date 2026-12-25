import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AudioOutlined, CheckCircleOutlined, EditOutlined, SoundOutlined } from "@ant-design/icons";
import { createPortal } from "react-dom";
import type { InvitationTurnResult, Venue } from "@meetpal/domain";
import { FormFooter } from "../components/form-footer";
import { VoiceRecorder } from "../components/voice-recorder";
import { setAudioSession } from "../data/audio-session";
import { uploadVoice } from "../data/voice-upload";
import { AppLink, PageTransition } from "../components/transitions";
import { LoginForm, Modal, Notice } from "../components/ui";
import {
  choosePlace, classifyMessageReply, invitationDraft, invitationSummary, isPublishConfirmation,
  isRepeatRequest, mergeIntent, newVoiceInvitation, nextQuestion, spokenPlace, type VoiceInvitation,
} from "../data/ai-invitation";
import { request } from "../data/api";
import { publish } from "../data/domain";
import { validateDraft } from "../data/form-validation";
import { apiRepository, useApp } from "../data/store";
import { useVoiceConversation } from "../data/voice-conversation";
import { recognitionApologies, voiceGreeting } from "../data/voice-greetings";

const disabledAvailability = { enabled: false, transcription: false, speech: false };
type Publication = { id: string; kind: "activity" | "team" };
type ChatMessage = { role: "assistant" | "resident"; text: string; audio?: string; blob?: Blob; transcribing?: boolean; failed?: boolean };

function VoiceMessagePlayer({ src, text, muted, onPlay, index, disabled }: { src: string; text: string; muted: boolean; onPlay: () => void; index: number; disabled?: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const attempted = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  return <>
    <audio ref={audio} className="voice-chat-audio" hidden preload="none" src={src}
      onPlay={() => {
        document.querySelectorAll<HTMLAudioElement>(".voice-chat-audio").forEach(other => { if (other !== audio.current) other.pause(); });
        onPlay(); setPlaying(true);
      }} onPause={() => setPlaying(false)}
      onEnded={() => setPlaying(false)} onError={() => { if (attempted.current) setFailed(true); }} />
    <button type="button" className={`voice-chat-bubble voice-message${muted ? " pending" : ""}`} disabled={disabled} onClick={() => {
      const player = audio.current;
      if (!player) return;
      attempted.current = true; setFailed(false);
      if (!player.paused) player.pause();
      else { setAudioSession("playback"); void player.play().catch(() => setFailed(true)); }
    }} aria-label={`${playing ? "暂停" : "播放"}我的第${index + 1}条语音：${text.slice(0, 30)}`}>
      <span className="voice-message-text">{text}</span><SoundOutlined className="voice-message-icon" aria-hidden />
    </button>
    {failed && <span role="alert">语音播放失败，请检查声音设置。</span>}
  </>;
}

export default function VoiceInvitationPage() {
  const db = useApp();
  const availability = db.settings?.aiInvitation ?? disabledAvailability;
  const [session, setSession] = useState<VoiceInvitation>();
  const sessionRef = useRef<VoiceInvitation | undefined>(undefined);
  const identity = useRef(db.identity);
  const clock = useRef({ now: db.now, started: performance.now() });
  if (clock.current.now !== db.now) clock.current = { now: db.now, started: performance.now() };
  const pendingLogin = useRef(false);
  const busyRef = useRef(false);
  const generation = useRef(0);
  const [busy, setBusy] = useState(false);
  const [messageAudio, setMessageAudio] = useState<string>();
  const [messageBusy, setMessageBusy] = useState(false);
  const [messageAnswered, setMessageAnswered] = useState(false);
  const [login, setLogin] = useState(false);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [result, setResult] = useState<Publication>();
  const [publishPrompt, setPublishPrompt] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const greeting = useRef("");
  const recognitionFailures = useRef(0);
  const audioUrls = useRef<string[]>([]);
  const audioByBlob = useRef(new WeakMap<Blob, string>());
  const pointer = useRef<number | null>(null);
  const voice = useVoiceConversation(availability, (answer, audio, seconds) => {
    recognitionFailures.current = 0;
    const url = audioByBlob.current.get(audio);
    if (url) setMessages(previous => previous.map(message => message.audio === url ? { ...message, text: answer, transcribing: false, failed: false } : message));
    const current = sessionRef.current;
    if (current && current.intent.kind === "activity" && currentQuestion(current).id === "review" && !messageAudio && !messageAnswered) {
      const kind = classifyMessageReply(answer);
      if (kind === "message") { saveSpokenMessage(audio, seconds); return; }
      if (kind === "skip") {
        voice.stop(); setMessageAnswered(true); setError("");
        const reply = "好的，不录留言。请核对后确认发布。";
        setMessages(previous => [...previous, { role: "assistant", text: reply }]);
        void voice.speak(reply, true);
        return;
      }
    }
    void submitReply(answer, true, url, !!url);
  }, setError, audio => {
    const url = URL.createObjectURL(audio);
    audioUrls.current.push(url);
    audioByBlob.current.set(audio, url);
    setMessages(previous => [...previous, { role: "resident", text: "正在识别…", audio: url, blob: audio, transcribing: true }]);
  }, (audio, seconds) => {
    const url = audioByBlob.current.get(audio);
    const current = sessionRef.current;
    if (current && current.intent.kind === "activity" && currentQuestion(current).id === "review" && !messageAudio && !messageAnswered) {
      if (url) setMessages(previous => previous.map(message => message.audio === url ? { ...message, text: "语音留言", transcribing: false, failed: false } : message));
      saveSpokenMessage(audio, seconds);
      return;
    }
    if (url) setMessages(previous => previous.map(message => message.audio === url ? { ...message, text: "识别失败", transcribing: false, failed: true } : message));
    recognitionFailures.current++;
    if (recognitionFailures.current >= 3) {
      recognitionFailures.current = 0;
      const reply = recognitionApologies[Math.floor(Math.random() * recognitionApologies.length)];
      setMessages(previous => [...previous, { role: "assistant", text: reply }]);
      if (!document.hidden) void voice.speak(reply, true);
    }
  });

  function saveSpokenMessage(audio: Blob, seconds: number) {
    voice.stop(); setMessageBusy(true); setError("");
    const ticket = generation.current;
    void uploadVoice(audio, seconds).then(saved => {
      if (ticket !== generation.current) return;
      setMessageAudio(saved); setMessageAnswered(true);
      const reply = "留言录好了，会和活动一起发布。请核对后确认发布。";
      setMessages(previous => [...previous, { role: "assistant", text: reply }]);
      if (!document.hidden) void voice.speak(reply, true);
    }).catch(() => { if (ticket === generation.current) setError("留言没有保存成功，请再说一次或使用下方录音按钮。"); })
      .finally(() => { if (ticket === generation.current) setMessageBusy(false); });
  }

  function commit(value: VoiceInvitation) {
    sessionRef.current = value;
    setSession(value);
  }

  useEffect(() => {
    if (!db.identity) {
      if (!pendingLogin.current) {
        if (identity.current) generation.current++;
        identity.current = "";
        voice.stop();
        busyRef.current = false;
        setBusy(false);
        sessionRef.current = undefined;
        setMessages([]);
        setMessageAudio(undefined); setMessageBusy(false); setMessageAnswered(false);
        setSession(undefined);
      }
      return;
    }
    if (identity.current && identity.current !== db.identity && !pendingLogin.current) {
      generation.current++;
      voice.stop();
      busyRef.current = false;
      setBusy(false);
      setResult(undefined);
      setMessageAudio(undefined); setMessageBusy(false); setMessageAnswered(false);
      sessionRef.current = undefined;
    }
    identity.current = db.identity;
    if (!sessionRef.current) commit(newVoiceInvitation());
  }, [db.identity]);
  useEffect(() => () => { generation.current++; audioUrls.current.forEach(URL.revokeObjectURL); }, []);
  useEffect(() => {
    voice.clearSpeechCache();
    recognitionFailures.current = 0;
    if (session) {
      greeting.current = voiceGreeting(new Date().toISOString(), db.profile?.name || "");
      setMessages([{ role: "assistant", text: greeting.current }]);
    }
  }, [session?.id]);
  useEffect(() => {
    if (session && db.identity && !document.hidden) void voice.speak(greeting.current, true);
  }, [session?.id, db.identity]);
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
      return `${summary}。${q.text}${value.intent.kind === "activity" ? messageAudio ? "留言已录好。" : messageAnswered ? "您选择了不录留言。" : "您想对大家说点什么？按住说话录下留言，也可以直接发布。" : ""}`;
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
    if (!value || busyRef.current || messageBusy || result || !answer.trim()) { if (fromVoice) voice.stop(); return; }
    const reply = answer.trim();
    recognitionFailures.current = 0;
    if (fromVoice) voice.stop();
    if (!alreadyShown) setMessages(previous => [...previous, { role: "resident", text: reply, audio }]);
    const q = currentQuestion(value);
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
    } catch (e) {
      if (ticket === generation.current) {
        voice.stop(); setError((e as Error).message);
        if (!fromVoice) { setText(reply); setTyping(true); }
      }
    } finally {
      if (ticket === generation.current) { busyRef.current = false; setBusy(false); }
    }
  }
  async function selectVenue(venue: Venue) {
    const value = sessionRef.current;
    const point = value?.options?.point;
    if (!value || !point || busyRef.current || voice.phase === "processing") return;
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
    if (!value || busyRef.current || voice.phase === "processing") return;
    voice.stop(); setError(""); busyRef.current = true; setBusy(true);
    const ticket = generation.current;
    try {
      const next = await findPlaces(value, ticket, true);
      if (ticket === generation.current) readQuestion(next, false);
    } catch (e) { if (ticket === generation.current) setError((e as Error).message); }
    finally { if (ticket === generation.current) { busyRef.current = false; setBusy(false); } }
  }
  async function confirmPublish() {
    const value = sessionRef.current;
    if (!value || busyRef.current || messageBusy || result || voice.phase === "processing" || voice.phase === "recording" || voice.phase === "starting") return;
    voice.stop();
    if (value.pendingReply) { setError("刚才的话还未处理，请先重试，或明确放弃这句话。"); return; }
    const draft = { ...invitationDraft(value), messageAudio: value.intent.kind === "activity" ? messageAudio : undefined };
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
      const id = await publish(account, draft, null);
      if (!id) throw new Error("暂时无法确认发布结果，请重试。");
      pendingLogin.current = false;
      if (ticket !== generation.current) return;
      setResult({ id: String(id), kind: draft.kind });
      void voice.speak(draft.kind === "team" ? "您的小队已创建。" : "您的活动已发布。");
    } catch (e) {
      if (ticket === generation.current) {
        setError((e as Error).message);
      }
    } finally {
      if (ticket === generation.current) { busyRef.current = false; setBusy(false); }
    }
  }
  function loginComplete() {
    setLogin(false);
    identity.current = apiRepository.snapshot().identity;
    pendingLogin.current = false;
    void confirmPublish();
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
  if (!session) return <PageTransition><div className="content-pad" role="status">正在准备语音对话…</div></PageTransition>;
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
    if (busy || messageBusy || voice.phase === "processing") return;
    document.querySelectorAll<HTMLAudioElement>(".voice-chat-audio").forEach(audio => audio.pause());
    voice.stop(); voice.primePlayback();
    setTyping(false); setError("");
    void voice.start();
  }
  return <PageTransition>
    <section className="content-pad voice-invite">
      <div className="voice-chat" aria-label="语音对话记录">
        {messages.map((message, index) => <div key={index} className={`voice-chat-row ${message.role}`}>
          <span className="voice-chat-avatar" aria-hidden>{message.role === "assistant" ? "帮" : "我"}</span>
          <div className="voice-chat-content">
            <span className="voice-chat-name">{message.role === "assistant" ? "老友帮" : "我"}</span>
            {message.role === "assistant" ? <button type="button" className="voice-chat-bubble voice-message" disabled={messageBusy || voice.phase === "processing"} onClick={() => {
              document.querySelectorAll<HTMLAudioElement>(".voice-chat-audio").forEach(audio => audio.pause());
              void voice.speak(message.text);
            }} aria-label={`播放老友帮第${messages.slice(0, index).filter(item => item.role === "assistant").length + 1}条语音：${message.text.slice(0, 30)}`}>
              <span className="voice-message-text">{message.text}</span><SoundOutlined className="voice-message-icon" aria-hidden />
            </button> : message.audio ? <VoiceMessagePlayer disabled={messageBusy} src={message.audio} text={message.text} muted={!!(message.transcribing || message.failed)} index={messages.slice(0, index).filter(item => item.role === "resident" && item.audio).length} onPlay={() => { if (voice.phase === "speaking") voice.stop(); }} /> :
              <p className="voice-chat-transcript">{message.text}</p>}
            {message.role === "assistant" && index === messages.length - 1 &&
              <h2 className="voice-chat-current-question" aria-live="polite">{review ? "信息都齐了，准备发布。" : question.text}</h2>}
          </div>
        </div>)}
        {busy && <div className="voice-thinking" role="status"><span aria-hidden><i /><i /><i /></span>老友帮正在整理…</div>}
      </div>
      {searching && <p role="status">正在查找地点…</p>}
      {options?.map((venue, index) => <button type="button" className="voice-invite-option" key={venue.id}
        disabled={busy || messageBusy || voice.phase === "processing"} onClick={() => void selectVenue(venue)}>
        <b>{index + 1}. {venue.name}</b><span>{venue.address}</span>
      </button>)}
      {review && rows.length > 0 && <details className="voice-invite-summary" open>
        <summary>核对邀约信息</summary>
        <h2>{session.intent.title}</h2>
        <dl>
          {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          {session.intent.kind === "activity" && <div className="message-review-row"><dt>留言</dt><dd>
            <VoiceRecorder variant="message" value={messageAudio} onChange={url => { setMessageAudio(url); setMessageAnswered(true); }} onBusyChange={setMessageBusy} onStart={() => { document.querySelectorAll<HTMLAudioElement>(".voice-chat-audio").forEach(audio => audio.pause()); voice.stop(); }} disabled={busy || voice.phase === "processing" || voice.phase === "recording" || voice.phase === "starting"} />
            {messageAudio && <button type="button" className="message-delete" disabled={messageBusy} onClick={() => { setMessageAudio(undefined); setMessageAnswered(false); }}>删除留言</button>}
          </dd></div>}
        </dl>
      </details>}
      <Notice error>{error}</Notice>
      {session.pendingReply && !busy && voice.phase !== "processing" && <div className="voice-invite-extra">
        <button type="button" className="btn secondary" onClick={() => void submitReply(session.pendingReply)}>重新理解刚才的话</button>
        <button type="button" className="voice-invite-link" onClick={() => { commit({ ...session, pendingReply: "" }); setError(""); }}>放弃这句话</button>
      </div>}
      {question.point && session.intent[question.point === "place" ? "placeQuery" : "destinationQuery"] && !options?.length && !busy &&
        <button type="button" className="btn secondary" disabled={voice.phase === "processing"} onClick={() => void retryPlaces()}>重新搜索地点</button>}
    </section>
    <FormFooter stacked>
      <div className="voice-invite-actions">
        <div className="voice-composer">
        <button type="button" className="voice-composer-toggle" disabled={busy || messageBusy || voice.phase === "processing"}
          aria-label={typing ? "切换语音输入" : "用文字回答"} onClick={() => { if (voice.phase === "speaking") voice.stop(); setTyping(!typing); }}>
          {typing ? <AudioOutlined aria-hidden /> : <EditOutlined aria-hidden />}
          <span className="voice-composer-label" aria-hidden>{typing ? "语音" : "文字"}</span>
        </button>
        {typing ? <form className="voice-composer-form" onSubmit={event => { event.preventDefault(); voice.primePlayback(); void submitReply(text); }}>
          <label className="voice-chat-current-question" htmlFor="voice-answer">您想说的话</label>
          <input id="voice-answer" value={text} onChange={event => setText(event.target.value)} maxLength={1200}
            placeholder="输入想说的话" autoFocus />
          <button type="submit" aria-label="发送这句话" disabled={busy || messageBusy || voice.phase === "processing" || !text.trim()}>发送</button>
        </form> :
        <button type="button" className="voice-invite-mic" disabled={busy || messageBusy || voice.phase === "processing"}
          aria-label="按住说话，松开发送"
          onContextMenu={event => event.preventDefault()}
          onPointerDown={event => {
            if (event.button !== 0 || pointer.current !== null) return;
            event.preventDefault(); pointer.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId); startHolding();
          }}
          onPointerUp={event => {
            if (pointer.current !== event.pointerId) return;
            pointer.current = null;
            voice.release();
          }}
          onPointerCancel={event => { if (pointer.current === event.pointerId) { pointer.current = null; voice.release(); } }}
          onLostPointerCapture={() => { if (pointer.current !== null) { pointer.current = null; voice.release(); } }}
          onKeyDown={event => { if ((event.key === " " || event.key === "Enter") && !event.repeat) { event.preventDefault(); startHolding(); } }}
          onKeyUp={event => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); voice.release(); } }}>
          <b aria-live="polite">{voiceLabel}</b>
        </button>}
        </div>
        <div className="voice-invite-secondary">
          {review ? <button type="button" className="btn" disabled={busy || messageBusy || voice.phase === "processing" || voice.phase === "recording" || voice.phase === "starting"} onClick={() => void confirmPublish()}>
            {busy ? "正在发布…" : "确认发布"}
          </button> : null}
        </div>
      </div>
    </FormFooter>
    {(voice.phase === "starting" || voice.phase === "recording") && createPortal(<div className="voice-record-overlay" aria-live="polite">
      <div className="voice-record-wave"><AudioOutlined aria-hidden /><span className="voice-wave-bars" aria-hidden>{Array.from({ length: 9 }, (_, index) => <i key={index} />)}</span></div>
      <p>{voice.phase === "starting" ? "正在打开麦克风…" : "松开发送语音"}</p>
      {voice.phase === "recording" && voice.secondsLeft <= 10 && <span className="voice-record-countdown">还可录 {voice.secondsLeft} 秒</span>}
    </div>, document.body)}
    {publishPrompt && <Modal title="确认发布邀约？" close={() => setPublishPrompt(false)}>
      <p>听到您说“确认发布”。请核对邀约信息后，点击确认发布。</p>
      <div className="voice-modal-actions"><button type="button" className="btn" onClick={() => { setPublishPrompt(false); void confirmPublish(); }}>确认发布</button>
        <button type="button" className="btn secondary" onClick={() => setPublishPrompt(false)}>继续修改</button></div>
    </Modal>}
    {login && <Modal title="登录后发布邀约" close={() => { pendingLogin.current = false; setLogin(false); }}>
      <p className="form-intro">邀约内容已经记下，登录后即可继续发布。</p>
      <LoginForm done={loginComplete} />
    </Modal>}
  </PageTransition>;
}

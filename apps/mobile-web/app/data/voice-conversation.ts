import { useEffect, useRef, useState } from "react";
import type { AiAvailability } from "@meetpal/domain";
import { request } from "./api";
import { setAudioSession } from "./audio-session";

type Phase = "idle" | "starting" | "recording" | "processing" | "speaking";
type RecognitionResult = { 0: { transcript: string } };
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
type RecognitionWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
function asBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
async function asSpeechWav(blob: Blob) {
  try {
    const context = new OfflineAudioContext(1, 1, 16000);
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    if (!decoded.length || decoded.length > 16000 * 46) throw new Error("invalid duration");
    const bytes = new ArrayBuffer(44 + decoded.length * 2);
    const view = new DataView(bytes);
    const write = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
    write(0, "RIFF"); view.setUint32(4, bytes.byteLength - 8, true); write(8, "WAVE"); write(12, "fmt ");
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    write(36, "data"); view.setUint32(40, decoded.length * 2, true);
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, channel) => decoded.getChannelData(channel));
    for (let i = 0; i < decoded.length; i++) {
      const sample = Math.max(-1, Math.min(1, channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length));
      view.setInt16(44 + i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
    }
    return new Blob([bytes], { type: "audio/wav" });
  } catch { throw new Error("手机暂时无法转换录音格式，请换用 Chrome 浏览器或改用文字。"); }
}
export function useVoiceConversation(availability: AiAvailability, onText: (text: string, audio: Blob, seconds: number) => void, onError: (message: string) => void, onRecorded: (audio: Blob) => void, onTranscriptionError: (audio: Blob, seconds: number) => void) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [secondsLeft, setSecondsLeft] = useState(45);
  const sequence = useRef(0);
  const cleanup = useRef<() => void>(() => {});
  const finish = useRef<() => void>(() => {});
  const held = useRef(false);
  const preserving = useRef(false);
  const callbacks = useRef({ onText, onError, onRecorded, onTranscriptionError });
  callbacks.current = { onText, onError, onRecorded, onTranscriptionError };
  const player = useRef<HTMLAudioElement | null>(null);
  const durations = useRef(new WeakMap<Blob, number>());
  const speechCache = useRef(new Map<string, Promise<{ audio: string; mime: string }>>());
  const options = useRef(availability);
  options.current = availability;
  function stop() {
    sequence.current++;
    held.current = false;
    preserving.current = false;
    cleanup.current(); cleanup.current = () => {}; finish.current = () => {};
    setAudioSession("playback");
    window.speechSynthesis?.cancel();
    setPhase("idle");
  }
  function failed(message: string) { stop(); callbacks.current.onError(message); }
  async function transcribe(blob: Blob) {
    const input = options.current.transcriptionFormat === "wav" ? await asSpeechWav(blob) : blob;
    return (await request<{ text: string }>("/ai/transcription", { audio: await asBase64(input), mime: input.type.split(";")[0] })).text;
  }
  async function start() {
    stop();
    const ticket = sequence.current;
    held.current = true;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      failed("当前浏览器无法录音，请使用 HTTPS 或改用文字。"); return;
    }
    const browser = window as RecognitionWindow;
    const Constructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!options.current.transcription && !Constructor) {
      failed("当前浏览器不支持语音识别，请联系管理员配置语音识别线路，或改用文字。"); return;
    }
    setPhase("starting");
    let stream: MediaStream;
    try { setAudioSession("play-and-record"); stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { if (ticket === sequence.current) failed("无法打开麦克风，请允许权限后重新按住说话。"); return; }
    if (ticket !== sequence.current || !held.current || document.hidden) {
      stream.getTracks().forEach(track => track.stop());
      if (ticket === sequence.current) failed(document.hidden ? "页面已转入后台，请返回后重新录音。" : "麦克风刚准备好，请再次按住说话。");
      return;
    }
    const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) { stream.getTracks().forEach(track => track.stop()); failed("当前浏览器不支持录音格式，请改用文字。"); return; }
    let recorder: MediaRecorder;
    try { recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }); }
    catch { stream.getTracks().forEach(track => track.stop()); failed("录音暂时无法启动，请重试。"); return; }
    let recognition: Recognition | undefined;
    let recognized = "";
    let recognitionError = "";
    let recognitionDone: Promise<void> = Promise.resolve();
    let resolveRecognition = () => {};
    if (!options.current.transcription && Constructor) {
      recognition = new Constructor();
      recognition.lang = "zh-CN"; recognition.interimResults = false; recognition.continuous = true;
      recognitionDone = new Promise<void>(resolve => { resolveRecognition = resolve; });
      recognition.onresult = event => { recognized = Array.from(event.results, result => result[0].transcript).join(""); };
      recognition.onend = () => resolveRecognition();
      recognition.onerror = event => {
        if (event.error !== "no-speech" && event.error !== "aborted")
          recognitionError = "浏览器语音识别暂不可用，请联系管理员配置语音识别线路，或改用文字。";
        resolveRecognition();
        if (ticket === sequence.current && event.error === "not-allowed") {
          if (recorder.state === "recording") finish.current();
          else failed("请允许麦克风权限后重试。");
        }
      };
      try { recognition.start(); }
      catch { stream.getTracks().forEach(track => track.stop()); failed("浏览器语音识别无法启动，请联系管理员配置识别线路。"); return; }
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let countdown: ReturnType<typeof setInterval> | undefined;
    const chunks: BlobPart[] = [];
    const started = performance.now();
    const releaseStream = () => { clearTimeout(timer); clearInterval(countdown); stream.getTracks().forEach(track => track.stop()); if (ticket === sequence.current && !held.current) setAudioSession("playback"); };
    cleanup.current = () => { cancelled = true; try { recognition?.abort(); } catch {} if (recorder.state === "recording") recorder.stop(); releaseStream(); };
    finish.current = () => {
      held.current = false;
      preserving.current = true;
      try { recognition?.stop(); } catch { resolveRecognition(); }
      if (recorder.state === "recording") recorder.stop();
    };
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { if (ticket === sequence.current) failed("录音发生错误，请重新说一遍。"); };
    recorder.onstop = async () => {
      releaseStream();
      if (cancelled || ticket !== sequence.current) return;
      const blob = new Blob(chunks, { type: mime });
      if (!blob.size) { preserving.current = false; failed("没有录到声音，请再试一次。"); return; }
      durations.current.set(blob, Math.min(45, Math.max(0.1, (performance.now() - started) / 1000)));
      setPhase("processing");
      callbacks.current.onRecorded(blob);
      try {
        let text: string;
        if (options.current.transcription) {
          text = await transcribe(blob);
        } else {
          await Promise.race([recognitionDone, new Promise<void>(resolve => setTimeout(resolve, 3000))]);
          text = recognized;
        }
        if (ticket !== sequence.current) return;
        if (!text.trim()) throw new Error(recognitionError || (options.current.transcription ? "没有听清，请重试识别或改用文字。" : "手机自带识别没有听清，请重新录音或改用文字。"));
        preserving.current = false;
        callbacks.current.onText(text.trim(), blob, durations.current.get(blob) ?? 1);
      } catch { if (ticket === sequence.current) { preserving.current = false; setPhase("idle"); callbacks.current.onTranscriptionError(blob, durations.current.get(blob) ?? 1); } }
    };
    try {
      recorder.start(); setSecondsLeft(45); setPhase("recording");
      countdown = setInterval(() => setSecondsLeft(Math.max(0, Math.ceil((45000 - (performance.now() - started)) / 1000))), 1000);
      timer = setTimeout(() => release(), 45000);
    }
    catch { failed("录音暂时无法启动，请重试。"); }
  }
  function release() { held.current = false; const complete = finish.current; finish.current = () => {}; complete(); }
  function primePlayback() {
    try {
      const audio = player.current ||= new Audio();
      audio.setAttribute("playsinline", "");
      const bytes = new Uint8Array(844); const view = new DataView(bytes.buffer);
      const write = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) bytes[offset + i] = text.charCodeAt(i); };
      write(0, "RIFF"); view.setUint32(4, 836, true); write(8, "WAVEfmt "); view.setUint32(16, 16, true);
      view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 8000, true);
      view.setUint32(28, 8000, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
      write(36, "data"); view.setUint32(40, 800, true); bytes.fill(128, 44);
      const silent = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
      audio.src = silent;
      void audio.play().then(() => { if (audio.src === silent) audio.pause(); }).catch(() => {}).finally(() => URL.revokeObjectURL(silent));
    } catch {}
  }
  async function retry(audio: Blob) {
    if (!options.current.transcription) return;
    const ticket = sequence.current;
    setPhase("processing");
    try {
      const text = await transcribe(audio);
      if (ticket !== sequence.current) return;
      if (!text.trim()) throw new Error("empty transcription");
      callbacks.current.onText(text.trim(), audio, durations.current.get(audio) ?? 1);
    } catch { if (ticket === sequence.current) { setPhase("idle"); callbacks.current.onTranscriptionError(audio, durations.current.get(audio) ?? 1); } }
  }
  function cachedSpeech(text: string) {
    const cache = speechCache.current;
    const existing = cache.get(text);
    if (existing) return existing;
    const pending = request<{ audio: string; mime: string }>("/ai/speech", { text }).catch(error => {
      if (cache.get(text) === pending) cache.delete(text);
      throw error;
    });
    cache.set(text, pending);
    return pending;
  }
  async function speak(text: string, automatic = false) {
    stop();
    setAudioSession("playback");
    const ticket = sequence.current;
    setPhase("speaking");
    const done = () => { if (ticket === sequence.current) setPhase("idle"); };
    function browserSpeak() {
      if (ticket !== sequence.current) return;
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { if (automatic) done(); else failed("手机无法朗读，请检查声音设置。"); return; }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "zh-CN"; utterance.rate = .88;
      let started = false;
      const timeout = setTimeout(() => { if (!started && ticket === sequence.current) { if (automatic) done(); else failed("手机没有播放声音，请检查静音和浏览器声音权限。"); } }, 6000);
      cleanup.current = () => clearTimeout(timeout);
      utterance.onstart = () => { started = true; clearTimeout(timeout); };
      utterance.onend = () => { clearTimeout(timeout); if (started) done(); else if (ticket === sequence.current) { if (automatic) done(); else failed("手机没有播放声音，请检查声音设置。"); } };
      utterance.onerror = () => { clearTimeout(timeout); if (ticket === sequence.current) { if (automatic) done(); else failed("播放失败，请检查声音设置后重试。"); } };
      try { window.speechSynthesis.speak(utterance); } catch { if (automatic) done(); else failed("播放失败，请检查声音设置后重试。"); }
    }
    if (options.current.speech) {
      let fallbackStarted = false;
      const fallback = () => { if (!fallbackStarted && ticket === sequence.current) { fallbackStarted = true; browserSpeak(); } };
      try {
        const result = await cachedSpeech(text);
        if (ticket !== sequence.current) return;
        const audio = player.current ||= new Audio();
        audio.src = `data:${result.mime};base64,${result.audio}`;
        cleanup.current = () => { audio.onended = null; audio.onerror = null; audio.pause(); audio.removeAttribute("src"); };
        audio.onended = done; audio.onerror = () => { if (ticket === sequence.current) speechCache.current.delete(text); fallback(); };
        await audio.play(); return;
      } catch { fallback(); return; }
    }
    browserSpeak();
  }
  useEffect(() => {
    const hide = () => { if (document.hidden) { if (held.current) release(); else if (!preserving.current) stop(); } };
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); stop(); speechCache.current.clear(); };
  }, []);
  return { phase, start, release, stop, speak, primePlayback, retry, secondsLeft, clearSpeechCache: () => speechCache.current.clear() };
}

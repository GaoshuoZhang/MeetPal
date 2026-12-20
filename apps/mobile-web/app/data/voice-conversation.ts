import { useEffect, useRef, useState } from "react";
import type { AiAvailability } from "@meetpal/domain";
import { request } from "./api";

type Phase = "idle" | "speaking" | "listening" | "processing";
type RecognitionResult = { 0: { transcript: string } };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

function asBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

export function useVoiceConversation(
  availability: AiAvailability,
  onText: (text: string) => void,
  onError: (message: string) => void,
) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [active, setActive] = useState(false);
  const activeRef = useRef(false);
  const sequence = useRef(0);
  const cleanup = useRef<() => void>(() => {});
  const finish = useRef<() => void>(() => {});
  const callbacks = useRef({ onText, onError });
  callbacks.current = { onText, onError };
  const options = useRef(availability);
  options.current = availability;

  function cancelCurrent() {
    sequence.current++;
    cleanup.current();
    cleanup.current = () => {};
    finish.current = () => {};
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }
  function stop() {
    cancelCurrent();
    activeRef.current = false;
    setActive(false);
    setPhase("idle");
  }
  function failed(message: string) {
    stop();
    callbacks.current.onError(message);
  }
  function accepted(text: string, ticket: number) {
    if (ticket !== sequence.current) return;
    if (!text.trim()) { failed("刚才没能听清，请再说一次或改用文字。"); return; }
    setPhase("processing");
    callbacks.current.onText(text.trim());
  }

  function listenBrowser(ticket: number) {
    const browser = window as RecognitionWindow;
    const Constructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Constructor) { failed("当前浏览器不支持语音识别，请改用文字或联系管理员配置语音识别线路。"); return; }
    const recognition = new Constructor();
    recognition.lang = "zh-CN";
    recognition.continuous = false;
    recognition.interimResults = false;
    let received = false;
    recognition.onresult = event => {
      if (ticket !== sequence.current) return;
      received = true;
      accepted(Array.from(event.results, result => result[0].transcript).join(""), ticket);
    };
    recognition.onerror = event => {
      if (ticket === sequence.current)
        failed(event.error === "not-allowed" ? "请允许麦克风权限，或改用文字回答。" : "语音识别暂未成功，请再说一次。");
    };
    recognition.onend = () => {
      if (ticket === sequence.current && !received) failed("刚才没有听到完整的回答，请再说一次。");
    };
    cleanup.current = () => { try { recognition.abort(); } catch {} };
    finish.current = () => { try { recognition.stop(); } catch {} };
    setPhase("listening");
    try { recognition.start(); }
    catch { failed("暂时无法打开语音识别，请改用文字。"); }
  }

  async function listenRecorder(ticket: number) {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      failed("当前浏览器无法录音，请使用 HTTPS 或改用文字。");
      return;
    }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { if (ticket === sequence.current) failed("无法打开麦克风，请允许权限或改用文字。"); return; }
    if (ticket !== sequence.current) { stream.getTracks().forEach(track => track.stop()); return; }
    const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) { stream.getTracks().forEach(track => track.stop()); failed("当前浏览器不支持录音格式，请改用文字。"); return; }
    let recorder: MediaRecorder;
    try { recorder = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }); }
    catch { stream.getTracks().forEach(track => track.stop()); failed("录音暂时无法启动，请重试。"); return; }
    const chunks: BlobPart[] = [];
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let audioContext: AudioContext | undefined;
    let cancelled = false;
    function release() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      stream.getTracks().forEach(track => track.stop());
      void audioContext?.close().catch(() => {});
    }
    function finishRecording() {
      if (recorder.state === "recording") recorder.stop();
    }
    cleanup.current = () => { cancelled = true; finishRecording(); release(); };
    finish.current = finishRecording;
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { if (ticket === sequence.current) failed("录音发生错误，请重新说一遍。"); };
    const started = performance.now();
    recorder.onstop = async () => {
      release();
      if (cancelled || ticket !== sequence.current) return;
      const blob = new Blob(chunks, { type: mime });
      if (!blob.size || performance.now() - started < 300) { failed("录音太短，请再说一次。"); return; }
      setPhase("processing");
      try {
        const audio = await asBase64(blob);
        const result = await request<{ text: string }>("/ai/transcription", { audio, mime: mime.split(";")[0] });
        accepted(result.text, ticket);
      } catch (error) {
        if (ticket === sequence.current) failed((error as Error).message);
      }
    };
    try {
      recorder.start();
      setPhase("listening");
      timer = setTimeout(finishRecording, 45000);
      // A short silence after speech advances the conversation automatically.
      audioContext = new AudioContext();
      const analyser = audioContext.createAnalyser();
      audioContext.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      let lastSpeech = 0;
      const detect = () => {
        if (ticket !== sequence.current || recorder.state !== "recording") return;
        analyser.getByteTimeDomainData(samples);
        const rms = Math.sqrt(samples.reduce((sum, sample) => sum + ((sample - 128) / 128) ** 2, 0) / samples.length);
        const now = performance.now();
        if (rms > 0.025) lastSpeech = now;
        if (lastSpeech && now - lastSpeech > 1400) { finishRecording(); return; }
        if (!lastSpeech && now - started > 8500) { failed("暂时没有听到您的声音，请再说一次。"); return; }
        frame = requestAnimationFrame(detect);
      };
      frame = requestAnimationFrame(detect);
    } catch {
      // MediaRecorder remains usable with the explicit “说完了” action when
      // a browser cannot provide the audio analyser.
      if (recorder.state !== "recording") failed("录音暂时无法启动，请重试。");
    }
  }
  function listen(ticket: number) {
    if (ticket !== sequence.current || !activeRef.current) return;
    if (options.current.transcription) void listenRecorder(ticket);
    else listenBrowser(ticket);
  }
  function speakBrowser(text: string, ticket: number, after: () => void) {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      if (ticket === sequence.current) after();
      return;
    }
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "zh-CN";
      utterance.rate = 0.88;
      utterance.onend = utterance.onerror = () => { if (ticket === sequence.current) after(); };
      window.speechSynthesis.speak(utterance);
    } catch { if (ticket === sequence.current) after(); }
  }
  async function speak(text: string, continueListening: boolean) {
    cancelCurrent();
    const ticket = sequence.current;
    activeRef.current = continueListening;
    setActive(continueListening);
    setPhase("speaking");
    let advanced = false;
    function after() {
      if (advanced || ticket !== sequence.current) return;
      advanced = true;
      if (continueListening) listen(ticket);
      else setPhase("idle");
    }
    if (options.current.speech) {
      try {
        const result = await request<{ audio: string; mime: string }>("/ai/speech", { text });
        if (ticket !== sequence.current) return;
        const audio = new Audio(`data:${result.mime};base64,${result.audio}`);
        cleanup.current = () => { audio.pause(); audio.src = ""; };
        audio.onended = after;
        audio.onerror = () => speakBrowser(text, ticket, after);
        await audio.play();
        return;
      } catch {
        if (ticket !== sequence.current) return;
      }
    }
    speakBrowser(text, ticket, after);
  }
  function interrupt() {
    cancelCurrent();
    activeRef.current = true;
    setActive(true);
    listen(sequence.current);
  }
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      cancelCurrent();
    };
  }, []);
  return { phase, active, speak, stop, interrupt, finish: () => finish.current(), isActive: () => activeRef.current };
}

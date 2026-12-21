import { useRef, useState } from "react";
import { setAudioSession } from "../data/audio-session";
import { CaretRightFilled, PauseOutlined } from "@ant-design/icons";

export function VoicePlayer({ src, title }: { src: string; title: string }) {
  return <Player key={src} src={src} title={title} />;
}

function Player({ src, title }: { src: string; title: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
  async function toggle() {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) { player.pause(); return; }
    if (error) player.load();
    setError(false);
    try { setAudioSession("playback"); await player.play(); } catch (cause) {
      // Pausing while media is buffering aborts play() without a media failure.
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setError(true);
    }
  }
  return <section className="activity-voice-player" aria-label={title}>
    <audio hidden ref={audio} src={src} preload="metadata"
      onPlay={e => {
        document.querySelectorAll("audio").forEach(other => { if (other !== e.currentTarget) other.pause(); });
        setPlaying(true);
      }}
      onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
      onTimeUpdate={e => setPosition(e.currentTarget.currentTime)}
      onDurationChange={e => { const value = e.currentTarget.duration; if (Number.isFinite(value)) setDuration(value); }}
      onError={() => { setPlaying(false); setError(true); }} />
    <div className="activity-voice-heading"><span>{title}</span><span className="activity-voice-clock">{clock(position)} / {duration > 0 ? clock(Math.ceil(duration)) : "--:--"}</span></div>
    <div className="activity-voice-controls">
      <button type="button" className="activity-voice-toggle" aria-label={`${playing ? "暂停" : error ? "重试" : "播放"}${title}`} onClick={() => void toggle()}>
        {playing ? <PauseOutlined aria-hidden /> : <CaretRightFilled aria-hidden />}
        <span>{playing ? "暂停" : error ? "重试" : "播放"}</span>
      </button>
      <input className="activity-voice-seek" type="range" min="0" max={duration || 1} step="0.1" value={Math.min(position, duration || 1)} disabled={!duration}
        aria-label={`${title}播放进度`} aria-valuetext={`${clock(position)}，共${clock(duration)}`}
        onChange={e => { const value = Number(e.currentTarget.value); if (audio.current) { audio.current.currentTime = value; setPosition(value); } }} />
    </div>
    {error && <p className="activity-voice-error" role="alert">暂时无法播放，请点击重试。</p>}
  </section>;
}

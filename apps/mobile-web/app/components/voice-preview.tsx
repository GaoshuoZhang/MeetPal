import { useRef, useState } from "react";
import { PlayCircleOutlined, PauseCircleFilled, EditOutlined } from "@ant-design/icons";

export function VoicePreview({ src, title, onEdit }: { src: string; title: string; onEdit?: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);
  const clock = (value: number) => `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
  async function toggle() {
    setError(false);
    try {
      if (playing) audio.current?.pause();
      else await audio.current?.play();
    } catch { setError(true); }
  }
  return <section className="voice-preview" aria-label={title}>
    <div className="voice-preview-heading"><span>{title}</span>{onEdit && <button type="button" className="voice-edit" aria-label={`修改${title}`} onClick={onEdit}><EditOutlined aria-hidden/>修改</button>}</div>
    <audio hidden ref={audio} src={src} preload="metadata"
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onEnded={e => { setPlaying(false); setDuration(e.currentTarget.currentTime); }}
      onTimeUpdate={e => setPosition(e.currentTarget.currentTime)}
      onDurationChange={e => { if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration); }}
      onError={() => setError(true)} />
    <div className="voice-playback">
      <button type="button" className="voice-play" aria-label={`${playing ? "暂停" : "播放"}${title}`} onClick={() => void toggle()}>
        {playing ? <PauseCircleFilled /> : <PlayCircleOutlined />}
      </button>
      <div className="voice-track">
        <div className="voice-track-label"><strong>{playing ? "正在播放" : position > 0 ? "继续播放" : "点击试听"}</strong><span>{duration > 0 ? `${clock(position)} / ${clock(Math.ceil(duration))}` : position > 0 ? clock(position) : "语音说明"}</span></div>
        <progress aria-label={`${title}播放进度`} max={duration || Math.max(position, 1)} value={position} />
      </div>
    </div>
    {error && <div className="field-error" role="alert">暂时无法播放，请重试</div>}
  </section>;
}

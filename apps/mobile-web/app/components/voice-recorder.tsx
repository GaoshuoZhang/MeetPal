import { useEffect, useRef, useState } from "react";
import { uploadVoice } from "../data/voice-upload";
import { setAudioSession } from "../data/audio-session";
import { AudioOutlined, PlayCircleFilled, PauseCircleFilled } from "@ant-design/icons";
export function VoiceRecorder({value,onChange,onBusyChange,onStart,disabled=false,variant="default"}:{value?:string;onChange:(url:string)=>void;onBusyChange:(busy:boolean)=>void;onStart?:()=>void;disabled?:boolean;variant?:"default"|"message"}){
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),held=useRef(false),alive=useRef(true),timer=useRef<ReturnType<typeof setInterval>|undefined>(undefined);
 const [state,setState]=useState<'idle'|'starting'|'recording'|'saving'>('idle'),[seconds,setSeconds]=useState(0),[error,setError]=useState('');
 const player=useRef<HTMLAudioElement>(null);
 const [playing,setPlaying]=useState(false),[position,setPosition]=useState(0),[duration,setDuration]=useState(0),[savedSeconds,setSavedSeconds]=useState(0);
 const clock=(n:number)=>`0:${String(Math.floor(Number.isFinite(n)?n:0)).padStart(2,'0')}`;
 useEffect(()=>{setPosition(0);setDuration(0);setPlaying(false);},[value]);
 async function play(){try{setError('');setAudioSession("playback");if(playing)player.current?.pause();else {onStart?.();document.querySelectorAll<HTMLAudioElement>('audio').forEach(audio=>{if(audio!==player.current)audio.pause();});await player.current?.play();}}catch{setError('暂时无法播放，请重试');}}
 function stop(){held.current=false;if(recorder.current?.state==='recording')recorder.current.stop();}
 useEffect(()=>{alive.current=true;const hide=()=>{if(document.hidden)stop();};document.addEventListener('visibilitychange',hide);return()=>{alive.current=false;stop();clearInterval(timer.current);stream.current?.getTracks().forEach(t=>t.stop());setAudioSession('playback');document.removeEventListener('visibilitychange',hide);onBusyChange(false);};},[]);
 async function start(){
  if(disabled||held.current||state!=='idle')return;onStart?.();player.current?.pause();held.current=true;setError('');setState('starting');onBusyChange(true);
  try{
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('当前浏览器无法录音，请使用 HTTPS 或改用文字说明');
   setAudioSession("play-and-record");const media=await navigator.mediaDevices.getUserMedia({audio:true});stream.current=media;
   if(!held.current||!alive.current){media.getTracks().forEach(t=>t.stop());if(alive.current){setAudioSession('playback');setState('idle');onBusyChange(false);}return;}
   const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(m=>MediaRecorder.isTypeSupported(m));
   if(!mime)throw new Error('当前浏览器不支持录音格式，请改用文字说明');
   const rec=new MediaRecorder(media,{mimeType:mime,audioBitsPerSecond:64000});recorder.current=rec;
   const chunks:BlobPart[]=[],begin=performance.now();rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   rec.onstop=async()=>{
    clearInterval(timer.current);media.getTracks().forEach(t=>t.stop());if(!alive.current)return;setAudioSession("playback");
    setState('saving');const duration=Math.min(60,(performance.now()-begin)/1000);
    try{const blob=new Blob(chunks,{type:mime});if(!blob.size||duration<.3)throw new Error('录音太短，请长按后说话');
     const url=await uploadVoice(blob,duration);if(alive.current){setSavedSeconds(Math.ceil(duration));onChange(url);}
    }catch(e){if(alive.current)setError(e instanceof Error?e.message:'录音未保存，请重录');}finally{if(alive.current){setState('idle');onBusyChange(false);}}
   };
   rec.start();setSeconds(0);setState('recording');timer.current=setInterval(()=>{const elapsed=(performance.now()-begin)/1000;setSeconds(Math.min(60,Math.floor(elapsed)));if(elapsed>=60)stop();},100);
  }catch(e){held.current=false;stream.current?.getTracks().forEach(t=>t.stop());if(alive.current){setAudioSession('playback');setError(e instanceof Error?e.message:'无法使用麦克风，请允许录音权限后重试');setState('idle');onBusyChange(false);}}
 }
 return <div className={`voice-recorder voice-${state}${variant === "message" ? " voice-recorder-message" : ""}`}>
  {value&&<><audio hidden ref={player} preload="metadata" src={value} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>setPlaying(false)} onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)} onLoadedMetadata={e=>setDuration(e.currentTarget.duration)} onDurationChange={e=>setDuration(e.currentTarget.duration)}/>
   {variant === "message" ? <button type="button" className="message-replay" disabled={disabled||state!=='idle'} onClick={()=>void play()}>{playing?'暂停播放':'重听留言'}</button> :
   <div className="voice-playback"><button type="button" className="voice-play" aria-label={playing?'暂停语音':'播放语音'} disabled={state!=='idle'} onClick={()=>void play()}>{playing?<PauseCircleFilled/>:<PlayCircleFilled/>}</button><div className="voice-track"><div className="voice-track-label"><strong>语音说明</strong><span>{clock(position)} / {clock(Number.isFinite(duration)&&duration>0?Math.ceil(duration):savedSeconds)}</span></div><progress aria-label="语音播放进度" max={Number.isFinite(duration)&&duration>0?duration:Math.max(savedSeconds,1)} value={position}/></div></div>}</>}
  <button type="button" className="btn secondary record-hold" disabled={disabled||state==='saving'} onContextMenu={e=>e.preventDefault()} onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);void start();}} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop} onKeyDown={e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();void start();}}} onKeyUp={e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();stop();}}}>
   <AudioOutlined aria-hidden="true"/>{state==='saving'?'正在保存录音…':state==='starting'?'正在打开麦克风…':state==='recording'?`松手完成 · ${seconds}秒`:variant==='message'?(value?'长按重新录音':'长按语音留言'):(value?'长按重新录音':'长按录音')}
  </button>{variant !== "message" && <small aria-live="polite">{state==='recording'?'正在录音，松手即可保存':'按住说话，松手完成 · 最长60秒'}</small>}{error&&<p role="alert" className="field-error">{error}</p>}
 </div>;
}

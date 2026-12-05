import {useId, useState} from "react";
import {Field} from "./field";
import {VoiceRecorder} from "./voice-recorder";
export function ExplanationChoice({name,label,value,audio,options,onChange,onBusyChange,error,allowExplanation=true}:{name:string;label:string;value:string;audio?:string;options:string[];onChange:(text:string,audio?:string)=>void;onBusyChange:(busy:boolean)=>void;error?:string;allowExplanation?:boolean}){
 const [mode,setMode]=useState(audio?'voice':value&&!options.includes(value)?'text':'preset');
 const errorId=useId(),groupError=mode!=='text'&&!!error;
 return <fieldset className="quick-choice" aria-invalid={groupError?true:undefined} aria-describedby={groupError?errorId:undefined} tabIndex={groupError?-1:undefined}><legend>{label}</legend>
 <div className={`quick-options explanation-presets${options.length===4?" four-options":options.length===3?" three-options":""}`}>{options.map(text=><button type="button" key={text} aria-pressed={mode==='preset'&&value===text} onClick={()=>{setMode('preset');onChange(text);}}>{text}</button>)}</div>
 {allowExplanation&&<div className="quick-options explanation-modes"><button type="button" aria-pressed={mode==='text'} onClick={()=>{setMode('text');onChange('');}}>文字说明</button><button type="button" aria-pressed={mode==='voice'} onClick={()=>{setMode('voice');onChange('');}}>语音说明</button></div>}
 {mode==='text'&&<Field name={name} label={`${label}文字说明`} error={error}>{attrs=><input {...attrs} value={value} maxLength={120} onChange={e=>onChange(e.target.value)}/>}</Field>}
 {mode==='voice'&&<VoiceRecorder value={audio} onChange={url=>onChange('语音说明',url)} onBusyChange={onBusyChange}/>}
 {error&&mode!=='text'&&<p id={errorId} className="field-error">{error}</p>}
 </fieldset>;
}

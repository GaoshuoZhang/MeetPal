import { useEffect, useId, useRef, useState } from "react";
import { EnvironmentOutlined, SearchOutlined } from "@ant-design/icons";
import type { Venue } from "@meetpal/domain";
import { request } from "../data/api";
import { cachedGeo } from "../data/geo-cache";
import { Field } from "./field";
export function VenuePicker({name,label,hideLabel=false,value,onChange,error}:{name:string;label:string;hideLabel?:boolean;value?:Venue;onChange:(v:Venue)=>void;error?:string}){
 const [keywords,setKeywords]=useState(value?.name||''),[results,setResults]=useState<Venue[]>([]),[nextPage,setNextPage]=useState<number|null>(null),[busy,setBusy]=useState(false),[open,setOpen]=useState(false),[message,setMessage]=useState(''),[active,setActive]=useState(-1);
 const generation=useRef(0),input=useRef<HTMLInputElement>(null),root=useRef<HTMLDivElement>(null),id=useId();
 useEffect(()=>{setKeywords(value?.name||'');},[value?.id,value?.name]);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('pointerdown',outside);return()=>{generation.current++;document.removeEventListener('pointerdown',outside);};},[]);
 function choose(v:Venue){generation.current++;setBusy(false);onChange(v);setKeywords(v.name);setOpen(false);setMessage('');input.current?.blur();}
 async function search(page=1){
  if(!keywords.trim()){setMessage('请输入地点名称');input.current?.focus();return;}
  const ticket=++generation.current;setBusy(true);setOpen(true);setMessage('');setActive(-1);if(page===1){setResults([]);setNextPage(null);}
  try{const query={keywords:keywords.trim(),scope:[],page};const result=await cachedGeo(`search:${JSON.stringify(query)}`,300000,()=>request<{data:Venue[];nextPage:number|null}>('/geo/search',query));if(ticket!==generation.current)return;setResults(old=>page===1?result.data:[...old,...result.data.filter(v=>!old.some(p=>p.id===v.id))]);setNextPage(result.nextPage);if(!result.data.length&&page===1)setMessage('没有找到地点，请试试完整名称或加上城市名');}
  catch(e){if(ticket===generation.current)setMessage((e as Error).message);}finally{if(ticket===generation.current)setBusy(false);}
 }
 return <div className="venue-inline" ref={root}><Field name={name} label={label} hideLabel={hideLabel} error={error}>{attrs=><div className="venue-combobox">
  <div className="venue-query"><input {...attrs} ref={input} type="search" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={id} aria-activedescendant={open&&active>=0?`${id}-${active}`:undefined} value={keywords} maxLength={80} placeholder="输入地点名称搜索" onChange={e=>{generation.current++;setBusy(false);setKeywords(e.target.value);setResults([]);setNextPage(null);setOpen(false);setActive(-1);setMessage('');}} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setOpen(false);}else if((e.key==='ArrowDown'||e.key==='ArrowUp')&&results.length){e.preventDefault();setOpen(true);const index=(active+(e.key==='ArrowDown'?1:-1)+results.length)%results.length;setActive(index);document.getElementById(`${id}-${index}`)?.scrollIntoView({block:'nearest'});}else if(e.key==='Enter'){e.preventDefault();if(open&&active>=0)choose(results[active]);else void search();}}}/><button type="button" className="btn" disabled={busy} aria-label={`搜索${label}`} onClick={()=>void search()}><SearchOutlined aria-hidden/> 搜索</button></div>
  {open&&<div className="venue-dropdown"><div role="listbox" id={id} aria-label={`${label}搜索结果`}>{results.map((v,i)=><button role="option" aria-selected={active===i} id={`${id}-${i}`} type="button" key={v.id} onClick={()=>choose(v)}><strong>{v.name}</strong><small>{v.address}</small></button>)}</div>{busy&&<p role="status">正在查找…</p>}{message&&<p role="status">{message}</p>}{nextPage&&<button type="button" className="inline-control" disabled={busy} onClick={()=>void search(nextPage)}>继续查找</button>}</div>}
 </div>}</Field>{!open&&message&&<p role="alert">{message}</p>}{value&&<div className="venue-selected"><EnvironmentOutlined aria-hidden/><div><strong>已选：{value.name}</strong><small>{value.address}</small></div></div>}</div>;
}

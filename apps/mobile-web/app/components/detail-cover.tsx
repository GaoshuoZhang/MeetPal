import { CoverTransition } from "./transitions";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Point = { x: number; y: number };
function CoverViewer({src,title,close}: {src:string;title:string;close:()=>void}) {
  const [closing,setClosing]=useState(false);
  const requestClose=()=>setClosing(true);
  useEffect(()=>{if(!closing)return;const timer=setTimeout(close,window.matchMedia("(prefers-reduced-motion: reduce)").matches?0:180);return()=>clearTimeout(timer);},[closing,close]);
  const dialog=useRef<HTMLDialogElement>(null);
  const pointers=useRef(new Map<number,Point>());
  const pose=useRef({scale:1,x:0,y:0});
  const [view,setView]=useState(pose.current);
  const gesture=useRef({moved:false,multiple:false,start:{x:0,y:0}});
  function update(next:typeof view) { pose.current=next;setView(next); }
  useLayoutEffect(()=>{
    const trigger=document.activeElement as HTMLElement|null, el=dialog.current!;
    el.showModal();el.focus();
    return ()=>{el.close();if(trigger?.isConnected)trigger.focus({preventScroll:true});};
  },[]);
  return createPortal(<dialog ref={dialog} className={`cover-viewer${closing ? " is-closing" : ""}`} aria-label={`${title}封面大图，双指缩放，轻点关闭`} tabIndex={-1}
    onCancel={e=>{e.preventDefault();requestClose();}}
    onKeyDown={e=>{
      if(e.key==='Enter'||e.key===' '){e.preventDefault();requestClose();}
      if(e.key==='+'||e.key==='='||e.key==='-'){e.preventDefault();update({...pose.current,scale:Math.max(1,Math.min(4,pose.current.scale+(e.key==='-'?-.25:.25)))});}
    }}
    onPointerDown={e=>{
      if(e.pointerType==='mouse'&&e.button!==0)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      if(!pointers.current.size)gesture.current={moved:false,multiple:false,start:{x:e.clientX,y:e.clientY}};
      pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pointers.current.size>1)gesture.current.multiple=true;
    }}
    onPointerMove={e=>{
      const points=pointers.current,old=points.get(e.pointerId);if(!old)return;
      const before=[...points.values()];
      const next={x:e.clientX,y:e.clientY};points.set(e.pointerId,next);
      if(Math.hypot(next.x-gesture.current.start.x,next.y-gesture.current.start.y)>6)gesture.current.moved=true;
      const current=pose.current;
      if(points.size===2){
        const after=[...points.values()], distance=(p:Point[])=>Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);
        const d=distance(before);if(d<1)return;
        const scale=Math.max(1,Math.min(4,current.scale*distance(after)/d));
        const rect=e.currentTarget.getBoundingClientRect();
        const mid=(p:Point[])=>({x:(p[0].x+p[1].x)/2-rect.left-rect.width/2,y:(p[0].y+p[1].y)/2-rect.top-rect.height/2});
        const a=mid(before),b=mid(after),ratio=scale/current.scale;
        update(scale===1?{scale:1,x:0,y:0}:{scale,x:b.x-(a.x-current.x)*ratio,y:b.y-(a.y-current.y)*ratio});
      }else if(points.size===1&&current.scale>1){
        const limitX=e.currentTarget.clientWidth*current.scale/2,limitY=e.currentTarget.clientHeight*current.scale/2;
        update({...current,x:Math.max(-limitX,Math.min(limitX,current.x+next.x-old.x)),y:Math.max(-limitY,Math.min(limitY,current.y+next.y-old.y))});
      }
    }}
    onPointerUp={e=>{
      if(!pointers.current.has(e.pointerId))return;
      pointers.current.delete(e.pointerId);
      if(!pointers.current.size&&!gesture.current.moved&&!gesture.current.multiple)requestClose();
    }}
    onPointerCancel={e=>{pointers.current.delete(e.pointerId);gesture.current.moved=true;}}
  ><img src={src} alt={`${title}封面`} draggable={false} style={{transform:`translate(${view.x}px, ${view.y}px) scale(${view.scale})`}} /></dialog>,document.body);
}
export function DetailCover({cover, art, title, resource}: {cover?: string; art: string; title: string; resource: string}) {
  const [open,setOpen]=useState(false);
  const src=cover || `/images/${art}.webp`;
  return <>
    <CoverTransition resource={resource}><button type="button" className="detail-cover-button" aria-label={`查看${title}封面大图`} onClick={()=>setOpen(true)}><img src={src} alt="" /></button></CoverTransition>
    {open && <CoverViewer src={src} title={title} close={()=>setOpen(false)} />}
  </>;
}

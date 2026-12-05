import { useRef, useState } from "react";
import { useApp } from "../data/store";
import { upcomingMeetings } from "../data/upcoming";
import { dateLabel, daysUntil } from "../data/calendar";
import { AppLink, CoverTransition } from "./transitions";
export function UpcomingMeetings() {
  const db=useApp(), meetings=upcomingMeetings(db);
  const track=useRef<HTMLDivElement>(null), [index,setIndex]=useState(0);
  const active=Math.min(index, Math.max(0, meetings.length-1));
  function go(next:number) {
    const el=track.current?.children[next] as HTMLElement | undefined;
    if (!el || !track.current) return;
    track.current.scrollTo({left:track.current.scrollLeft + el.getBoundingClientRect().left - track.current.getBoundingClientRect().left,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  }
  if (!db.identity) return null;
  return <section className="upcoming-section" aria-labelledby="upcoming-title">
    <h2 id="upcoming-title">接下来的安排</h2>
    {!meetings.length ? <p className="muted">暂无安排</p> : <>
      <div className="upcoming-track" ref={track} role="region" aria-label="近期安排，可左右滑动" onScroll={() => {
        const el=track.current!;
        const left=el.getBoundingClientRect().left;
        const positions=Array.from(el.children).map(child=>Math.abs(child.getBoundingClientRect().left-left));
        setIndex(positions.indexOf(Math.min(...positions)));
      }}>
        {meetings.map((meeting,i)=><article className="upcoming-slide" key={meeting.key} aria-label={`${i+1} / ${meetings.length}`}>
          <AppLink className="upcoming-card" to={meeting.href}>
            <div className="upcoming-summary"><div>
            <div className="upcoming-meta"><span className="upcoming-kind">{meeting.kind === "小队" ? `小队 · ${meeting.frequency}` : "活动 · 单次"}</span>{!["今天","明天","后天"].includes(daysUntil(meeting.date, db.now)) && <span className="upcoming-relative">{daysUntil(meeting.date, db.now)}</span>}</div>
            <div className="upcoming-time">{["今天","明天","后天"].includes(daysUntil(meeting.date, db.now)) ? <strong>{daysUntil(meeting.date, db.now)}</strong> : <span>{dateLabel(meeting.date)}</span>}<strong>{meeting.time}</strong></div>
            <h3>{meeting.title}</h3></div>
            {meeting.cover && <CoverTransition resource={meeting.href}><img className="upcoming-cover" src={meeting.cover} alt="" loading="lazy"/></CoverTransition>}</div>
            <div className="upcoming-place"><span>{meeting.placeLabel}</span><p>{meeting.place}</p></div>
            <div className="upcoming-foot"><span className="upcoming-context">{meeting.context}</span><span className="upcoming-link">{meeting.action} →</span></div>
          </AppLink>
        </article>)}
      </div>
      {meetings.length>1 && <div className="upcoming-controls">
        <button type="button" onClick={()=>go(active-1)} disabled={active===0} aria-label="上一个安排">上一项</button>
        <span aria-live="polite" aria-atomic="true">{active+1} / {meetings.length}</span>
        <button type="button" onClick={()=>go(active+1)} disabled={active===meetings.length-1} aria-label="下一个安排">下一项</button>
      </div>}
    </>}
  </section>;
}

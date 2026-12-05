import {Descriptions, Image, Table, Button, Tag} from 'antd';
import {cycleLabel, nextDates, dateLabel, statusLabel, type Activity, type Team, type Venue} from '@meetpal/domain';

function VenueValue({name,venue}:{name:string;venue?:Venue}){return <><strong>{name}</strong>{venue?.address&&<p className="muted">{venue.address}</p>}{venue?.city&&<span className="muted">{venue.city}</span>}</>;}
function Voice({src,label}:{src?:string;label:string}){return src?<audio controls preload="none" src={src} aria-label={label} style={{maxWidth:'100%'}}/>:<span className="muted">未添加语音</span>;}
const attendance:Record<string,string>={present:'已到场',pending:'待核对',absent:'未到场',unavailable:'已告知来不了'};
const stamp=(at:string)=>new Date(at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
export default function ResourceDetail({resource,kind,now,name,openResident}:{resource:Activity|Team;kind:'activity'|'team';now:string;name:(id:string)=>string;openResident:(id:string)=>void}){
 const activity=kind==='activity'?resource as Activity:undefined,team=kind==='team'?resource as Team:undefined;
 return <div className="resource-detail">
  {resource.cover?<Image src={resource.cover} alt={`${resource.title}封面`} width={240} style={{maxWidth:'100%',height:'auto',borderRadius:12}}/>:<p className="muted">未上传封面</p>}
  <Descriptions bordered column={1} items={[
   {key:'id',label:'记录编号',children:resource.id},
   {key:'intro',label:kind==='activity'?'活动介绍':'小队介绍',children:<span className="preserve-lines">{resource.description||'未填写'}</span>},
   {key:'creator',label:'发起人',children:<Button type="link" onClick={()=>openResident(activity?.hostId||team?.creatorId||'')}>{name(activity?.hostId||team?.creatorId||'')}</Button>},
   {key:'visibility',label:'展示状态',children:<Tag color={resource.hidden?'red':'green'}>{resource.hidden?'暂停展示':'公开'}</Tag>},
   {key:'place',label:'集合点',children:<VenueValue name={resource.place} venue={resource.placeLocation}/>},
   {key:'time',label:'集合时间',children:activity?`${activity.date} ${activity.time}`:resource.time},
   ...(team?[
    {key:'cycle',label:'见面周期',children:cycleLabel(team.cycle)},
    {key:'next',label:'接下来的安排',children:nextDates(team.cycle,team.time,now,3).map(date=><p key={date}>{dateLabel(date)} {team.time}</p>)},
   ]:[]),
   ...(activity?[
    {key:'state',label:'活动状态',children:statusLabel(activity,now)},
    {key:'duration',label:'预计时长',children:activity.durationHours?`${activity.durationHours} 小时`:'不确定'},
    {key:'capacity',label:'报名人数 / 名额',children:`${Object.keys(activity.registrations).length} / ${activity.capacity||'不限'}`},
    {key:'recognition',label:'集合点碰头说明',children:activity.recognition||'未填写文字说明'},
    ...(activity.recognitionAudio?[{key:'recognitionAudio',label:'集合点语音说明',children:<Voice src={activity.recognitionAudio} label="集合点语音说明"/>}]:[]),
    {key:'destination',label:'最终目的地',children:activity.destination?<VenueValue name={activity.destination} venue={activity.destinationLocation}/>:'原地活动'},
    ...(activity.destination?[
     {key:'arrival',label:'预计到达时间',children:activity.arrival||'未填写'},
     {key:'direct',label:'直接前往目的地会合',children:activity.allowDestination?'允许':'不允许'},
     {key:'destinationRecognition',label:'目的地碰头说明',children:activity.destinationRecognition||'未填写文字说明'},
     ...(activity.destinationRecognitionAudio?[{key:'destinationAudio',label:'目的地语音说明',children:<Voice src={activity.destinationRecognitionAudio} label="目的地语音说明"/>}]:[]),
    ]:[]),
    {key:'effort',label:'体力消耗',children:activity.effort||'未填写'},
    {key:'cost',label:'费用说明',children:activity.cost||'未填写'},
    ...(activity.costAudio?[{key:'costAudio',label:'费用语音说明',children:<Voice src={activity.costAudio} label="费用语音说明"/>}]:[]),
    {key:'accessibility',label:'无障碍友好',children:activity.accessibility?.join('、')||'未标注'},
    {key:'phone',label:'向报名者公开电话',children:activity.contactByPhone?'允许，活动前 1 小时可查看':'不公开'},
    {key:'changes',label:'调整记录',children:activity.changes.length?activity.changes.map((text,i)=><p key={i}>{text}</p>):'无调整记录'},
   ]:[]),
  ]}/>
  {team&&<><h3>成员与编辑资格</h3><Table rowKey="id" size="small" dataSource={Object.entries(team.members).map(([id,joinedAt])=>({id,joinedAt}))} columns={[
   {title:'成员',render:(_,m)=><Button type="link" onClick={()=>openResident(m.id)}>{name(m.id)}</Button>},
   {title:'加入时间',render:(_,m)=>stamp(m.joinedAt)},
   {title:'编辑资格',render:(_,m)=>Object.keys(team.members).length<=3?'可直接更正':Date.parse(now)-Date.parse(m.joinedAt)>=7*86400000?'可发起提议':'入队满 7 天后可提议'},
  ]} pagination={{pageSize:10,showSizeChanger:false}}/></>}
  {activity&&<><h3>报名与到场记录</h3><Table rowKey="id" size="small" dataSource={Object.entries(activity.registrations).map(([id,r])=>({id,...r}))} columns={[
   {title:'居民',render:(_,r)=><Button type="link" onClick={()=>openResident(r.id)}>{name(r.id)}</Button>},
   {title:'会合地点',render:(_,r)=>r.meeting==='origin'?'集合点':'最终目的地'},
   {title:'到场情况',render:(_,r)=>attendance[r.attendance]||r.attendance},
  ]} pagination={{pageSize:10,showSizeChanger:false}}/></>}
 </div>;
}


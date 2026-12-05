import {createHash} from 'node:crypto';
import type {Activity, Database, Team, Venue, Cycle} from '@meetpal/domain';
import places from './seed-venues.json';
import {userId} from './resource-identities';
export function seedId(key:string) {
 const h=createHash('sha256').update(`hainan-2026-v2:${key}`).digest('hex');
 return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
}
const surnames=['陈','林','王','李','张','黄','吴','周','刘','郑','符','许','何','梁','杨','苏'];
const given=['建华','秀英','国平','玉兰','志明','桂芳','海生','美云','文清','淑珍'];
const nicknames=['椰风海韵','云淡风轻','岁月静好','知足常乐','清风徐来','闲庭信步','平安喜乐','春暖花开','海阔天空','阳光心情','晚霞映红','悠然自得'];
export const seedUsers=Array.from({length:160},(_,i)=>({
 id:i===0?userId('chen'):i===1?userId('lin'):seedId(`user:${i}`),username:`hainan_neighbor_${String(i+1).padStart(3,'0')}`,
 name:i%6===5?`${nicknames[Math.floor(i/6)%12]}${i>=72?'·'+surnames[Math.floor(i/10)%16]:''}`:surnames[Math.floor(i/10)%16]+given[i%10],
 // Deliberately non-dialable mainland mobile prefix, never real subscriber numbers.
 phone:`100${String((i*7919+48213657)%100000000).padStart(8,'0')}`,
 avatar:['leaf','sun','tea','flower','sea','bird'][i%6],isDemo:i<2,
}));
export const residents=Object.fromEntries(seedUsers.map(u=>[u.id,u.name]));
export const residentName=(id:string)=>residents[id]||'邻居';
export const themes = [
 ['沿着绿荫慢慢走','沿平缓步道结伴走走，边走边聊，途中安排休息。','轻度',1],
 ['带上茶杯聊近况','自带茶杯和饮水，在休息区聊聊最近的生活。','轻度',1],
 ['棋友见面下象棋','自带一副象棋，轮流切磋，看棋的朋友也欢迎。','轻度',1.5],
 ['晨间太极慢练','有基础的朋友交流太极动作，各自按舒适幅度练习。','中度',1],
 ['花草摄影小聚','带手机或相机拍摄花草，互相交流构图，不采摘植物。','轻度',1.5],
 ['带上望远镜看飞鸟','沿公共步道观察常见鸟类，保持安静，不投喂。','轻度',1.5],
 ['树荫下共读一本书','各带一本喜欢的书，分享一段读后感，轮流发言。','轻度',1.5],
 ['毛笔字交流小会','自备笔墨和垫布，在便携桌上练字，结束后收拾整洁。','轻度',2],
 ['老街故事慢慢听','看看街巷建筑，聊聊海南老故事，途中不赶路。','轻度',1.5],
 ['带上画本画椰树','用铅笔记录树影与街景，初学者也可以来试试。','轻度',2],
 ['家乡点心交流会','带少量家常点心，标注主要食材，分享家乡做法。','轻度',1.5],
 ['轻松舒展肩和背','以简单舒展为主，不追求幅度，随时可以停下来休息。','轻度',0.5],
 ['听听二胡老曲子','不用扩音器，轮流演奏与欣赏熟悉的曲子。','轻度',1],
 ['认识身边的热带植物','观察叶片与花朵，用手机记录，不触碰不认识的植物。','轻度',1.5],
 ['椰叶编织小手作','使用带来的叶材，互相教简单编织，不取用园内植物。','轻度',2],
 ['扇舞基础交流','带好扇子，在空旷处练习慢节奏动作，不使用大音响。','中度',1],
 ['手机拍照互相教','从对焦、曝光到相册整理，一项一项练习，慢慢学。','轻度',1],
 ['傍晚吹风聊家常','在公共休息区看风景、聊生活，天黑前结束。','轻度',1],
 ['发现老建筑的小细节','看看门窗、屋檐和纹样，用照片记录有趣的发现。','轻度',1.5],
 ['轻声唱几首老歌','小声清唱熟悉的歌，不扩音、不影响其他游客。','轻度',1],
 ['水边步道结伴走','沿有护栏的公共步道慢走，大家按自己的节奏参加。','轻度',1],
 ['自然小物观察会','带自己收藏的小石头与贝壳，交流观察和拍摄心得。','轻度',1],
 ['水彩花卉入门交流','自备便携水彩和纸张，画一朵小花，结束后带走废水。','轻度',2],
 ['三角梅花影随手拍','记录花影与光线，练习手机近景拍摄，不采花。','轻度',1],
 ['跳棋朋友来一局','自带跳棋，轮换搭档，重在交流，欢迎旁观。','轻度',1.5],
 ['带着旅行照片来聊天','各带几张喜欢的照片，分享一次难忘的旅行。','轻度',1.5],
 ['长椅上的晚霞小聚','在公共休息区欣赏晚霞，聊聊一天的小收获。','轻度',1],
 ['羽毛球轻练习','自带球拍，平地轻打，不计比分，不做激烈对抗。','中度',1],
 ['随手清洁公共步道','带手套和垃圾夹，只拾取安全可见的普通废弃物。','中度',1],
 ['折纸鹤与小花','自带彩纸，交流纸鹤和小花的折法，适合零基础。','轻度',1.5],
 ['国画小品交流','自备笔墨和毛毡，在便携桌上画一幅花鸟小品。','轻度',2],
 ['晨光里的八段锦','按各自熟悉的动作练习，幅度适中，随时休息。','中度',0.5],
 ['一起聊聊阳台养花','带盆栽照片或小盆栽，分享浇水、修剪和换盆经验。','轻度',1.5],
] as const;
export const imageFiles=Array.from({length:25},(_,i)=>`activity-${String(i+1).padStart(2,'0')}.jpg`).concat(Array.from({length:4},(_,i)=>`coastal-${String(i+1).padStart(2,'0')}.jpg`),Array.from({length:4},(_,i)=>`park-${String(i+1).padStart(2,'0')}.jpg`));
export const coverFor=(id:string)=>`/api/v1/covers/${seedId(`cover:${id}`)}`;
export function imageFor(kind:'activity'|'team',cityIndex:number,index:number){
 let theme=kind==='activity'?(index+cityIndex*3)%themes.length:[2,16,29,31][index];
 if(cityIndex===7&&[0,21,26,28].includes(theme))theme=20;
 return imageFiles[theme];
}
export function createSeed(now=new Date()):Database {
 const iso=now.toISOString(),today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
 const date=(offset:number)=>new Date(Date.parse(`${today}T12:00:00+08:00`)+offset*86400000).toISOString().slice(0,10);
 const joined=new Date(now.getTime()-20*86400000).toISOString(),activities:Activity[]=[],teams:Team[]=[];
 for(const [ci,[city,locations]] of Object.entries(places.cities).entries()){
  const venues=locations as Venue[],users=seedUsers.slice(ci*20,ci*20+20);
  for(let i=0;i<34;i++){
   const ti=(i+ci*3)%themes.length,theme=themes[ti],publicSpaces=venues.filter(v=>/公园|广场|文化体育中心/.test(v.name));
   const venue=([8,18].includes(ti)?venues.find(v=>/老街|书院|博物馆/.test(v.name)):undefined)
    ||([4,5,9,13,17,20,23,26,28].includes(ti)?venues[i%venues.length]:(publicSpaces[i%publicSpaces.length]||venues[0]));
   const host=users[i%20],id=seedId(`activity:${city}:${i}`);
   const past=i>=30,capacity=[3,6,0,8,12,16][i%6],count=i%9===0&&capacity?capacity:Math.min(i%5,capacity||5);
   const participants=users.filter(u=>u.id!==host.id).slice(0,count),trip=i%10===7,destination=venues[(i+1)%venues.length];
   const a:Activity={id,hostId:host.id,title:`${theme[0]}${i>=33?'·周末场':''}`,description:`${theme[1]}\n请自带饮水与防晒用品，集合后先互相认识。遇雨由发起者提前通知调整。${/景区|博物馆|书院|植物园/.test(venue.name)?'涉及入园或参观的费用自行承担，开放时间以场馆公告为准。':''}`,cover:coverFor(id),art:'walk',date:date(past?-(i-29):1+Math.floor(i/2)),time:['07:30','09:00','15:30','16:30'][i%4],place:venue.name,placeLocation:structuredClone(venue),distance:0,recognition:['入口处','服务台','售票处','停车场','入口附近等候，带一把米色折叠伞'][i%5],contactByPhone:false,capacity,durationHours:theme[3],effort:theme[2],cost:/景区|博物馆|书院|植物园/.test(venue.name)?'自理':i%7===0?'平摊':i%7===1?'自理':'免费',accessibility:i%8===2?['听障友好']:[],allowDestination:trip,registrations:Object.fromEntries(participants.map((u,j)=>[u.id,{meeting:trip&&j%2?'destination':'origin',attendance:past?(j===0?'absent':'present'):'pending'}])),status:past?(['ended','cancelled','not-held','ended'] as const)[i-30]:'open',changes:past&&i===31?['天气原因取消本次活动']:[],version:1};
   if(a.cost==='平摊')a.description+='\n仅分摊实际使用的公共耗材费用，先商量、再购买，当面核对。';
   if(a.accessibility?.length)a.description+='\n碰头与活动说明可用文字交流，请提前告知沟通需要。';
   if(trip)Object.assign(a,{destination:destination.name,destinationLocation:structuredClone(destination),arrival:['09:00','10:30','17:00','18:00'][i%4],destinationRecognition:'入口处'});
   if([3,31].includes(ti))a.time='07:30';
   if([17,26].includes(ti))a.time='17:00';
   if(trip){a.arrival='18:30';a.description+='\n集合后自行乘公共交通前往目的地，交通费自理，也可直接到目的地会合。';}
   if(a.status==='cancelled'||a.status==='not-held')for(const r of Object.values(a.registrations))r.attendance='pending';
   activities.push(a);
  }
  for(let i=0;i<4;i++){
   const publicSpaces=venues.filter(v=>/公园|广场|文化体育中心/.test(v.name));
   const id=seedId(`team:${city}:${i}`),theme=[2,16,29,31][i],venue=publicSpaces[i%publicSpaces.length]||venues[0];
   const cycle:Cycle=i===0?{kind:'daily',calendar:'solar',days:[]}:i===1?{kind:'weekly',calendar:'solar',days:[2,6]}:{kind:'monthly',calendar:i===2?'solar':'lunar',days:i===2?[5,20]:[8,22]};
   teams.push({id,creatorId:users[i].id,title:`${city.replace(/[市县]$/,'')}${['棋友','手机摄影','折纸手作','晨练'][i]}小队`,description:`${themes[theme][1]} 按约定周期在集合点见面，不用每次报名。`,cover:coverFor(id),place:venue.name,placeLocation:structuredClone(venue),time:['08:00','09:00','15:30','07:30'][i],cycle,art:'walk',distance:0,members:Object.fromEntries(users.slice(i,i+6+i).map(u=>[u.id,joined])),version:1});
  }
 }
 return {schema:1,identity:seedUsers[0].id,now:iso,location:'normal',largeText:false,activities,teams,proposals:[],feedback:[],drafts:{},published:{},notices:seedUsers.map((u,i)=>({id:seedId(`notice:${u.id}`),userId:u.id,title:'新的邻里邀约已经准备好',body:'在活动页选择所在县市；加入的小队和报名记录可以在“我的”里查看。',href:i%2?'/me/records':'/me/teams',at:iso,...(i%3===0?{readAt:iso}:{})}))};
}

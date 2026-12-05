import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 for(let step=0;step<5;step++){
  const c=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),p=await c.newPage();
  const base='http://127.0.0.1:4311';
  const snapshot=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();snapshot.identity=snapshot.activities[0].hostId;
  const draft={id:crypto.randomUUID(),kind:'team',step,title:'散步小队',description:'每周一起散步',cover:'',place:'公园',time:'09:00',date:'2099-12-07',cycle:{kind:'weekly',calendar:'solar',days:[2]},recognition:'',capacity:'6',duration:'',effort:'',cost:'',trip:false,destination:'',arrival:'10:00',destinationRecognition:'',allowDestination:true};
  await c.route('**/api/v1/snapshot',r=>r.fulfill({json:snapshot}));await c.route('**/api/v1/me/drafts/**',r=>r.fulfill({json:{data:draft,updatedAt:null}}));
  await p.goto(base+'/start/team');
  const titles=['固定见面的伙伴，从这里开始','小队介绍','集合时间','集合地点','确认一下，就可以发布了'];
  await p.getByRole('heading',{name:titles[step],exact:true}).waitFor();
  const labels=['流程','介绍','时间','集合点','核对'];
  if(step>0&&step<4){await p.getByRole('button',{name:`上一步 · ${labels[step-1]}`,exact:true}).waitFor();await p.getByRole('button',{name:`下一步 · ${labels[step+1]}`,exact:true}).waitFor();}
  assert.equal(await p.getByRole('checkbox',{name:'集合后，一同前往目的地',exact:true}).count(),0);
  if(step===2)assert.equal(await p.getByLabel('集合时间',{exact:true}).inputValue(),'09:00');
  if(step===3)assert.equal(await p.getByRole('combobox',{name:'集合地点',exact:true}).count(),1);
  if(step===4){assert.equal(await p.getByText('见面周期',{exact:true}).count(),1);assert.equal(await p.getByText('每月日期',{exact:true}).count(),0);await p.getByRole('button',{name:/集合时间 09:00/}).click();await p.getByRole('heading',{name:'集合时间',exact:true}).waitFor();await p.getByRole('button',{name:'保存并继续核对',exact:true}).waitFor();}
  for(const width of [320,393]){await p.setViewportSize({width,height:852});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await c.close();
 }
 console.log('PASS team flow, labeled navigation, review edit and narrow layouts; drafts mocked');
} finally {await browser.close();}

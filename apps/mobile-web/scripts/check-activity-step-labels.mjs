import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',headless:true}), base='http://127.0.0.1:4311';
try {
 for(const trip of [false,true]) for(let step=0;step<(trip?7:6);step++) {
  const c=await b.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),p=await c.newPage();
  const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();s.identity=s.activities[0].hostId;
  const draft={id:crypto.randomUUID(),kind:'activity',step,title:'散步',description:'一起散步',cover:'',place:'公园',time:'09:00',date:'2099-12-07',cycle:{kind:'weekly',calendar:'solar',days:[2]},recognition:'在入口处等候',capacity:'8',duration:'',effort:'轻松慢走',cost:'免费',trip,destination:'广场',arrival:'10:00',destinationRecognition:'入口',allowDestination:true};
  await c.route('**/api/v1/snapshot',r=>r.fulfill({json:s}));
  await c.route('**/api/v1/me/drafts/**',r=>r.fulfill({json:{data:draft,updatedAt:null}}));
  await p.goto(base+'/start/activity');
  const labels=trip?['流程','介绍','时间','集合点','目的地','条件','核对']:['流程','介绍','时间','集合点','条件','核对'];
  if(step===0)await p.locator('.activity-flow').waitFor();
  else if(step===labels.length-1) {
   const phone=p.getByRole('checkbox',{name:/允许报名者看到您的电话/});await phone.waitFor();assert(await phone.isChecked());
   await phone.uncheck();assert(!(await phone.isChecked()));
  } else {
   await p.getByRole('button',{name:`上一步 · ${labels[step-1]}`,exact:true}).waitFor();
   await p.getByRole('button',{name:`下一步 · ${labels[step+1]}`,exact:true}).waitFor();
  }
  if(step===3){assert(await p.locator('label.sr-only').filter({hasText:'集合地点'}).count());await p.getByRole('checkbox',{name:'集合后，一同前往目的地',exact:true}).setChecked(!trip);await p.getByRole('button',{name:`下一步 · ${trip?'条件':'目的地'}`,exact:true}).waitFor();}
  if(step===3){
   assert.equal(await p.getByRole('checkbox',{name:/允许报名者看到您的电话/}).count(),0);
   await c.route('**/api/v1/geo/search',r=>{assert.deepEqual(r.request().postDataJSON().scope,[]);return r.fulfill({json:{data:[{id:'test-venue',name:'测试公园',address:'测试市公园路',location:{lat:20,lng:110}}],nextPage:null}});});
   await p.getByRole('combobox',{name:'集合地点',exact:true}).fill('测试公园');
   await p.getByRole('button',{name:'搜索集合地点',exact:true}).click();
   await p.getByRole('option',{name:/测试公园.*测试市公园路/}).click();
   await p.getByText('已选：测试公园',{exact:true}).waitFor();
   assert.equal(await p.getByRole('dialog').count(),0);assert.equal(await p.getByRole('combobox').count(),1);
  }
  if(step===1){
   await p.emulateMedia({reducedMotion:'no-preference'});
   await p.evaluate(()=>{window.reminders=[];const original=Element.prototype.animate;Element.prototype.animate=function(...args){window.reminders.push(this.tagName);return original.apply(this,args);};});
   await p.getByRole('textbox',{name:'活动名',exact:true}).fill('');
   await p.getByRole('button',{name:'下一步 · 时间',exact:true}).click();
   await p.waitForFunction(()=>window.reminders.includes('LABEL'));
   assert.equal(await p.getByRole('textbox',{name:'活动名',exact:true}).evaluate(el=>{el.blur();return getComputedStyle(el).outlineStyle;}),'none');
  }
  for(const width of [320,393]){await p.setViewportSize({width,height:852});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await c.close();
 }
 console.log('PASS normal/outing step labels, dynamic destination branch, intro and narrow layout; mocked drafts');
}finally{await b.close();}

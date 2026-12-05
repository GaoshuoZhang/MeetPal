import fs from "node:fs/promises";
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']}), base='http://127.0.0.1:4311';
try {
 for(const trip of [true]) for(let step=0;step<(trip?7:6);step++) {
  const c=await b.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),p=await c.newPage();
  const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();s.identity=s.activities[0].hostId;
  const draft={id:crypto.randomUUID(),kind:'activity',step,title:'散步',description:'一起散步',cover:'',place:'公园',time:'09:00',date:'2099-12-07',cycle:{kind:'weekly',calendar:'solar',days:[2]},recognition:'在入口处等候',capacity:'8',duration:'',effort:'轻松慢走',cost:'免费',trip,destination:'广场',arrival:'10:00',destinationRecognition:'入口',allowDestination:true};
  if(step===6){
   draft.recognitionAudio=draft.destinationRecognitionAudio=draft.costAudio='/api/v1/voices/11111111-1111-4111-8111-111111111111';
   const clip=JSON.parse(await fs.readFile('artifacts/voice/recording.json','utf8'));
   await c.route('**'+draft.costAudio,r=>r.fulfill({body:Buffer.from(clip.audio,'base64'),contentType:clip.mime}));
  }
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
   assert(await p.getByRole('combobox').evaluate(el=>document.activeElement!==el),'Selecting a venue must not focus the search input');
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
  if(step===2){
   await p.getByRole('button',{name:'不确定',exact:true}).waitFor();
   assert.equal(await p.getByRole('button',{name:'3小时',exact:true}).count(),0);
   await p.getByRole('spinbutton',{name:'自定预计时长'}).fill('1.5');
   assert.equal(await p.getByRole('spinbutton',{name:'自定预计时长'}).inputValue(),'1.5');
  }
  if(step===3){
   await p.getByRole('button',{name:'语音说明',exact:true}).click();
   let encoded;
   const url='/api/v1/voices/11111111-1111-4111-8111-111111111111';
   await c.route('**/api/v1/voices',async r=>{encoded=r.request().postDataJSON();assert(encoded.seconds<=60);await fs.mkdir('artifacts/voice',{recursive:true});await fs.writeFile('artifacts/voice/recording.json',JSON.stringify(encoded));await r.fulfill({json:{voice:url}});});
   await c.route('**'+url,r=>r.fulfill({body:Buffer.from(encoded.audio,'base64'),contentType:encoded.mime}));
   const hold=p.getByRole('button',{name:'长按录音',exact:true});await hold.scrollIntoViewIfNeeded();const box=await hold.boundingBox();await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();await p.getByRole('button',{name:/松手完成/}).waitFor();await p.waitForTimeout(800);await p.mouse.up();await p.getByRole('button',{name:'长按重新录音',exact:true}).waitFor();
   await p.getByRole('button',{name:'播放语音',exact:true}).click();await p.getByRole('button',{name:'暂停语音',exact:true}).waitFor();assert(await p.locator('audio').evaluate(el=>!el.paused));
   await p.locator('audio').evaluate(el=>el.pause());
   const again=p.getByRole('button',{name:'长按重新录音',exact:true});await again.press('Space');
   await p.getByRole('button',{name:'长按重新录音',exact:true}).waitFor();
   await p.screenshot({path:'artifacts/voice/recording.png',fullPage:true});
  }
  if(step===5){
   for(const text of ['3人','6人','不限','轻度','中度','重度','免费','自理','平摊','轮椅友好'])await p.getByRole('button',{name:text,exact:true}).waitFor();
   const capacity=p.getByRole('spinbutton',{name:'自定报名人数'});await capacity.fill('99');assert.equal(await capacity.getAttribute('max'),'99');
   await p.getByRole('button',{name:'轮椅友好',exact:true}).click();assert.equal(await p.getByRole('button',{name:'轮椅友好',exact:true}).getAttribute('aria-pressed'),'true');
   await p.getByRole('button',{name:'文字说明',exact:true}).click();await p.getByRole('textbox',{name:'费用说明文字说明'}).fill('每人十元');
  }
  for(const width of [320,393]){await p.setViewportSize({width,height:852});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(step===2)assert(await p.locator('.duration-choice .quick-options').evaluate(el=>new Set([...el.children].map(c=>Math.round(c.getBoundingClientRect().top))).size===1));
   if(step===3){assert(await p.locator('.four-options').evaluate(el=>new Set([...el.children].map(c=>Math.round(c.getBoundingClientRect().top))).size===1));assert(await p.locator('.explanation-modes').evaluate(el=>Math.abs(el.children[0].getBoundingClientRect().width-el.children[1].getBoundingClientRect().width)<1));}
  }
  if(step===3){
   await p.evaluate(()=>document.documentElement.classList.add('large-text'));
   for(const width of [320,393]){await p.setViewportSize({width,height:852});
    const rows=await p.locator('.four-options button').evaluateAll(els=>els.map(el=>Math.round(el.getBoundingClientRect().top)));
    assert.equal(rows[0],rows[1]);assert.equal(rows[2],rows[3]);assert(rows[2]>rows[0]);
    const modes=await p.locator('.explanation-modes button').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().top));assert.equal(modes[0],modes[1]);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   }
  }
  if(step===5){
   for(const large of [false,true]){
    await p.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
    for(const width of [320,393]){await p.setViewportSize({width,height:852});
     assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     const rows=await p.locator('.capacity-choice .quick-options').evaluate(el=>[...el.children].map(c=>Math.round(c.getBoundingClientRect().top)));
     assert.equal(rows[0],rows[1]);assert.equal(rows[2],rows[3]);assert.equal(new Set(rows).size,large?2:1);
    }
    await p.screenshot({path:`artifacts/voice/conditions-${large?'large':'normal'}.png`,fullPage:true});
   }
  }
  if(step===6){
   assert.equal(await p.locator('.voice-preview').count(),3);
   await p.getByRole('button',{name:'播放集合点 · 碰头点',exact:true}).click();
   await p.getByRole('button',{name:'暂停集合点 · 碰头点',exact:true}).waitFor();
   await p.getByRole('button',{name:'暂停集合点 · 碰头点',exact:true}).click();
   for(const large of [false,true]){
    await p.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
    for(const width of [320,393]){await p.setViewportSize({width,height:852});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
    if(large){const buttons=await p.locator('.wizard-actions-review > button').evaluateAll(els=>els.map(e=>({top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom,width:e.getBoundingClientRect().width})));assert(buttons[1].top>=buttons[0].bottom);assert.equal(buttons[0].width,buttons[1].width);}
    await p.locator('.voice-preview').first().scrollIntoViewIfNeeded();
    await p.screenshot({path:`artifacts/voice/preview-${large?'large':'normal'}.png`});
   }
  }
  await c.close();
 }
 console.log('PASS normal/outing step labels, dynamic destination branch, intro and narrow layout; mocked drafts');
}finally{await b.close();}

import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.MEETPAL_TEST_BASE || 'http://127.0.0.1:14311';
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
await context.addInitScript({content:`
window.spoken=[];
Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{cancel(){},speak(u){window.spoken.push(u.text);setTimeout(()=>u.onend?.(),0)}}});
window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}});
window.MediaRecorder=class{static isTypeSupported(){return true} state='inactive';constructor(stream,options){this.mimeType=options.mimeType} start(){this.state='recording'} stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['voice'],{type:this.mimeType})});this.onstop?.()}};
`});
await context.route('**/api/v1/snapshot',async route=>{const response=await route.fetch();const data=await response.json();data.now='2020-01-01T00:00:00.000Z';data.settings.aiInvitation={enabled:true,transcription:true,speech:false};await route.fulfill({response,json:data});});
let attempts=0;
await context.route('**/api/v1/ai/transcription',async route=>{attempts++;await route.fulfill({status:503,json:{message:'模拟失败'}})});
const page=await context.newPage();
try{
 await page.goto(base+'/start/voice');
 await page.getByRole('button',{name:'陈建华 · 演示'}).click();
 const assistant=page.locator('.voice-chat-row.assistant').first();
 await assistant.waitFor();
 const greeting=await assistant.locator('.voice-message-text').innerText();
 const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',hour:'2-digit',hourCycle:'h23'}).format(new Date()));
 const period=hour>=5&&hour<11?'上午好':hour>=11&&hour<14?'中午好':hour>=14&&hour<18?'下午好':'晚上好';
 assert(greeting.includes(period),`问候应使用当前时间：${greeting}`);assert.match(greeting,/陈建华/);
 await page.waitForFunction(text=>window.spoken.includes(text),greeting);
 for(const width of [320,393])for(const large of [false,true]){
  await page.setViewportSize({width,height:852});
  await page.evaluate(on=>document.documentElement.classList.toggle('large-text',on),large);
  const boxes=await page.locator('.voice-composer').evaluate(el=>{const a=el.querySelector('.voice-composer-toggle').getBoundingClientRect(),b=el.querySelector('.voice-invite-mic').getBoundingClientRect();return {a:a.y+a.height/2,b:b.y+b.height/2};});
  assert(Math.abs(boxes.a-boxes.b)<1,`输入切换和录音按钮中心未对齐 ${width} ${large}`);
 }
 const record=page.getByRole('button',{name:'按住说话，松开发送'});
 for(let i=1;i<=3;i++){
  await record.focus();await page.keyboard.down('Space');await page.waitForTimeout(150);await page.keyboard.up('Space');
  await page.waitForFunction(count=>document.querySelectorAll('.resident .voice-message-text').length>=count,i);
  await page.waitForFunction(count=>[...document.querySelectorAll('.resident .voice-message-text')].filter(el=>el.textContent==='识别失败').length>=count,i);
  assert.equal(await page.getByRole('button',{name:'重新识别'}).count(),0);
  if(i<3)assert.equal(await page.getByText(/抱歉|不好意思/).count(),0);
 }
 const apology=page.locator('.voice-chat-row.assistant .voice-message-text').last();
 await apology.waitFor();await page.waitForFunction(()=>document.querySelectorAll('.voice-chat-row.assistant').length===2);
 const apologyText=await apology.innerText();assert.match(apologyText,/(抱歉|不好意思)/);assert.match(apologyText,/再说/);
 await page.waitForFunction(text=>window.spoken.includes(text),apologyText);
 assert.equal(attempts,3);
 console.log('PASS personalized greeting, centered controls, no retry button, three consecutive failures and spoken apology');
}finally{await browser.close();}

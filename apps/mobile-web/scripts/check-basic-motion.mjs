import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
const base=process.env.MEETPAL_TEST_URL || 'http://127.0.0.1:4311';
try {
 const c=await browser.newContext({viewport:{width:393,height:852}}),p=await c.newPage();
 p.setDefaultTimeout(5000);p.setDefaultNavigationTimeout(5000);const errors=[];p.on('pageerror',e=>errors.push(e.message));
 const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 s.identity=s.activities[0].hostId;for(const t of s.teams)t.members[s.identity]='2026-12-01';
 await c.route('**/api/v1/**',r=>r.fulfill({json:r.request().url().endsWith('/snapshot')?s:{data:null,result:'ok'}}));
 await c.addInitScript(()=>{window.frames=[];const native=document.startViewTransition.bind(document);document.startViewTransition=options=>{const vt=native(options);vt.ready.then(()=>{
 const animations=document.getAnimations();
 const names=animations.map(a=>a.effect?.pseudoElement).filter(Boolean);
 window.frames.push(names);
 }).catch(e=>window.motionError=String(e));return vt;};});
 const check=async()=>{await p.waitForTimeout(220);assert.equal(await p.evaluate(()=>window.motionError),undefined);const names=await p.evaluate(()=>window.frames.flat());assert(!names.some(n=>/cover--|invitation-/.test(n)),JSON.stringify(names));assert(!names.some(n=>n.startsWith('::view-transition-old(')&&n!=='::view-transition-old(app-actions)'),JSON.stringify(names));await p.evaluate(()=>window.frames=[]);};
 for(const large of [false,true]){
 await p.goto(base);await p.evaluate(()=>{localStorage.clear();sessionStorage.clear();});await p.reload();await p.locator('.date-invitation').first().waitFor();await p.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
 await p.getByRole('navigation').getByRole('link',{name:'我的',exact:true}).click();await p.waitForURL('**/me');await check();
 await p.getByRole('heading',{name:'我的小队',exact:true}).waitFor();await p.getByRole('heading',{name:'活动记录',exact:true}).waitFor();
 await p.getByRole('navigation').getByRole('link',{name:'发起',exact:true}).click();await p.waitForURL('**/start');await check();
 for(const kind of ['activity','team']){
 await p.locator(`a[href="/start/${kind}"]`).click();await p.waitForURL(`**/start/${kind}`);await check();
 await p.getByRole('button',{name:/开始填写/}).click();await p.getByLabel(/活动名|小队名/).first().waitFor();await check();
 await p.goto(base+'/start');await p.locator(`a[href="/start/${kind}"]`).waitFor();
 }
 }
 assert.deepEqual(errors,[]);console.log('PASS basic navigation and form steps: no shared covers, no outgoing text overlay; normal/large modes, mocked API');
} finally {await browser.close();}

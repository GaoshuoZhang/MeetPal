import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.MEETPAL_TEST_URL||process.env.MEETPAL_URL||'http://127.0.0.1:4311';
const b=await chromium.launch({channel:'chrome',headless:true});
try {
 const c=await b.newContext({viewport:{width:393,height:852}}),p=await c.newPage();
 const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();s.identity=s.activities[0].hostId;
 await c.route('**/api/v1/**',r=>r.fulfill({json:r.request().url().endsWith('/snapshot')?s:{data:{kind:'team',step:2,title:'散步小队',time:'09:00',cycle:{kind:'daily',calendar:'solar',days:[]}}}}));
 await p.goto(base+'/start/team');await p.getByRole('tab',{name:'每天',exact:true}).waitFor();
 for(const large of [false,true]){
 await p.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
 await p.getByRole('tab',{name:'每月',exact:true}).click();await p.waitForTimeout(260);
 await p.getByRole('tab',{name:'农历',exact:true}).click();await p.waitForTimeout(260);
 for(const list of await p.getByRole('tablist').all())assert(await list.evaluate(e=>{
 const s=getComputedStyle(e,'::before'),t=e.querySelector('[aria-selected="true"]');const r=t.getBoundingClientRect(),box=e.getBoundingClientRect();const x=box.x+e.clientLeft+parseFloat(s.left)+new DOMMatrix(s.transform).m41;
 return Math.abs(x-r.x)<1&&Math.abs(parseFloat(s.width)-r.width)<1&&s.transitionDuration==='0.22s';
 }));
 await p.getByRole('tab',{name:'每天',exact:true}).click();await p.waitForTimeout(260);
 }
 await p.emulateMedia({reducedMotion:'reduce'});assert.equal(await p.getByRole('tablist').first().evaluate(e=>getComputedStyle(e,'::before').transitionDuration),'0s');
 console.log('PASS two/three-tab selected surface alignment, normal/large text, 220ms motion and reduced-motion fallback');
} finally {await b.close();}

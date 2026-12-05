import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const c=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),p=await c.newPage(),base='http://127.0.0.1:4311';
 const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();s.identity=s.activities[0].hostId;
 const source=s.activities[0];
 const draft={id:crypto.randomUUID(),kind:'activity',step:4,title:'焦点核验活动',description:'测试错误后可以直接输入。',place:source.place,placeLocation:source.placeLocation,time:'09:00',date:'2099-01-01',cycle:{kind:'weekly',calendar:'solar',days:[2,6]},recognition:'入口处',capacity:'8',duration:'',effort:'轻度',cost:'',trip:false,destination:'',arrival:'',destinationRecognition:'',allowDestination:false};
 await c.addInitScript(({s,draft})=>{localStorage.setItem('meetpal-city','海口市');if(!localStorage.getItem(`meetpal-drafts-v2:${s.identity}`))localStorage.setItem(`meetpal-drafts-v2:${s.identity}`,JSON.stringify({[`${s.identity}:activity`]:draft}));},{s,draft});
 await c.route('**/api/v1/**',r=>{const url=new URL(r.request().url());if(url.pathname.endsWith('/snapshot'))return r.fulfill({json:s});if(url.pathname.includes('/drafts'))return r.fulfill({json:{data:null}});if(r.request().method()!=='GET')return r.fulfill({status:503,json:{message:'测试不写入数据'}});return r.continue();});
 await p.goto(base+'/start/activity');await p.getByRole('heading',{name:'报名条件',exact:true}).waitFor();
 const group=p.locator('fieldset').filter({has:p.locator('legend',{hasText:'费用说明'})});
 await p.getByRole('button',{name:/下一步/}).click();await group.locator('.field-error').waitFor();await p.waitForFunction(()=>document.activeElement?.tagName==='FIELDSET');assert(await group.evaluate(e=>e===document.activeElement));assert(await group.getAttribute('aria-describedby'));
 await group.getByRole('button',{name:'文字说明',exact:true}).click();await p.getByRole('button',{name:/下一步/}).click();await p.waitForFunction(()=>document.activeElement?.getAttribute('name')==='cost');assert.equal(await group.getAttribute('aria-invalid'),null);assert.equal(await group.locator('[aria-invalid="true"]').count(),1);
 await p.locator('[name="cost"]').fill('免费，交通自理');await p.getByRole('button',{name:/下一步/}).click();await p.getByRole('button',{name:'确认发布活动',exact:true}).waitFor();
 await p.locator('.preview-row').filter({hasText:'预计时长'}).click();
 await p.getByLabel('自定预计时长',{exact:true}).waitFor();
 for(const value of ['0','1000']){
  const input=p.getByLabel('自定预计时长',{exact:true});await input.fill(value);await p.getByRole('button',{name:'保存并继续核对',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('[name="duration"]')?.getAttribute('aria-invalid')==='true');
  assert(await input.evaluate(el=>{const id=el.getAttribute('aria-describedby');return !!id&&!!document.getElementById(id)?.textContent?.trim();}),'duration error is linked to its own existing explanation');
 }
 console.log('PASS preset fieldset retains focus and linked error; text mode focuses actual cost input and corrected value advances to review. All business writes intercepted.');
}finally{await browser.close();}

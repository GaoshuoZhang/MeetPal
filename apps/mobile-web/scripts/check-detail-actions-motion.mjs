import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
const base=process.env.MEETPAL_TEST_URL || 'http://127.0.0.1:4311';
try {
 const c=await browser.newContext({viewport:{width:393,height:852}}),p=await c.newPage();
 const snapshot=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 snapshot.identity='motion-visitor';
 await c.route('**/api/v1/**',r=>r.fulfill({json:r.request().url().endsWith('/snapshot')?snapshot:{data:null,result:'ok'}}));
 await c.addInitScript(()=>{const native=document.startViewTransition.bind(document);document.startViewTransition=options=>{const actions=document.querySelector('#form-footer > .wizard-actions');window.beforeCapture={path:location.pathname,opacity:actions?Number(getComputedStyle(actions).opacity):null};const vt=native(options);vt.ready.then(async()=>{await new Promise(requestAnimationFrame);window.held=document.getAnimations();window.held.forEach(a=>a.pause());});return vt;};});
 for(const large of [false,true])for(const kind of ['activities','teams']){
  await p.goto(base);await p.locator('.date-invitation').first().waitFor();
  await p.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
  await p.locator(`.date-invitation[href^="/${kind}/"]`).first().click();await p.waitForFunction(()=>window.held?.length);
  const result=await p.evaluate(()=>{
   const footer=document.querySelector('#form-footer');
   const animation=window.held.find(a=>a.effect?.pseudoElement==='::view-transition-new(app-actions)');
   window.held.forEach(a=>a.currentTime=100);
   const opacity=Number(getComputedStyle(document.documentElement,'::view-transition-new(app-actions)').opacity);
   window.held.forEach(a=>a.currentTime=340);
   const middle=Number(getComputedStyle(document.documentElement,'::view-transition-new(app-actions)').opacity);
   window.held.forEach(a=>a.currentTime=430);
   return {captured:!!animation,text:footer.textContent,opacity,middle,late:Number(getComputedStyle(document.documentElement,'::view-transition-new(app-actions)').opacity),z:Number(getComputedStyle(document.documentElement,'::view-transition-group(app-actions)').zIndex)};
  });
  assert(result.captured,`${kind}: actions missing from navigation snapshot`);
  assert(result.text.trim());assert.equal(result.opacity,0);assert(result.middle>0&&result.middle<1);assert.equal(result.late,1);assert(result.z>7);
  await p.screenshot({path:`artifacts/invitation-motion/${kind}-actions-${large?'large':'normal'}-late.png`});
  await p.evaluate(()=>{window.held.forEach(a=>a.finish());window.held=null;});
  await p.getByRole('button',{name:'返回',exact:true}).click();await p.waitForFunction(()=>window.held?.length);
  assert.equal(await p.evaluate(()=>window.beforeCapture.opacity),0, 'actions must finish fading before route capture');
  await p.evaluate(()=>{window.held.forEach(a=>a.finish());window.held=null;});
 }
 await p.goto(base);await p.locator('.date-invitation').first().waitFor();await p.locator('.date-invitation').first().click();await p.waitForFunction(()=>window.held?.length);await p.evaluate(()=>{window.held.forEach(a=>a.finish());window.held=null;});await p.getByRole('navigation').getByRole('link',{name:'发起',exact:true}).click();await p.waitForFunction(()=>window.held?.length);assert.equal(await p.evaluate(()=>window.beforeCapture.opacity),0);await p.evaluate(()=>{window.held.forEach(a=>a.finish());window.held=null;});
 console.log('PASS activity/team action bars captured before animation, fade in before 440ms, fade out on return; normal/large, mocked API');
}finally{await browser.close();}

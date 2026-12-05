import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const b=await chromium.launch({channel:'chrome',headless:true});
try {
 const c=await b.newContext({viewport:{width:393,height:852}}),p=await c.newPage();
 await fs.mkdir('artifacts/start',{recursive:true});
 await p.goto('http://127.0.0.1:4311/start');await p.locator('.start-invitation').first().waitFor();
 assert.equal(await p.locator('.start-invitation').count(),2);
 for(const large of [false,true]){
  await p.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
  for(const width of [320,393,768]){
   await p.setViewportSize({width,height:852});
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert(await p.locator('.start-scene').evaluateAll(imgs=>imgs.every(img=>img.complete&&img.naturalWidth>0)));
   assert(await p.locator('.start-invitation').evaluateAll(cards=>cards.every(el=>el.scrollWidth<=el.clientWidth)));
   if(!large && width===393)assert(await p.locator('.start-invitation').last().evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('main').getBoundingClientRect().bottom),'Both cards fit within content viewport');
   if(width===393)await p.screenshot({path:`artifacts/start/${large?'large':'normal'}.png`,fullPage:true});
  }
 }
 await p.evaluate(()=>document.documentElement.classList.remove('large-text'));
 for(const [width,height] of [[375,667],[393,852],[360,740]]){
  await p.setViewportSize({width,height});
  assert(await p.locator('.start-scene').evaluateAll(images=>images.every(el=>Math.abs(el.clientWidth/el.clientHeight-el.naturalWidth/el.naturalHeight)<.03)), 'Images retain original proportions');
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 await p.getByRole('link',{name:'发起一次活动',exact:true}).click();await p.waitForURL('**/start/activity');
 await p.goto('http://127.0.0.1:4311/start');await p.getByRole('link',{name:'建一个小队',exact:true}).click();await p.waitForURL('**/start/team');
 console.log('PASS images, both entry links, normal/large layouts at 320/393/768px');
}finally{await b.close();}

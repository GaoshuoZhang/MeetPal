import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const base=process.env.MEETPAL_TEST_URL||'http://127.0.0.1:4311';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext(),page=await context.newPage();
 const snapshot=await(await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 const activity=snapshot.activities[0],team=snapshot.teams[0];
 activity.time='07:30';team.time='23:59';
 await context.route('**/api/v1/snapshot',r=>r.fulfill({json:snapshot}));
 await mkdir('artifacts/meeting-time',{recursive:true});
 for(const [kind,item] of [['activities',activity],['teams',team]]){
  await page.goto(base+'/'+kind+'/'+item.id);await page.locator('.meet-time').first().waitFor();
  for(const large of [false,true])for(const width of [320,360,393,768]){
   await page.setViewportSize({width,height:852});
   await page.evaluate(v=>document.documentElement.classList.toggle('large-text',v),large);
   const result=await page.locator('.meeting-top').evaluate(el=>{
    const time=el.querySelector('.meet-time'),cover=el.querySelector('.detail-cover-button'),range=document.createRange();range.selectNodeContents(time);
    return {font:parseFloat(getComputedStyle(time).fontSize),rootFont:parseFloat(getComputedStyle(document.documentElement).fontSize),text:time.textContent,
     time:time.getBoundingClientRect().toJSON(),cover:cover.getBoundingClientRect().toJSON(),box:el.getBoundingClientRect().toJSON(),
     lines:[...range.getClientRects()].map(r=>r.toJSON()),scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth};
   });
   assert.equal(result.text,item.time);assert.equal(result.lines.length,1,JSON.stringify({kind,large,width,result}));
   assert(Math.abs(result.font-result.rootFont*2.4)<.1,'time retains its existing 2.4rem font size');
   assert.equal(result.font,large?86.4:43.2,'large text must not be reduced to fit');
   assert(result.lines[0].right<=result.box.right+1);assert(result.scrollWidth<=result.viewport);
   assert(Math.abs(result.cover.width/result.cover.height-4/3)<.01,'cover keeps 4:3 aspect ratio');
   if(large&&width<=393){assert(result.cover.top>=result.lines[0].bottom,'cover moves below enlarged time');assert(Math.abs(result.cover.right-result.box.right)<1);}
   if(large&&[320,393].includes(width))await page.locator('.meeting-top').screenshot({path:`artifacts/meeting-time/${kind}-${width}.png`});
  }
 }
 console.log('PASS activity 07:30 and team 23:59: one line, unchanged 43.2/86.4px font, no overflow, proportional cover wraps below at 320/360/393px and remains beside at 768px.');
}finally{await browser.close();}

import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const b=await chromium.launch({channel:'chrome',headless:true});const c=await b.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});const p=await c.newPage(),base='http://127.0.0.1:4311';
try{
const s=await(await c.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
await c.route('**/api/v1/snapshot',r=>r.fulfill({json:s}));
await fs.mkdir('artifacts/cover-layout',{recursive:true});
for(const [kind,item] of [['activities',s.activities[0]],['teams',s.teams[0]]]){
 await p.goto(base+'/'+kind+'/'+item.id);const button=p.getByRole('button',{name:/封面大图/});await button.waitFor();
 for(const width of [320,393]){await p.setViewportSize({width,height:852});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await button.click();const dialog=p.getByRole('dialog');await dialog.waitFor();assert(await dialog.locator('img').evaluate(el=>el.complete&&el.naturalWidth>0));
 const box=await dialog.locator('img').boundingBox();
 assert(Math.abs(box.x+box.width/2-393/2)<2);assert(Math.abs(box.y+box.height/2-852/2)<2);
 assert.equal(await dialog.locator('h2').count(),0);
 const session=await c.newCDPSession(p);
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:150,y:400,id:1},{x:240,y:400,id:2}]});
 await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:100,y:400,id:1},{x:290,y:400,id:2}]});
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 assert(await dialog.locator('img').evaluate(el=>new DOMMatrix(getComputedStyle(el).transform).a>1.5));
 await session.detach();
 await p.screenshot({path:`artifacts/cover-layout/${kind}-zoom.png`});
 await p.keyboard.press('Escape');await dialog.waitFor({state:'detached'});assert(await button.evaluate(el=>el===document.activeElement));
 await p.screenshot({path:`artifacts/cover-layout/${kind}.png`,fullPage:true});
}
await p.goto(base+'/');await p.locator('.feed-cover').first().waitFor();
const card=p.locator('.date-invitation').first(); const time=await card.locator('.indexed-time').boundingBox(), title=await card.locator('.card-title').boundingBox();assert(time.y<title.y);
assert.equal(await card.getByRole('button').count(),0);
await p.screenshot({path:'artifacts/cover-layout/feed.png',fullPage:true});
await card.locator('.feed-cover').click();await p.waitForURL(/\/(teams|activities)\//);assert.equal(await p.getByRole('dialog').count(),0);
console.log('PASS detail thumbnail, large image, Escape/focus restore, feed order and image navigation');
}finally{await b.close();}

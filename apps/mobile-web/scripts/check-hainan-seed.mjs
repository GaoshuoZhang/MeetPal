import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:4311';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:393,height:852}});
 await context.addInitScript(()=>localStorage.setItem('meetpal-city','海口市'));
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);await page.locator('.date-invitation').first().waitFor();
 const ids=new Set(),counts=[];
 for(let n=1;n<=4;n++){
  await page.getByRole('navigation',{name:'邀约分页'}).getByText(`${n} / 4`,{exact:true}).waitFor();
  const links=await page.locator('.date-invitation').evaluateAll(es=>es.map(e=>e.getAttribute('href')));counts.push(links.length);
  assert.equal(links.length,n<4?10:4);for(const id of links){assert(!ids.has(id));ids.add(id);}
  const images=page.locator('.date-invitation img');
  for(const img of await images.all()){await img.scrollIntoViewIfNeeded();await img.evaluate(e=>e.decode());assert(await img.evaluate(e=>e.naturalWidth>0));}
  if(n===1){await page.locator('.screen-content').evaluate(e=>e.scrollTop=0);await page.screenshot({path:'../../artifacts/hainan-seed-feed.png'});}
  if(n<4)await page.getByRole('button',{name:'下一页',exact:true}).click();
 }
 assert.equal(ids.size,34);assert(await page.getByRole('button',{name:'下一页',exact:true}).isDisabled());
 await page.getByRole('button',{name:'上一页',exact:true}).click();assert.equal(await page.locator('.date-invitation').count(),10);
 await page.getByRole('button',{name:'使用大字号',exact:true}).click();
 assert(await page.locator('.date-invitation').first().evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await page.locator('.date-invitation').first().click();await page.waitForTimeout(700);assert.equal(await page.locator('.date-invitation').count(),0);
 assert.equal(errors.length,0,errors.join('\n'));
 for(const city of ['海口市','三亚市','儋州市','文昌市','琼海市','万宁市','东方市','五指山市']){
  const response=await context.request.post(base+'/api/v1/snapshot',{data:{city},headers:{'X-Meetpal-Request':'1'}});assert(response.ok());const s=await response.json();assert.equal(s.discoveryCity,city);assert.equal(s.discoveryIds.length,34);assert.equal(s.activities.filter(a=>a.placeLocation?.city===city).length,30);
 }
 console.log('PASS live API: 8 cities × 30 upcoming activities + 4 teams; browser pages 10/10/10/4, no duplicates, all cover images load, large text and detail navigation.');
}finally{await browser.close();}

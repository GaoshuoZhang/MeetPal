import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
const browser = await chromium.launch({channel:'chrome',headless:true});
const context = await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
const page = await context.newPage(), base='http://127.0.0.1:4311';
page.setDefaultTimeout(10000);
const go=async path=>{await page.goto(base+path);await page.locator('.app').waitFor();};
const errors=[];page.on('pageerror', e=>errors.push(e.message));
try {
 const config=await (await context.request.get(base+'/api/v1/settings/public')).json();
 await go('/me');await page.getByRole('button',{name:'登录/注册',exact:true}).click();
 await page.getByRole('button',{name:`${config.demoAccounts[0].name} · 演示`,exact:true}).click();
 await page.locator('dialog').waitFor({state:'detached'});
 const snapshot=await (await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 let none=false, districts=0, searches=0, locate=0;
 await page.route('**/api/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path.endsWith('/snapshot'))return route.fulfill({json:none?{...snapshot,location:'none',geo:{mode:'none'},activities:[],teams:[],discoveryIds:[]}:snapshot});
  if(path.includes('/me/drafts/'))return route.fulfill({json:{data:null,updatedAt:null}});
  if(path.endsWith('/geo/districts')){districts++;return route.fulfill({json:{data:[]}});}
  if(path.endsWith('/geo/search')){searches++;return route.fulfill({json:{data:[],nextPage:null}});}
  if(path.endsWith('/geo/location')){locate++;return route.fulfill({json:{locatedCity:'海口市',scope:[]}});}
  if(route.request().method()!=='GET')throw Error('Unexpected write '+path);
  return route.fallback();
 });
 const venue={id:'fixture',name:'海南科技馆',address:'海口市',city:'海口市',adcode:'460105',latitude:20,longitude:110,coordinateSystem:'gcj02'};
 const draft={id:randomUUID(),kind:'activity',step:3,title:'测试活动',description:'一起参观',place:venue.name,placeLocation:venue,time:'09:00',date:'2099-01-01',cycle:{kind:'weekly',calendar:'solar',days:[2]},recognition:'在入口处等候',capacity:'8',duration:'',effort:'轻松慢走',cost:'免费',trip:true,destination:venue.name,destinationLocation:venue,arrival:'10:00',destinationRecognition:'在入口处会合',allowDestination:true};
 await page.evaluate(({identity,draft})=>localStorage.setItem(`meetpal-drafts-v2:${identity}`,JSON.stringify({[`${identity}:activity`]:draft})),{identity:snapshot.identity,draft});
 await go('/start/activity');
 await page.getByLabel('允许报名者看到您的电话').check();
 assert.equal(await page.getByRole('button',{name:'暂不确定',exact:true}).count(),0);
 assert.equal(await page.getByText(/绑定手机号/).count(),0);
 const open=()=>page.locator('.venue-trigger').first().click();
 await open();await page.getByRole('button',{name:'搜索',exact:true}).waitFor();
 await page.getByPlaceholder('例如：公园、茶馆、广场').fill('公园');
 await page.getByRole('button',{name:'搜索',exact:true}).click();
 await page.getByRole('button',{name:'搜索',exact:true}).waitFor({state:'visible'});
 await page.waitForFunction(()=>!document.querySelector('.venue-search button')?.disabled);
 await page.locator('dialog button').filter({has:page.locator('svg')}).first().click();
 const firstDistricts=districts;
 await open();await page.getByRole('button',{name:'搜索',exact:true}).click();
 await page.waitForTimeout(150);
 assert.equal(searches,1);assert.equal(districts,firstDistricts);
 await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'下一步',exact:true}).click();
 await page.getByLabel('预计到达时间').waitFor();
 assert.equal(await page.getByLabel('也可以自行前往目的地会合').count(),1);
 await page.getByRole('button',{name:'下一步',exact:true}).click();
 await page.getByRole('button',{name:'不限制',exact:true}).click();
 await page.getByRole('button',{name:'下一步',exact:true}).click();
 await page.getByRole('button',{name:'上一页',exact:true}).click();
 await page.getByLabel('自定报名人数').fill('17');
 assert.equal(await page.getByLabel('自定报名人数').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
 await page.screenshot({path:'artifacts/publishing-polish/capacity.png'});
 await page.getByRole('button',{name:'下一步',exact:true}).click();
 assert.match(await page.locator('.preview-table').innerText(),/17个名额/);
 await page.getByRole('button',{name:'上一页',exact:true}).scrollIntoViewIfNeeded();
 assert.equal(await page.locator('.form-actions').getByRole('button',{name:'上一页',exact:true}).count(),0);
 await fs.mkdir('artifacts/publishing-polish',{recursive:true});await page.screenshot({path:'artifacts/publishing-polish/preview.png'});
 none=true;await go('/');
 await page.getByRole('button',{name:'刷新位置',exact:true}).click();
 await page.getByRole('button',{name:'刷新位置',exact:true}).waitFor();assert(locate>0);
 assert.deepEqual(errors,[]);
 console.log('PASS phone choices, map cache, merged destination, unlimited/custom capacity, scrolling back and location retry; business writes mocked');
} finally {await browser.close();}

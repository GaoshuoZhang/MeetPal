const {chromium}=require(process.env.MEETPAL_NODE_MODULES+'/playwright');
const fs=require('fs'),path=require('path'),assert=require('assert');
const {pathToFileURL}=require('url');
const root=__dirname, round=process.argv[2]||'first';
const url=pathToFileURL(path.join(root,'client.html')).href;
const cUrl=pathToFileURL(path.join(root,'dir-3.html')).href;
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const ctx=await browser.newContext({viewport:{width:393,height:852}});
 const page=await ctx.newPage(),errors=[],checks=[];
 page.on('pageerror',e=>errors.push(e.message));
 const check=(name,value)=>{assert(value,name);checks.push(name)};
 const click=(action,extra='')=>page.locator(`[data-action="${action}"]${extra}`).click();
 await page.goto(url+'?mode=mobile');
 check('活动页四张卡片均为日期索引',await page.locator('.date-invitation').count()===4);
 check('12月5日与6日索引正确',JSON.stringify(await page.locator('.date-number').allTextContents())===JSON.stringify(['5','5','6','6']));
 check('保留C橙色',await page.locator('.date-number').first().evaluate(e=>getComputedStyle(e).color)==='rgb(169, 71, 24)');
 await page.screenshot({path:path.join(root,`shots/selected-${round}-mobile.png`)});
 await click('open','[data-id="chess"]');
 check('整卡打开C小队详情',await page.locator('.detail-title').textContent()==='榕树下象棋小队');
 await click('join');
 await click('tab','[data-view="discover"]');
 check('加入反馈同步索引卡片',(await page.locator('.date-invitation[data-id="chess"]').innerText()).includes('已加入'));
 await click('open','[data-id="walk"]');await click('register');
 await click('tab','[data-view="discover"]');
 check('报名反馈同步索引卡片',(await page.locator('.date-invitation[data-id="walk"]').innerText()).includes('已报名'));
 await click('tab','[data-view="me"]');await click('goto','[data-view="records"]');
 check('个人活动记录仍为C图片卡',await page.locator('.invitation .thumb').count()===1&&await page.locator('.date-invitation').count()===0);
 await click('settings');await click('location','[data-value="ip"]');await click('close-modal');await click('tab','[data-view="discover"]');
 check('城市回退隐藏日期卡片距离',await page.locator('.date-invitation .distance').count()===0);
 check('城市回退维持时间排序',JSON.stringify(await page.locator('.date-invitation').evaluateAll(xs=>xs.map(e=>e.dataset.id)))===JSON.stringify(['chess','walk','fishing','coast']));
 const layout=[];
 for(const [width,height] of [[320,740],[375,812],[393,852],[440,900],[852,393]]){
  await page.setViewportSize({width,height});await page.goto(url+'?mode=mobile');
  const m=await page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth,contents:document.querySelector('.screen-content').scrollWidth,direction:getComputedStyle(document.querySelector('.date-index')).flexDirection}));
  check(`${width}px无横向溢出`,m.document<=width&&m.contents<=width);layout.push(m);
  if(width===320)check('320px日期索引横排',m.direction==='row');
  if(width===393)check('393px日期索引竖排',m.direction==='column');
  if(width===320)await page.screenshot({path:path.join(root,`shots/selected-${round}-320.png`)});
 }
 await page.setViewportSize({width:320,height:740});await page.goto(url+'?mode=mobile');
 await click('settings');await click('text-size');await click('close-modal');
 check('200%文字无横向溢出',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('.screen-content').scrollWidth<=innerWidth));
 check('200%文字保留纵向滚动',await page.locator('.screen-content').evaluate(e=>e.scrollHeight>e.clientHeight));
 await page.screenshot({path:path.join(root,`shots/selected-${round}-200.png`)});
 await ctx.close();
 const compareCtx=await browser.newContext({viewport:{width:393,height:852}});
 const baseline=await compareCtx.newPage(),selected=await compareCtx.newPage();
 const routes=[['team','open','[data-id="chess"]'],['activity','open','[data-id="walk"]'],['start','tab','[data-view="start"]'],['me','tab','[data-view="me"]'],['teams','teams','']];
 const unchanged=[];
 for(const [name,action,extra]of routes){
  for(const [target,address]of [[baseline,cUrl],[selected,url]]){
   await target.goto(address+'?mode=mobile');
   if(name==='teams'){
    await target.locator('[data-action="tab"][data-view="me"]').click();
    await target.locator('[data-action="goto"][data-view="teams"]').click();
   }else await target.locator(`[data-action="${action}"]${extra}`).click();
   await target.mouse.move(0,0);
   await target.locator('img').evaluateAll(xs=>Promise.all(xs.map(e=>e.decode().catch(()=>{}))));
  }
  const before=await baseline.screenshot(),after=await selected.screenshot();
  const same=before.equals(after);
  if(!same){fs.writeFileSync(path.join(root,`shots/selected-compare-${name}-c.png`),before);fs.writeFileSync(path.join(root,`shots/selected-compare-${name}-new.png`),after);}
  check(`${name}页面与C截图一致`,same);unchanged.push({page:name,pixelIdentical:same});
 }
 await selected.setViewportSize({width:1600,height:1080});await selected.goto(url);
 await selected.screenshot({path:path.join(root,`shots/selected-${round}-board.png`),fullPage:true});
 check('四屏展示板可见',await selected.locator('.app:visible').count()===4);
 await compareCtx.close();await browser.close();
 check('页面脚本错误为0',errors.length===0);
 const result={checks,layout,unchanged,errors};
 fs.writeFileSync(path.join(root,`selected-${round}-verification.json`),JSON.stringify(result,null,2));
 console.log(JSON.stringify({passed:checks.length,unchanged,layout,errors}));
})().catch(e=>{console.error(e);process.exit(1)});

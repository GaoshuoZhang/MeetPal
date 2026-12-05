const {chromium}=require(process.env.MEETPAL_NODE_MODULES+'/playwright');
const fs=require('fs'), path=require('path');
const {pathToFileURL}=require('url');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const report=[];
 for(let i=1;i<=3;i++){
  const file=path.join(__dirname,`dir-${i}.html`), html=fs.readFileSync(file,'utf8');
  const ctx=await browser.newContext({viewport:{width:393,height:852},offline:true});
  const page=await ctx.newPage(), errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(file).href+'?mode=mobile');
  const images=await page.locator('img').evaluateAll(xs=>xs.every(e=>e.complete&&e.naturalWidth>0));
  const selector=i===2?'[data-open="chess"]':'[data-action="open"][data-id="chess"]';
  await page.locator(selector+':visible').first().click();
  const detail=await page.getByRole('heading',{name:'榕树下象棋小队',exact:true}).isVisible();
  report.push({file:`dir-${i}.html`,lines:html.split('\n').length,externalResources:[...html.matchAll(/(?:src|href)=["'](https?:\/\/[^"']+)/g)].map(m=>m[1]),offlineImagesLoaded:images,offlineDetailClickable:detail,pageErrors:errors});
  await ctx.close();
 }
 await browser.close();
 fs.writeFileSync(path.join(__dirname,'offline-verification.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report));
})();

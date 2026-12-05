const {chromium}=require(process.env.MEETPAL_NODE_MODULES+'/playwright');
const path=require('path');
const {pathToFileURL}=require('url');
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1440,height:1240},deviceScaleFactor:1});
  await page.goto(pathToFileURL(path.join(__dirname,'index.html')).href);
  await page.screenshot({path:path.join(__dirname,'shots/three-directions.png'),fullPage:true});
  const invalid=await page.locator('img').evaluateAll(xs=>xs.filter(e=>!e.complete||!e.naturalWidth).map(e=>e.src));
  await page.goto(pathToFileURL(path.join(__dirname,'polish-comparison.html')).href);
  const polishInvalid=await page.locator('img').evaluateAll(xs=>xs.filter(e=>!e.complete||!e.naturalWidth).map(e=>e.src));
  await browser.close();
  console.log(JSON.stringify({invalid,polishInvalid}));
})();

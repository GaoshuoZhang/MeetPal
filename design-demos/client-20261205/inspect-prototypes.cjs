const { chromium } = require(process.env.MEETPAL_NODE_MODULES + '/playwright');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const root = __dirname;
const round = process.argv[2] || 'final';
const letters = (process.argv[3] || 'abc').split('');
const output = [];
(async () => {
  fs.mkdirSync(path.join(root, 'shots'), { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  for (const letter of letters) {
    const dir = 'abc'.indexOf(letter) + 1;
    const file = path.join(root, `dir-${dir}.html`);
    if (!fs.existsSync(file)) { output.push({ direction: letter, missing: true }); continue; }
    const context = await browser.newContext({ viewport: { width: 393, height: 852 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const url = pathToFileURL(file).href;
    await page.goto(url + '?mode=mobile');
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(root, `shots/${letter}-${round}-mobile.png`) });
    const report = { direction: letter, errors, cases: [], images: [], links: [], buttons: [] };
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const {root:dom} = await cdp.send('DOM.getDocument');
    const {nodeId} = await cdp.send('DOM.querySelector',{nodeId:dom.nodeId,selector:'.place, .location, p'});
    if(nodeId) report.renderedFonts = await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
    report.images = await page.locator('img').evaluateAll(xs => xs.map(e => ({ loaded:e.complete && e.naturalWidth>0, alt:e.alt, source:e.src.slice(0,40) })));
    report.buttons = await page.getByRole('button').allTextContents();
    report.links = await page.getByRole('link').allTextContents();
    for (const [width,height,zoom,rtl] of [[320,740,false,false],[375,812,false,false],[393,852,false,false],[440,900,false,false],[852,393,false,false],[320,740,true,false],[393,852,false,true]]) {
      await page.setViewportSize({ width, height });
      await page.goto(url + '?mode=mobile');
      await page.waitForTimeout(50);
      if (zoom) await page.evaluate(() => {
        const items = [...document.querySelectorAll('body *')].map(e=>[e, parseFloat(getComputedStyle(e).fontSize)]);
        for (const [el,size] of items) el.style.fontSize = `${size*2}px`;
      });
      if (rtl) await page.evaluate(()=>document.documentElement.dir='rtl');
      const metrics = await page.evaluate(() => ({
        width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
        overflowing: [...document.querySelectorAll('body *')].filter(e=>{
          const r=e.getBoundingClientRect(), s=getComputedStyle(e);
          return r.width>0 && s.display!=='none' && (r.right>innerWidth+2 || r.left< -2);
        }).slice(0,8).map(e=>({ tag:e.tagName, class:e.className, text:e.textContent.slice(0,55) }))
      }));
      report.cases.push({width,height,zoom,rtl,...metrics});
      if(width===320) await page.screenshot({path:path.join(root,`shots/${letter}-${round}-320${zoom?'-200':''}.png`)});
    }
    await page.setViewportSize({width:1600,height:1080});
    await page.goto(url);
    await page.waitForTimeout(100);
    await page.screenshot({path:path.join(root,`shots/${letter}-${round}-board.png`),fullPage:true});
    output.push(report);
    await context.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(root,`${round}-inspection.json`),JSON.stringify(output,null,2));
  console.log(JSON.stringify(output,null,2));
})();

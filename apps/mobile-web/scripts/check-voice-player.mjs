import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
 const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
 const page=await context.newPage(),base='http://127.0.0.1:4311';
 const snapshot=await(await context.request.post(base+'/api/v1/snapshot',{data:{city:'海口市'},headers:{'X-Meetpal-Request':'1'}})).json();
 const activity=snapshot.activities[0];
 activity.recognitionAudio='/test-voice.wav';activity.costAudio='/test-voice.wav';
 snapshot.identity=activity.hostId;
 await context.route('**/api/v1/**',r=>r.request().url().endsWith('/snapshot')?r.fulfill({json:snapshot}):r.request().method()==='GET'?r.fallback():r.fulfill({json:{}}));
 // Six seconds of silent PCM for deterministic playback, without uploading a recording.
 const wav=Buffer.alloc(44+8000*6*2);wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
 await context.route('**/test-voice.wav',r=>{const range=r.request().headers().range;const start=range?Number(range.match(/bytes=(\d+)/)?.[1]||0):0;return r.fulfill({status:range?206:200,contentType:'audio/wav',headers:{'accept-ranges':'bytes',...(range?{'content-range':'bytes '+start+'-'+(wav.length-1)+'/'+wav.length}:{})},body:wav.subarray(start)});});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`${base}/activities/${activity.id}`);
 const player=page.locator('.activity-voice-player').first(),audio=player.locator('audio');
 await page.waitForFunction(()=>document.querySelector('.activity-voice-player audio')?.duration===6);
 await player.getByRole('button').click();
 await page.waitForFunction(()=>!document.querySelector('.activity-voice-player audio').paused);
 await player.getByRole('button',{name:/暂停/}).click();assert(await audio.evaluate(e=>e.paused));
 await player.getByRole('slider').fill('3');await page.waitForTimeout(100);assert(Math.abs(await audio.evaluate(e=>e.currentTime)-3)<.2);
 await player.getByRole('slider').focus();await page.keyboard.press('ArrowRight');assert(await audio.evaluate(e=>e.currentTime)>3);
 await player.getByRole('button').click();
 await page.locator('.activity-voice-player').last().getByRole('button').click();await page.waitForFunction(()=>document.querySelector('.activity-voice-player audio').paused);assert(await audio.evaluate(e=>e.paused),'only one recording plays at a time');
 await page.locator('audio').evaluateAll(els=>els.forEach(e=>e.pause()));
 await audio.evaluate(e=>{e.currentTime=5.9;void e.play()});
 await page.waitForFunction(()=>document.querySelector('.activity-voice-player audio').ended);
 assert(await player.getByRole('button',{name:/播放/}).isVisible());
 await fs.mkdir('artifacts/voice-player',{recursive:true});
 for(const width of [320,393])for(const large of [false,true]){
  await page.setViewportSize({width,height:852});
  await page.evaluate(large=>document.documentElement.classList.toggle('large-text',large),large);
  for(const [i,el] of (await page.locator('.activity-voice-player').all()).entries()){
   await el.scrollIntoViewIfNeeded();
   assert(await el.evaluate(e=>e.scrollWidth<=e.clientWidth+1),'player has no horizontal overflow');
   assert(await el.getByRole('slider').evaluate(e=>e.getBoundingClientRect().width>=90));
   await page.screenshot({path:`artifacts/voice-player/${width}-${large?'large':'normal'}-${i}.png`});
  }
 }
 await audio.evaluate(e=>e.dispatchEvent(new Event('error')));
 assert(await player.getByRole('alert').isVisible());
 await player.getByRole('button',{name:/重试/}).click();
 await page.waitForFunction(()=>!document.querySelector('.activity-voice-player audio').paused);
 assert.equal(await player.getByRole('alert').count(),0);
 // A user pause during buffering must not be reported as a failed recording.
 let release;
 const pending = new Promise(resolve => { release = resolve; });
 await context.route('**/slow-voice.wav',async r=>{await pending;await r.fulfill({contentType:'audio/wav',body:wav});});
 activity.recognitionAudio='/slow-voice.wav';
 await page.goto(`${base}/activities/${activity.id}`,{waitUntil:'domcontentloaded'});
 const buffering=page.locator('.activity-voice-player').first();
 await buffering.getByRole('button',{name:/播放/}).click();
 await buffering.getByRole('button',{name:/暂停/}).click();
 await page.waitForTimeout(100);
 assert.equal(await buffering.getByRole('alert').count(),0,'intentional pause is not a playback error');
 release();
 await page.waitForFunction(()=>document.querySelector('.activity-voice-player audio').readyState>=2);
 await buffering.getByRole('button',{name:/播放/}).click();
 await page.waitForFunction(()=>!document.querySelector('.activity-voice-player audio').paused);
 assert.deepEqual(errors,[]);
 console.log('PASS playback, pause, seek, keyboard, end, retry, exclusive playback and 8 responsive screenshots; no business writes');
} finally { await browser.close(); }




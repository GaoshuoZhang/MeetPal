import {spawnSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
const checks=['check-meeting-time','check-transitions','check-basic-motion','check-invitation-motion','check-invitation-badges','check-detail-actions-motion','check-motion','check-tab-motion','check-live-refresh','check-motion-audit'];
const results=[];
for(const name of checks){
 const start=Date.now(),r=spawnSync(process.execPath,[`scripts/${name}.mjs`],{encoding:'utf8',env:process.env,timeout:120000});
 const item={name,passed:r.status===0,milliseconds:Date.now()-start,output:(r.stdout||'')+(r.stderr||'')};results.push(item);console.log(item.output);if(!item.passed){console.error('FAILED '+name);process.exitCode=1;break;}
}
await mkdir('artifacts',{recursive:true});await writeFile(`artifacts/motion-audit-${process.env.MOTION_ROUND||'manual'}.json`,JSON.stringify({at:new Date().toISOString(),base:process.env.MEETPAL_TEST_URL||'http://127.0.0.1:4311',results},null,2));
if(results.length===checks.length&&results.every(r=>r.passed))console.log(`PASS full motion audit ${process.env.MOTION_ROUND||''}: ${checks.length} suites`);

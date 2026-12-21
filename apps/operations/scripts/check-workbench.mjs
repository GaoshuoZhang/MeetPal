import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
const require=createRequire(new URL('../../api/package.json',import.meta.url));
const env=require('dotenv').parse(await readFile(new URL('../../../.env',import.meta.url)));
const base=process.env.OPS_URL||'http://127.0.0.1:4312';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);await page.getByLabel('用户名',{exact:true}).fill(env.ADMIN_USERNAME);await page.getByLabel('密码',{exact:true}).fill(env.ADMIN_PASSWORD);await page.getByRole('button',{name:'登录工作台',exact:true}).click();await page.getByRole('heading',{name:'工作台',exact:true}).waitFor();
 const response=await context.request.get(base+'/api/v1/ops/state');assert(response.ok());const state=await response.json();assert(state.activities.length>=272);assert(state.teams.length>=32);
 let snapshot=structuredClone(state),actions=[];
 const activity=snapshot.activities.find(a=>a.destination)||snapshot.activities[0];
 activity.title='核验完整活动资料';activity.recognitionAudio='/api/v1/voices/fixture-origin';activity.destinationRecognitionAudio='/api/v1/voices/fixture-destination';activity.costAudio='/api/v1/voices/fixture-cost';activity.contactByPhone=true;activity.accessibility=['听障友好'];activity.destination='目的地测试';activity.allowDestination=true;
 snapshot.feedback=[{id:'fixture-feedback',userId:activity.hostId,activityId:activity.id,data:{reason:'请补充集合点的说明'},status:'pending',createdAt:new Date().toISOString()}];
 await context.route('**/api/v1/ops/state',r=>r.fulfill({json:snapshot}));
 await context.route('**/api/v1/ops/actions',async r=>{const action=r.request().postDataJSON();actions.push(action);if(action.action==='visibility')snapshot.activities.find(a=>a.id===action.id).hidden=action.hidden;if(action.action==='resolveFeedback'){snapshot.feedback[0].status='resolved';snapshot.feedback[0].response=action.response;}await r.fulfill({json:{ok:true}});});
 await page.getByRole('button',{name:'刷新数据',exact:true}).click();await page.getByRole('menuitem',{name:'活动管理',exact:true}).click();
 assert.equal(await page.locator('.ant-table-tbody > tr[data-row-key]').count(),10);
 await page.getByRole('combobox',{name:'筛选城市'}).click();await page.locator('.ant-select-item-option[title="三亚市"]').click();assert(await page.getByText('共 34 条',{exact:true}).isVisible());
 await page.getByRole('combobox',{name:'筛选状态'}).click();await page.locator('.ant-select-item-option[title="已取消"]').click();assert(await page.getByText('共 1 条',{exact:true}).isVisible());
 await page.getByRole('menuitem',{name:'小队管理',exact:true}).click();await page.getByRole('menuitem',{name:'活动管理',exact:true}).click();
 await page.getByRole('textbox',{name:'搜索当前列表'}).fill(activity.id);await page.getByRole('button',{name:'核验完整活动资料',exact:true}).click();
 const dialog=page.getByRole('dialog');for(const text of ['集合点碰头说明','目的地碰头说明','费用说明','无障碍友好','向报名者公开电话','报名与到场记录'])await dialog.getByText(text,{exact:true}).waitFor();
 assert.equal(await dialog.locator('audio').count(),3);assert.equal(await dialog.locator('img').count(),1);await page.screenshot({path:'../../artifacts/operations-resource-detail.png'});await dialog.getByRole('button',{name:'关闭',exact:true}).last().click();
 await page.getByRole('button',{name:'暂停展示',exact:true}).click();await page.getByRole('dialog').getByLabel('处理原因').fill('自动化核验，使用拦截请求，不写入数据库');await page.getByRole('dialog').getByRole('button',{name:'确认并保存'}).click();await page.getByRole('button',{name:'恢复展示',exact:true}).waitFor();assert.equal(actions.length,1);assert.equal(actions[0].action,'visibility');
 await page.getByRole('menuitem',{name:/居民反馈/}).click();await page.getByRole('button',{name:'核对并回复',exact:true}).click();await page.getByRole('dialog').getByLabel('回复内容').fill('已核对，集合点信息已补充。');await page.getByRole('dialog').getByRole('button',{name:'确认并保存'}).click();await page.getByText('回复：已核对，集合点信息已补充。',{exact:true}).waitFor();assert.equal(actions.length,2);
 await page.getByRole('menuitem',{name:'居民账号',exact:true}).click();await page.getByRole('button',{name:'查看详情',exact:true}).first().click();await page.getByRole('dialog').waitFor();assert(await page.getByRole('dialog').isVisible());await page.keyboard.press('Escape');
 const line={enabled:true,baseUrl:'https://example.test/v1',model:'test-model',voice:'',keyConfigured:true,version:'fixture-version'};
 let aiSettings={chat:line,transcription:{...line,enabled:false},speech:{...line,enabled:false}}, patchCount=0, savedAi;
 await context.route('**/api/v1/ops/ai/settings',async r=>{
  if(r.request().method()==='PATCH'){
   patchCount++;
   if(patchCount===1){aiSettings={...aiSettings,chat:{...line,model:'server-model',version:'new-version'}};return r.fulfill({status:409,json:{message:'配置已更新'}});}
   savedAi=r.request().postDataJSON();return r.fulfill({json:aiSettings});
  }
  return r.fulfill({json:aiSettings});
 });
 await context.route('**/api/v1/ops/ai/test',r=>r.fulfill({json:{ok:true}}));
 await page.getByRole('menuitem',{name:'系统配置',exact:true}).click();await page.getByLabel('应用名称').waitFor();
 await page.getByRole('link',{name:'AI 线路配置'}).click();
 const chat=page.locator('.ai-line-grid > .ant-card').first();
 await chat.getByText('已启用，未测试',{exact:true}).waitFor();
 await chat.getByRole('button',{name:'测试已保存线路'}).click();
 await chat.getByText('测试通过',{exact:true}).waitFor();
 await chat.getByLabel('模型名称').fill('new-model');
 await chat.getByText('有未保存更改',{exact:true}).waitFor();
 assert.equal(await chat.getByText('测试通过',{exact:true}).count(),0);
 assert(await chat.getByRole('button',{name:'测试已保存线路'}).isDisabled());
 await page.getByRole('button',{name:'保存 AI 线路配置'}).click();
 await page.getByRole('button',{name:'查看最新配置'}).click();
 const conflict=page.getByRole('region',{name:'核对线路配置冲突'});
 await conflict.getByText(/server-model/).waitFor();
 assert(await conflict.getByRole('button',{name:'确认核对并返回编辑'}).isDisabled());
 await conflict.getByLabel('保留我的修改').check();
 await conflict.getByRole('button',{name:'确认核对并返回编辑'}).click();
 assert.equal(await chat.getByLabel('模型名称').inputValue(),'new-model');
 await page.getByRole('button',{name:'保存 AI 线路配置'}).click();
 await page.getByText('AI 线路配置已保存，可测试已启用的线路。').waitFor();
 assert.equal(savedAi.versions.chat,'new-version');
 assert.equal(savedAi.chat.model,'new-model');
 await page.getByRole('button',{name:'退出登录',exact:true}).click();await page.getByRole('heading',{name:'管理员登录',exact:true}).waitFor();assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS real admin authentication/state, city/status filters, 10-row pagination, complete details/media, mocked moderation flow, resident drawer, lazy settings and logout. No business data/settings modified.');
}finally{await browser.close();}

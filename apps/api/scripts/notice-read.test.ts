import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseService} from '../src/database.service';
import {ApplicationService} from '../src/application.service';
import {json} from '../src/repository';
test('notice read state persists and cannot mark another account notices',async()=>{
 const db=new DatabaseService(),c=db.client,users=[randomUUID(),randomUUID()],ids=[randomUUID(),randomUUID()];
 try {
  await c.user.createMany({data:users.map(id=>({id,name:'通知验证用户',username:id}))});
  for(let i=0;i<2;i++)await c.notice.create({data:{id:ids[i],userId:users[i],data:json({id:ids[i],userId:users[i],title:'测试通知',body:'测试内容',href:'/me',at:new Date().toISOString()})}});
  const service=new ApplicationService(db);
  await service.command(users[0],{action:'readNotices',args:[ids]});
  const first=(await c.notice.findUniqueOrThrow({where:{id:ids[0]}})).data as {readAt?:string};
  assert(first.readAt);
  assert.equal(((await c.notice.findUniqueOrThrow({where:{id:ids[1]}})).data as {readAt?:string}).readAt,undefined);
  await service.command(users[0],{action:'readNotices',args:[ids]});
  assert.equal(((await c.notice.findUniqueOrThrow({where:{id:ids[0]}})).data as {readAt?:string}).readAt,first.readAt);
  const snapshot=await service.snapshot(users[0],{city:'海口市'},'127.0.0.1');
  assert.equal(snapshot.notices.find(n=>n.id===ids[0])?.readAt,first.readAt);
 }finally{
  await c.notice.deleteMany({where:{id:{in:ids}}});
  await c.user.deleteMany({where:{id:{in:users}}});
  await db.onModuleDestroy();
 }
});

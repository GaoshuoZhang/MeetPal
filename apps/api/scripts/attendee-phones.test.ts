import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseService} from '../src/database.service';
import {ApplicationService} from '../src/application.service';
import {json} from '../src/repository';
test('host snapshot includes only masked registered phones; other viewers get none',async()=>{
 const db=new DatabaseService(), c=db.client, host=randomUUID(), attendee=randomUUID(), activityId=randomUUID();
 try {
  await c.user.createMany({data:[{id:host,name:'名单验证发起者',username:host},{id:attendee,name:'名单验证报名者',username:attendee,phone:'13000000991'}]});
  const existing=await c.activity.findFirstOrThrow();
  await c.activity.create({data:{id:activityId,hostId:host,data:json({...existing.data as object,status:'open',date:'2099-12-06'})}});
  await c.registration.create({data:{activityId,userId:attendee,meeting:'origin',attendance:'pending'}});
  const service=new ApplicationService(db);
  const result=await service.snapshot(host,{city:'海口市'},'127.0.0.1');
  assert.equal(result.attendeePhones?.[attendee],'130****0991');
  assert(!JSON.stringify(result).includes('13000000991'));
  for(const viewer of ['',attendee]){
   const other=await service.snapshot(viewer,{city:'海口市'},'127.0.0.1');
   assert.deepEqual(other.attendeePhones,{});
  }
 } finally {
  await c.activity.deleteMany({where:{id:activityId}});
  await c.user.deleteMany({where:{id:{in:[host,attendee]}}});
  await db.onModuleDestroy();
 }
});

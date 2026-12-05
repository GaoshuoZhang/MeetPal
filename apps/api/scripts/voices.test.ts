import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {DatabaseService} from '../src/database.service';
import {VoicesController} from '../src/voices.controller';
import {ApplicationService} from '../src/application.service';
import type {Request} from 'express';
test('recorded voice saves, publishes with accessibility and rejects invalid duration',async()=>{
 const db=new DatabaseService(),c=db.client,user=randomUUID(),token=randomBytes(32).toString('hex'),draftId=randomUUID();let activityId='';
 try{
  await c.user.create({data:{id:user,name:'录音验证用户',username:user}});
  await c.session.create({data:{token:createHash('sha256').update(token).digest('hex'),userId:user,expiresAt:new Date(Date.now()+60000)}});
  const controller=new VoicesController(db),req={headers:{cookie:`meetpal_session=${token}`}} as Request;
  const audio=JSON.parse(await readFile('../mobile-web/artifacts/voice/recording.json','utf8'));
  await assert.rejects(controller.upload(req,{...audio,seconds:61}));
  const result=await controller.upload(req,audio);
  const stored=await c.voiceClip.findUniqueOrThrow({where:{id:result.voice.split('/').at(-1)}});assert.equal(stored.data.length,Buffer.from(audio.audio,'base64').length);
  const service=new ApplicationService(db),snapshot=await service.snapshot(user,{city:'海口市'},'127.0.0.1');const a=snapshot.activities.find(a=>a.placeLocation)!;
  const draft={id:draftId,step:6,kind:'activity',title:'录音测试',description:'测试录音持久化',place:a.place,placeLocation:a.placeLocation,time:'09:00',date:'2099-12-07',cycle:{kind:'weekly',calendar:'solar',days:[2]},recognition:'语音说明',recognitionAudio:result.voice,capacity:'6',duration:'1.5',effort:'轻度',cost:'语音说明',costAudio:result.voice,accessibility:['轮椅友好'],trip:true,destination:a.place,destinationLocation:a.placeLocation,arrival:'10:00',destinationRecognition:'语音说明',destinationRecognitionAudio:result.voice,allowDestination:true};
  const published=await service.command(user,{action:'publish',args:[draft]});activityId=String(published.result);
  const saved=(await service.snapshot(user,{city:'海口市'},'127.0.0.1')).activities.find(x=>x.id===activityId)!;
  assert.equal(saved.recognitionAudio,result.voice);assert.equal(saved.destinationRecognitionAudio,result.voice);assert.equal(saved.costAudio,result.voice);assert.equal(saved.durationHours,1.5);assert.deepEqual(saved.accessibility,['轮椅友好']);
 }finally{
  if(activityId)await c.activity.deleteMany({where:{id:activityId}});
  await c.publication.deleteMany({where:{key:`${user}:${draftId}`}});
  await c.voiceClip.deleteMany({where:{ownerId:user}});
  await c.user.deleteMany({where:{id:user}});await db.onModuleDestroy();
 }
});

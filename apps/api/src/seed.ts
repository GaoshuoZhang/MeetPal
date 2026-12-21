import 'reflect-metadata';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import sharp from 'sharp';
import {DatabaseService} from './database.service';
import {databaseUrl} from './local-config';
import {hashPassword} from './auth';
import {createSeed,seedUsers,seedId,imageFor,imageFiles} from './seed-data';
import {json} from './repository';
import {userId} from './resource-identities';
import {createActivity,createTeam} from './resource-validation';
import venues from './seed-venues.json';

async function seed(){
 const replace=process.argv.includes('--replace'),check=process.argv.includes('--check');
 if(replace&&(process.env.MEETPAL_DEMO==='1'||!['127.0.0.1','localhost','::1'].includes(databaseUrl().hostname)))throw new Error('--replace is not allowed in demo mode and is restricted to a local database.');
 const source=createSeed(),cities=Object.keys(venues.cities),images=new Map<string,Buffer>();
 assert.equal(cities.length,8);assert.equal(new Set(seedUsers.map(u=>u.phone)).size,160);
 for(const file of imageFiles){const bytes=await readFile(resolve('seed-assets',file)),meta=await sharp(bytes).metadata();assert.equal(meta.format,'jpeg');assert(bytes.length<2*1024*1024);images.set(file,bytes);}
 for(const city of cities){const list=source.activities.filter(a=>a.placeLocation?.city===city);assert.equal(list.length,34);assert.equal(list.filter(a=>a.status==='open').length,30);}
 const people=new Set(seedUsers.map(u=>u.id));
 for(const a of source.activities){
  const {title,description,cover,date,time,place,placeLocation,recognition,contactByPhone,capacity,durationHours,effort,cost,accessibility}=a;
  createActivity.parse({title,description,cover,date,time,place,placeLocation,recognition,contactByPhone,capacity,durationHours,effort,cost,accessibility,...(a.destination?{trip:{destination:a.destination,destinationLocation:a.destinationLocation,arrival:a.arrival,recognition:a.destinationRecognition,allowDestination:a.allowDestination}}:{})});
  assert(people.has(a.hostId));assert(!a.registrations[a.hostId]);assert(!capacity||Object.keys(a.registrations).length<=capacity);
  for(const id of Object.keys(a.registrations))assert(people.has(id));
  assert.equal(a.placeLocation?.coordinateSystem,'gcj02');assert(a.placeLocation?.adcode.startsWith('46'));
  if(a.arrival)assert(a.arrival>a.time);
 }
 for(const t of source.teams){const {title,description,cover,place,placeLocation,time,cycle}=t;createTeam.parse({title,description,cover,place,placeLocation,time,cycle});assert(t.creatorId&&t.members[t.creatorId]);for(const id of Object.keys(t.members))assert(people.has(id));}
 const report={users:seedUsers.length,activities:source.activities.length,teams:source.teams.length,covers:images.size,cities:cities.map(city=>({city,upcoming:30,history:4,teams:4}))};
 if(check){console.log(JSON.stringify({validated:true,...report},null,2));return;}
 const database=new DatabaseService(),client=database.client;
 try{
  const existingAdmins=await client.user.count({where:{role:'admin'}});
  const username=process.env.ADMIN_USERNAME,password=process.env.ADMIN_PASSWORD;
  if(!existingAdmins&&(!username||!password||password.length<8))throw new Error('Configure ADMIN_USERNAME and ADMIN_PASSWORD before seeding.');
  const adminHash=!existingAdmins?await hashPassword(password!):undefined;
  await client.mutationLock.upsert({where:{id:1},create:{id:1},update:{}});
  await client.$transaction(async tx=>{
   if(process.env.MEETPAL_DEMO==='1')await tx.$executeRaw`UPDATE MutationLock SET id=id WHERE id=1`;
   else await tx.$queryRaw`SELECT id FROM MutationLock WHERE id=1 FOR UPDATE`;
   if(replace){
    const snapshot={version:1,at:new Date().toISOString(),user:await tx.user.findMany(),session:await tx.session.findMany(),activity:await tx.activity.findMany(),registration:await tx.registration.findMany(),team:await tx.team.findMany(),membership:await tx.membership.findMany(),proposal:await tx.proposal.findMany(),notice:await tx.notice.findMany(),feedback:await tx.feedback.findMany(),publication:await tx.publication.findMany(),invitationDraft:await tx.invitationDraft.findMany(),smsChallenge:await tx.smsChallenge.findMany(),coverImage:(await tx.coverImage.findMany()).map(x=>({...x,data:Buffer.from(x.data).toString('base64')})),voiceClip:(await tx.voiceClip.findMany()).map(x=>({...x,data:Buffer.from(x.data).toString('base64')}))};
    const folder=resolve('../../backups');await mkdir(folder,{recursive:true});const backup=resolve(folder,'before-hainan-seed-'+Date.now()+'.json');await writeFile(backup,JSON.stringify(snapshot));console.log('Backup: '+backup);
    await tx.proposal.deleteMany();await tx.membership.deleteMany();await tx.registration.deleteMany();await tx.activity.deleteMany();await tx.team.deleteMany();await tx.notice.deleteMany();await tx.feedback.deleteMany();await tx.publication.deleteMany();await tx.invitationDraft.deleteMany();await tx.smsChallenge.deleteMany();await tx.coverImage.deleteMany();await tx.voiceClip.deleteMany();await tx.user.deleteMany({where:{role:{not:'admin'}}});
   }
   if(!existingAdmins)await tx.user.create({data:{id:userId('admin'),username:username!,name:'系统管理员',role:'admin',passwordHash:adminHash}});
   for(const u of seedUsers)await tx.user.upsert({where:{id:u.id},create:u,update:{}});
   for(const [ci,city] of cities.entries()){
    for(const [i,a] of source.activities.filter(a=>a.placeLocation?.city===city).entries()){
     if(await tx.activity.findUnique({where:{id:a.id}}))continue;
     await tx.coverImage.create({data:{id:seedId('cover:'+a.id),ownerId:a.hostId,data:new Uint8Array(images.get(imageFor('activity',ci,i))!)}});
     const {registrations,...data}=a;await tx.activity.create({data:{id:a.id,hostId:a.hostId,data:json(data)}});
     for(const [uid,r] of Object.entries(registrations))await tx.registration.create({data:{activityId:a.id,userId:uid,...r}});
    }
    for(const [i,t] of source.teams.filter(t=>t.placeLocation?.city===city).entries()){
     if(await tx.team.findUnique({where:{id:t.id}}))continue;
     await tx.coverImage.create({data:{id:seedId('cover:'+t.id),ownerId:t.creatorId!,data:new Uint8Array(images.get(imageFor('team',ci,i))!)}});
     const {members,...data}=t;await tx.team.create({data:{id:t.id,creatorId:t.creatorId!,data:json(data)}});
     for(const [uid,at] of Object.entries(members))await tx.membership.create({data:{teamId:t.id,userId:uid,joinedAt:new Date(at)}});
    }
   }
   for(const n of source.notices)await tx.notice.upsert({where:{id:n.id},create:{id:n.id,userId:n.userId,data:json(n)},update:{}});
  },{timeout:120000,maxWait:10000,isolationLevel:process.env.MEETPAL_DEMO==='1'?'Serializable':'ReadCommitted'});
  console.log(JSON.stringify({replaced:replace,...report},null,2));
 }finally{await database.onModuleDestroy();}
}
void seed().catch(e=>{console.error(e instanceof Error?e.message:'Seed failed');process.exitCode=1;});

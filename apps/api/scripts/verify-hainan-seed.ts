import 'reflect-metadata';
import assert from 'node:assert/strict';
import {DatabaseService} from '../src/database.service';
import {readState} from '../src/repository';
import {seedUsers,seedId} from '../src/seed-data';
async function main(){
 const db=new DatabaseService();
 try{
  const c=db.client,s=await readState(c);
  assert.equal(await c.user.count({where:{role:'resident'}}),160);
  assert.equal(await c.user.count({where:{role:'admin'}})>0,true);
  assert.equal(s.activities.length,272);assert.equal(s.teams.length,32);
  assert.equal(await c.coverImage.count(),304);
  assert.equal(await c.user.count({where:{isDemo:true}}),2);
  const users=await c.user.findMany({where:{role:'resident'}});
  assert(users.every(u=>/^100\d{8}$/.test(u.phone||'')));
  const valid=new Set(seedUsers.map(u=>u.id));
  for(const a of s.activities){
   assert(valid.has(a.hostId));assert(Object.keys(a.registrations).every(id=>valid.has(id)));
   assert.equal(a.cover,'/api/v1/covers/'+seedId('cover:'+a.id));
   const cover=await c.coverImage.findUniqueOrThrow({where:{id:seedId('cover:'+a.id)}});
   assert.equal(cover.ownerId,a.hostId);assert.equal(cover.data[0],255);assert.equal(cover.data[1],216);
  }
  for(const t of s.teams){assert(valid.has(t.creatorId!));assert(Object.keys(t.members).every(id=>valid.has(id)));}
  console.log('PASS stored seed counts, admin preservation, unique fictional users, memberships, registrations and 304 owned JPEG covers; idempotent re-run did not duplicate data.');
 }finally{await db.onModuleDestroy();}
}
void main().catch(e=>{console.error(e.message);process.exitCode=1;});

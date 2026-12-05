import { Body, Controller, Get, Post, Param, Req, Res, Inject, BadRequestException, NotFoundException } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { DatabaseService } from "./database.service";
import { actor, rateLimit } from "./auth";
@Controller("voices")
export class VoicesController {
 constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}
 @Post() async upload(@Req() req:Request,@Body() raw:unknown){
  const user=(await actor(this.db.client,req))!;rateLimit(`voice-upload:${user.id}`,30);
  const p=z.object({audio:z.string().min(4).max(2800000).regex(/^[A-Za-z0-9+/]+={0,2}$/),mime:z.enum(['audio/webm','audio/mp4','audio/ogg']),seconds:z.number().positive().max(60)}).strict().parse(raw);
  const bytes=Buffer.from(p.audio,'base64');
  const valid=p.mime==='audio/webm'?bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])):p.mime==='audio/ogg'?bytes.subarray(0,4).toString()==='OggS':bytes.subarray(4,8).toString()==='ftyp';
  if(!valid||bytes.length>2*1024*1024)throw new BadRequestException('无法读取录音，请重新录制');
  const id=randomUUID();await this.db.client.voiceClip.create({data:{id,ownerId:user.id,mime:p.mime,data:new Uint8Array(bytes)}});
  return {voice:`/api/v1/voices/${id}`};
 }
 @Get(':id') async play(@Param('id') raw:string,@Req() req:Request,@Res() res:Response){
  const clip=await this.db.client.voiceClip.findUnique({where:{id:z.uuid().parse(raw)}});if(!clip)throw new NotFoundException('录音不存在');
  const data=Buffer.from(clip.data);res.setHeader('Content-Type',clip.mime);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Accept-Ranges','bytes');res.setHeader('Cache-Control','public, max-age=86400');
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
  if(range){const start=Number(range[1]),end=Math.min(range[2]?Number(range[2]):data.length-1,data.length-1);if(start>end){res.status(416).setHeader('Content-Range',`bytes */${data.length}`);return res.end();}res.status(206).setHeader('Content-Range',`bytes ${start}-${end}/${data.length}`);return res.send(data.subarray(start,end+1));}
  return res.send(data);
 }
}

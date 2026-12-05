import "reflect-metadata";
import assert from "node:assert/strict";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../src/database.service";

async function main() {
  const database = new DatabaseService(), db = database.client;
  const base = "http://127.0.0.1:4310/api/v1", owned: string[] = [], images: string[] = [];
  let cookie = "";
  async function call(path: string, method = "GET", body?: unknown, authenticated = true, key?: string) {
    const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json", "X-Meetpal-Request": "1", Cookie: authenticated ? cookie : "", ...(key ? {"Idempotency-Key": key} : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() as any, cookie: res.headers.getSetCookie().at(-1)?.split(";")[0] || "" };
  }
  try {
    const settings = await call("/settings/public");
    const identity = settings.body.demoAccounts[0].id;
    const auth = await call("/auth/demo-login", "POST", {id: identity});
    assert.equal(auth.status, 201); cookie = auth.cookie;
    const photo = (await sharp({create: {width: 800, height: 600, channels: 3, background: "#28754b"}}).jpeg().toBuffer()).toString("base64");
    assert.equal((await call("/covers", "POST", {image: photo}, false)).status, 401);
    assert.equal((await call("/covers", "POST", {image: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString("base64")})).status, 400);
    const upload = await call("/covers", "POST", {image: photo});
    assert.equal(upload.status, 201); const cover = upload.body.cover;
    images.push(cover.split("/").at(-1));
    const media = await fetch("http://127.0.0.1:4310" + cover);
    assert.equal(media.headers.get("content-type"), "image/jpeg");
    const metadata = await sharp(Buffer.from(await media.arrayBuffer())).metadata();
    assert.equal(metadata.width, 800); assert.equal(metadata.height, 600); assert.equal(metadata.exif, undefined);
    console.log("PASS authenticated image upload, invalid image rejection, JPEG retrieval and metadata removal");
    const venue = {id:"test-cover-poi", name:"封面回归地点", address:"测试地址", city:"海口市", adcode:"460100", latitude:20, longitude:110, coordinateSystem:"gcj02"};
    const plan = {title:"封面回归小队", description:"临时验证", cover, place:venue.name, placeLocation:venue, time:"09:00", cycle:{kind:"daily",calendar:"solar",days:[]}};
    const created = await call("/teams", "POST", plan, true, randomUUID());
    assert.equal(created.status, 201); const id = created.body.data.id; owned.push(id);
    const updated = await call(`/teams/${id}`, "PATCH", {...plan, title:"新成员直接更正", version:1});
    assert.equal(updated.status, 200);
    assert.equal(await db.proposal.count({where:{teamId:id}}), 0);
    assert.equal((await db.team.findUniqueOrThrow({where:{id}})).data && ((await db.team.findUniqueOrThrow({where:{id}})).data as any).cover, cover);
    assert.equal((await call(`/teams/${id}`, "PATCH", {...plan, cover:`/api/v1/covers/${randomUUID()}`, version:2})).status, 403);
    const noticeId = randomUUID();
    await db.notice.create({data:{id:noticeId,userId:identity,data:{id:noticeId,userId:identity,href:`/teams/${id}`,title:"测试",body:"",at:new Date().toISOString()}}});
    assert.equal((await call(`/teams/${id}/membership`, "PUT", {joined:false})).status, 200);
    assert.equal(await db.team.count({where:{id}}),0);
    assert.equal(await db.membership.count({where:{teamId:id}}),0);
    assert.equal(await db.proposal.count({where:{teamId:id}}),0);
    assert.equal(await db.notice.count({where:{id:noticeId}}),0);
    assert.equal((await call(`/teams/${id}/membership`, "PUT", {joined:true})).status,404);
    console.log("PASS new one-person team edits without voting; last-member exit hard-deletes team and linked notice");
    const activity = await call("/activities", "POST", {title:"封面回归活动",description:"临时验证",cover,place:venue.name,placeLocation:venue,date:"2099-01-01",time:"09:00",recognition:"入口见",capacity:5,effort:"全程坐着",cost:"免费"},true,randomUUID());
    assert.equal(activity.status,201); const activityId = activity.body.data.id; owned.push(activityId);
    assert.equal(((await db.activity.findUniqueOrThrow({where:{id:activityId}})).data as any).cover,cover);
    assert.equal((await call(`/activities/${activityId}/cover`,"PUT",{cover:""})).status,200);
    assert.equal(((await db.activity.findUniqueOrThrow({where:{id:activityId}})).data as any).cover,"");
    console.log("PASS activity publish retains cover and host can restore illustration");
  } finally {
    if (cookie) await call("/auth/logout","POST");
    const notices = await db.notice.findMany();
    const noticeIds = notices.filter(n => owned.some(id => String((n.data as any).href || "").includes(id))).map(n=>n.id);
    await db.notice.deleteMany({where:{id:{in:noticeIds}}});
    await db.team.deleteMany({where:{id:{in:owned}}});
    await db.activity.deleteMany({where:{id:{in:owned}}});
    await db.publication.deleteMany({where:{entityId:{in:owned}}});
    await db.audit.deleteMany({where:{targetId:{in:owned}}});
    await db.coverImage.deleteMany({where:{id:{in:images}}});
    await database.onModuleDestroy();
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});

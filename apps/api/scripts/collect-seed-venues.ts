import 'reflect-metadata';
import {writeFile} from 'node:fs/promises';
import {DatabaseService} from '../src/database.service';
import {Amap} from '../src/amap';
const queries: Record<string,string[]> = {
 '海口市':['万绿园','白沙门公园','海口人民公园','世纪公园'],
 '三亚市':['白鹭公园','海月广场','金鸡岭桥头公园','椰梦长廊'],
 '儋州市':['东坡文化旅游区','儋州文化广场','云月湖公园','东坡书院'],
 '文昌市':['文昌公园','文南老街','石头公园'],
 '琼海市':['万泉河景区','琼海市文化体育中心','博鳌亚洲论坛永久会址','中国(海南)南海博物馆'],
 '万宁市':['人民公园','东山岭文化旅游区','兴隆热带植物园','石梅湾','日月湾'],
 '东方市':['鱼鳞洲','东方市文化广场','东方市体育馆'],
 '五指山市':['三月三广场','海南省民族博物馆','五指山革命根据地纪念园'],
};
async function main() { const db=new DatabaseService();
try {
 const amap=new Amap(db.client),result:Record<string,unknown[]>={};
 for(const [city,names] of Object.entries(queries)){
  result[city]=[];
  for(const name of names){
   const found=await amap.search(`${city}${name}`,[],1);
   const match=found.data.filter(v=>v.city===city && !/停车|售票|入口|出口|暂停|关闭/.test(v.name)).find(v=>v.name===name) || found.data.find(v=>v.city===city&&v.name.includes(name)&& !/停车|售票|入口|出口|暂停|关闭/.test(v.name));
   if(!match)throw new Error(`未找到真实地点: ${city} ${name}`);
   result[city].push(match);console.log(city,name,match.name,match.id);
  }
 }
 await writeFile('src/seed-venues.json',JSON.stringify({provider:'高德地图 POI',verifiedAt:new Date().toISOString(),cities:result},null,2)+'\n');
}finally{await db.onModuleDestroy();}

}
void main().catch(e=>{console.error(e.message);process.exitCode=1;});

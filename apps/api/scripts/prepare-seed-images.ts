import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import sharp from 'sharp';
async function main(){
 const dir=resolve('seed-assets'),manifest=JSON.parse(await readFile(resolve(dir,'sources.json'),'utf8'));
 const sources=[...manifest.images,...['coastal','park'].flatMap(group=>Array.from({length:4},(_,i)=>({file:group+'-'+String(i+1).padStart(2,'0')+'.jpg',source:resolve(dir,group+'-'+String(i+1).padStart(2,'0')+'.png')})))];
 const thumbs=[];
 for(const item of sources){
  await sharp(item.source).rotate().resize({width:1200,height:900,fit:'inside',withoutEnlargement:true}).jpeg({quality:84,mozjpeg:true}).toFile(resolve(dir,item.file));
  thumbs.push(await sharp(resolve(dir,item.file)).resize(240,180,{fit:'contain'}).toBuffer());
 }
 await sharp({create:{width:1440,height:1080,channels:3,background:'#fff'}}).composite(thumbs.map((input,i)=>({input,left:(i%6)*240,top:Math.floor(i/6)*180}))).jpeg().toFile(resolve('../../artifacts/seed-contact-sheet.jpg'));
 console.log('Prepared '+sources.length+' aspect-preserving JPEG covers.');
}
void main();

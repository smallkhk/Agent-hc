// Input stays local. Output contains only numeric landmark features and labels.
import fs from 'node:fs';
import {features,vector,evidence,geometry,tab,pages} from '../web/landmarks.js';
const list=fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(JSON.parse);
for(const item of list){
 const pixels=fs.readFileSync(process.argv[3]+'/'+item.image+'.rgba');
 const ctx={canvas:{width:1024,height:768},getImageData(x,y,w,h){
   if(w===1024)return {data:pixels};
   const data=[];
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     const start=4*(1024*(Math.floor(y)+j)+Math.floor(x)+i);
     data.push(...pixels.subarray(start,start+4));
   }
   return {data};
 }};
 for(const b of item.blocks)for(const p of b.paragraphs)for(const line of p.lines)line.words=[line];
 const input=evidence(item,1024,768);
 Object.assign(input.visual,geometry(ctx));
 const rows=features(input);
 console.log(JSON.stringify({image:item.image,session:item.session,label:item.page,kind:item.kind,split:item.split,
    selected:item.selected,tab:tab(item,ctx),old:item.old,gate:rows.map(r=>r.ok),features:vector(rows,item.text),keys:pages.map(p=>p[0])}));
}

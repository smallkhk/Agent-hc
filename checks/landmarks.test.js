import assert from 'node:assert/strict';
import {features,choose,weights,pages,tab} from '../web/landmarks.js';
import {quad} from '../web/screen.js';
const W=weights();
const predict=(text,title,expected,visual={})=>{
 const rows=features({text,titles:[title],visual});
 const x=rows.flatMap(r=>r.vector);
 return choose(rows,pages.map((p,i)=>W.reduce((s,w,j)=>s+w[i]*x[j],0)),expected);
};
assert.equal(pages.length,22);
assert.equal(predict('Settings Wi-Fi Bluetooth General','Settings','general'),'wrong');
assert.equal(predict('General','General','general'),'unknown');
assert.equal(predict('General About Software Updatc','General','general'),'seen');
assert.equal(predict('About Model Name Serial Number','About','about'),'seen');
assert.equal(predict('Basic UID Player Profile','Basic','history'),'wrong');
assert.equal(predict('History Multiplayer Victory Time Survived','History','history'),'seen');
assert.equal(predict('TestFlight Open Ratings','TestFlight','flight'),'wrong');
assert.equal(predict('TestFlight Previous Tests Build','TestFlight','flight'),'seen');
assert.equal(predict('Battery Low Power Mode Battery Health','Battery','activity'),'wrong');
assert.equal(predict('Screen On Background Activity 20 min','Activity','activity',{duration:true}),'seen');
assert.equal(predict('General VPN Device Management','General','profiles'),'unknown');
const tabs={blocks:[{paragraphs:[{lines:[{words:['Day','Week'].map((text,i)=>({text,confidence:91,bbox:{x0:20+i*100,x1:58+i*100,y0:20,y1:32}}))}]}]}]};
for(const [left,right,result] of [[240,200,'day'],[20,66,'week'],[210,210,'unknown']])
 assert.equal(tab(tabs,{getImageData:x=>({data:new Uint8Array(36).fill(x<100?left:right)})}),result);
const raw=new Uint8Array(100*100*4);
assert.equal(quad(raw,100,100),null);
for(let y=10;y<90;y++)raw.fill(240,(100*y+10)*4,(100*y+90)*4);
assert.equal(quad(raw,100,100).length,4);
console.log('Landmark contrasts, selector and screen geometry passed');

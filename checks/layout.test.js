import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const code=fs.readFileSync('web/check.js','utf8');
const layout=vm.runInNewContext(code.slice(code.indexOf('function iconLayout'),code.indexOf('let localDevice'))+';iconLayout');
function sample(cols,rows,size,gap,top,ratio=1){
  const pixels=new Uint8Array(320*360*4);
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    for(let x=0;x<size;x++)for(let y=0;y<size*ratio;y++){
      if(Math.hypot(Math.max(0,Math.abs(x-size/2)-size*.3),Math.max(0,Math.abs(y-size*ratio/2)-size*.3))>size*.21)continue;
      const n=4*((top+j*gap+y)*320+15+gap*i+x);
      pixels[n]=110+i*9;pixels[n+1]=180;pixels[n+2]=220;
    }
  }
  return layout(pixels,320,360);
}
assert(sample(4,3,36,58,20));
assert(sample(8,1,23,30,280));
assert(!sample(1,6,30,49,10));
assert(!sample(0,0,0,0,0));
assert(!sample(4,1,32,54,10));
assert(!sample(3,4,50,80,10,.25));
console.log('Six synthetic layout probes passed');
const {iosPage,readAbout}=vm.runInNewContext(code.slice(code.indexOf('function iosPage'),code.indexOf('let localDevice'))+';({iosPage,readAbout})');
assert(iosPage(1,'apple account airplane mode wi-fi bluetooth'));
assert(iosPage(1,'icloud wi-fi bluetooth'));
assert(iosPage(1,'settings battery general accessibility'));
assert(!iosPage(1,'apple account'));
assert(!iosPage(1,'settings photos camera'));
assert(iosPage(2,'about software update'));
assert(!iosPage(2,'settings general accessibility'));
assert(iosPage(3,'name ipad os version model name'));
assert(iosPage(3,'model number serial number'));
assert(!iosPage(3,'general about software update'));
const local=readAbout('Model Number A1234\nSerial Number TEST123456');
assert.equal(local.model,'A1234');
assert.equal(local.serial,'TEST123456');
console.log('Settings, General, About and local parsing probes passed');

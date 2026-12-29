import {reviewer,fragment} from '../api/lib/groq.js';
import {createClient} from 'redis';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,rmdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {once} from 'node:events';
const dir=mkdtempSync('/tmp/hc-checks-');
const path=dir+'/redis.sock';
const child=spawn('redis-server',['--port','0','--unixsocket',path,'--save','','--dir',dir]);
const redis=createClient({socket:{path}}).on('error',()=>{});
try{
  await redis.connect();
  const image=text=>execFileSync('.venv/bin/python',['-c',`import cv2,numpy as np,sys
img=np.full((240,500),255,np.uint8)
cv2.putText(img,sys.argv[1],(50,130),0,2,0,3,cv2.LINE_AA)
sys.stdout.buffer.write(img.tobytes())`,text]);
  const crop=await fragment(7,image('Open'));
  await assert.rejects(fragment(7,image('Private')));
  const env={GROQ_API_KEY:'test',GROQ_ENABLED:'true',GROQ_FREE_CONFIRMED:'true',GROQ_RPM:10,GROQ_TPM:8000,GROQ_RPD:100,GROQ_TPD:200000};
  assert.equal(reviewer(redis,{}).enabled,false);
  assert.equal(reviewer(redis,{...env,GROQ_TPM:undefined}).enabled,false);
  let calls=0;
  const cloud=reviewer(redis,env,async(url,req)=>{
    calls++;
    assert.equal(JSON.parse(req.body).messages[0].content[1].image_url.url,'data:image/png;base64,'+crop.png);
    return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:calls===1?'open':'unexpected'}}],usage:{total_tokens:200}})};
  });
  const session={};
  const send=(s,step=7)=>cloud.review(s,step,crop,new AbortController().signal);
  assert.equal(await send(session),'unavailable');
  crop.approved=true;
  assert.equal(await send(session,2),'unavailable');
  assert.equal(await send(session),'open');
  session.last=0;
  assert.equal(await send(session),'skipped');
  const bad={};
  assert.equal(await send(bad),'unavailable');
  assert.equal(bad.stopped,true);
  assert.equal(await send({}),'unavailable');
  assert.equal(calls,2);
  console.log('Crop, consent, duplicates, Redis quota and malformed answer tests passed');
}finally{
  if(redis.isOpen)redis.destroy();
  child.kill();
  await once(child,'exit');
  rmdirSync(dir);
}

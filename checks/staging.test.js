import express from 'express';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mountChecks} from '../api/routes/checks.js';
const app=express(),admin=express.Router();
app.use(express.json());
admin.use((req,res,next)=>{req.adminGuilds=new Set(['a']);req.admin={uid:'tester'};next();});
app.use('/admin',admin);
let token,blocked=false;
mountChecks(app,admin,{active:async()=>blocked,invite:async(g,p,t)=>{token=t;}});
const server=app.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once("listening",resolve));
const base='http://127.0.0.1:'+server.address().port;
let version=0;
async function send(path,body,expected=200){
  const raw=Buffer.isBuffer(body);
  const res=await fetch(base+path,{method:'POST',headers:{'content-type':raw?'application/octet-stream':'application/json','x-check':token||'','x-version':String(version)},body:raw?body:JSON.stringify(body)});
  assert.equal(res.status,expected,path);
  if(expected===200)return res.json();
}
const manage=(action,extra={},status)=>send('/admin/api/checks',{action,guildId:'a',playerId:'123456789012345678',...extra},status);
async function step(action,body={}){
  const result=await send('/api/checks/'+action,body);
  ({version,token}=result);
  return result;
}
try{
  await manage('list',{guildId:'b'},403);
  await manage('invite');
  const original=token;
  blocked=true;
  await send('/api/checks/consent',{},423);
  blocked=false;
  await step('consent');
  assert.notEqual(token,original);
  const frame=execFileSync('.venv/bin/python',['-c',`import cv2, numpy as np,sys
img=np.full((240,500),245,np.uint8)
for i,t in enumerate(['App Library','Search','Settings','App Store','CODM']):
 cv2.putText(img,t,(18,38+46*i),0,1,22,2,cv2.LINE_AA)
sys.stdout.buffer.write(img.tobytes())`]);
  const result=await step('frame',frame);
  console.log(result.run.steps[0]);
  assert.equal(result.index,1);
  await step('unavailable');
  for(let i=2;i<12;i++)await step('skip');
  await step('submit',{reason:'privacy'});
  const [row]=(await manage('list')).items;
  assert.equal(row.steps.length,13);
  await manage('reviewed',{id:row.id});
  assert.equal((await manage('list')).items[0].status,'reviewed');
  await manage('invite');
  await send('/api/checks/withdraw',{});
  await send('/api/checks/consent',{},410);
  console.log('Staging integration passed');
}finally{server.close();}

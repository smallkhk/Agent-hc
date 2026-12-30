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
  version=result.version;token=result.token||token;
  return result;
}
import {order} from '../api/lib/guided.js';
try{
  const crop='A'.repeat(12288);
  const page=(key,image)=>({key,fields:{tab:'day',date:'today',device:'current'},result:'seen',tags:[],crop:image});
  for(const share of [false,true]){
    version=0;
    await manage('invite');
    const {id}=(await manage('list')).items.find(i=>i.status==='invited');
    await manage('playback',{id,guildId:'b'},403);
    await step('consent',{share});
    await step('guided',page('home'));
    assert.equal((await manage('playback',{id})).current,'settings');
    if(!share)await send('/api/checks/guided',page('settings',crop),400);
    await step('guided',page('settings',share?crop:undefined));
    await step('guided',page('general'));
    await send('/api/checks/guided',page('about',crop),400);
    for(const key of order.slice(3))await step('guided',page(key));
    const replay=await manage('playback',{id});
    assert(replay.done);
    assert.equal(replay.steps.length,22);
    assert.equal(replay.steps[1].crop,share?crop:undefined);
    await manage('reviewed',{id});
  }
  console.log('Live progress, consent, private step rejection, guild isolation and replay passed');
}finally{server.close();}

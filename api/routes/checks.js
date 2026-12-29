import {choices,fragment,reviewer} from '../lib/groq.js';
import express from 'express';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const secret = () => randomBytes(32).toString('base64url');
const cwd = fileURLToPath(new URL('../../', import.meta.url));

export function evaluate(run, action, frame) {
  return new Promise((resolve,reject) => {
    const child = spawn('nice',['-n','12','.venv/bin/python','checks/action.py'], {
      cwd, timeout: 25000, env:{PATH:'/usr/bin:/bin',OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1'},
      stdio:['pipe','pipe','ignore']
    });
    let data = '';
    child.on('error',reject);
    child.stdin.on('error',reject);
    child.stdout.on('data',chunk=>data+=chunk);
    child.on('close',code=>{
      if (code) return reject(Error('Check unavailable'));
      try { resolve(JSON.parse(data)); } catch(e){ reject(e); }
    });
    child.stdin.write(JSON.stringify({run,action})+'\n');
    child.stdin.end(frame);
  });
}

export function mountChecks(app,admin,{invite,active,redis,cloud=reviewer(redis)}) {
  // One staging API process. No player images in session state.
  const runs = new Map();
  let busy = false;
  function purge(){
    for(const [id,s] of runs) if(s.until<=Date.now()) runs.delete(id);
  }
  setInterval(purge,60000).unref();
  const route = fn => async(req,res)=>{
    res.set('Cache-Control','no-store');
    purge();
    try { await fn(req,res); }
    catch { res.status(503).json({error:'Check unavailable. Retry or skip.'}); }
  };
  admin.post('/api/checks',route(async(req,res)=>{
    const {guildId,playerId,id,action} = req.body;
    if(!req.adminGuilds.has(guildId)) return res.sendStatus(403);
    if(action==='list') return res.json({items:[...runs.values()].filter(s=>s.guild===guildId)
      .map(s=>({id:s.id,player:s.player,status:s.run.status||'invited',
        steps:s.submitted?s.run.steps:[],reason:s.reason, reviewer:s.reviewer}))});
    if(action==='invite'){
      if(typeof playerId!=='string'||!/^\d{17,20}$/.test(playerId)) return res.sendStatus(400);
      if(runs.size>=100 || [...runs.values()].some(s=>s.player===playerId&&!s.submitted))
        return res.status(409).json({error:'Check already pending or queue full.'});
      const s={id:secret(),token:secret(),guild:guildId,player:playerId,run:{},until:Date.now()+900000};
      runs.set(s.id,s);
      try {
        if(await active(playerId)) {runs.delete(s.id); return res.status(409).json({error:'End Hand Cam first.'});}
        await invite(guildId,playerId,s.token);
      } catch {runs.delete(s.id); return res.status(502).json({error:'Check membership and private DM settings.'});}
      return res.json({dmOk:true});
    }
    const s=runs.get(id);
    if(!s||s.guild!==guildId) return res.sendStatus(404);
    if(action==='cancel'&&!s.submitted){s.controller?.abort();runs.delete(id);return res.json({ok:true});}
    if(!['reviewed','needs_followup'].includes(action)||s.run.status!=='summary_pending_review'||s.lock)
      return res.sendStatus(409);
    s.lock=true;
    try {
      s.run=(await evaluate(s.run,action)).run;
      s.reviewer=req.admin.uid;
      res.json({ok:true});
    } finally {s.lock=false;}
  }));
  app.post('/api/checks/:action',express.raw({type:'application/octet-stream',limit:120000}),route(async(req,res)=>{
    const {action}=req.params;
    const token=req.get('x-check');
    const s=token && [...runs.values()].find(x=>x.token===token);
    if(!s||s.submitted) return res.sendStatus(410);
    if(action==='withdraw'){s.controller?.abort();runs.delete(s.id);return res.json({ended:true});}
    if(s.lock||req.get('x-version')!==String(s.version||0)) return res.sendStatus(409);
    if(!['consent','ready','fragment','approve','discard','frame','skip','submit','match','mismatch','unavailable'].includes(action))
      return res.sendStatus(400);
    const frame=['frame','fragment'].includes(action);
    if(frame&&(!Buffer.isBuffer(req.body)||req.body.length!==120000||busy)) return res.sendStatus(429);
    if(action==='submit'&&!['none','unavailable','privacy','different version','timing unclear','discuss privately'].includes(req.body.reason))
      return res.sendStatus(400);
    s.lock=true;
    if(frame) busy=true;
    try {
      if(await active(s.player)) return res.sendStatus(423);
      if(!runs.has(s.id)) return res.sendStatus(410);
      if(action==='ready') return res.json({ok:true});
      const step=s.run.current+1;
      const eligible=cloud.enabled && !s.stopped && s.run.status==='retry' && choices[step];
      if(action==='fragment'){
        if(!eligible)return res.sendStatus(403);
        s.crop=null;
        const crop=await fragment(step,req.body);
        if(!runs.has(s.id)||res.destroyed)return res.sendStatus(410);
        s.crop={...crop,id:secret(),until:Date.now()+30000};
        const id=s.crop.id;
        setTimeout(()=>{if(s.crop?.id===id)s.crop=null;},30000).unref();
        return res.json({id,png:crop.png});
      }
      const crop=s.crop;
      s.crop=null;
      if(action==='discard')return res.json({ok:true});
      if(action==='approve'){
        if(!eligible||!crop||crop.id!==req.body.id||req.body.consent!==true||crop.until<=Date.now())
          return res.sendStatus(403);
        const controller=new AbortController();
        s.controller=controller;
        res.on('close',()=>{if(!res.writableEnded)controller.abort();});
        const label=await cloud.review(s,step,{...crop,approved:true},controller.signal);
        if(!runs.has(s.id)||controller.signal.aborted)return res.sendStatus(410);
        s.run.steps.at(-1).observation.cloudLabel=label;
        return res.json({label});
      }
      const result=await evaluate(s.run,action,frame?req.body:undefined);
      if(!runs.has(s.id)||s.until<=Date.now()) return res.sendStatus(410);
      s.run=result.run;
      s.version=(s.version||0)+1;
      if(action==='consent'){s.token=secret();s.until=Date.now()+3600000;}
      if(action==='submit'){s.submitted=true;s.reason=req.body.reason;s.until=Date.now()+86400000;}
      res.json({...result,labels:cloud.enabled&&!s.stopped&&s.run.status==="retry"?choices[result.index+1]:undefined,version:s.version,token:s.token});
    } finally {s.lock=false;if(frame){busy=false;req.body.fill(0);}}
  }));
}

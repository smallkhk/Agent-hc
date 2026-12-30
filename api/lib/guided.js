import {pages,scope} from '../../web/landmarks.js';
export const order=pages.map(p=>p[0]);
const tags=new Set(Object.values(scope).join(' ').split(' ').filter(Boolean));
function gaps(key,o){
 const need=[];
 if(o.comparison==='unavailable')need.push('registration comparison');
 if(['usage','detail','activity','history'].includes(key)&&!o.seconds)need.push('relevant duration');
 if(key==='activity'&&!(o.today||o.yesterday))need.push('activity date');
 if(key==='history'){
   if(!o.br&&!o.mp)need.push('match mode');
   if(!o.today&&!o.yesterday)need.push('match date');
 }
 if(key==='store'&&!o.activision)need.push('publisher');
 if(key==='profiles'&&o.profile&&!o.signed)need.push('signing information');
 if(key==='flightStore'&&!o.get&&!o.open)need.push('store action');
 if(key==='flight'&&!o.previous&&!o.current&&!o.empty)need.push('testing history');
 if(key==='home'&&!o.game)need.push('game label');
 return need;
}
export function guided(s,body){
  const index=s.run.steps.length,key=order[index];
  if(!s.run.consent||!key||body?.key!==key||!['seen','unclear','timeout'].includes(body.result)
    ||!Array.isArray(body.tags)||body.tags.length>tags.size||body.tags.some(x=>!tags.has(x)))return false;
  const ended=new Date().toISOString();
  const observation={source:'device hint'};
  if(key==='usage'){
    const {tab,date,device}=body.fields||{};
    if(['day','week','unknown'].includes(tab))observation.tab=tab;
    if(['today','yesterday','unknown'].includes(date))observation.date=date;
    if(['current','combined','unknown'].includes(device))observation.device=device;
    if(body.result==='seen'&&(tab!=='day'||date!=='today'||device!=='current'))return false;
  }
  if(body.result==='seen'){
    observation.page=key;
    if(['basic','about'].includes(key))observation.comparison=['match','mismatch'].includes(body.fields?.comparison)?body.fields.comparison:'unavailable';
    else for(const tag of body.tags)if(scope[key].split(' ').includes(tag))observation[tag]=true;
    const seconds=body.fields?.seconds;
    if(['usage','detail','activity','history'].includes(key)&&Number.isInteger(seconds)&&seconds>0&&seconds<=86400)observation.seconds=seconds;
    observation.unverified=gaps(key,observation);
  }
  s.run.steps.push({key,started:s.started||ended,ended,status:body.result==='seen'?'needs_review':'incomplete',confidence:'low',observation});
  s.started=ended;
  s.version++;
  s.run.status='step_active';
  if(index===order.length-1){
    s.submitted=true;
    s.reason='Guided review';
    const missing=s.run.steps.filter(row=>row.status==='incomplete').map(row=>row.key);
    const findings=[];
    for(const {key,observation:o} of s.run.steps){
      if(o.comparison==='mismatch')findings.push((key==='about'?'Device':'UID')+' mismatch reported by player device. Confirm registration manually.');
      if(o.comparison==='unavailable')findings.push(key==='about'?'Device registration could not be compared':'Player UID could not be compared');
      if(key==='profiles'&&o.profile)findings.push('Configuration profile label seen. Check its purpose.');
      if(key==='store'&&o.page&&!o.activision)findings.push('Store publisher not read');
      if(key==='flight'&&o.previous)findings.push('Previous Tests label seen. No installation confirmed.');
      if(['fileSearch','shortcuts'].includes(key)&&o.config)findings.push('Config or ESP text visible in '+key+'. Check context.');
    }
    const gapsCount=s.run.steps.filter(r=>r.observation.unverified?.length).length;
    if(gapsCount)findings.push(gapsCount+' recognized pages have missing evidence. See timeline.');
    if(missing.length) findings.push('Some requested pages could not be confirmed');
    s.summary={missing,findings,recognized:order.length-missing.length,
      assessment:missing.length||gapsCount?'Incomplete evidence':findings.length?'Follow-up suggested':'No flagged labels'};

    s.until=Date.now()+86400000;
    s.run.status='summary_pending_review';
  }
  return true;
}

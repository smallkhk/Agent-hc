import assert from 'node:assert/strict';
import {guided,order} from '../api/lib/guided.js';
const run=()=>({run:{consent:true,steps:[]},version:1});
const s=run();
assert.equal(guided(s,{key:'about',result:'seen',tags:[]}),false);
assert.equal(guided(s,{key:'home',result:'seen',tags:['unapproved']}),false);
for(const key of order)assert(guided(s,{key,fields:{tab:'day',date:'today',device:'current'},result:'seen',tags:['game']}));
assert.equal(s.run.status,'summary_pending_review');
assert.equal(s.run.steps[3].observation.comparison,'unavailable');
assert(!s.run.steps[3].observation.game);
const wrong=run();
assert(guided(wrong,{key:'home',result:'timeout',tags:[]}));
assert(!wrong.submitted);
wrong.started=new Date(Date.now()-90000).toISOString();
for(const key of order.slice(1)){
  assert(!wrong.submitted);
  assert(guided(wrong,{key,fields:{tab:'day',date:'today',device:'current'},result:key==='settings'?'unclear':'seen',tags:['config']}));
}
assert(wrong.submitted);
assert.deepEqual(wrong.summary.missing,['home','settings']);
assert.equal(wrong.summary.assessment,'Incomplete evidence');
assert.equal(wrong.run.status,'summary_pending_review');
assert.equal(wrong.run.steps[0].status,'incomplete');
console.log('Ordered flow, normalization and stop tests passed');

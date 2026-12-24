import test from 'node:test';
import assert from 'node:assert/strict';
import { followRejudges, progressText, startedText } from '../../src/lib/client/rejudges.ts';
const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
const row=(uid,extra={})=>({uid,reason:'',total:5000,waiting:3000,judging:800,done:1200,failed:0,already_queued:0,finished:false,...extra});
const finished={waiting:0,judging:0,done:5000,finished:true};
function environment(){
 const old={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch,setTimeout,clearTimeout};
 globalThis.document=Object.assign(new EventTarget(),{visibilityState:'visible'});globalThis.window=new EventTarget();
 const timers=new Map();let id=0;const env={reads:0,status:200,body:[],shown:[],ends:0,timers};
 globalThis.setTimeout=(fn,delay)=>{timers.set(++id,{fn,delay});return id;};globalThis.clearTimeout=key=>timers.delete(key);
 globalThis.fetch=async()=>{env.reads++;return Response.json(env.body,{status:env.status});};
 env.follow=started=>followRejudges('c',rows=>env.shown.push(rows.map(r=>r.uid)),()=>env.ends++,started);
 env.tick=async()=>{const due=[...timers.values()];timers.clear();due.forEach(t=>t.fn());await flush();};
 env.see=async state=>{document.visibilityState=state;document.dispatchEvent(new Event('visibilitychange'));await flush();};
 env.restore=()=>Object.assign(globalThis,old);
 return env;
}

test('an older API without the route, or a role without access, ends quietly after one read',async()=>{
 for(const status of [404,403]){
  const env=environment();
  try{
   env.status=status;env.body={error:'Not Found'};env.follow();await flush();
   assert.equal(env.reads,1);assert.equal(env.timers.size,0);assert.deepEqual(env.shown,[]);assert.equal(env.ends,0);
   window.dispatchEvent(new Event('focus'));await flush();assert.equal(env.reads,1);
  }finally{env.restore();}
 }
});

test('it reads only while one is unfinished and the page is visible, then reports the end once',async()=>{
 const env=environment();
 try{
  env.body=[row('new'),row('old',finished)];env.follow();await flush();
  assert.deepEqual(env.shown.at(-1),['new'],'one that ended earlier is not brought up');
  await env.see('hidden');assert.equal(env.timers.size,0);assert.equal(env.reads,1);
  await env.see('visible');assert.equal(env.reads,2);
  env.status=503;await env.tick();assert.equal(env.reads,3);assert.equal(env.timers.size,1,'a failed read is tried again');
  env.status=200;env.body=[row('new',finished),row('old',finished)];await env.tick();
  assert.deepEqual(env.shown.at(-1),['new']);assert.equal(env.ends,1);assert.equal(env.timers.size,0);
  await env.see('visible');assert.equal(env.reads,4);
 }finally{env.restore();}
});

test('nothing running is one read; one just started is shown even if already finished',async()=>{
 const env=environment();
 try{
  env.body=[row('a',finished)];env.follow();await flush();
  assert.deepEqual(env.shown,[[]]);assert.equal(env.ends,0);assert.equal(env.timers.size,0);
  env.follow('a');await flush();assert.deepEqual(env.shown.at(-1),['a']);assert.equal(env.ends,1);
 }finally{env.restore();}
});

test('leaving stops the reads',async()=>{
 const env=environment();
 try{env.body=[row('a')];const stop=env.follow();await flush();stop();assert.equal(env.timers.size,0);await env.see('visible');assert.equal(env.reads,1);}finally{env.restore();}
});

test('the words fit the old answer, the new one and the progress',()=>{
 assert.equal(startedText({queued:12}),'12 queued, verdicts update as they finish');
 assert.equal(startedText({queued:0}),'nothing matched');
 assert.equal(startedText({queued:0,already_queued:7,failed:0}),'7 already in the queue');
 assert.equal(startedText({queued:4000,already_queued:7,failed:2}),'4,000 queued, verdicts update as they finish \u00b7 7 already in the queue \u00b7 2 could not be queued');
 assert.equal(progressText(row('a',{reason:'B SE',total:5010,failed:0,already_queued:10})),'Rejudge (B SE): 1,200 of 5,000 judged \u00b7 3,000 waiting to be sent \u00b7 800 with the judges \u00b7 10 already in the queue');
 assert.equal(progressText(row('a',{...finished,done:4997,failed:3})),'Rejudge finished: 4,997 of 5,000 judged \u00b7 3 failed');
});

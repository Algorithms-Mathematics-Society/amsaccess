import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrgSessionStore } from '../../src/lib/client/orgSessions.ts';
import { enteredParticipantKeys } from '../../src/lib/client/orgEntry.ts';
const flush = async () => { for (let i=0;i<24;i++) await Promise.resolve(); };
const row = (uid='a', extra={}) => ({uid:`session-${uid}`,user_uid:uid,started_at:'2026-10-25T10:00:00Z',...extra});
function environment() {
 const old = {document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch,setTimeout,clearTimeout};
 globalThis.document=Object.assign(new EventTarget(),{visibilityState:'visible'});
 globalThis.window=new EventTarget();
 const timers=new Map(); let id=0; const calls=[];
 globalThis.setTimeout=(fn,delay)=>{timers.set(++id,{fn,delay});return id;};
 globalThis.clearTimeout=id=>timers.delete(id);
 globalThis.fetch=(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}));
 const respond=(index,rows,total)=>calls[index].resolve({ok:true,headers:new Headers(total===undefined?{}:{'X-Total-Count':String(total)}),json:async()=>rows});
 const tick=async delay=>{const entries=[...timers].filter(([,v])=>v.delay===delay);for(const [key,value] of entries){timers.delete(key);value.fn();}await flush();};
 return {calls,timers,respond,tick,restore:()=>Object.assign(globalThis,old)};
}

test('three subscribers share one live source; new subscriber refreshes immediately; last unmount aborts',async()=>{
 const env=environment(); const store=createOrgSessionStore('one'); const stops=[];
 try {
  stops.push(store.subscribe(()=>{}));stops.push(store.subscribe(()=>{}));stops.push(store.subscribe(()=>{}));
  assert.equal(env.calls.length,1);env.respond(0,[row()]);await flush();
  assert.equal([...env.timers.values()].filter(t=>t.delay===10000).length,1);
  await env.tick(10000);assert.equal(env.calls.length,2);env.respond(1,[row()]);await flush();
  stops.push(store.subscribe(()=>{}));assert.equal(env.calls.length,3,'joining settled source reads fresh data');
  stops.shift()();await flush();assert.equal(env.calls[2].options.signal.aborted,false);
  stops.splice(0).forEach(stop=>stop());await flush();assert.equal(env.calls[2].options.signal.aborted,true);
  assert.equal(env.timers.size,0);
 } finally {stops.forEach(stop=>stop());await flush();env.restore();}
});

test('equivalent sessions retain membership snapshot identity while notification rows remain current',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});
 try {
  env.respond(0,[row('a',{idle_seconds:1}),row('b',{started_at:null})]);await flush();
  const membership=store.getEntrySnapshot();const rows=store.getSnapshot().rows;
  const read=store.refresh();env.respond(1,[row('b',{started_at:null}),row('a',{idle_seconds:10})]);await read;
  assert.equal(store.getEntrySnapshot(),membership);assert.notEqual(store.getSnapshot().rows,rows);
  const next=store.refresh();env.respond(2,[row('b')]);await next;
  assert.notEqual(store.getEntrySnapshot(),membership);assert.deepEqual([...store.getEntrySnapshot().entered],['uid:b']);
 }finally{stop();await flush();env.restore();}
});

test('failed refresh retains membership and recovers; hidden/focus work is shared',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});
 try {
  env.respond(0,[row()]);await flush();const entered=store.getEntrySnapshot().entered;
  const failure=store.refresh();env.calls[1].reject(new Error('offline'));await assert.rejects(failure);
  assert.equal(store.getEntrySnapshot().entered,entered);assert.match(store.getEntrySnapshot().error,/refresh/);
  document.visibilityState='hidden';document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));
  assert.equal(env.calls.length,2);assert.equal(env.timers.size,0);
  document.visibilityState='visible';document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));
  assert.equal(env.calls.length,3);env.respond(2,[row()]);await flush();
  assert.equal(store.getEntrySnapshot().error,'');assert.equal(store.getEntrySnapshot().entered,entered);
 }finally{stop();await flush();env.restore();}
});

test('logout rejects pending old-account body and suspends subsequent reads',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});
 try {
  let finishBody;env.calls[0].resolve({ok:true,json:()=>new Promise(resolve=>{finishBody=resolve;})});await flush();
  window.dispatchEvent(new Event('ams:org-session-reset'));await flush();
  finishBody([row('secret')]);await flush();
  assert.equal(store.getSnapshot().rows.length,0);assert.equal(store.getEntrySnapshot().entered.size,0);
  await assert.rejects(store.refresh(),/Session changed/);assert.equal(env.calls.length,1);
 }finally{stop();await flush();env.restore();}
});

test('contest stores isolate inflight work and cancellation never affects another contest',async()=>{
 const env=environment();const a=createOrgSessionStore('a');const b=createOrgSessionStore('b');const stopA=a.subscribe(()=>{});const stopB=b.subscribe(()=>{});
 try {
  assert.equal(env.calls.length,2);stopA();await flush();assert.equal(env.calls[0].options.signal.aborted,true);assert.equal(env.calls[1].options.signal.aborted,false);
  env.respond(0,[row('old')]);env.respond(1,[row('new')]);await flush();
  assert.equal(a.getSnapshot().rows.length,0);assert.deepEqual([...b.getEntrySnapshot().entered],['uid:new']);
 }finally{stopB();await flush();env.restore();}
});

test('post-action refresh waits out stale read then starts new snapshot; body timeout releases the flight',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});
 try {
  env.calls[0].resolve({ok:true,json:()=>new Promise(()=>{})});await flush();
  const after=store.refreshAfterWrite();await env.tick(12000);
  assert.equal(env.calls[0].options.signal.aborted,true);assert.equal(env.calls.length,2);
  env.respond(1,[row('fresh')]);await after;
  assert.deepEqual([...store.getEntrySnapshot().entered],['uid:fresh']);
 }finally{stop();await flush();env.restore();}
});

test('inactive subscriber gets initial/focus reads but no periodic work; live subscriber departure restores that',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{},false);let stopLive;
 try {
  env.respond(0,[]);await flush();assert.equal(env.timers.size,0);
  stopLive=store.subscribe(()=>{},true);env.respond(1,[]);await flush();assert([...env.timers.values()].some(t=>t.delay===10000));
  stopLive();await flush();assert.equal(env.timers.size,0);
  window.dispatchEvent(new Event('focus'));assert.equal(env.calls.length,3);env.respond(2,[]);await flush();assert.equal(env.timers.size,0);
 }finally{stop();await flush();env.restore();}
});

test('entry identity handles duplicates, legacy fallback, reorder and invalid timestamps',()=>{
 const previous=enteredParticipantKeys([row('a'),{login_id:'legacy',started_at:'2026-10-25T10:00:00Z'}]);
 assert.equal(enteredParticipantKeys([{login_id:'legacy',started_at:'2026-10-25T10:00:00Z'},row('a'),row('a'),row('bad',{started_at:'bad'})],previous),previous);
 assert.notEqual(enteredParticipantKeys([row('b')],previous),previous);
});

test('post-action waiter cannot restart a disposed source after unmount',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});
 try {
  const after=store.refreshAfterWrite();const rejected=assert.rejects(after,/source changed/);
  stop();await flush();await rejected;
  assert.equal(env.calls.length,1);assert.equal(env.timers.size,0);
 }finally{await flush();env.restore();}
});

test('passive freshness observers add no reads or pollers and see failure, reset and cleanup', async () => {
 const env=environment();const store=createOrgSessionStore('one');let notifications=0;
 const unobserve=store.observe(()=>notifications++);let stop;
 try {
  assert.equal(env.calls.length,0);assert.equal(env.timers.size,0);
  stop=store.subscribe(()=>{});env.respond(0,[row()]);await flush();
  assert.equal(notifications,1);const checked=store.getSnapshot().updatedAt;assert.equal(typeof checked,'number');
  const timersBefore=env.timers.size;const second=store.observe(()=>{});
  assert.equal(env.calls.length,1);assert.equal(env.timers.size,timersBefore);second();
  const failure=store.refresh();env.calls[1].reject(new Error('offline'));await assert.rejects(failure);
  assert.equal(notifications,2);assert.equal(store.getSnapshot().updatedAt,checked);
  window.dispatchEvent(new Event('ams:org-session-reset'));await flush();
  assert.equal(notifications,3);assert.equal(store.getSnapshot().updatedAt,null);
  assert.equal(env.calls.length,2);assert.equal(env.timers.size,0);
  unobserve();stop();await flush();assert.equal(notifications,3);
 } finally {unobserve();stop?.();await flush();env.restore();}
});

test('passive observers do not keep a departed tab polling or retain its snapshot', async () => {
 const env=environment();const store=createOrgSessionStore('one');let notifications=0;
 const unobserve=store.observe(()=>notifications++);const stop=store.subscribe(()=>{});
 try {
  env.respond(0,[row()]);await flush();stop();await flush();
  assert.equal(notifications,2);assert.equal(store.getSnapshot().updatedAt,null);
  assert.equal(env.calls.length,1);assert.equal(env.timers.size,0);
 } finally {unobserve();await flush();env.restore();}
});

test('a list cut at the API limit is marked incomplete',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});
 try {
  env.respond(0,Array.from({length:5000},(_,i)=>row(`u${i}`)));await flush();
  assert.equal(store.getEntrySnapshot().complete,false);
  const next=store.refresh();env.respond(1,Array.from({length:4999},(_,i)=>row(`u${i}`)));await next;
  assert.equal(store.getEntrySnapshot().complete,true);
 }finally{stop();await flush();env.restore();}
});

// How an API with pages answers `order=joined`: a slice, and how many there are.
const hall=n=>Array.from({length:n},(_,i)=>row(`u${i}`,{idle_seconds:i%100,resume_pending:i===n-1}));
const param=(call,name)=>new URL(call.url,'http://x').searchParams.get(name);

test('a hall of 12,000 is read in stable pages, whole, with decisions first',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});const everyone=hall(12000);
 try {
  for(let i=0;i<3;i++){
   assert.equal(env.calls.length,i+1);const call=env.calls[i];
   assert.deepEqual([param(call,'view'),param(call,'order'),param(call,'limit')],['sessions','joined','5000']);
   const offset=Number(param(call,'offset')??0);assert.equal(offset,i*5000);
   env.respond(i,everyone.slice(offset,offset+5000),12000);await flush();
  }
  const {rows,entered,complete,cut}=store.getSnapshot();
  assert.equal(new Set(rows.map(r=>r.uid)).size,12000);assert.equal(entered.size,12000);
  assert.equal(complete,true);assert.equal(cut,'');
  assert.equal(rows[0].uid,'session-u11999','waiting for a decision comes first');
  assert.equal(rows[1].idle_seconds,99);assert.equal(rows.at(-1).idle_seconds,0);
  assert.equal(env.calls.length,3);
 }finally{stop();await flush();env.restore();}
});

test('exactly 5,000 with a total is the whole list; without one it may be cut',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});
 try {
  env.respond(0,hall(5000),5000);await flush();
  assert.equal(store.getEntrySnapshot().complete,true);assert.equal(env.calls.length,1);
  const next=store.refresh();env.respond(1,hall(5000));await next;
  assert.equal(store.getEntrySnapshot().cut,'The server lists at most 5,000 sessions');assert.equal(env.calls.length,2);
 }finally{stop();await flush();env.restore();}
});

test('people who could not be read are said to be missing',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});const everyone=hall(6000);
 try {
  // An older server behind the same address ignores the offset.
  env.respond(0,everyone.slice(0,5000),6000);await flush();env.respond(1,everyone.slice(0,5000));await flush();
  assert.equal(store.getEntrySnapshot().complete,false);
  assert.equal(store.getEntrySnapshot().cut,'Only 5,000 of 6,000 sessions could be read just now');
  // A session removed between two pages moves somebody past the offset.
  let next=store.refresh();env.respond(2,everyone.slice(0,5000),6000);await flush();env.respond(3,everyone.slice(5001),5999);await next;
  assert.equal(store.getEntrySnapshot().cut,'Only 5,999 of 6,000 sessions could be read just now');
  // A failed second page keeps the last list and says the read failed.
  const before=store.getSnapshot().rows;
  next=store.refresh();env.respond(4,everyone.slice(0,5000),6000);await flush();env.calls[5].reject(new Error('offline'));await assert.rejects(next);
  assert.equal(store.getSnapshot().rows,before);assert.match(store.getSnapshot().error,/refresh/);
 }finally{stop();await flush();env.restore();}
});

test('somebody who joins between two pages is included',async()=>{
 const env=environment();const store=createOrgSessionStore('one');const stop=store.subscribe(()=>{});const everyone=hall(5002);
 try {
  env.respond(0,everyone.slice(0,5000),5001);await flush();env.respond(1,everyone.slice(5000),5002);await flush();
  assert.equal(store.getSnapshot().rows.length,5002);assert.equal(store.getSnapshot().complete,true);
 }finally{stop();await flush();env.restore();}
});

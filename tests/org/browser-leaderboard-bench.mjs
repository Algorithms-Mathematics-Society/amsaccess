// Run only against an isolated server: all API reads are mocked and writes forbidden.
// The benchmarking round's board: speedup columns, the Present overlay, and a change of lead.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.env.ORG_TEST_URL || 'http://localhost:3124';
const shots=process.env.SCREENSHOT_DIR;
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH});
const LABELS=['A','B','C','D'];
const NAMES=['Venkatanarasimharajuvaripeta Subrahmanyeswara Iyer',...Array.from({length:13},(_,i)=>`Finalist ${String(i+2).padStart(2,'0')}`)];
const person=(i,speedups)=>{
 const cells=Object.fromEntries(LABELS.map((label,k)=>[label,{label,attempts:speedups[k]?2:0,solved:!!speedups[k],partial:0,penalty_minutes:0,solved_at_minutes:speedups[k]?9:null,speedup:speedups[k]||null,median_ns:speedups[k]?9e8/speedups[k]:null,timing:i===2&&k===3}]));
 return {rank:0,user_uid:`u${i}`,username:`cand${i}`,display_name:NAMES[i],solved:speedups.filter(Boolean).length,score:400,partial:0,penalty:0,speedup:speedups.some(Boolean)?speedups.reduce((s,x)=>s+(x||1),0)/4:null,cells};
};
const board=lead=>NAMES.map((_,i)=>person(i,i===lead?[15.2,17.9,14.1,7.7]:i>11?[0,0,0,0]:[14-i,12-i*0.8,i%3?9-i*0.5:0,0]))
 .sort((a,b)=>(b.speedup??0)-(a.speedup??0)).map((r,i)=>({...r,rank:i+1}));
try{
 for(const reduced of [false,true]){
  const context=await browser.newContext({viewport:{width:1920,height:1080},reducedMotion:reduced?'reduce':'no-preference'});
  await context.addCookies([{name:'ams_session',value:`test.${Math.floor(Date.now()/1000)+3600}.test`,url:base}]);
  await context.addInitScript(()=>{Element.prototype.requestFullscreen=()=>Promise.reject(new TypeError('Fullscreen refused'));});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let rows=board(0),reads=0;
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.abort();
   if(!url.pathname.startsWith('/api/'))return route.continue();
   const ok=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)}).catch(()=>{});
   if(route.request().method()!=='GET'){errors.push('Unexpected write '+url.pathname);return ok({},500);}
   const p=url.pathname;
   if(p==='/api/auth/me')return ok({role:'admin'});
   if(p==='/api/org/support')return ok({items:[],has_more:false});
   // Already over: presenting must keep reading for the last timings.
   if(p==='/api/org/contests/a')return ok({uid:'a',title:'AMS Ascent Finale (Round 3)',slug:'t',description:'',visibility:'private',status:'ended',starts_at:'2026-01-01',ends_at:'2026-01-02',is_practice:false,invite_code:null,problems:LABELS.map((label,i)=>({label,position:i,score:100,title:label,problem_version_uid:`v${i}`})),joined:false,frozen:false});
   if(p.endsWith('/submissions/summary'))return ok({total:0,pending:0,verdicts:{}});
   if(p.endsWith('/participants'))return ok(NAMES.map((n,i)=>({user_uid:`u${i}`,login_id:`cand${i}`,display_name:n,revoked:false,last_login_at:null,has_passphrase:true,email:'x@example.test',mail_status:'',college:i%2?'IIT Kharagpur':'Indian Institute of Information Technology, Kancheepuram',device_os:'Linux'})));
   if(p.endsWith('/scoreboard')){reads++;return ok({contest_uid:'a',scoring_mode:'bench',rows,frozen:false,generated_at:new Date().toISOString()});}
   if(p.endsWith('/invigilation'))return ok(url.searchParams.get('view')==='sessions'?NAMES.map((_,i)=>({user_uid:`u${i}`,started_at:'2026-01-01T10:00:00Z'})):[]);
   return ok([]);
  });
  await page.goto(base+'/org/contests/a#leaderboard');
  await page.getByRole('columnheader',{name:'Avg speedup'}).waitFor();
  for(const gone of ['Solved','Score','Penalty'])assert.equal(await page.getByRole('columnheader',{name:gone,exact:true}).count(),0,`${gone} column is gone`);
  await page.getByText('14.1×',{exact:true}).first().waitFor();
  if(shots&&!reduced)await page.screenshot({path:`${shots}/table.png`});
  await page.getByRole('button',{name:'Present',exact:true}).click();
  const overlay=page.getByTestId('leaderboard-present');await overlay.waitFor();
  assert.deepEqual((await overlay.locator('th').allInnerTexts()).map(x=>x.trim()),['Rank','Name','College','Average',...LABELS]);
  const names=async()=>(await overlay.locator('[data-present-name]').allInnerTexts()).map(x=>x.trim());
  assert.equal((await names())[0],NAMES[0]);assert.equal((await names()).length,10);
  for(const [width,height] of [[1920,1080],[1366,768],[1280,720]]){
   await page.setViewportSize({width,height});await page.evaluate(()=>document.fonts.ready);
   const r=await overlay.evaluate(el=>({w:el.scrollWidth<=el.clientWidth,h:el.scrollHeight<=el.clientHeight,last:[...el.querySelectorAll('[data-present-row]')].at(-1).getBoundingClientRect().bottom,note:el.querySelector('[data-present-updated]').getBoundingClientRect().top,cut:[...el.querySelectorAll('td[class*=value]')].filter(x=>x.scrollWidth>x.clientWidth).map(x=>x.innerText),head:el.querySelector('h2').parentElement.getBoundingClientRect().right<=el.querySelector('[data-present-room]').getBoundingClientRect().left}));
   assert(r.w&&r.h,`${width}: overflow`);assert(r.last<=r.note+0.5,`${width}: last row ${r.last} reaches the note ${r.note}`);
   assert.deepEqual(r.cut,[],`${width}: a value is cut off`);assert(r.head,`${width}: heading runs into the dots`);
  }
  await page.setViewportSize({width:1920,height:1080});
  if(shots&&!reduced)await page.screenshot({path:`${shots}/present.png`});
  // Someone climbs from outside the lead to first.
  const before=reads;rows=board(6);
  await page.waitForFunction(n=>document.querySelector('[data-present-name]')?.innerText.trim()===n,NAMES[6],{polling:'raf'});
  const moving=await overlay.evaluate(el=>el.getAnimations({subtree:true}).filter(a=>a.effect?.target?.matches?.('[data-present-row]')).length);
  if(reduced)assert.equal(moving,0,'reduced motion does not move rows');else assert(moving>2,'rows glide to their places');
  if(shots&&!reduced){await page.waitForTimeout(250);await page.screenshot({path:`${shots}/moving.png`});}
  await page.waitForFunction(()=>document.querySelector('[data-present-row] td:nth-child(4)').innerText.trim()==='13.7×');
  assert(reads>before,'kept reading after the contest ended');
  await page.waitForFunction(()=>!document.querySelector('[data-testid=leaderboard-present]').getAnimations({subtree:true}).length);
  if(shots&&!reduced)await page.screenshot({path:`${shots}/after.png`});
  assert.deepEqual(errors,[]);await context.close();
 }
 console.log('PASS: speedup columns, top ten by average, fits three projector sizes, animated lead change, reduced motion respected, keeps reading after the bell');
}finally{await browser.close();}

// 10,000 candidates: every list stays paged and searchable. API mocked.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.env.ORG_TEST_URL || 'http://localhost:3124';
const shots=process.env.SHOT_DIR;
const N=10_000,LABELS='ABCDEFGHIJKLM'.split('');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900}});
await context.addCookies([{name:'ams_session',value:`test.${Math.floor(Date.now()/1000)+3600}.test`,url:base}]);
const page=await context.newPage();
page.setDefaultTimeout(30000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const id=(kind,i)=>`${kind}${String(i).padStart(7,'0')}-0000-4000-8000-000000000000`;
const LONG='Indian Institute of Information Technology, Design and Manufacturing, Kancheepuram, Tamil Nadu';
const college=i=>i%9===0?LONG:`College ${i%400}`;
const name=i=>`Candidate Number ${i}`,login=i=>`cand${String(i).padStart(5,'0')}`;
const roster=Array.from({length:N},(_,i)=>({user_uid:id('a',i),login_id:login(i),display_name:name(i),revoked:false,last_login_at:'2026-12-20T10:00:00.000000Z',has_passphrase:true,email:`${login(i)}@example.invalid`,mail_status:'sent',college:college(i),device_os:i%3?'windows':'linux'}));
const board=Array.from({length:N},(_,i)=>({partial:0,rank:i+1,user_uid:id('a',i),username:login(i),display_name:name(i),solved:Math.max(0,13-Math.floor(i/700)),penalty:100+i,score:Math.max(0,1300-Math.floor(i/700)*100),cells:Object.fromEntries(LABELS.map(label=>[label,{partial:0,label,attempts:2,solved:true,penalty_minutes:20,solved_at_minutes:42,score:100}]))}));
// The API stops at 5,000, longest silent first: the busiest people are missing.
const sessions=Array.from({length:5000},(_,k)=>{const i=N-1-k;return {uid:id('b',i),user_uid:id('a',i),login_id:login(i),display_name:name(i),status:'active',started_at:'2026-12-20T10:00:00.000000Z',ended_at:null,last_seen_at:'2026-12-20T10:30:00.000000Z',device_fingerprint:'f'.repeat(64),violation_count:0,resume_count:0,idle_seconds:5,resume_pending:false,photo_count:12,has_entry_photo:false,has_exit_photo:false,entry_photo_at:null,exit_photo_at:null};});
const counts={},sizes={};
const bodies={participants:JSON.stringify(roster),scoreboard:JSON.stringify({contest_uid:'c',scoring_mode:'icpc',frozen:false,generated_at:new Date().toISOString(),rows:board}),sessions:JSON.stringify(sessions)};
await page.route('**/*',async route=>{
 const url=new URL(route.request().url()),p=url.pathname;
 if(url.origin!==base)return route.abort();
 if(!p.startsWith('/api/'))return route.continue();
 assert.equal(route.request().method(),'GET');
 const send=(key,body)=>{counts[key]=(counts[key]??0)+1;sizes[key]=body.length;return route.fulfill({contentType:'application/json',body});};
 const last=p.split('/').pop();
 if(p==='/api/auth/me')return send('me',JSON.stringify({role:'admin'}));
 if(p==='/api/org/contests/c')return send('contest',JSON.stringify({uid:'c',title:'Derive national',slug:'d',description:'',visibility:'invite_only',status:'running',starts_at:'2026-01-01T00:00:00Z',ends_at:'2027-12-01T00:00:00Z',is_practice:false,invite_code:null,joined:false,frozen:false,scoring_mode:'icpc',penalty_minutes:20,problems:LABELS.map((label,position)=>({uid:label,label,position,score:100,title:label,time_limit_ms:1000,memory_limit_mb:256}))}));
 if(last==='participants'||last==='scoreboard')return send(last,bodies[last]);
 if(last==='invigilation'&&url.searchParams.get('view')==='sessions')return send('sessions',bodies.sessions);
 if(last==='summary')return send('summary',JSON.stringify({total:300000,pending:900,verdicts:{AC:120000,WA:179100}}));
 if(last==='facets')return send('facets',JSON.stringify({total:N,colleges:[{value:LONG,count:1112},{value:'College 1',count:25}],branches:[],graduation_years:[]}));
 if(p==='/api/org/students')return send('students',JSON.stringify([]));
 return send(url.searchParams.get('view')??last,'[]');
});
const panel=page.getByRole('tabpanel').filter({visible:true});
const rows=()=>panel.locator('tbody tr').count();
const open=async hash=>{await page.goto('about:blank');const t=Date.now();await page.goto(`${base}/org/contests/c#${hash}`);return t;};
const report={};
try{
 let t=await open('leaderboard');
 await panel.locator('tbody .text-emerald-700.text-left').first().waitFor();
 report.leaderboardMs=Date.now()-t;
 assert.equal(await rows(),200);
 // The leader is absent from the cut session list and must still lead.
 assert.match(await panel.locator('tbody tr').first().innerText(),/^1\s+Candidate Number 0/);
 await panel.getByText(/server lists at most 5,000 sessions/).waitFor();
 await panel.getByRole('navigation',{name:'Leaderboard pages'}).getByRole('button',{name:'Next'}).click();
 await panel.getByText('201 to 400 of 10,000').first().waitFor();
 t=Date.now();
 await page.getByRole('textbox',{name:'Find a candidate',exact:true}).fill('cand09999');
 await panel.locator('tbody tr').filter({hasText:'cand09999'}).waitFor();
 report.searchMs=Date.now()-t;
 assert.match(await panel.locator('tbody tr').first().innerText(),/^10000/,'search keeps the real rank');
 await page.getByRole('textbox',{name:'Find a candidate',exact:true}).fill('');
 await panel.getByText('201 to 400 of 10,000').first().waitFor();
 await panel.getByRole('button',{name:'Previous',exact:true}).first().click();
 if(shots)await page.screenshot({path:`${shots}/large-leaderboard.png`});
 await page.getByRole('button',{name:'Present',exact:true}).click();
 const present=page.getByTestId('leaderboard-present');
 await present.locator('[data-present-row]').nth(9).waitFor();
 assert.equal(await present.locator('[data-present-name]').first().innerText(),'Candidate Number 0');
 assert.doesNotMatch(await present.locator('[data-present-room]').innerText(),/started/,'no head count from a cut list');
 const rosterReads=counts.participants,boardReads=counts.scoreboard;
 for(let i=0;i<60&&counts.scoreboard<boardReads+2;i++)await page.waitForTimeout(500);
 assert(counts.scoreboard>=boardReads+2,'the board keeps polling');
 assert.equal(counts.participants,rosterReads,'the roster is not read again with each board');
 if(shots)await page.screenshot({path:`${shots}/large-present.png`});
 await page.keyboard.press('Escape');

 t=await open('participants');
 await panel.locator('tbody tr').first().waitFor();
 report.rosterMs=Date.now()-t;
 assert.equal(await rows(),200);
 await page.getByRole('checkbox',{name:'Select all 10000 shown'}).check();
 await panel.getByText(/^10000 selected/).waitFor();
 t=Date.now();
 await page.getByRole('textbox',{name:'Find a candidate',exact:true}).fill('cand09999');
 await panel.locator('tbody tr').filter({hasText:'cand09999'}).waitFor();
 report.rosterSearchMs=Date.now()-t;
 if(shots)await page.screenshot({path:`${shots}/large-roster.png`});

 t=await open('invigilation');
 await page.getByRole('table',{name:'Live contest sessions'}).waitFor();
 report.invigilationMs=Date.now()-t;
 assert.equal(await page.getByRole('table',{name:'Live contest sessions'}).locator('tbody tr').count(),200);
 await page.getByLabel('Find a session by name or handle').fill('cand05001');
 await page.getByText('Candidate Number 5001').waitFor();
 assert.equal(await page.getByRole('table',{name:'Live contest sessions'}).locator('tbody tr').count(),1);
 await page.getByText('5,000+ started').waitFor();
 if(shots)await page.screenshot({path:`${shots}/large-invigilation.png`,fullPage:true});

 await page.setViewportSize({width:390,height:844});
 for(const path of ['/org/participants','/org/contests/c#participants','/org/contests/c#leaderboard','/org/contests/c#problems','/org/contests/c#invigilation']){
  await page.goto('about:blank');await page.goto(base+path);
  if(path==='/org/participants')await page.getByLabel('College').waitFor();
  else await panel.locator('tbody tr, li').first().waitFor();
  await page.getByText('Loading panel').filter({visible:true}).waitFor({state:'detached'});
  if(path.endsWith('leaderboard'))await panel.getByText('1 to 200 of 10,000').first().waitFor();
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,`${path} fits 390px`);
  if(shots)await page.screenshot({fullPage:!path.endsWith('participants'),path:`${shots}/390${path.replace(/\W+/g,'-')}.png`});
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: 10,000 candidates stay paged, searchable and correctly ranked',JSON.stringify(report),'bytes',JSON.stringify(sizes));
}finally{await browser.close();}

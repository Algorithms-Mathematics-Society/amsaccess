// 7,000 candidates on an API with pages: the projector reads only the top of
// the board, every session is listed, and a large rejudge shows its progress.
// browser-large-roster.mjs covers the API without pages. API mocked.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.env.ORG_TEST_URL || 'http://localhost:3124';
const shots=process.env.SHOT_DIR;
const N=7000;
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH});
const context=await browser.newContext({viewport:{width:1440,height:900}});
await context.addCookies([{name:'ams_session',value:`test.${Math.floor(Date.now()/1000)+3600}.test`,url:base}]);
const page=await context.newPage();page.setDefaultTimeout(30000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const id=(kind,i)=>`${kind}${String(i).padStart(7,'0')}-0000-4000-8000-000000000000`;
const name=i=>`Candidate Number ${i}`,login=i=>`cand${String(i).padStart(5,'0')}`;
const roster=Array.from({length:N},(_,i)=>({user_uid:id('a',i),login_id:login(i),display_name:name(i),revoked:false,last_login_at:null,has_passphrase:true,email:'',mail_status:'sent',college:'',device_os:'linux'}));
// Places 10 to 49 are one tie: it crosses the tenth row and the end of the page.
const rank=i=>i>=9&&i<49?10:i+1;
const board=Array.from({length:N},(_,i)=>({partial:0,rank:rank(i),user_uid:id('a',i),username:login(i),display_name:name(i),solved:i<100?5:0,penalty:100,score:i<100?500:0,cells:{A:{partial:0,label:'A',attempts:2,solved:i<100,penalty_minutes:20,solved_at_minutes:42}}}));
const sessions=Array.from({length:N},(_,i)=>({uid:id('b',i),user_uid:id('a',i),login_id:login(i),display_name:name(i),status:'active',started_at:'2026-12-20T10:00:00Z',ended_at:null,last_seen_at:'2026-12-20T10:30:00Z',device_fingerprint:'f',violation_count:0,resume_count:0,idle_seconds:i===6500?90:5,resume_pending:i===6999,photo_count:0,has_entry_photo:false,has_exit_photo:false,entry_photo_at:null,exit_photo_at:null}));
const boards=[],offsets=[];let rejudges=[],rejudgeReads=0,topScore=500;
await page.route('**/*',async route=>{
 const request=route.request(),url=new URL(request.url()),p=url.pathname,last=p.split('/').pop();
 if(url.origin!==base)return route.abort();
 if(!p.startsWith('/api/'))return route.continue();
 const send=(data,headers={})=>route.fulfill({contentType:'application/json',headers,body:JSON.stringify(data)}).catch(()=>{});
 if(request.method()==='POST'&&last==='rejudge'){
  rejudges=[{uid:'r1',reason:'SE',total:5000,waiting:3000,judging:800,done:1200,failed:0,already_queued:0,finished:false}];
  return send({rejudge_uid:'r1',queued:5000,failed:0,already_queued:0,remaining:3000,warning:'Runs may be slow until they finish.'});
 }
 assert.equal(request.method(),'GET');
 const limit=Number(url.searchParams.get('limit')??0),offset=Number(url.searchParams.get('offset')??0);
 if(p==='/api/auth/me')return send({role:'admin'});
 if(p==='/api/org/contests/c')return send({uid:'c',title:'Derive national',slug:'d',description:'',visibility:'invite_only',status:'running',starts_at:'2026-01-01T00:00:00Z',ends_at:'2027-12-01T00:00:00Z',is_practice:false,invite_code:null,joined:false,frozen:false,scoring_mode:'icpc',penalty_minutes:20,problems:[{uid:'A',label:'A',position:0,score:100,title:'A',time_limit_ms:1000,memory_limit_mb:256}]});
 if(last==='participants')return send(roster);
 if(last==='scoreboard'){
  boards.push(url.search);
  const rows=board.map((row,i)=>i?row:{...row,score:topScore,solved:topScore/100});
  const whole={contest_uid:'c',scoring_mode:'icpc',frozen:false,generated_at:new Date().toISOString(),rows};
  if(!limit)return send(whole);
  const shown=rows.slice(offset,offset+limit),at=shown.at(-1).rank;
  return send({...whole,rows:shown,total:N,limit,offset,last_rank:{rank:at,sharing:rows.filter(r=>r.rank===at).length}});
 }
 if(last==='invigilation'&&url.searchParams.get('view')==='sessions'){
  assert.equal(url.searchParams.get('order'),'joined');offsets.push(offset);
  return send(sessions.slice(offset,offset+limit),{'X-Total-Count':String(N)});
 }
 if(last==='summary')return send({total:31234,pending:0,verdicts:{AC:500,SE:5000}});
 if(last==='rejudges'){rejudgeReads++;return send(rejudges);}
 return send([]);
});
const panel=page.getByRole('tabpanel').filter({visible:true});
const until=async(fn,message)=>{for(let i=0;i<400;i++){if(await fn())return;await page.waitForTimeout(50);}throw new Error(message);};
try{
 await page.goto(`${base}/org/contests/c#leaderboard`);
 await panel.getByText('1 to 200 of 7,000').first().waitFor();
 await panel.locator('tbody .text-emerald-700.text-left').first().waitFor();
 assert.doesNotMatch(await panel.innerText(),/sessions could be read|lists at most/,'everybody was read');
 const before=boards.length;
 await page.getByRole('button',{name:'Present',exact:true}).click();
 const present=page.getByTestId('leaderboard-present');
 await present.getByText('7000 started \u00b7 31234 submissions',{exact:true}).waitFor();
 assert.equal(await present.locator('[data-present-rank]').nth(9).innerText(),'=10');
 assert.match(await present.locator('[data-present-basis]').innerText(),/39 more at rank 10/);
 topScore=700;
 await until(()=>boards.length>=before+2,'the projector keeps reading');
 assert(boards.slice(before).every(q=>q==='?limit=30'),`only the top is read: ${boards.slice(before)}`);
 await until(async()=>/7/.test(await present.locator('[data-present-row]').first().locator('td').nth(3).innerText()),'the projector moves');
 if(shots)await page.screenshot({path:`${shots}/paged-present.png`});
 await page.keyboard.press('Escape');
 await until(async()=>boards.at(-1)===''&&/\b7\b/.test(await panel.locator('tbody tr').first().locator('td').nth(2).innerText()),'the table catches up at once');

 await page.goto('about:blank');await page.goto(`${base}/org/contests/c#invigilation`);
 const table=page.getByRole('table',{name:'Live contest sessions'});
 await page.getByText('7,000 started',{exact:true}).waitFor();
 assert(offsets.includes(5000),'the second page is read');
 assert.match(await table.locator('tbody tr').nth(0).innerText(),/Candidate Number 6999[\s\S]*waiting on you/);
 assert.match(await table.locator('tbody tr').nth(1).innerText(),/Candidate Number 6500/);

 await page.goto('about:blank');await page.goto(`${base}/org/contests/c#submissions`);
 await until(()=>rejudgeReads===1,'opening the tab asks once');
 await panel.getByRole('button',{name:'Rejudge',exact:true}).click();
 await panel.getByRole('button',{name:'System errors only (SE)'}).click();
 await page.getByRole('button',{name:'Rejudge system errors'}).click();
 await panel.getByText('Rejudge (SE): 1,200 of 5,000 judged \u00b7 3,000 waiting to be sent \u00b7 800 with the judges').waitFor();
 await panel.getByText('Runs may be slow until they finish.').waitFor();
 if(shots)await page.screenshot({path:`${shots}/paged-rejudge.png`});
 rejudges=[{...rejudges[0],waiting:0,judging:0,done:5000,finished:true}];
 await panel.getByText('Rejudge (SE) finished: 5,000 of 5,000 judged').waitFor();
 assert.equal(await panel.getByText('Runs may be slow until they finish.').count(),0);
 const reads=rejudgeReads;await page.waitForTimeout(11000);
 assert.equal(rejudgeReads,reads,'a finished rejudge is not polled');
 assert.deepEqual(errors,[]);
 console.log('PASS: the projector reads 30 rows, 7,000 sessions are all listed, and a rejudge is followed to its end');
}finally{await browser.close();}

// Verification status, publish block, freeze, problem edits, ranks. API mocked.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.env.ORG_TEST_URL || 'http://localhost:3124';
const shots=process.env.SHOT_DIR;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1440,height:900}});
await context.addCookies([{name:'ams_session',value:`test.${Math.floor(Date.now()/1000)+3600}.test`,url:base}]);
const page=await context.newPage();
page.setDefaultTimeout(15000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const shot=async name=>{if(shots)await page.screenshot({path:`${shots}/${name}.png`});};
const problem=(label,position,build_status,extra={})=>({uid:`cp-${label}`,label,position,score:100,title:`Problem ${label}`,time_limit_ms:1000,memory_limit_mb:256,judge_kind:'cp',build_status,...extra});
const contest=(extra={})=>({uid:'c',title:'Derive',slug:'derive',description:'',visibility:'invite_only',status:'draft',starts_at:'2026-01-01T00:00:00Z',ends_at:'2027-12-01T00:00:00Z',is_practice:false,invite_code:null,joined:false,frozen:false,judge_instances:null,expected_candidates:null,scoring_mode:'icpc',penalty_minutes:20,languages:null,freeze_minutes_before_end:60,problems:[problem('A',0,'ready'),problem('B',1,'building'),problem('C',2,'failed')],...extra});
const version=(uid,build_status)=>({uid,version:1,time_limit_ms:2000,memory_limit_mb:256,notes:'',has_package:true,created_at:'2026-01-01',judge_kind:'cp',build_status});
const library=['ready','pending','failed'].map((s,i)=>({uid:`p${i}`,title:`Library ${s}`,slug:s,visibility:'private',created_at:'2026-01-01',tags:[],versions:[version(`v-${s}`,s)]}));
let current=contest(),writes=[],refuse=null,plainRanks=false;
const cells=(attempts,score)=>({A:{label:'A',attempts,solved:score===100,partial:score/100,penalty_minutes:0,solved_at_minutes:score===100?12:null,score}});
const row=(i,rank,extra={})=>({rank,user_uid:`u${i}`,username:`cand${i}`,display_name:`Candidate ${i}`,solved:1,penalty:12,score:100,partial:0,cells:cells(1,100),...extra});
const board=[row(1,1),row(2,2),row(3,2),row(4,4,{solved:0,score:0,penalty:0,cells:{}})];
await page.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url()),p=url.pathname;
 if(url.origin!==base)return route.abort();
 if(!p.startsWith('/api/'))return route.continue();
 const ok=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 if(req.method()!=='GET'){
  writes.push([req.method(),p,req.postDataJSON()]);
  if(refuse){const r=refuse;refuse=null;return ok({error:r},409);}
  return ok(current);
 }
 if(p==='/api/auth/me')return ok({role:'admin'});
 if(p==='/api/org/problems')return ok(library);
 if(p==='/api/org/contests/c')return ok(current);
 if(p.endsWith('/submissions/summary'))return ok({total:1,pending:0,verdicts:{WA:1}});
 if(p.endsWith('/submissions'))return ok([{uid:'s1',problem_label:'A',language:'cpp17',status:'completed',created_at:'2026-01-01T00:10:00Z',verdict:'WA',score:40,passed_count:7,total_count:20,max_runtime_ms:50,max_memory_kb:9000,compile_output:'',username:'cand1',display_name:'Candidate 1',user_uid:'u1'}]);
 if(p.endsWith('/scoreboard'))return ok({contest_uid:'c',scoring_mode:current.scoring_mode,frozen:false,generated_at:new Date().toISOString(),rows:plainRanks?board.map((r,i)=>({...r,rank:i+1})):board});
 if(p.endsWith('/invigilation')&&url.searchParams.get('view')==='sessions')return ok([1,2,3,4].map(i=>({uid:`s${i}`,user_uid:`u${i}`,login_id:`cand${i}`,started_at:'2026-01-01T00:00:00Z'})));
 return ok([]);
});
const open=async(state,hash)=>{current=state;writes=[];await page.goto('about:blank');await page.goto(`${base}/org/contests/c#${hash}`);await page.getByRole('heading',{name:'Derive',exact:true}).waitFor();};
const main=page.getByRole('tabpanel').filter({visible:true});
try{
 // Publishing is held up by name.
 await open(contest(),'problems');
 await main.getByText('verifying on the judge…').waitFor();
 assert.equal(await main.getByText('verified',{exact:true}).count(),1);
 assert.equal(await main.getByText('verification failed').count(),1);
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 let dialog=page.getByRole('dialog');
 await dialog.getByText('This contest cannot be published yet').waitFor();
 assert.equal(await dialog.getByText('B. Problem B').count(),1);
 assert.equal(await dialog.getByText('C. Problem C').count(),1);
 assert.equal(await dialog.getByText('A. Problem A').count(),0,'verified problems are not named as blockers');
 assert(await dialog.getByRole('button',{name:'Publish contest'}).isDisabled());
 await dialog.locator('form').evaluate(f=>f.requestSubmit());
 assert.equal(writes.length,0,'nothing is sent while blocked');
 await shot('publish-blocked');
 await dialog.getByRole('button',{name:'Not yet'}).click();

 // All verified: publishing works, and the API's own refusal is shown.
 await open(contest({problems:[problem('A',0,'ready')]}),'problems');
 refuse='cannot publish this contest yet: A (Problem A) is still being verified. Wait for verification, or fix or remove the problem.';
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 await page.getByRole('dialog').getByRole('button',{name:'Publish contest'}).click();
 await page.getByText('cannot publish this contest yet: A (Problem A) is still being verified. Wait for verification, or fix or remove the problem.').waitFor();
 await shot('publish-refused');

 // An API that reports no status at all does not block.
 await open(contest({problems:[{...problem('A',0),build_status:undefined}],freeze_minutes_before_end:undefined}),'problems');
 await main.getByText('Not reported').waitFor();
 await page.getByRole('button',{name:'Publish',exact:true}).click();
 assert(await page.getByRole('dialog').getByRole('button',{name:'Publish contest'}).isEnabled());
 await page.getByRole('dialog').getByRole('button',{name:'Not yet'}).click();

 // Freeze: unknown, then saved.
 await page.getByRole('button',{name:'Scoreboard freeze',exact:true}).click();
 await page.getByText('The server does not report the current freeze.').isVisible();
 const freeze=page.getByLabel('Freeze scoreboard (minutes before end)');
 assert.equal(await freeze.inputValue(),'');
 assert(await page.getByRole('button',{name:'Save freeze'}).isDisabled());
 await freeze.fill('1.5');
 await page.getByText('The freeze must be a whole number of minutes, 0 or more.').waitFor();
 await freeze.fill('45');
 await shot('freeze-unknown');
 await page.getByRole('button',{name:'Save freeze'}).click();
 await page.getByRole('button',{name:'Freezes 45 min before the end'}).waitFor();
 assert.deepEqual(writes,[['PATCH','/api/org/contests/c',{freeze_minutes_before_end:45}]]);

 // Adding: failed cannot be chosen, limits travel, blanks do not.
 await open(contest(),'problems');
 await page.getByRole('button',{name:'Add problem'}).click();
 const select=page.getByLabel('Problem version');
 await select.locator('option',{hasText:'Library ready · v1 · verified'}).waitFor({state:'attached'});
 assert.equal(await select.locator('option:disabled').innerText(),'Library failed · v1 · verification failed');
 await select.selectOption('v-pending');
 await main.getByText('The contest cannot be published until it is verified.').waitFor();
 await page.getByLabel('Time limit (ms)').fill('3000');
 await shot('add-problem');
 await main.getByRole('button',{name:'Add',exact:true}).click();
 await page.getByLabel('Problem version').waitFor({state:'detached'});
 assert.deepEqual(writes[0],['POST','/api/org/contests/c/problems',{problem_version_uid:'v-pending',label:'D',score:100,custom_time_limit_ms:3000}]);

 // Editing in a running contest asks first, and a refusal keeps the form.
 await open(contest({status:'running'}),'problems');
 await page.getByRole('button',{name:'Edit problem C'}).click();
 await page.getByLabel('Label',{exact:true}).fill('a');
 await page.getByText('That label is already used.').waitFor();
 assert(await page.getByRole('button',{name:'Save problem'}).isDisabled());
 await page.getByLabel('Label',{exact:true}).fill('Z');
 await page.getByLabel('Score',{exact:true}).fill('250');
 await page.getByLabel('Order',{exact:true}).selectOption('0');
 await shot('edit-problem');
 refuse='not allowed';
 await page.getByRole('button',{name:'Save problem'}).click();
 dialog=page.getByRole('dialog');
 await dialog.getByText('Change problem C while the contest is running?').waitFor();
 await dialog.getByText('The leaderboard is recalculated for everyone at once.').waitFor();
 await shot('edit-confirm');
 await dialog.getByRole('button',{name:'Cancel'}).click();
 assert.equal(writes.length,0,'cancel sends nothing');
 await page.getByRole('button',{name:'Save problem'}).click();
 await dialog.getByRole('button',{name:'Save changes'}).click();
 await page.getByText('not allowed').waitFor();
 assert.equal(writes.length,1,'a refused first change stops the rest');
 writes=[];
 await page.getByRole('button',{name:'Save problem'}).click();
 await dialog.getByRole('button',{name:'Save changes'}).click();
 await page.getByLabel('Order',{exact:true}).waitFor({state:'detached'});
 assert.deepEqual(writes.map(w=>[w[1].split('/').pop(),w[2]]),[['cp-C',{label:'Z',score:250,position:0}],['cp-A',{position:1}],['cp-B',{position:2}]]);
 // A published contest takes verified versions only.
 await page.getByRole('button',{name:'Add problem'}).click();
 await page.locator('option',{hasText:'Library pending'}).waitFor({state:'attached'});
 assert.equal(await page.getByLabel('Problem version').locator('option:disabled').count(),2);

 // Shared ranks are shown as sent.
 const heads=()=>main.locator('thead th').allTextContents();
 const ranks=()=>main.locator('tbody tr td:first-child').allTextContents();
 for(const [mode,columns] of [['icpc',['Solved','Penalty','Points (unranked)']],['ioi',['Score','Reached (min)','Solved']]]){
  await open(contest({status:'running',scoring_mode:mode}),'leaderboard');
  await main.locator('tbody .text-emerald-700.text-left').first().waitFor();
  assert.deepEqual((await heads()).slice(2,5),columns);
  assert.deepEqual((await ranks()).map(x=>x.trim()),['1','=2','=2','4']);
  await shot(`leaderboard-${mode}`);
  await page.getByRole('button',{name:'Present',exact:true}).click();
  const present=page.getByTestId('leaderboard-present');
  await present.waitFor();
  assert.deepEqual(await present.locator('[data-present-rank]').allInnerTexts(),['01','=02','=02']);
  assert.match(await present.locator('[data-present-basis]').innerText(),/= marks a shared rank/);
  assert.equal((await present.locator('th').allInnerTexts()).some(x=>/penalty/i.test(x)),mode==='icpc');
  await page.waitForTimeout(300);
  await shot(`present-${mode}`);
  await page.keyboard.press('Escape');
  await open(contest({status:'running',scoring_mode:mode}),'submissions');
  await main.getByText('Candidate 1').waitFor();
  assert.equal((await heads()).includes('Points'),mode==='ioi');
 }
 await shot('submissions-ioi');
 // An API that only numbers its rows: entrants are counted, and no tie is claimed.
 plainRanks=true;
 await open(contest({status:'running',scoring_mode:'icpc'}),'leaderboard');
 await main.locator('tbody .text-emerald-700.text-left').first().waitFor();
 assert.deepEqual((await ranks()).map(x=>x.trim()),['1','2','3','4']);
 assert.equal(await main.getByText(/marks a rank that candidates share/).count(),0);
 plainRanks=false;

 // Create form: refusals in words, before sending.
 await page.goto(base+'/org/contests');
 await page.getByRole('button',{name:/New contest/}).first().click();
 await page.getByLabel('Title').fill('दौर');
 await page.getByText('Add at least one Latin letter or digit to the title.').waitFor();
 const create=page.getByRole('button',{name:'Create contest'});
 assert(await create.isDisabled());
 await page.getByLabel('Title').fill('Derive दौर');
 assert(await create.isEnabled());
 await page.getByText('ICPC',{exact:true}).click();
 await page.getByLabel('Penalty per wrong attempt (minutes)').fill('2.5');
 await page.getByText('The penalty must be a whole number of minutes from 0 to 240.').waitFor();
 assert(await create.isDisabled());
 await shot('create-penalty');
 assert.deepEqual(errors,[]);
 console.log('PASS: verification status, publish block, freeze, problem edits, shared ranks and refusals');
}finally{await browser.close();}

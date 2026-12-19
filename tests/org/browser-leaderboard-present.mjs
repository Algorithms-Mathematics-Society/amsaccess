// Run only against an isolated server: all API reads are mocked and writes forbidden.
// Covers the full-screen "Present" overlay: top 10, fit at projector sizes, partner mark, exits.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.env.ORG_TEST_URL || 'http://localhost:3124';
const browser=await chromium.launch({headless:true,args:['--no-sandbox'],executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH});
const SIZES=[[1920,1080],[1600,900],[1366,768],[1280,720]];
const LONG_NAME='Venkatanarasimharajuvaripeta Subrahmanyeswara Lakshminarayana Krishnamoorthy Iyer';
const LONG_COLLEGE='Indian Institute of Information Technology, Design and Manufacturing, Kancheepuram, Department of Computer Science and Engineering';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,message){for(let i=0;i<160;i++){if(await fn())return;await wait(25);}throw new Error(message||'Condition not reached');}

// Best first, in the order the API returns them. The long values sit inside the top 10.
const people=Array.from({length:25},(_,i)=>{
 const n=String(i+1).padStart(2,'0');
 const solved=Math.max(0,6-Math.floor(i/4));
 return {
  row:{rank:i+1,user_uid:`u${n}`,username:`cand${n}`,display_name:i===3?LONG_NAME:`Candidate ${n}`,solved,score:2500-i*100,partial:0,penalty:60+i*7,
   cells:{A:{label:'A',attempts:1,solved:solved>0,partial:solved>0?1:0,penalty_minutes:10+i,solved_at_minutes:solved>0?10+i:null}}},
  participant:{user_uid:`u${n}`,login_id:`cand${n}`,display_name:i===3?LONG_NAME:`Candidate ${n}`,revoked:false,last_login_at:null,has_passphrase:true,email:`cand${n}@example.test`,mail_status:'',college:i===4?LONG_COLLEGE:'Test College',device_os:'Linux'},
 };
});

async function scenario({title,count,unsolved=false},run){
 const state={frozen:false,fail:false};
 const context=await browser.newContext({viewport:{width:1280,height:720}});
 try{
  await context.addCookies([{name:'ams_session',value:`test.${Math.floor(Date.now()/1000)+3600}.test`,url:base}]);
  // Always refuse fullscreen, so the overlay is proven to work without it.
  await context.addInitScript(()=>{Element.prototype.requestFullscreen=()=>Promise.reject(new TypeError('Fullscreen refused'));});
  const page=await context.newPage();page.setDefaultTimeout(8000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const shown=people.slice(0,count).map((p,i)=>unsolved?{...p,row:{...p.row,solved:0,score:0,penalty:0,cells:{A:{label:'A',attempts:i<8?2:0,solved:false,partial:0,penalty_minutes:0,solved_at_minutes:null}}}}:p);
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin!==base)return route.abort();
   if(!url.pathname.startsWith('/api/'))return route.continue();
   const ok=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)}).catch(()=>{});
   if(route.request().method()!=='GET'){errors.push('Unexpected write '+url.pathname);return ok({error:'Unexpected write'},500);}
   if(url.pathname==='/api/auth/me')return ok({role:'admin'});
   if(url.pathname==='/api/org/support')return ok({items:[],has_more:false});
   if(url.pathname==='/api/org/contests/a')return ok({uid:'a',title,slug:'test',description:'',visibility:'private',status:'running',starts_at:'2026-01-01',ends_at:'2027-01-01',is_practice:false,invite_code:null,problems:[],joined:false,frozen:false});
   if(url.pathname.endsWith('/submissions/summary'))return ok({total:0,pending:0,verdicts:{}});
   if(url.pathname.endsWith('/submissions'))return ok([]);
   if(url.pathname.endsWith('/participants'))return ok(shown.map(p=>p.participant));
   if(url.pathname.endsWith('/scoreboard'))return state.fail?ok({error:'Unavailable'},503):ok({contest_uid:'a',rows:shown.map(p=>p.row),frozen:state.frozen,generated_at:new Date().toISOString()});
   // Everyone entered, so the console's entrants-first order is the fixture's order.
   if(url.pathname.endsWith('/invigilation'))return ok(url.searchParams.get('view')==='sessions'?shown.map(p=>({user_uid:p.row.user_uid,started_at:'2026-10-23T10:00:00Z'})):[]);
   if(url.pathname.endsWith('/team-round/teams'))return ok([]);
   errors.push('Unexpected API '+url.pathname);return ok({error:'Unmocked request'},500);
  });
  await page.goto(base+'/org/contests/a#leaderboard');
  if(count)await page.getByRole('button',{name:'Candidate 01 \u2014 Entered this contest',exact:true}).waitFor();
  else await page.getByText('No leaderboard entries yet.',{exact:true}).waitFor();
  await run({
   page,
   state,
   shown,
   present:page.getByRole('button',{name:'Present',exact:true}),
   overlay:page.getByTestId('leaderboard-present'),
  });
  assert.deepEqual(errors,[]);
 }finally{await context.close();}
}

const measure=overlay=>overlay.evaluate(el=>{
 const box=node=>{const r=node.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,height:r.height,width:r.width};};
 return {
  viewport:{width:window.innerWidth,height:window.innerHeight},
  scroll:{width:el.scrollWidth,height:el.scrollHeight,clientWidth:el.clientWidth,clientHeight:el.clientHeight},
  overlay:box(el),
  rows:[...el.querySelectorAll('[data-present-row]')].map(box),
  open:[...el.querySelectorAll('[data-present-open]')].map(box),
  room:[...el.querySelectorAll('[data-present-room]')].map(box),
  partners:[...el.querySelectorAll('[data-present-partner]')].map(box),
 };
});
/** Resize, then read the layout once fonts are in and any entrance motion has settled. */
async function layoutAt(page,overlay,[width,height]){
 await page.setViewportSize({width,height});
 await page.evaluate(async()=>{await document.fonts.ready;});
 let last='',same=0,layout;
 await until(async()=>{
  layout=await measure(overlay);
  const key=JSON.stringify(layout);
  same=key===last?same+1:0;last=key;
  return layout.viewport.width===width&&layout.viewport.height===height&&same>=6;
 },`Overlay layout never settled at ${width}x${height}`);
 return layout;
}
const overlaps=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>0.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>0.5;
function assertFits(layout,size,rowCount,partnerCount){
 const at=size.join('x');
 const {viewport,scroll,rows,open:openRows,room,partners}=layout;
 assert.equal(rows.length,rowCount,`${at}: row count`);
 assert.equal(openRows.length,10-rowCount,`${at}: open places`);
 assert.equal(partners.length,partnerCount,`${at}: partner count`);
 const blocks=[...rows.map((box,i)=>({name:`row ${i+1}`,box})),...openRows.map((box,i)=>({name:`open place ${i+1}`,box})),...room.map(box=>({name:'room',box})),...partners.map(box=>({name:'partner',box}))];
 for(const {name,box} of blocks){
  assert(box.width>0&&box.height>0,`${at}: ${name} has no size`);
  assert(box.left>=-0.5&&box.top>=-0.5&&box.right<=viewport.width+0.5&&box.bottom<=viewport.height+0.5,`${at}: ${name} leaves the viewport ${JSON.stringify(box)}`);
 }
 for(let i=0;i<blocks.length;i++)for(let j=i+1;j<blocks.length;j++)
  assert(!overlaps(blocks[i].box,blocks[j].box),`${at}: ${blocks[i].name} overlaps ${blocks[j].name}`);
 assert(scroll.width<=scroll.clientWidth,`${at}: horizontal overflow ${scroll.width} > ${scroll.clientWidth}`);
 assert(scroll.height<=scroll.clientHeight,`${at}: vertical overflow ${scroll.height} > ${scroll.clientHeight}`);
}
async function open({present,overlay}){
 await present.click();
 await overlay.waitFor();
 assert.equal(await overlay.getAttribute('role'),'dialog');
}
async function assertClosed({page,present,overlay,shown}){
 await overlay.waitFor({state:'detached'});
 assert.equal(await page.locator('tbody tr').count(),shown.length,'original table keeps its rows');
 await until(()=>present.evaluate(el=>el===document.activeElement),'Present did not get focus back');
}
const trimmed=values=>values.map(x=>x.trim());

try{
 const tenRowHeights=new Map();
 await scenario({title:'Ascent Finale',count:25},async ctx=>{
  const {page,overlay,shown}=ctx;
  await open(ctx);
  const top=shown.slice(0,10).map(p=>p.row);
  assert.equal(await overlay.locator('[data-present-row]').count(),10);
  const names=trimmed(await overlay.locator('[data-present-row] [data-present-name]').allTextContents());
  assert.equal(names[0],people[0].row.display_name,'rank 1 comes first');
  assert.deepEqual(names,top.map(r=>r.display_name),'top 10 in standings order');
  assert.deepEqual((await overlay.locator('[data-present-row] [data-present-rank]').allTextContents()).map(x=>Number(x.replace(/\D/g,''))),top.map(r=>r.rank));
  const logo=overlay.locator('[data-present-partner] img');
  assert.equal(await logo.getAttribute('alt'),'Jane Street');
  await until(()=>logo.evaluate(img=>img.complete&&img.naturalWidth>0),'Partner image did not load');
  for(const size of SIZES){
   const layout=await layoutAt(page,overlay,size);
   assertFits(layout,size,10,1);
   tenRowHeights.set(size.join('x'),layout.rows.map(r=>r.height));
  }
  await page.keyboard.press('Escape');
  await assertClosed(ctx);
  await open(ctx);
  await overlay.getByRole('button',{name:'Exit presentation',exact:true}).click();
  await assertClosed(ctx);
 });

 await scenario({title:'Monthly Challenge',count:25},async ctx=>{
  await open(ctx);
  assert.equal(await ctx.page.locator('[data-present-partner]').count(),0,'no partner on other contests');
  for(const size of SIZES)assertFits(await layoutAt(ctx.page,ctx.overlay,size),size,10,0);
  await ctx.page.keyboard.press('Escape');
  await assertClosed(ctx);
 });

 await scenario({title:'Ascent Finale',count:3},async ctx=>{
  await open(ctx);
  for(const size of SIZES){
   const layout=await layoutAt(ctx.page,ctx.overlay,size);
   assertFits(layout,size,3,1);
   layout.rows.forEach((row,i)=>{
    const expected=tenRowHeights.get(size.join('x'))[i];
    assert(Math.abs(row.height-expected)<=2,`${size.join('x')}: row ${i+1} is ${row.height}px with 3 rows, ${expected}px with 10`);
   });
  }
 });

 await scenario({title:'Ascent Finale',count:25},async ctx=>{
  const {page,overlay,state}=ctx;
  // The panel re-reads when the window regains focus, so no 20 s wait.
  const reread=async()=>{await wait(1200);const done=page.waitForResponse(r=>r.url().includes('/scoreboard'),{timeout:30000});await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await done;};
  await open(ctx);
  await overlay.getByRole('heading',{name:'Live standings',exact:true}).waitFor();
  const updated=overlay.locator('[data-present-updated]');
  assert.match(await updated.innerText(),/^Updated \d/);
  for(const size of SIZES){
   await page.setViewportSize({width:size[0],height:size[1]});
   const [note,last]=[await updated.boundingBox(),await overlay.locator('[data-present-row]').last().boundingBox()];
   assert(last.y+last.height<=note.y+0.5,`${size.join('x')}: last row reaches the updated time`);
   assert(note.y+note.height<=size[1],`${size.join('x')}: updated time leaves the viewport`);
  }
  state.fail=true;await reread();
  await until(async()=>/^Not updating/.test(await updated.innerText()),'A failed read was not shown');
  assert.equal(await overlay.locator('[data-present-row]').count(),10,'a failed read keeps the last standings');
  state.fail=false;state.frozen=true;await reread();
  await overlay.getByText('Standings are frozen.',{exact:true}).waitFor({timeout:30000});
  assert.equal(await overlay.locator('[data-present-row]').count(),0,'a freeze hides live standings');
  assert.equal(await updated.count(),0);
 });

 await scenario({title:'Ascent Finale',count:25,unsolved:true},async ctx=>{
  const {overlay,shown}=ctx;
  await open(ctx);
  await overlay.getByText('First solve takes this place',{exact:true}).waitFor();
  for(const size of SIZES)assertFits(await layoutAt(ctx.page,overlay,size),size,0,1);
  await overlay.getByText('25 started \u00b7 16 attempts',{exact:true}).waitFor();
  for(const [dot,n] of [['scored',0],['tried',8],['started',17]])assert.equal(await overlay.locator(`[data-dot=${dot}]`).count(),n,`${dot} dots`);
  const text=await overlay.innerText();
  for(const p of shown)assert(!text.includes(p.row.display_name),'nobody is named before a solve');
 });

 let emptyState='not offered';
 await scenario({title:'Ascent Finale',count:0},async ctx=>{
  if(!(await ctx.present.count())||!(await ctx.present.isEnabled()))return;
  await open(ctx);
  await ctx.overlay.getByText('First solve takes this place',{exact:true}).waitFor();
  for(const size of SIZES)assertFits(await layoutAt(ctx.page,ctx.overlay,size),size,0,1);
  assert.equal(await ctx.overlay.locator('[data-present-room]').count(),0,'nobody started, no dots');
  emptyState='shown';
 });
 console.log(`PASS: top 10 in order, open places before a solve, freeze hidden, failed reads marked, fits four projector sizes, partner only on Ascent, Escape and button exits restore focus, short board keeps row height, empty state ${emptyState}`);
}finally{await browser.close();}

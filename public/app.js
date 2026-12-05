const SAMPLES={
a:`Sat Jan 10 (sample)
Arrivals
 - Site 3, Marcus Tran, 3:30 PM, 30 amp, 24 ft camper. balance due $120
 - Site 15, Priya & Joe Nandakumar, around 1, 50 amp 36 ft motorhome, paid
 - Cabin 2, Hollis, 4 PM, paid
Departures
 - Site 3, Beck, 11 AM. paid
 - Cabin 2, Alvarez, 11 AM. Said they broke the screen door
 - Site 8, Kowalczyk, 10, $15 firewood unpaid
Notes: fire ring at 15 cracked. Sewer cap missing site 3.`,
b:`Fri Jan 16 (sample)
Arrivals
 - Site 7, Dana Whitfield, 12:30 PM, 50 amp, 40 ft fifth wheel. balance due $85
 - Site 11, Lee, ~2pm, 30 amp, tent trailer, paid
Departures
 - Site 7, Garza, 11:30 AM, paid
 - Site 4, Okafor, 9 AM. $40 late rent due
 - Site 11, Patel, 1 PM, paid
Notes: Water line leak by site 4 pedestal. Gate code changes Monday, tell arrivals.`,
c:`random scribbles
nothing useful here
call back about the thing`};
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
document.querySelectorAll('[data-i]').forEach(e=>{e.insertAdjacentHTML('afterbegin',I(e.dataset.i))});
const setThemeIcon=()=>{$('#theme').innerHTML=I(document.documentElement.dataset.theme==='dark'?'sun':'moon')};setThemeIcon();
$('#theme').onclick=()=>{toggleTheme();setThemeIcon()};
const STEPS=[['send','page','Send notes'],['receive','server','Receive'],['save_note','database','Save notes'],['parse','server','Read notes'],['weather','outside','Check weather'],['build','server','Build list'],['save_run','database','Save run'],['render','page','Show list']];
const LAYER={page:['monitor','Page'],server:['server','Server'],database:['database','Database'],outside:['cloud-sun','Outside service']};
const SICON={pending:'circle-dashed',run:'loader-circle',ok:'check',warning:'triangle-alert',recovered:'triangle-alert',failed:'x'};
const flow=$('#flow');let doneCount=0;
function setMode(txt,kind){const m=$('#mode');m.className='chip'+(kind?' chip-'+kind:'');m.innerHTML='<span class="dot"></span>'+esc(txt)}
function progress(){const p=$('#prog');const n=flow.querySelectorAll('.s-ok,.s-warning,.s-recovered,.s-failed').length;p.querySelector('i').style.width=(100*n/STEPS.length)+'%';
 p.className='progress'+(flow.querySelector('.s-failed')?' bad':flow.querySelector('.s-warning,.s-recovered')?' warn':'')}
function reset(){flow.innerHTML='';for(const[id,l,n] of STEPS){const li=document.createElement('li');li.className='step s-pending';li.id='b_'+id;
 li.innerHTML=`<div class="node">${I(SICON.pending)}</div><div class="step-body"><div class="step-title">${n}<span class="layer">${I(LAYER[l][0])}${LAYER[l][1]}</span></div><div class="step-detail">Not run yet</div></div><div class="ms"></div>`;flow.appendChild(li)}
 $('#ptotal').textContent='';progress()}
reset();
function mark(id,cls,detail,ms){const b=document.getElementById('b_'+id);if(!b)return;b.className='step s-'+cls+' flash';b.querySelector('.node').innerHTML=I(SICON[cls]||'check',cls==='run'?'spin':'');
 if(detail!=null)b.querySelector('.step-detail').textContent=detail;if(ms!=null)b.querySelector('.ms').textContent=ms+' ms';progress()}
const notes=$('#notes');notes.value=SAMPLES.a;
document.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{notes.value=SAMPLES[b.dataset.s];document.querySelectorAll('[data-s]').forEach(x=>x.setAttribute('aria-pressed',x===b))});
let SPEED='med';document.querySelectorAll('#speed button').forEach(b=>b.onclick=()=>{SPEED=b.dataset.v;document.querySelectorAll('#speed button').forEach(x=>x.setAttribute('aria-pressed',x===b))});
// Owner and priority chips come from fixed rules (shown on the page), not from a model.
const OWN={hk:['Housekeeping','user'],fd:['Front desk','user'],mt:['Maintenance','wrench'],mg:['Manager','user']};
const own=k=>`<span class="chip">${I(OWN[k][1])}${OWN[k][0]}</span>`;
const pri=p=>p==='high'?`<span class="chip chip-bad">${I('flag')}High</span>`:p==='check'?`<span class="chip chip-info">${I('circle-help')}Check</span>`:`<span class="chip">Normal</span>`;
const unit=u=>`<span class="unit">${esc(u)}</span>`;
function group(title,icon,items,emptyText){return `<section class="card group fade-in"><div class="card-head"><h3 class="card-title">${I(icon)}${title}</h3><span class="count">${items.length}</span></div>${items.length?`<div class="items">${items.join('')}</div>`:`<div class="group-empty">${emptyText}</div>`}</section>`}
function emptyState(){$('#out').innerHTML=`<div class="card"><div class="empty"><div class="empty-icon">${I('clipboard-list')}</div><h3>No work list yet</h3><p>Pick a sample day and press Build work list. Or replay a saved run to watch it step by step.</p></div></div>`;$('#restitle').hidden=true}
function loadingState(){$('#out').innerHTML=`<div class="stats">${'<div class="card stat"><div class="skel" style="height:14px;width:60%"></div><div class="skel" style="height:28px;width:40%;margin-top:12px"></div></div>'.repeat(5)}</div><div class="groups">${'<div class="card"><div class="card-head"><div class="skel" style="height:14px;width:30%"></div></div><div class="skel skel-item"></div><div class="skel skel-item"></div></div>'.repeat(2)}</div>`}
emptyState();
function renderList(l){const o=$('#out');
 if(!l){o.innerHTML=`<div class="card"><div class="empty"><div class="empty-icon" style="color:var(--bad);background:var(--bad-soft);border-color:var(--bad-border)">${I('circle-x')}</div><h3>No work list: the run stopped</h3><p>The diagram shows which step failed and why. The failed run is still saved, so it can be replayed.</p></div></div>`;$('#restitle').hidden=true;return}
 const owed=l.payments.reduce((a,b)=>a+b.amount,0);
 $('#restitle').hidden=false;$('#restitle').innerHTML=I('file-text')+esc(l.title);
 const stat=(k,v,ic,hl)=>`<div class="card stat${hl?' hl':''}"><div class="stat-label">${I(ic)}${k}</div><div class="stat-value">${v}</div></div>`;
 const tight=l.turnovers.filter(t=>t.flag).length;
 o.innerHTML=`<div class="stats fade-in">${stat('Arrivals',l.counts.arrivals,'log-in')}${stat('Departures',l.counts.departures,'log-out')}${stat('Turnovers',l.counts.turnovers,'refresh-cw',tight)}${stat('Payments due','$'+owed,'wallet')}${stat('Questions',l.questions.length,'circle-help')}</div>
 <div class="groups">
 ${group('Turnovers','refresh-cw',l.turnovers.map(t=>`<div class="item"><div class="item-top">${unit(t.unit)}${t.flag?`<span class="chip chip-bad">${I('triangle-alert')}${esc(t.flag)}</span>`:''}${pri(t.flag?'high':'normal')}${own('hk')}</div><div class="item-text">${esc(t.out)}${t.check?' ('+esc(t.check)+')':''}<span class="arrow">→</span>${esc(t.in)}</div><div class="item-sub">${esc(t.win)}</div></div>`),'No site turns over today.')}
 ${group('Payments due','wallet',l.payments.map(p=>`<div class="item"><div class="item-top">${unit(p.unit)}${pri('normal')}${own('fd')}</div><div class="item-text">${esc(p.name)} owes <span class="money">$${p.amount}</span> (${esc(p.what)})</div><div class="item-sub">Collect ${esc(p.when)}</div></div>`),'Nothing owed today.')}
 ${group('Maintenance and notices','wrench',l.maint.map(m=>`<div class="item"><div class="item-top">${unit(m.unit)}${m.when?`<span class="chip chip-warn">${I('cloud-sun')}${esc(m.when)}</span>`:''}${pri(m.when?'high':'normal')}${own('mt')}</div><div class="item-text">${esc(m.note)}</div></div>`),'No fixes or notices.')}
 ${group('Departures','log-out',l.departures.map(d=>`<div class="item"><div class="item-top">${unit(d.unit)}<span class="chip">${I('timer')}${d.time?esc(d.time.label):'time not given'}</span>${pri('normal')}${own('hk')}</div><div class="item-text">${esc(d.name)}${d.extras?', '+esc(d.extras):''}</div><div class="item-sub">Check site, hookups and pet mess.</div></div>`),'No other departures.')}
 ${group('Arrivals','log-in',l.arrivals.map(a=>`<div class="item"><div class="item-top">${unit(a.unit)}<span class="chip">${I('timer')}${a.time?esc(a.time.label):'time not given'}</span>${a.paid?`<span class="chip chip-ok">${I('check')}Paid</span>`:''}${own('fd')}</div><div class="item-text">${esc(a.name)}${a.extras?', '+esc(a.extras):''}</div></div>`),'No arrivals.')}
 ${group('Questions','circle-help',l.questions.map(q=>`<div class="item"><div class="item-top">${pri('check')}${own('mg')}</div><div class="item-text">${esc(q)}</div></div>`),'No open questions.')}
 </div><p class="rule-note">Owner and priority chips follow fixed rules: turnovers and departures go to housekeeping, payments and arrivals to the front desk, fixes to maintenance. High = a TIGHT or CONFLICT turnover, or an outdoor fix to do before afternoon rain.</p>`}
function applyEvent(e){if(e.type==='start')mark(e.step,'run','Working…');else if(e.type==='done')mark(e.step,e.status,e.detail,e.ms)}
const go=$('#go'),st=$('#status');
go.onclick=async()=>{go.disabled=true;go.querySelector('.go-l').textContent='Running…';reset();loadingState();setMode('Live run','accent');
 if(innerWidth<960)$('#flowcard').scrollIntoView({behavior:'smooth',block:'start'});
 const t0=performance.now();mark('send','run','Sending…');
 try{const r=await fetch('/api/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({notes:notes.value,breakWeather:$('#brk').checked})});
  mark('send','ok',`Sent ${notes.value.length} characters`,Math.round(performance.now()-t0));
  const rd=r.body.getReader();const dec=new TextDecoder();let buf='',end=null;
  for(;;){const{value,done}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});let i;while((i=buf.indexOf('\n'))>=0){const line=buf.slice(0,i);buf=buf.slice(i+1);if(!line.trim())continue;const e=JSON.parse(line);if(e.type==='end')end=e;else applyEvent(e)}}
  const r0=performance.now();if(end&&end.list){renderList(end.list);mark('render','ok',`Showed ${end.list.counts.arrivals+end.list.counts.departures} reservations and ${end.list.questions.length} questions`,Math.round(performance.now()-r0))}else{renderList(null);mark('render','failed','Nothing to show: an earlier step failed',0)}
  const total=Math.round(performance.now()-t0);$('#ptotal').textContent=total+' ms total';
  st.textContent=end?`Run #${end.runId??'?'} finished: ${end.status}. Total ${total} ms from click to list.`:'The stream ended early.';
  setMode(end&&end.status==='ok'?(flow.querySelector('.s-recovered,.s-warning')?'Finished with a recovery':'Finished'):'Run stopped',end&&end.status==='ok'?(flow.querySelector('.s-recovered,.s-warning')?'warn':'ok'):'bad');
 }catch(err){mark('send','failed','Could not reach the server: '+err.message);st.textContent='Run failed before reaching the server.';setMode('Run failed','bad');renderList(null)}
 go.disabled=false;go.querySelector('.go-l').textContent='Build work list';loadRecent()};
let RID=null;
$('#replay').onclick=async()=>{const rb=$('#replay');rb.disabled=true;try{const r=await fetch('/api/run'+(RID?'?id='+RID:''));const j=await r.json();RID=null;if(!j.run){st.textContent='No runs saved yet.';return}
 reset();const run=j.run;setMode(`Replay of run #${run.id}`,'info');renderList(run.work_list);
 const sp={slow:900,med:550,fast:250}[SPEED];
 mark('send','ok','Sent from the page (page timings are not saved)',null);
 for(const e of run.events){if(e.type==='end')continue;await new Promise(z=>setTimeout(z,sp));applyEvent(e)}
 await new Promise(z=>setTimeout(z,sp));if(run.work_list)mark('render','ok','Showed the list',null);else mark('render','failed','Nothing to show',null);
 $('#ptotal').textContent=run.total_ms+' ms on server';
 st.textContent=`Replayed run #${run.id} (${run.status}, ${run.total_ms} ms on the server, saved ${run.created_et}). Replay waits ${sp} ms between events; the ms on each step are the real ones.`}
 finally{rb.disabled=false}};
async function loadRecent(){const el=$('#recent');try{const j=await (await fetch('/api/run')).json();
 el.innerHTML='<span class="faint" style="font-size:var(--t-sm);margin-right:4px">Recent runs</span>'+j.recent.map(x=>`<button data-id="${x.id}" title="Replay run #${x.id}"><span class="dot ${x.status==='ok'?'ok':'failed'}"></span>#${x.id} · ${x.total_ms} ms</button>`).join('');
 el.querySelectorAll('[data-id]').forEach(a=>a.onclick=()=>{RID=a.dataset.id;$('#replay').click()})}catch(e){el.innerHTML='<span class="faint" style="font-size:var(--t-sm)">Recent runs could not load.</span>'}}
const el0=$('#recent');el0.innerHTML='<span class="skel" style="display:inline-block;height:24px;width:220px"></span>';
loadRecent();

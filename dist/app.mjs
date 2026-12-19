import {Lab,INDIVIDUAL_LIMIT,money,evidencePacket,THRESHOLD,WINDOW_MS} from './engine.mjs';
import {runBenchmark,SCENARIOS} from './benchmark.mjs';
let benchmarkResult=null,gemLastSuccess=null;
const lab=new Lab();const root=document.getElementById('mainContent');let page='overview',running=false,timer=null,selected=null,filter='All',query='',nodeInfo='',graphNodes=[],gemConnected=false,gemModel='',gemModels=[],gemBusy=false,gemMessage='',generation=0,toastTimer;
const $=s=>document.querySelector(s);
import {esc,time,stamp,reportSections} from './report.mjs';

const status=(v)=>'<span class="status '+({Flagged:'red','Simulated hold':'amber',Processed:'green',Open:'red',Held:'amber',Escalated:'blue',Cleared:'green'}[v]||'')+'">'+esc(v)+'</span>';
const btn=(label,action,cls='',disabled=false)=>'<button class="button '+cls+'" data-action="'+action+'" '+(disabled?'disabled':'')+'>'+label+'</button>';
const headline=(eyebrow,title,description,actions='')=>'<div class="heading"><div><p class="eyebrow">'+eyebrow+'</p><h1>'+title+'</h1><p>'+description+'</p></div><div class="btns">'+actions+'</div></div>';
const metric=(label,v,detail,cls='',icon='')=>'<div class="metric"><div class="label">'+label+'<span class="metric-icon">'+icon+'</span></div><div class="value '+cls+'">'+v+'</div><div class="detail">'+detail+'</div></div>';
const panel=(title,description,body,extra='')=>'<section class="panel"><div class="panel-head"><div><h2>'+title+'</h2><p>'+description+'</p></div>'+extra+'</div>'+body+'</section>';
const showToast=m=>{const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),3500)};
function seed(){lab.reset();for(let i=0;i<18;i++)lab.step();selected=null;nodeInfo='';}
seed();
function switchPage(p){page=p;nodeInfo='';if(p==='cases'&&!selected)selected=lab.cases[0]?.id||null;render();}
function setRunning(v){running=v;clearInterval(timer);if(v)timer=setInterval(()=>{lab.step();updateLive()},1150);render()}
function updateLive(){if(page==='benchmarks'){updateHeader();return}if(page==='settings'){updateHeader();$('#comparison').innerHTML=comparison(lab.metrics());return}if((page==='ledger'&&document.activeElement?.id==='search')){updateHeader();return;}render()}
function updateHeader(){
  $('#caseBadge').textContent=lab.cases.length;
  $('#liveFlag').className='live-status '+(running?'':'paused');
  $('#liveFlag').innerHTML='<i class="dot"></i> '+(running?'Stream active':'Stream paused');
  $('#gemFlag').className='gem-status '+(gemConnected?'connected':'');
  $('#gemFlag').textContent=gemConnected?(gemLastSuccess?'✧ Gemini response verified':'✧ Gemini models available'):gemBusy?'✧ Checking Gemini…':'✧ Gemini not connected';
}
function render(){
  updateHeader();document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.page===page));
  $('#crumb').textContent={overview:'Live monitor',cases:'Investigations',ledger:'Transaction ledger',audit:'Audit trail',settings:'Gemini settings',benchmarks:'Model evaluation'}[page];
  if(page==='overview')overview();else if(page==='cases')cases();else if(page==='ledger')ledger();else if(page==='audit')audit();else if(page==='benchmarks')benchmarks();else settings();
  if($('#network'))drawGraph();
}
function graphPanel(c){
  return panel('Entity relationship graph',c?esc(c.id)+' · '+esc(c.beneficiary)+' · '+c.evidence.accounts.length+' connected accounts':'Latest transaction connections · awaiting coordinated signals','<canvas id="network" aria-label="Graph of accounts, shared devices, network identifiers and beneficiaries" role="img"></canvas><div class="legend"><span><i style="background:#83afff"></i> Account</span><span><i style="background:#57e0c4"></i> Device / network</span><span><i style="background:#ff858a"></i> Flagged beneficiary</span><span><i style="background:#b7a5ef"></i> Beneficiary</span></div><div class="graph-footer" id="graphInfo">'+'Gold marks the newest transfer when visible. Select a node to trace transactions. Up to 8 accounts, 5 shared identifiers and 8 recipients are displayed; the ledger retains all evidence.'+'</div>',c?'<span class="status red">'+c.evidence.risk+' / 100 risk points</span>':'<span class="status green">Monitoring</span>');
}
function overviewCase(){return lab.pending.length&&!lab.transactions[0]?.caseId?null:lab.cases[0]}
function overview(){
  const m=lab.metrics(), c=lab.cases[0];
  root.innerHTML=headline('Threat intelligence / live lab','Operations overview','Monitor synthetic financial activity and uncover related suspicious transactions.',btn(running?'Pause stream':'Start stream','stream','primary')+btn('Step event','step')+btn('Reset lab','reset','ghost'))+
  '<div class="metrics">'+metric('Processed transactions',m.total,'Synthetic events ingested','','▤')+metric('Transaction volume',money(m.volume),'Total simulated volume','','₹')+metric('Flagged transactions',m.flagged,m.held+' under simulated hold','red','!')+metric('Network investigations',m.cases,m.open+' open for review','mint','◎')+'</div>'+
  (c?'<div class="case-strip"><div><strong>Latest detection: '+esc(c.id)+' · '+c.evidence.accounts.length+' linked accounts</strong><p>'+esc(c.beneficiary)+' · '+money(c.evidence.total)+' associated volume · '+esc(c.status)+'</p></div>'+btn('Open investigation','latest','primary')+'</div>':'')+
  '<div class="workspace">'+graphPanel(overviewCase())+panel('Simulation controls','Trigger reproducible test traffic','<div class="scenario-list"><div class="scenario-box"><h3>Coordinated network</h3><p>Six accounts with shared identifiers and a common recipient. The detector evaluates each event as it arrives.</p>'+btn('Inject coordinated scenario','attack','danger',!!lab.pending.length)+'</div><div class="scenario-box"><h3>Legitimate control</h3><p>Six unrelated accounts pay a common merchant. Compare whether shared recipient alone raises a case.</p>'+btn('Inject legitimate scenario','legitimate','',!!lab.pending.length)+'</div><div class="scenario-box"><h3>Additional scenarios</h3><div class="btns">'+[['split','Split recipients'],['bridge','Linked multi-recipient network'],['burst','IP burst'],['office','Shared office IP'],['office-equal','Office similar amounts'],['managed-terminal','Known shared terminal'],['ambiguous-terminal','Unknown shared terminal'],['isolated','Isolated suspicious events'],['large','Large legitimate payments']].map(([key,label])=>btn(label,key,'small',!!lab.pending.length)).join('')+'</div></div><div class="scenario-box"><h3>Stream status</h3><p>Every event advances the simulated clock by 2 seconds. Detection scans a 120-second window.</p><span class="status '+(running?'green':'')+'">'+(running?'Running':'Paused')+'</span><div class="queue">'+lab.pending.length+' scenario events remaining</div></div></div>')+'</div>'+
  panel('Transaction activity','Newest 8 events · updated as traffic arrives',txTable(lab.transactions.slice(0,8)),btn('Full ledger','ledger','small ghost'));
}
function txTable(txs,truth=false){
  if(!txs.length)return '<div class="empty">No matching transactions.</div>';
  return '<div class="table-wrap"><table><thead><tr><th>Transaction</th><th>Source</th><th>Recipient</th><th>Device / IP</th><th>First alert delay</th><th>Amount</th><th>Time</th><th>Status</th>'+(truth?'<th>Scenario truth</th>':'')+'<th>Case</th></tr></thead><tbody>'+txs.map(t=>'<tr><td><strong class="mono">'+esc(t.id)+'</strong></td><td>'+esc(t.account)+'</td><td>'+esc(t.beneficiary)+'</td><td>'+esc(t.device)+' / '+esc(t.ip)+(t.deviceClass==='managed-shared'||t.ipClass==='managed-shared'?'<small class="managed-tag">Known shared infrastructure</small>':'')+'</td><td>'+(t.detectedAt==null?'—':(t.detectedAt-t.time)/1000+' s')+'</td><td class="r"><strong>'+money(t.amount)+'</strong></td><td class="mono">'+time(t.time)+'</td><td>'+status(t.status)+'</td>'+(truth?'<td>'+esc(t.truth?'Suspicious':'Legitimate')+'</td>':'')+'<td>'+(t.caseId?'<button class="link" data-case="'+esc(t.caseId)+'">'+esc(t.caseId)+'</button>':'—')+'</td></tr>').join('')+'</tbody></table></div>'
}
function drawGraph(){
  const canvas=$('#network');if(!canvas)return;const ctx=canvas.getContext('2d');const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr);
  ctx.fillStyle='#0d1827';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#203149';ctx.lineWidth=.5;
  for(let x=20;x<w;x+=25){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke()}
  for(let y=20;y<h;y+=25){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
  const c=page==='cases'?lab.cases.find(x=>x.id===selected):overviewCase();
  const transactions=c?c.evidence.txs:lab.transactions.slice(0,6);
  const accounts=[...new Set(transactions.map(t=>t.account))].slice(0,8), beneficiaries=[...new Set(transactions.map(t=>t.beneficiary))].slice(0,8);
  const shared=[...new Set(transactions.flatMap(t=>[t.device,t.ip]))].filter(id=>new Set(transactions.filter(t=>t.device===id||t.ip===id).map(t=>t.account)).size>=2).slice(0,5);
  const nodeMap=new Map();const place=(ids,x,color,type)=>ids.forEach((id,i)=>{const y=51+((h-94)*(i+.5)/ids.length);nodeMap.set(id,{id,x,y,color,type})});
  const has=shared.length>0;place(accounts,w*.21,'#83afff','Account');place(shared,w*.50,'#57e0c4','Shared identifier');place(beneficiaries,w*.80,c?'#ff858a':'#b7a5ef','Beneficiary');
  const edge=(a,b,color,dashed=false)=>{const n=nodeMap.get(a),m=nodeMap.get(b);if(!n||!m)return;ctx.strokeStyle=color;ctx.lineWidth=dashed?1.5:1.8;ctx.setLineDash(dashed?[4,5]:[]);ctx.beginPath();ctx.moveTo(n.x,n.y);ctx.bezierCurveTo((n.x+m.x)/2,n.y,(n.x+m.x)/2,m.y,m.x,m.y);ctx.stroke();ctx.setLineDash([])};
  for(const t of transactions){edge(t.account,t.beneficiary,t===lab.transactions[0]?'#ffce69':c?'#a85a6c99':'#6689ae88');if(has){edge(t.account,t.device,'#57e0c49a',true);edge(t.account,t.ip,'#57e0c47d',true)}}
  ctx.font='600 10px system-ui';ctx.fillStyle='#839bb2';ctx.textAlign='center';ctx.fillText(w<420?'ACCOUNTS':'SOURCE ACCOUNTS',w*.21,23);if(has)ctx.fillText(w<420?'LINKS':'SHARED IDENTIFIERS',w*.50,23);ctx.fillText('RECIPIENTS',w*.80,23);
  graphNodes=[...nodeMap.values()];for(const n of graphNodes){
    ctx.beginPath();ctx.arc(n.x,n.y,15,0,Math.PI*2);ctx.fillStyle=n.color+'22';ctx.fill();
    ctx.beginPath();ctx.arc(n.x,n.y,9,0,Math.PI*2);ctx.fillStyle=n.color;ctx.fill();
    ctx.strokeStyle='#0d1827';ctx.lineWidth=2;ctx.stroke();
    ctx.font='600 10px system-ui';ctx.textAlign='center';ctx.fillStyle='#dbe7f7';ctx.fillText(n.id,n.x,n.y+24,w*.27);
  }
  const inspect=id=>{
    const n=nodeMap.get(id);
    if(!n){nodeInfo='';return}
    nodeInfo=id;
    const linked=transactions.filter(t=>[t.account,t.beneficiary,t.device,t.ip].includes(id));
    const footer=$('#graphInfo');
    footer.textContent=n.type+' '+id+' · '+money(linked.reduce((a,t)=>a+t.amount,0))+' · '+
      linked.map(t=>t.id+' '+t.account+' → '+t.beneficiary+' ('+t.device+' / '+t.ip+')').join(' · ');
  };
  if(nodeInfo)inspect(nodeInfo);
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect();
    const n=graphNodes.find(n=>Math.hypot(n.x-(e.clientX-r.left),n.y-(e.clientY-r.top))<22);
    if(n)inspect(n.id);
  };

}
const expandedReports=new WeakMap();
let activeRequest=null;
const failures=new WeakMap();
function investigation(c){
  const report=c.report, error=failures.get(c);
  const busy=activeRequest?.case===c;
  const action=gemConnected
    ? btn(busy?'Investigating…':error?'Retry investigation':report?'Run again':'Run Gemini investigation','investigate','primary',gemBusy)
    : btn(gemBusy?'Connecting…':'Gemini settings','settings','',gemBusy);
  let message='';
  if(busy) message='<p class="pending">Reviewing synthetic evidence with '+esc(activeRequest.model)+'…</p>';
  else if(error) message='<p class="red">'+esc(error)+'</p>';
  else if(!report) message=gemConnected?'Ready · '+esc(gemModel):esc(gemMessage);
  if(report){
    if(!expandedReports.has(report)) expandedReports.set(report,new Set([0]));
    message+='<span class="mint">'+(busy||error?'Previous report':'Review complete')+'</span> · '+esc(report.model)+' · '+(report.latencyMs/1000).toFixed(2)+' s · '+stamp(report.at);
  }
  return panel('Gemini investigation','Advisory analysis of synthetic case evidence',
    '<div class="model-state" role="status">'+message+'</div>'+
    (report?reportSections(report.text,expandedReports.get(report)):''),action);
}
root.addEventListener('toggle',event=>{
  const el=event.target;
  if(!el.matches('details[data-section]')||!el.isConnected)return;
  const report=lab.cases.find(x=>x.id===selected)?.report;
  const state=expandedReports.get(report);
  if(state) state[el.open?'add':'delete'](Number(el.dataset.section));
},true);

function progression(c){
  const events=[
    ...c.evidence.txs.map(t=>({time:t.time,label:esc(t.id)+' · '+esc(t.account),value:money(t.amount)})),
    ...c.history.map(h=>({time:h.time,label:esc(h.caseId)+' · '+h.ids.length+' scored transfers',value:h.risk+' pts',score:true}))
  ].sort((a,b)=>a.time-b.time);
  return panel('Risk progression','Recorded transfers and score updates in event order · IST',
    '<ol class="timeline">'+events.map(row=>'<li class="'+(row.score?'snapshot':'')+'"><time>'+time(row.time)+
    '</time><span>'+row.label+'</span><b>'+row.value+'</b></li>').join('')+'</ol>');
}

function riskPanel(e){
  return panel('Risk evidence','Heuristic risk points · not fraud probability',
    '<div class="panel-body"><div class="score">'+e.risk+'<small> / 100</small></div>'+
    '<div class="gauge" style="--threshold:'+THRESHOLD+'%"><div style="width:'+e.risk+'%"></div><span>Threshold '+THRESHOLD+'</span></div>'+
    '<p class="tagline">Raw score '+e.rawRisk+' · capped at 100</p><ul class="evidence">'+
    e.components.map(s=>'<li><div><strong>'+esc(s.label)+'</strong><small>'+esc(s.detail)+'</small></div><span class="points">+'+s.points+'</span></li>').join('')+
    '</ul><p class="tagline">Scored transfers · '+esc(e.scoredIds.join(', '))+'</p></div>');
}

function cases(){
  if(!lab.cases.length){root.innerHTML=headline('Case management','Investigations','Review graph-based alerts and evidence.',btn('Back to live monitor','overview','primary'))+'<section class="panel"><div class="empty"><strong>No cases yet</strong>Start a coordinated scenario from Live monitor. A case opens when the graph score reaches '+THRESHOLD+' and linking evidence exists.</div></section>';return;}
  const c=lab.cases.find(x=>x.id===selected)||lab.cases[0];selected=c.id;const e=c.evidence;
  root.innerHTML=headline('Case management','Investigations','Network-level evidence, explainable risk and analyst-controlled decisions.',btn('Live monitor','overview','ghost'))+
  '<div class="case-grid"><div class="case-list">'+lab.cases.map(x=>'<button class="case-button '+(c.id===x.id?'active':'')+'" data-case="'+esc(x.id)+'"><div class="case-t"><strong>'+esc(x.id)+'</strong>'+status(x.status)+'</div><span class="score">'+x.evidence.risk+'<small> / 100</small></span><p>'+esc(x.beneficiary)+' · '+x.evidence.accounts.length+' accounts</p><p>'+money(x.evidence.total)+' associated volume</p></button>').join('')+'</div><div>'+
  '<div class="case-strip"><div><strong>'+esc(c.id)+' · Coordinated activity candidate</strong><p>'+esc(c.beneficiary)+' · '+e.txs.length+' events · '+money(e.total)+'</p></div>'+status(c.status)+'</div>'+'<div class="review-grid"><div class="review-stack">'+
  panel('Analyst response','Actions update the simulated transaction state and append audit records','<div class="panel-body"><div class="btns">'+btn('Apply simulated hold','hold','danger',c.status==='Held')+btn('Escalate','escalate','',c.status==='Escalated')+btn('Clear case','clear','',c.status==='Cleared')+btn('Export evidence','export','ghost')+'</div><p class="tagline">The model does not execute financial actions. An analyst must explicitly choose a review action.</p></div>')+investigation(c)+'</div>'+riskPanel(e)+'</div>'+
  '<div class="review-grid section-gap">'+graphPanel(c)+progression(c)+'</div>'+

  '<div class="section-gap">'+panel('Linked transactions','Evidence preserved in the case as new events arrive',txTable(e.txs))+'</div></div></div>';
}
function ledger(){
  const txs=lab.transactions.filter(t=>(filter==='All'||t.status===filter)&&[t.id,t.account,t.beneficiary,t.caseId,t.device,t.ip].join(' ').toLowerCase().includes(query.toLowerCase()));
  root.innerHTML=headline('Event data','Transaction ledger','Inspect live synthetic events and their case assignments.',btn('Export CSV','csv','ghost')+btn(running?'Pause stream':'Start stream','stream','primary'))+panel('All transactions',txs.length+' of '+lab.transactions.length+' matching events','<div class="panel-body filter"><div style="flex:1;min-width:160px"><input id="search" type="text" placeholder="Search account, recipient, device, network or transaction" value="'+esc(query)+'"></div><select id="filter">'+['All','Processed','Flagged','Simulated hold','Cleared'].map(s=>'<option '+(filter===s?'selected':'')+'>'+s+'</option>').join('')+'</select>'+btn('Apply','filter','small')+'</div>'+txTable(txs,true));
}
function audit(){
  root.innerHTML=headline('Governance','Audit trail','Review scenario creation, network detections and simulated analyst actions.',btn('Export audit','audit-export','ghost'))+panel('Audit events',lab.audit.length+' recorded events',lab.audit.length?'<div class="table-wrap"><table><thead><tr><th>Time</th><th>Type</th><th>Event</th><th>Case</th></tr></thead><tbody>'+lab.audit.map(a=>'<tr><td class="mono">'+time(a.time)+'</td><td><span class="status">'+esc(a.type)+'</span></td><td><strong>'+esc(a.message)+'</strong></td><td>'+(a.caseId?'<button class="link" data-case="'+esc(a.caseId)+'">'+esc(a.caseId)+'</button>':'—')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty">No audit events yet. Inject a scenario or review a detected case.</div>');
}

function benchmarks(){
  const b=benchmarkResult,pct=v=>v==null?'—':(v*100).toFixed(1)+'%';
  root.innerHTML=headline('Detection validation','Model evaluation','Replay identical labeled synthetic events through two detection methods.',btn('Run benchmark','run-benchmark','primary')+btn('Export JSON','benchmark-export','ghost',!b))+
    (!b?panel('Reproducible test suite','11 scenarios × 5 deterministic seeds','<div class="panel-body"><p>Runs each scenario in a fresh lab with background traffic. Includes known shared infrastructure, an ambiguous terminal, transitive clusters, high-value controls and isolated suspicious payments. The stream and current cases will not be modified.</p><p class="notice">Ground truth is used only for measurement. No real bank records or independent industry benchmark are included.</p></div>'):'<div class="metrics">'+metric('Transactions tested',b.total.toLocaleString('en-IN'),b.runs+' independent scenario runs')+metric('Network F1',b.network.f1.toFixed(3),'Amount-only: '+b.individual.f1.toFixed(3),'mint')+metric('Network recall',pct(b.network.recall),b.network.fn+' missed suspicious events')+metric('Network false-positive rate',pct(b.network.fpr),b.network.fp+' legitimate events flagged','red')+'</div>'+
    '<div class="split">'+panel('Detection quality','Network vs amount-only rule','<div class="panel-body benchmark-bars">'+[['Precision','precision'],['Recall','recall'],['F1','f1'],['Accuracy','accuracy']].map(([label,key])=>'<div class="bar-metric"><strong>'+label+'</strong>'+[['Network',b.network,'mint'],['Amount-only',b.individual,'blue']].map(([name,m,cls])=>'<div class="bar-row"><span>'+name+'</span><div class="bar-track"><div class="bar-fill '+cls+'" style="width:'+((m[key]||0)*100)+'%"></div></div><b>'+pct(m[key])+'</b></div>').join('')+'</div>').join('')+'</div>')+panel('Measured results','Counts, rates and simulated first-alert delay','<div class="panel-body">'+comparison({...b.network,total:b.total,individual:b.individual})+'</div>')+'</div>'+
    '<div class="section-gap">'+panel('Scenario breakdown','30 test events per scenario · excludes background traffic','<div class="table-wrap"><table><thead><tr><th>Scenario</th><th>Network TP</th><th>FP</th><th>FN</th><th>Amount-only TP</th><th>FP</th><th>FN</th></tr></thead><tbody>'+b.breakdown.map(x=>'<tr><td><strong>'+esc(x.label)+'</strong></td><td>'+x.network.tp+'</td><td class="'+(x.network.fp?'error-count':'')+'">'+x.network.fp+'</td><td class="'+(x.network.fn?'error-count':'')+'">'+x.network.fn+'</td><td>'+x.individual.tp+'</td><td>'+x.individual.fp+'</td><td>'+x.individual.fn+'</td></tr>').join('')+'</tbody></table></div><div class="panel-body"><p class="notice">Unknown shared terminals can create false positives. An isolated suspicious payment is outside the network detector’s scope. The benchmark is designed, not representative of real fraud prevalence. The amount-only rule is a toy baseline, not an industry product. Replay took '+b.runtimeMs.toFixed(1)+' ms on this browser; alert delay is in simulated event time.</p></div>')+'</div>');
}

function settings(){
  const m=lab.metrics();root.innerHTML=headline('System configuration','Gemini & evaluation','Connect the model and inspect measured results on synthetic ground truth.')+
  '<div class="settings-grid">'+panel('Gemini API','Real Gemini Developer API requests','<div class="panel-body"><div class="notice">Configure a temporary Gemini API key from <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">Google AI Studio</a> in the server’s <code>.env</code> file, then restart the server. The key stays on the server and is never exposed to the browser. Use synthetic data only.</div><div class="btns section-gap">'+btn(gemBusy?'Connecting…':'Connect & discover models','connect','primary',gemBusy)+btn('Disconnect','disconnect','ghost',!gemConnected||gemBusy)+'</div><label for="model">Generation model</label><select id="model" style="width:100%" '+(!gemConnected?'disabled':'')+'>'+ (gemModels.length?gemModels.map(x=>'<option value="'+esc(x)+'" '+(x===gemModel?'selected':'')+'>'+esc(x)+'</option>').join(''):'<option>Connect to load available models</option>')+'</select><p class="status-msg">'+esc(gemMessage|| (gemConnected?'Connected. Open a case and run an investigation.':'Not connected. Detection works independently of the API.'))+'</p></div>')+
  panel('Detector evaluation','Same synthetic transactions for both rules','<div class="panel-body" id="comparison">'+comparison(m)+'</div>')+'</div>'+
  '<div class="section-gap">'+panel('Detection policy','Heuristic threshold '+THRESHOLD+' points','<div class="panel-body">At least three accounts within '+WINDOW_MS/1000+' seconds. Linked components combine unclassified shared devices across recipients and recipient-specific network links. IP-only clusters require four accounts paying one recipient within 45 seconds with amounts within 5% of the minimum. Verified shared infrastructure context is simulated in this lab. Unknown shared terminals can trigger false alerts; isolated suspicious payments can be missed.</div>')+'</div>';
}
function comparison(m){
  const pct=x=>x==null?'—':(x*100).toFixed(1)+'%';
  const latency=x=>x==null?'—':(x/1000).toFixed(2)+' s';
  const rows=[['Precision','precision'],['Recall','recall'],['F1','f1'],...(m.accuracy==null?[]:[['Accuracy','accuracy']]),['False-positive rate','fpr'],['Mean delay','latencyMs',latency],['TP / FP / TN / FN','counts']];
  const cell=(x,key,format=pct)=>key==='counts'?[x.tp,x.fp,x.tn,x.fn].join(' / '):format(x[key]);
  return '<div class="table-wrap"><table><thead><tr><th>Metric</th><th>Individual</th><th>Network</th></tr></thead><tbody>'+
    rows.map(([label,key,format])=>'<tr><td>'+label+'</td><td>'+cell(m.individual,key,format)+'</td><td>'+cell(m,key,format)+'</td></tr>').join('')+
    '</tbody></table></div><p class="notice">'+m.total+' events. Individual rule flags amounts ≥ '+money(INDIVIDUAL_LIMIT)+'. Delay measures simulated time from each true-positive transfer to its first alert. — means no eligible observations. Synthetic results only.</p>';

}
async function connect(){
  gemBusy=true;gemMessage='Checking server access and available models…';render();
  try{
    const r=await fetch('/api/gemini/models');const j=await r.json();
    if(!r.ok)throw new Error(j.error||'Server Gemini request failed.');
    const models=j.models||[];if(!models.length)throw new Error('No compatible text-generation Gemini models are available.');
    gemConnected=true;gemModels=models;gemModel=models.find(x=>x==='gemini-3.1-flash-lite')||models.find(x=>x.includes('flash')&&!x.includes('preview'))||models[0];gemMessage='Model discovery succeeded · '+models.length+' compatible model(s). Run a case investigation to verify generation.';showToast('Gemini model discovery succeeded.');
  }catch(e){gemConnected=false;gemMessage='Connection failed: '+e.message;showToast('Gemini connection failed.')}
  finally{gemBusy=false;render()}
}
async function investigate(){
  const c=lab.cases.find(x=>x.id===selected);if(!c||!gemConnected||gemBusy)return;
  const version=c.evidence.txs.length, runGeneration=generation,model=gemModel,started=performance.now();
  activeRequest={case:c,model};failures.delete(c);gemBusy=true;render();
  try{
    const response=await fetch('/api/gemini/investigate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model,evidence:evidencePacket(c)})});
    const j=await response.json();if(!response.ok)throw new Error(j.error||'Investigation request failed.');
    if(!j.text?.trim())throw new Error('Google did not return a text report.');
    if(generation!==runGeneration||!lab.cases.includes(c)||c.evidence.txs.length!==version){showToast('Case evidence changed. Run the investigation again after traffic settles.');return}
    gemLastSuccess=Date.now();c.report={text:j.text,model:j.model||model,at:gemLastSuccess,latencyMs:performance.now()-started};lab.log('GEMINI',c.id+' · model investigation generated',c.id);showToast('Gemini investigation complete.');
  }catch(e){
    failures.set(c,model+' · '+e.message);
    showToast('Investigation failed: '+e.message);
  }
  finally{activeRequest=null;gemBusy=false;render()}
}
function download(filename,data,type){let blob=new Blob([data],{type});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function csvEscape(v){return '"'+String(v??'').replace(/"/g,'""')+'"'}
function exportCSV(){const keys=['id','time','account','beneficiary','device','ip','deviceClass','ipClass','amount','status','caseId','detectedAt','truth'];download('fintrace-transactions.csv',keys.join(',')+'\n'+lab.transactions.map(t=>keys.map(k=>csvEscape(k==='time'?new Date(t.time).toISOString():t[k])).join(',')).join('\n'),'text/csv')}
document.addEventListener('click',e=>{
  const nav=e.target.closest('[data-page]');if(nav){switchPage(nav.dataset.page);return}
  const cb=e.target.closest('[data-case]');if(cb){selected=cb.dataset.case;switchPage('cases');return}
  const action=e.target.closest('[data-action]')?.dataset.action;if(!action)return;
  if(['overview','ledger','settings','benchmarks'].includes(action)){switchPage(action);return}
  if(action==='stream')setRunning(!running);
  else if(action==='step'){lab.step();render()}
  else if(action==='reset'){if(!confirm('Reset all synthetic transactions, cases and audit history?'))return;generation++;setRunning(false);seed();render();showToast('Lab reset.')}
  else if((action==='attack'||SCENARIOS.some(([kind])=>kind===action))){if(lab.queueScenario(action==='attack'?'coordinated':action)){setRunning(true);showToast('Scenario queued. Watch the events and graph.')}else showToast('Wait until the current scenario finishes.')}
  else if(action==='latest'){selected=lab.cases[0]?.id;switchPage('cases')}
  else if(action==='filter'){query=$('#search').value;filter=$('#filter').value;render()}
  else if(action==='run-benchmark'){benchmarkResult=runBenchmark();render();showToast('Benchmark complete: '+benchmarkResult.total+' transactions.');}
  else if(action==='benchmark-export'&&benchmarkResult)download('fintrace-benchmark.json',JSON.stringify(benchmarkResult,null,2),'application/json');
  else if(action==='csv')exportCSV();
  else if(action==='audit-export')download('fintrace-audit.json',JSON.stringify(lab.audit,null,2),'application/json');
  else if(action==='connect')connect();
  else if(action==='disconnect'){gemConnected=false;gemLastSuccess=null;gemModel='';gemModels=[];gemMessage='Disconnected.';render()}
  else if(action==='investigate')investigate();
  else if(action==='refresh')render();
  else if(['hold','clear','escalate'].includes(action)){const status={hold:'Held',clear:'Cleared',escalate:'Escalated'}[action];if(lab.review(selected,status)){showToast('Case updated: '+status);render()}}
  else if(action==='export'){const c=lab.cases.find(x=>x.id===selected);if(c)download(c.id+'-evidence.json',JSON.stringify({...evidencePacket(c),status:c.status,report:c.report},null,2),'application/json')}
});
document.addEventListener('change',e=>{if(e.target.id==='model')gemModel=e.target.value;if(e.target.id==='filter'){filter=e.target.value;query=$('#search')?.value||'';render()}});
document.addEventListener('keydown',e=>{if(e.target.id==='search'&&e.key==='Enter'){query=e.target.value;filter=$('#filter').value;render()}});
window.addEventListener('resize',()=>{if($('#network'))drawGraph()});
connect();

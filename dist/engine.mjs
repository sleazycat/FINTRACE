// FINTRACE research prototype. Detection never reads the simulator's truth labels.
export const WINDOW_MS = 120000;
export const THRESHOLD = 70;
export const money = v => '₹' + Math.round(v).toLocaleString('en-IN');
const unique = a => [...new Set(a)];
const group = (items,get) => {const m=new Map();for(const t of items){const k=get(t);if(!m.has(k))m.set(k,[]);m.get(k).push(t)}return m};
// In a real deployment infrastructure classes would come from verified device
// inventory. Here they are synthetic profile metadata, not outcome labels.
const managed=(t,kind)=>t[kind+'Class']==='managed-shared';
const identifierLinks=(rows,kind,includeManaged=false)=>[...group(rows.filter(t=>t[kind]&&(includeManaged||!managed(t,kind))),t=>t[kind]).entries()]
  .map(([value,txs])=>({type:kind,value,accounts:unique(txs.map(t=>t.account)),count:txs.length,transactions:txs.map(t=>t.id)}))
  .filter(x=>x.accounts.length>=2);
export function detect(transactions, now = Date.now()) {
  const recent=transactions.filter(t=>t.time>=now-WINDOW_MS && t.time<=now);
  const parent=recent.map((_,i)=>i), rank=recent.map(()=>0);
  const find=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i;};
  const union=(i,j)=>{i=find(i);j=find(j);if(i===j)return;if(rank[i]<rank[j])[i,j]=[j,i];parent[j]=i;if(rank[i]===rank[j])rank[i]++};
  const indexRows=recent.map((t,i)=>({t,i}));
  // A strong device may connect different recipients. Network-only adjacency
  // stays recipient-scoped: the same NAT alone is not a global graph edge.
  for(const [kind,key] of [['device',t=>t.device],['ip',t=>JSON.stringify([t.ip,t.beneficiary])]]){
    for(const rows of group(indexRows.filter(({t})=>t[kind]&&!managed(t,kind)),({t})=>key(t)).values()){
      if(unique(rows.map(({t})=>t.account)).length<2)continue;
      for(const r of rows.slice(1))union(rows[0].i,r.i);
    }
  }
  const candidates=[];
  for(const component of group(indexRows,({i})=>find(i)).values()){
    const txs=component.map(x=>x.t);
    const accounts=unique(txs.map(t=>t.account));
    if(accounts.length<3)continue;
    const recipients=unique(txs.map(t=>t.beneficiary)).sort();
    const devices=identifierLinks(txs,'device'),ips=identifierLinks(txs,'ip');
    const known=[...identifierLinks(txs.filter(t=>managed(t,'device')),'device',true),...identifierLinks(txs.filter(t=>managed(t,'ip')),'ip',true)];
    const span=Math.max(...txs.map(t=>t.time))-Math.min(...txs.map(t=>t.time));
    const amounts=txs.map(t=>t.amount),matched=Math.max(...amounts)<=Math.min(...amounts)*1.05;
    if(!devices.length&&(!ips.length||!matched||span>45000||accounts.length<4||recipients.length!==1))continue;
    const beneficiary=recipients.join(', ');
    const components=[
      {label:'Similar transfers',points:matched?10:0,detail:matched?'Amounts within 5% of minimum':'Amounts vary by more than 5%'},
      {label:'Multiple source accounts',points:Math.min(30,accounts.length*8),detail:accounts.length+' distinct accounts sent to '+beneficiary},
      {label:'Unclassified shared device',points:devices.length?30:0,detail:devices.length?devices.map(d=>d.value+' linked to '+d.accounts.length+' accounts').join('; '):'No unclassified shared devices'},
      {label:'Unclassified shared network',points:ips.length?20:0,detail:ips.length?ips.map(d=>d.value+' linked to '+d.accounts.length+' accounts').join('; '):'No unclassified shared IP identifiers'},
      {label:'Temporal concentration',points:span<=45000?20:span<=90000?10:0,detail:Math.round(span/1000)+'s between first and last transfer'},
      {label:'Managed infrastructure context',points:0,detail:known.length?known.map(d=>d.value+' marked shared by synthetic inventory; not counted as suspicious link').join('; '):'No known managed shared identifiers in this cluster'}
    ];
    const rawRisk=components.reduce((a,b)=>a+b.points,0),risk=Math.min(100,rawRisk);
    if(risk>=THRESHOLD&&(devices.length||ips.length)){
      candidates.push({beneficiary,accounts,txs,devices,ips,span,components,risk,rawRisk,total:txs.reduce((n,t)=>n+t.amount,0)});
    }
  }
  return candidates.sort((a,b)=>b.risk-a.risk||a.beneficiary.localeCompare(b.beneficiary));
}
export const INDIVIDUAL_LIMIT=12000;
function evaluate(rows,alertTime){
  let tp=0,fp=0,tn=0,fn=0,delay=0;
  for(const t of rows){
    const at=alertTime(t);
    if(at==null){if(t.truth)fn++;else tn++}
    else if(t.truth){tp++;delay+=at-t.time}
    else fp++;
  }
  const ratio=(n,d)=>d?n/d:null;
  return {tp,fp,tn,fn,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),
    f1:ratio(2*tp,2*tp+fp+fn),fpr:ratio(fp,fp+tn),latencyMs:ratio(delay,tp)};
}
export class Lab {
  constructor(seed=4821){this.seed=seed;this.reset()}
  reset(){this.rng=this.seed;this.time=Date.now();this.sequence=0;this.caseSequence=0;this.batch=0;this.transactions=[];this.cases=[];this.audit=[];this.pending=[];}
  random(){this.rng=(Math.imul(this.rng,1664525)+1013904223)>>>0;return this.rng/4294967296;}
  normal(){
    let a=Math.floor(this.random()*36)+1;let b=Math.floor(this.random()*14)+1;
    return {account:'ACC-'+String(a).padStart(3,'0'),beneficiary:'BEN-'+String(b).padStart(3,'0'),device:'DEV-'+String(a).padStart(3,'0'),ip:'NET-'+String(a).padStart(3,'0'),amount:Math.round((200+this.random()*11500)/10)*10,truth:false};
  }
  queueScenario(kind){
    if(this.pending.length)return false;
    if(!['coordinated','split','burst','legitimate','office','large','managed-terminal','office-equal','bridge','isolated','ambiguous-terminal'].includes(kind))return false;
    const b=++this.batch;
    this.pending=Array.from({length:6},(_,i)=>{
      const id=b+'-'+(i+1);
      const t={account:'ACC-'+id,beneficiary:'BEN-'+b,device:'DEV-'+id,ip:'NET-'+id,
        amount:1500+i*450,truth:false};
      if(kind==='office'||kind==='office-equal'){t.ip='NET-'+b;t.ipClass='managed-shared';if(kind==='office-equal')t.amount=2100;}
      if(kind==='managed-terminal'||kind==='ambiguous-terminal'){
        t.device='DEV-'+b+'-KIOSK';t.ip='NET-'+b;t.amount=2100;
        if(kind==='managed-terminal'){t.deviceClass='managed-shared';t.ipClass='managed-shared'}
      }
      if(kind==='bridge'){
        // Two recipients, three devices; the shared network/recipient links
        // join the strong device edges into one transitive component.
        t.device='DEV-'+b+'-'+(i<3?1:2);
        t.beneficiary='BEN-'+b+'-'+(i%2+1);t.ip='NET-'+b+'-LINK';
        t.amount=5500+i*175;t.truth=true;
      }
      if(kind==='isolated'){t.beneficiary='BEN-'+id;t.amount=20000+i*500;t.truth=true;}
      if(kind==='large'){t.amount=18000+i*500;t.beneficiary='BEN-'+id}
      if(kind==='coordinated'||kind==='split'){
        t.device='DEV-'+b+'-'+(kind==='split'?1:i%2+1);
        if(kind==='split')t.beneficiary='BEN-'+b+'-'+(i%2+1);
        else t.ip='NET-'+b;
        t.amount=[7600,8150,5400,9200,6400,8750][i];
        t.truth=true;
      }
      if(kind==='burst'){t.ip='NET-'+b;t.amount=12000+50*i;t.truth=true}
      return t;
    });
    this.log('SCENARIO',kind+' synthetic traffic queued');
    return true;
  }
  log(type,message,caseId=null){this.audit.unshift({time:this.time,type,message,caseId});}
  step(input=null){
    this.time+=2000;const data=input||this.pending.shift()||this.normal();
    const tx={...data,id:'TX-'+String(++this.sequence).padStart(5,'0'),time:this.time,status:'Processed',caseId:null};
    this.transactions.unshift(tx);
    for(const ev of detect(this.transactions,this.time)){
      const ids=new Set(ev.txs.map(t=>t.caseId).filter(Boolean));
      const [primary,...merged]=this.cases.filter(x=>ids.has(x.id));
      let c=primary;
      if(!c){c={id:'FT-'+String(++this.caseSequence).padStart(3,'0'),beneficiary:ev.beneficiary,createdAt:this.time,status:'Open',reviewedAt:null,report:null};this.cases.unshift(c);this.log('DETECTION',c.id+' opened · '+ev.accounts.length+' linked accounts',c.id)}
      const novel=ev.txs.some(t=>!c.evidence?.txs.some(x=>x.id===t.id));
      if(!novel&&!merged.length)continue;
      if(c.status!=='Open'){
        c.status='Open';c.reviewedAt=null;this.log('REOPEN',c.id+' reopened · new evidence',c.id);
      }
      const old=[...(c.evidence?.txs||[])];
      for(const other of merged){
        old.push(...other.evidence.txs);
        this.cases.splice(this.cases.indexOf(other),1);
        this.log('MERGE',other.id+' merged into '+c.id,c.id);
      }
      // Preserve complete case evidence while scoring only the rolling window.
      const preserved=[...new Map([...old,...ev.txs].map(t=>[t.id,t])).values()];
      // Snapshot only observed scores, retaining the source case across merges.
      c.history=[...(c.history||[]),...merged.flatMap(other=>other.history||[]),
        {time:this.time,risk:ev.risk,caseId:c.id,ids:ev.txs.map(t=>t.id)}];
      c.evidence={...ev,scoredIds:ev.txs.map(t=>t.id),txs:preserved,total:preserved.reduce((n,t)=>n+t.amount,0),accounts:unique(preserved.map(t=>t.account))};
      c.beneficiary=unique(preserved.map(t=>t.beneficiary)).sort().join(', ');
      c.report=null;
      this.log('EVIDENCE',c.id+' · '+ev.risk+' points · '+ev.txs.map(t=>t.id).join(', '),c.id);
      for(const linked of preserved){
        linked.detectedAt??=this.time;
        linked.caseId=c.id;
        linked.status='Flagged';
      }
    }
    return tx;
  }
  review(id,action){
    const c=this.cases.find(c=>c.id===id);if(!c||!['Held','Cleared','Escalated'].includes(action))return false;
    c.status=action;c.reviewedAt=this.time;
    const status={Held:'Simulated hold',Cleared:'Cleared',Escalated:'Flagged'}[action];
    for(const t of this.transactions)if(t.caseId===id)t.status=status;
    this.log('REVIEW',id+' · '+(action==='Held'?'Simulated hold applied':action),id);return true;
  }
  metrics(){
    const network=evaluate(this.transactions,t=>t.detectedAt);
    const individual=evaluate(this.transactions,t=>t.amount>=INDIVIDUAL_LIMIT?t.time:null);
    return {...network,individual,total:this.transactions.length,flagged:network.tp+network.fp,
      cases:this.cases.length,open:this.cases.filter(c=>c.status==='Open').length,
      held:this.transactions.filter(t=>t.status==='Simulated hold').length,
      volume:this.transactions.reduce((n,t)=>n+t.amount,0)};
  }
}
export function evidencePacket(c){
  const e=c.evidence;
  return {caseId:c.id,scoredIds:e.scoredIds,riskScore:e.risk,scoreType:'heuristic risk points, not probability of fraud',beneficiary:c.beneficiary,accounts:e.accounts,sharedDevices:e.devices,sharedNetworks:e.ips,signals:[...e.components,{label:"Scored window",points:0,detail:e.scoredIds.join(", ")}],amountINR:e.total,transactions:e.txs.map(({id,account,beneficiary,device,ip,deviceClass,ipClass,amount,time})=>({id,account,beneficiary,device,ip,deviceClass:deviceClass||'unclassified',ipClass:ipClass||'unclassified',amount,time:new Date(time).toISOString()})),dataType:'synthetic demonstration'};
}

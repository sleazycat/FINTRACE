import {Lab,INDIVIDUAL_LIMIT} from './engine.mjs';
// Independent scenario replay; never feeds the true label to the detector.
export const SCENARIOS=[
  ['legitimate','Ordinary shared merchant'],['office','Known shared office network'],
  ['office-equal','Known shared network, similar payments'],['managed-terminal','Registered shared terminal'],
  ['large','Large legitimate payments'],['ambiguous-terminal','Unclassified shared terminal'],
  ['coordinated','Coordinated common recipient'],['split','Multi-recipient shared device'],
  ['bridge','Transitive device/network cluster'],['burst','Concentrated network-linked transfers'],
  ['isolated','Isolated suspicious payments']
];
const ratio=(n,d)=>d?n/d:null;
export function measures(rows,method){
  let tp=0,fp=0,tn=0,fn=0,delay=0;
  for(const t of rows){
    const at=method==='individual'?(t.amount>=INDIVIDUAL_LIMIT?t.time:null):t.detectedAt;
    if(at==null){if(t.truth)fn++;else tn++}
    else if(t.truth){tp++;delay+=at-t.time}
    else fp++;
  }
  return {tp,fp,tn,fn,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),f1:ratio(2*tp,2*tp+fp+fn),fpr:ratio(fp,fp+tn),accuracy:ratio(tp+tn,rows.length),latencyMs:ratio(delay,tp)};
}
export function runBenchmark(seeds=[4821,1099,27183,91731,7831]){
  const all=[],breakdown=[];const started=performance.now();
  for(const [kind,label] of SCENARIOS){
    const scenarioRows=[];
    for(const seed of seeds){
      const lab=new Lab(seed);
      for(let i=0;i<24;i++)lab.step();
      lab.queueScenario(kind);
      // Amount perturbation varies nominal payments across seeds; no truth
      // labels are used for scoring. Small jitter preserves scenario semantics.
      for(const t of lab.pending)t.amount=Math.max(1,Math.round(t.amount*(.997+lab.random()*.006)));
      const before=lab.sequence;
      while(lab.pending.length)lab.step();
      // Snapshot only after all scenario transactions have arrived.
      scenarioRows.push(...lab.transactions.filter(t=>Number(t.id.split('-')[1])>before));all.push(...lab.transactions);
    }
    breakdown.push({kind,label,total:scenarioRows.length,individual:measures(scenarioRows,'individual'),network:measures(scenarioRows,'network')});
  }
  return {version:'1.2',seeds:[...seeds],runs:seeds.length*SCENARIOS.length,total:all.length,scenarioEvents:breakdown.reduce((n,r)=>n+r.total,0),
    individual:measures(all,'individual'),network:measures(all,'network'),breakdown,
    runtimeMs:performance.now()-started,method:'Independent synthetic replay: 24 background events + 6 scenario events per run; not real-bank performance.'};
}

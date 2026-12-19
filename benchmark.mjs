import {runBenchmark} from './dist/benchmark.mjs';
const b=runBenchmark();
if(process.argv.includes('--json'))console.log(JSON.stringify(b,null,2));
else{
  console.log(b.method);
  console.log(b.runs+' runs · '+b.total+' transactions');
  console.table({amountOnly:b.individual,network:b.network});
  console.table(b.breakdown.map(x=>({scenario:x.kind,networkTP:x.network.tp,networkFP:x.network.fp,networkFN:x.network.fn,baselineTP:x.individual.tp,baselineFP:x.individual.fp,baselineFN:x.individual.fn})));
}

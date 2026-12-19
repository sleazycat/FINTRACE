import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.mjs';
import {Lab,evidencePacket} from '../dist/engine.mjs';

async function run(opts,fn){
  const server=createApp(opts);
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  try{await fn('http://127.0.0.1:'+server.address().port)}finally{await new Promise(resolve=>server.close(resolve))}
}
test('server serves the app, health status and missing-key error without exposing secrets',async()=>{
  await run({key:''},async(base)=>{
    const page=await fetch(base);assert.equal(page.status,200);assert.match(await page.text(),/FINTRACE/);
    const js=await fetch(base+'/app.mjs');assert.equal(js.status,200);assert.match(js.headers.get('content-type'),/javascript/);
    assert.deepEqual(await (await fetch(base+'/api/health')).json(),{status:'ok',geminiConfigured:false});
    const disabled=await fetch(base+'/api/gemini/models');assert.equal(disabled.status,503);
    const env=await fetch(base+'/.env');assert.equal(env.status,404);
  });
});
test('Gemini routes with mocked upstream: server-side key, model discovery, evidence-only report',async()=>{
  let seen=[];
  const upstream=async(url,init)=>{
    seen.push({url,init});assert.equal(init.headers['x-goog-api-key'],'test-key-not-real');
    if(url.includes('pageSize'))return Response.json({models:[{name:'models/gemini-test-flash',supportedGenerationMethods:['generateContent']},{name:'models/embedding-test',supportedGenerationMethods:['embedContent']}]});
    let body=JSON.parse(init.body);const packet=JSON.parse(body.contents[0].parts[0].text);
    assert.equal(packet.dataType,'synthetic demonstration');
    assert.equal(packet.transactions.length,6);assert(!JSON.stringify(packet).includes('"truth"'));assert(!JSON.stringify(body).includes('test-key-not-real'));
    return Response.json({candidates:[{content:{parts:[{text:'Evidence: linked synthetic accounts. Recommendation: analyst review.'}]}}]});
  };
  await run({key:'test-key-not-real',fetcher:upstream},async(base)=>{
    const list=await(await fetch(base+'/api/gemini/models')).json();assert.deepEqual(list.models,['gemini-test-flash']);
    const lab=new Lab();lab.queueScenario('coordinated');for(let i=0;i<6;i++)lab.step();
    let evidence=evidencePacket(lab.cases[0]);evidence.transactions[0].truth=true;
    const r=await fetch(base+'/api/gemini/investigate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:list.models[0],evidence})});
    assert.equal(r.status,200);const result=await r.json();assert.match(result.text,/analyst review/);assert(!JSON.stringify(result).includes('test-key-not-real'));assert.equal(seen.length,2);
    const bad=await fetch(base+'/api/gemini/investigate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'bad/model',evidence})});assert.equal(bad.status,400);
  });
});
test('public demo validates and recomputes bounded evidence, restricts models and caps calls',async()=>{
  let calls=0;
  const upstream=async(url,init)=>{
    if(url.includes('pageSize'))return Response.json({models:['gemini-test-flash','gemini-test-pro'].map(name=>({name:'models/'+name,supportedGenerationMethods:['generateContent']}))});
    calls++;
    const packet=JSON.parse(JSON.parse(init.body).contents[0].parts[0].text);
    assert.equal(packet.riskScore,100);
    assert(!JSON.stringify(packet).includes('injected free text'));
    assert.equal(packet.transactions.length,6);
    return Response.json({candidates:[{content:{parts:[{text:'Synthetic case report.'}]}}]});
  };
  await run({key:'test-key',fetcher:upstream,publicDemo:true,generationCap:1},async base=>{
    const lab=new Lab();lab.queueScenario('bridge');while(lab.pending.length)lab.step();
    const evidence=evidencePacket(lab.cases[0]);evidence.riskScore=999;evidence.signals=['injected free text'];
    const post=(model,input,headers={})=>fetch(base+'/api/gemini/investigate',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({model,evidence:input})});
    const models=await(await fetch(base+'/api/gemini/models')).json();
    assert.deepEqual(models.models,['gemini-test-flash']);
    assert.equal((await post('gemini-test-flash',{...evidence,transactions:[{id:'bad'}]})).status,400);
    assert.equal((await post('gemini-test-pro',evidence)).status,400);
    assert.equal((await post('gemini-test-flash',evidence,{'sec-fetch-site':'cross-site'})).status,403);
    const first=await post('gemini-test-flash',evidence);assert.equal(first.status,200,await first.text());
    assert.equal((await post('gemini-test-flash',evidence)).status,429);
    assert.equal(calls,1);
    assert.equal((await fetch(base+'/benchmark.mjs')).status,200);
  });
});

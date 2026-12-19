import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {ApiError,createGemini} from './gemini.mjs';
import {detect,evidencePacket} from './dist/engine.mjs';
const staticFiles=new Map([
  ['/',['index.html','text/html; charset=utf-8']],['/index.html',['index.html','text/html; charset=utf-8']],
  ['/style.css',['style.css','text/css; charset=utf-8']],['/app.mjs',['app.mjs','text/javascript; charset=utf-8']],
  ['/report.mjs',['report.mjs','text/javascript; charset=utf-8']],
  ['/engine.mjs',['engine.mjs','text/javascript; charset=utf-8']],['/benchmark.mjs',['benchmark.mjs','text/javascript; charset=utf-8']]
]);
const dist=fileURLToPath(new URL('./dist/',import.meta.url));
const json=(res,status,payload)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(payload))};
async function parse(req){
  if(!req.headers['content-type']?.startsWith('application/json'))throw new ApiError(415,'JSON content type required.');
  let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>100000)throw new ApiError(413,'Request too large.');parts.push(chunk)}
  try{const obj=JSON.parse(Buffer.concat(parts).toString('utf8'));if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error();return obj}catch{throw new ApiError(400,'Invalid JSON object.')}
}
const bad=()=>{throw new ApiError(400,'Invalid synthetic case or scored window. Generate a case in the simulation first.')};
// Recompute the public demo's scored window from bounded, typed synthetic records.
// Client text, asserted risk scores and model prompts are discarded.
// This is input validation, not authentication or provenance verification.
export function validatePublicEvidence(e){
  if(!e||e.dataType!=='synthetic demonstration'||!/^FT-\d{3,9}$/.test(e.caseId)||!Array.isArray(e.transactions)||!e.transactions.length||e.transactions.length>100||!Array.isArray(e.scoredIds)||!e.scoredIds.length||new Set(e.scoredIds).size!==e.scoredIds.length)bad();
  const keys={id:/^TX-\d{5,9}$/,account:/^ACC-[A-Za-z0-9-]{1,48}$/,beneficiary:/^BEN-[A-Za-z0-9-]{1,48}$/,device:/^DEV-[A-Za-z0-9-]{1,48}$/,ip:/^NET-[A-Za-z0-9-]{1,48}$/};
  const rows=e.transactions.map(t=>{
    if(!t||typeof t!=='object')bad();
    for(const [k,re] of Object.entries(keys))if(typeof t[k]!=='string'||!re.test(t[k]))bad();
    if(!Number.isSafeInteger(t.amount)||t.amount<=0||t.amount>100000000||typeof t.time!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(t.time)||!Number.isFinite(Date.parse(t.time)))bad();
    const out=Object.fromEntries(Object.keys(keys).map(k=>[k,t[k]]));
    for(const k of ['deviceClass','ipClass']){if(!['unclassified','managed-shared'].includes(t[k]))bad();out[k]=t[k]}
    return {...out,amount:t.amount,time:Date.parse(t.time)};
  });
  if(new Set(rows.map(t=>t.id)).size!==rows.length)bad();
  const ids=new Set(e.scoredIds),scored=rows.filter(t=>ids.has(t.id));
  if(scored.length!==ids.size)bad();
  const ev=detect(scored,Math.max(...scored.map(t=>t.time))).find(x=>x.txs.length===scored.length);
  if(!ev)bad();
  return evidencePacket({id:e.caseId,beneficiary:ev.beneficiary,evidence:{...ev,scoredIds:ev.txs.map(t=>t.id)}});
}
export function createApp({key=process.env.GEMINI_API_KEY||'',fetcher=fetch,publicDemo=process.env.FINTRACE_PUBLIC_DEMO==='1',generationCap=Number(process.env.FINTRACE_GENERATION_CAP||60)}={}){
  const gemini=createGemini({key,fetcher});
  let modelTimes=[],generationTimes=[],generationCount=0,inFlight=0;
  const cap=Number.isInteger(generationCap)&&generationCap>0?Math.min(generationCap,200):60;
  function limit(times,max){const now=Date.now();const recent=times.filter(t=>now-t<60000);if(recent.length>=max)throw new ApiError(429,'Request limit reached. Wait one minute.');return [...recent,now]}
  async function models(){
    const available=await gemini.models();
    return publicDemo?available.filter(x=>x.includes('flash')):available;
  }
  return createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'");
    try{
      const path=new URL(req.url,'http://localhost').pathname;
      if(req.method==='GET'&&path==='/api/health')return json(res,200,{status:'ok',geminiConfigured:Boolean(key.trim())});
      if(req.method==='GET'&&path==='/api/gemini/models'){modelTimes=limit(modelTimes,30);return json(res,200,{models:await models()});}
      if(req.method==='POST'&&path==='/api/gemini/investigate'){
        if(req.headers['sec-fetch-site']==='cross-site')throw new ApiError(403,'Cross-site requests are not allowed.');
        const {model,evidence}=await parse(req);
        if(typeof model!=='string'||!/^gemini-[a-z0-9.-]{1,100}$/.test(model))throw new ApiError(400,'Choose a valid Gemini generation model.');
        const packet=publicDemo?validatePublicEvidence(evidence):evidence;
        generationTimes=limit(generationTimes,publicDemo?6:12);
        if(publicDemo&&generationCount>=cap)throw new ApiError(429,'Demo generation quota exhausted. Contact the operator.');
        if(inFlight>=1)throw new ApiError(429,'An investigation is already running. Try again shortly.');
        inFlight++;
        try{
          if(!(await models()).includes(model))throw new ApiError(400,'Model is not in the available generation-model list.');
          generationCount++;
          return json(res,200,await gemini.investigate(model,packet));
        }finally{inFlight--}
      }
      if(req.method==='GET'&&staticFiles.has(path)){
        const [name,type]=staticFiles.get(path);const contents=await readFile(resolve(dist,name));res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'});return res.end(contents);
      }
      return json(res,404,{error:'Not found'});
    }catch(e){return json(res,e instanceof ApiError?e.status:500,{error:e instanceof ApiError?e.message:'Server error'});}
  });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT||8080),host=process.env.HOST||'127.0.0.1';
  createApp().listen(port,host,()=>console.log('FINTRACE running at http://'+host+':'+port+' (Gemini '+(process.env.GEMINI_API_KEY?'configured':'not configured')+')'));
}

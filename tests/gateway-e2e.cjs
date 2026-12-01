'use strict';
const assert=require('node:assert/strict');const http=require('node:http');const {once}=require('node:events');
const {createRelay}=require(process.env.XINGCHI_CORE||require('node:path').resolve(__dirname,'../../xingchi-relay-plugin/src/core.js'));
const {createController}=require('../src/main');
const limit='HTTP 400: 当前会话模型已回复 100 轮，达到上限。This conversation has reached 100 model turns.';
(async()=>{
 let upstreamCalls=0,alwaysFail=true,creates=0,sends=0;const files=new Map();
 const upstream=http.createServer(async(req,res)=>{for await(const p of req){}upstreamCalls++;if(alwaysFail){res.writeHead(400);res.end(JSON.stringify({error:{message:limit}}));}else{res.writeHead(200);res.end(JSON.stringify({status:'completed',output:[]}));}});
 upstream.listen(0,'127.0.0.1');await once(upstream,'listening');
 const relay=createRelay({port:0,upstream:`http://127.0.0.1:${upstream.address().port}`,retryCount:0,compact:{enabled:true,keepTurns:80}});
 const status=await relay.start();let finalError=limit;
 const controller=createController(async(m,a)=>{
  if(m==='host.fs.read'){if(!files.has(a.path))throw Object.assign(Error('ENOENT'),{code:'ENOENT'});return{content:files.get(a.path)};}
  if(m==='host.fs.write'){files.set(a.path,a.content);return{};}
  if(m==='host.fs.mkdir'||m==='host.notify')return{};
  if(m==='host.chat.getRunState')return{run:{running:false,status:finalError?'error':'success',error:finalError}};
  if(m==='host.chat.getSession')return{session:{id:'source',title:'端到端任务',providerId:'p',model:'m',mode:'BUILD'}};
  if(m==='host.chat.listMessages')return{messages:[{id:'u',role:'user',content:'继续未完成的任务',timestamp:1}],hasMore:false};
  if(m==='host.chat.listSessions')return{sessions:[]};
  if(m==='host.chat.createSession'){creates++;return{session:{id:'target',providerId:'p',model:'m'}};}
  if(m==='host.chat.openSession')return{accepted:true};
  if(m==='host.chat.sendMessage'){sends++;return{accepted:true};}
  throw Error(m);
 });
 const input=[];for(let i=0;i<120;i++)input.push({role:'user',content:'u'+i},{role:'assistant',content:'a'+i});input.push({role:'user',content:'latest'});
 try{
  await controller.handle('ui.toggle',{enabled:true});
  const res=await fetch(status.localBaseUrl+'/responses',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({input,model:'m'})});const raw=await res.text();
  assert.equal(res.status,400);assert.equal(upstreamCalls,4);assert.equal(creates,0);
  await controller.handle('hooks.requestFinished',{sessionId:'source',runId:'r',scope:'main',status:'error',errorCode:'HTTP 400 '+raw});assert.equal(creates,0);
  const outcome=await controller.handle('hooks.finished',{sessionId:'source',runId:'r',scope:'main',status:'error',errorCode:'HTTP 400 '+raw});assert.equal(outcome.phase,'queued');assert.equal(creates,1);assert.equal(sends,1);
  console.log('PASS actual local gateway: four upstream attempts exhausted, then one final-run handoff');
  alwaysFail=false;finalError=null;upstreamCalls=0;
  const good=await fetch(status.localBaseUrl+'/responses',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({input,model:'m'})});await good.text();assert.equal(good.status,200);
  await controller.handle('hooks.finished',{sessionId:'source',runId:'r2',scope:'main',status:'success'});assert.equal(creates,1);
  console.log('PASS successful gateway response never creates an extra handoff');
 }finally{await relay.stop();upstream.closeAllConnections();await new Promise(r=>upstream.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});

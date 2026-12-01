'use strict';
const assert=require('node:assert/strict'),{createController}=require('../src/main');
const ERROR='HTTP 400: This conversation has reached 100 model turns.';
function fixture(){
 const files=new Map();const sent=[];let count=0;let run={running:false,status:'error',error:ERROR,startedAt:1};
 let list=[{id:'child',parentId:'old'}];let listFails=false;
 const host=async(m,a)=>{
  if(m==='host.fs.read'){if(!files.has(a.path))throw Object.assign(Error('ENOENT'),{code:'ENOENT'});return{content:files.get(a.path)};}
  if(m==='host.fs.write'){files.set(a.path,a.content);return{};}
  if(m==='host.fs.mkdir'||m==='host.notify')return{};
  if(m==='host.chat.getRunState')return{run};
  if(m==='host.chat.listMessages')return{messages:[{id:'u',role:'user',content:'KEEP_LATEST_REQUEST',timestamp:1}],hasMore:false};
  if(m==='host.chat.getSession')return{session:{providerId:'p',model:'m',title:'test'}};
  if(m==='host.chat.listSessions'){if(listFails)throw Error('list temporarily unavailable');return{sessions:list};}
  if(m==='host.chat.createSession'){count++;return{session:{id:'new',providerId:'p',model:'m'}};}
  if(m==='host.chat.openSession')return{accepted:true};
  if(m==='host.chat.sendMessage'){sent.push(a.text);return{accepted:true};}
  throw Error(m);
 };
 const event={sessionId:'old',runId:'r',scope:'main',status:'error',errorCode:ERROR};
 const c=createController(host,{idleDelayMs:10,maxIdleChecks:2});
 return{c,host,files,event,sent,setRun:r=>run=r,setList:l=>list=l,failList:()=>listFails=true,get creates(){return count;}};
}
let passed=0,failed=0;async function test(name,fn){try{await fn();console.log('PASS '+name);passed++;}catch(e){console.error('FAIL '+name,e.stack);failed++;}}
(async()=>{
 await test('disable cancels persisted idle wait and local timer',async()=>{const f=fixture();await f.c.handle('ui.toggle',{enabled:true});f.setRun({running:true,status:'error',error:ERROR,startedAt:1});await f.c.handle('hooks.finished',f.event);assert.equal(JSON.parse(f.files.get('data://state.json')).pending.length,1);await f.c.handle('ui.toggle',{enabled:false});f.setRun({running:false,status:'error',error:ERROR,startedAt:1});await new Promise(r=>setTimeout(r,30));assert.equal(f.creates,0);assert.equal(JSON.parse(f.files.get('data://state.json')).pending.length,0);});
 await test('boot discards pending event replaced by newer run',async()=>{const f=fixture();f.files.set('data://state.json',JSON.stringify({version:1,enabled:true,records:[],links:[],pending:[{event:f.event,expectedStart:1,attempt:1}]}));f.setRun({running:false,status:'error',error:ERROR,startedAt:2});await f.c.handle('hooks.boot');assert.equal(f.creates,0);assert.equal(JSON.parse(f.files.get('data://state.json')).pending.length,0);});
 await test('boot drops recovered successful run instead of creating',async()=>{const f=fixture();f.files.set('data://state.json',JSON.stringify({version:1,enabled:true,records:[],links:[],pending:[{event:f.event,expectedStart:1,attempt:1}]}));f.setRun({running:false,status:'success',startedAt:1});await f.c.handle('hooks.boot');assert.equal(f.creates,0);assert.equal(JSON.parse(f.files.get('data://state.json')).pending.length,0);});
 await test('repeat boot deduplicates saved successful handoff',async()=>{const f=fixture();f.files.set('data://state.json',JSON.stringify({version:1,enabled:true,records:[],links:[],pending:[{event:f.event,expectedStart:1,attempt:1}]}));await f.c.handle('hooks.boot');await f.c.handle('hooks.boot');const c=createController(f.host);await c.handle('hooks.boot');assert.equal(f.creates,1);assert.equal(f.sent.length,1);});
 await test('manifest archive enumerates actual history paths',async()=>{const f=fixture();await f.c.handle('ui.toggle',{enabled:true});await f.c.handle('hooks.finished',f.event);const s=await f.c.handle('ui.status'),rec=s.records[0];assert(f.sent[0].includes(rec.manifestPath));assert(f.sent[0].length<=32000);const result=await f.c.handle('tools.readArchive',{sessionId:'new',path:rec.manifestPath});const manifest=JSON.parse(result.content);assert.deepEqual(manifest.archives,rec.archives);assert.equal(manifest.linksPath,rec.linksPath);});
 await test('late child finish discovers and associates a new descendant',async()=>{const f=fixture();await f.c.handle('ui.toggle',{enabled:true});await f.c.handle('hooks.finished',f.event);f.setList([{id:'child',parentId:'old'},{id:'late',parentId:'child'}]);const done=await f.c.handle('hooks.childFinished',{scope:'subagent',sessionId:'late',runId:'lc',status:'success'});assert.deepEqual(done.linkedTo,['new']);});
 await test('discovery failure retains known children and exposes warning',async()=>{const f=fixture();await f.c.handle('ui.toggle',{enabled:true});await f.c.handle('hooks.finished',f.event);f.failList();const r=await f.c.handle('tools.linkedAgents',{sessionId:'new',agentId:'child'});assert.equal(r.agents[0].id,'child');assert(r.discovery.warnings[0].includes('temporarily'));});
 await test('refresh cannot adopt another unrelated main session child',async()=>{const f=fixture();await f.c.handle('ui.toggle',{enabled:true});await f.c.handle('hooks.finished',f.event);f.setList([{id:'alien',parentId:'other'}]);await assert.rejects(()=>f.c.handle('tools.linkedAgents',{sessionId:'new',agentId:'alien'}));});
 console.log(`UPGRADE_RESULT PASS=${passed} FAIL=${failed}`);if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});

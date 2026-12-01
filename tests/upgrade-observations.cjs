'use strict';
const path=require('node:path');const {createController}=require(path.resolve(process.argv[2]||path.join(__dirname,'../src/main.js')));
const error='HTTP 400: This conversation has reached 100 model turns.';
function fixture(){
 const files=new Map();let creates=0,sends=0,run={running:false,status:'error',error,startedAt:1};const sent=[];
 const sessions=[{id:'old',providerId:'p',model:'m'},{id:'one',parentId:'old'}];
 const messages=[{id:'u',role:'user',content:'USER_ORIGINAL_'+ 'x'.repeat(7000),timestamp:0}];
 for(let i=1;i<60;i++)messages.push({id:'m'+i,role:i%2?'user':'assistant',content:'data'+i+'y'.repeat(2500),timestamp:i});
 messages.push({id:'last',role:'assistant',content:'LATEST_CONFIRMED_CHECKPOINT',timestamp:61});
 const host=async(m,a)=>{
  if(m==='host.fs.read'){if(!files.has(a.path))throw Object.assign(Error('ENOENT'),{code:'ENOENT'});return{content:files.get(a.path)};}
  if(m==='host.fs.write'){files.set(a.path,a.content);return{};}
  if(m==='host.fs.mkdir'||m==='host.notify')return{};
  if(m==='host.chat.getRunState')return{run:a.sessionId==='old'?run:{running:false,status:'success'}};
  if(m==='host.chat.getSession')return{session:{title:'Task',providerId:'p',model:'m'}};
  if(m==='host.chat.listSessions')return{sessions};
  if(m==='host.chat.listMessages')return{messages:a.sessionId==='old'?messages:[{id:'r',role:'assistant',content:'child-result',timestamp:1}],hasMore:false};
  if(m==='host.chat.createSession'){creates++;return{session:{id:'new',providerId:'p',model:'m'}};}
  if(m==='host.chat.openSession')return{accepted:true};
  if(m==='host.chat.sendMessage'){sends++;sent.push(a.text);return{accepted:true};}
  throw Error(m);
 };
 return{host,files,sessions,sent,event:{scope:'main',sessionId:'old',runId:'r',status:'error',errorCode:error},setRun:r=>run=r,get creates(){return creates;},get sends(){return sends;}};
}
(async()=>{
 const f=fixture(),c=createController(f.host);await c.handle('ui.toggle',{enabled:true});await c.handle('hooks.finished',f.event);
 f.sessions.push({id:'late',parentId:'one'});const agents=await c.handle('tools.linkedAgents',{sessionId:'new'});
 const g=fixture(),pending=createController(g.host,{idleDelayMs:60000,maxIdleChecks:3});await pending.handle('ui.toggle',{enabled:true});g.setRun({running:true,status:'error',error,startedAt:1});await pending.handle('hooks.finished',g.event);
 const saved=JSON.parse(g.files.get('data://state.json'));g.setRun({running:false,status:'error',error,startedAt:1});
 const rebooted=createController(g.host,{idleDelayMs:2});let boot;try{boot=await rebooted.handle('hooks.boot',{});}catch(e){boot={error:e.message};}
 await new Promise(r=>setTimeout(r,20));
 console.log(JSON.stringify({latestCheckpointRetained:f.sent[0].includes('LATEST_CONFIRMED_CHECKPOINT'),lateDescendantFound:agents.agents.some(a=>a.id==='late'),waitPersisted:Array.isArray(saved.pending)&&saved.pending.length===1,rebootResumed:g.creates===1&&g.sends===1,creates:g.creates,sends:g.sends,boot},null,2));
 process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});

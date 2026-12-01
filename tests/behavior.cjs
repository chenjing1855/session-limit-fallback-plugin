'use strict';
const path=require('node:path');const {createController}=require(path.resolve(process.argv[2]));
const files=new Map();let creates=0,sends=0;
const error='HTTP 400: This conversation has reached 100 model turns.';
const host=async(m,a)=>{
 if(m==='host.fs.read'){if(!files.has(a.path))throw Object.assign(Error('ENOENT'),{code:'ENOENT'});return{content:files.get(a.path)};}
 if(m==='host.fs.write'){files.set(a.path,a.content);return{};}
 if(m==='host.fs.mkdir'||m==='host.notify')return{};
 if(m==='host.chat.getRunState')return{run:{running:false,status:'error',error}};
 if(m==='host.chat.getSession')return{session:{id:'old',title:'task',mode:'BUILD',providerId:'p',model:'m'}};
 if(m==='host.chat.listSessions')return{sessions:[{id:'child',parentId:'old',title:'existing child'}]};
 if(m==='host.chat.listMessages')return{messages:[{id:'u',role:'user',content:'Continue pending work',timestamp:1}],hasMore:false};
 if(m==='host.chat.createSession'){creates++;return{session:{id:'new',providerId:'p',model:'m'}};}
 if(m==='host.chat.openSession')return{accepted:true};
 if(m==='host.chat.sendMessage'){sends++;return{accepted:true};}
 throw Error(m);
};
(async()=>{const c=createController(host);await c.handle('ui.toggle',{enabled:true});const r=await c.handle('hooks.finished',{scope:'main',sessionId:'old',runId:'r',status:'error',errorCode:error});const s=await c.handle('ui.status');console.log(JSON.stringify({input:error,creates,sends,phase:r.phase||'skipped',linkedAgents:s.links?.[0]?.agents.map(a=>a.id)||[]}));})().catch(e=>{console.error(e);process.exitCode=1;});

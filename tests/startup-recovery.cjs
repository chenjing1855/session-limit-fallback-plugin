'use strict';
const {spawn}=require('node:child_process'),readline=require('node:readline'),path=require('node:path'),assert=require('node:assert/strict');
const error='HTTP 400: This conversation has reached 100 model turns.';
let state={version:1,enabled:true,records:[],links:[],pending:[{event:{scope:'main',sessionId:'old',runId:'r',status:'error',errorCode:error},expectedStart:1,attempt:1}]};
const files=new Map([['data://state.json',JSON.stringify(state)]]);let creates=0,sends=0,stderr='',finished=false;
const child=spawn(process.execPath,[path.resolve(__dirname,'../dist/main.js')],{stdio:['pipe','pipe','pipe']});child.stderr.on('data',x=>stderr+=x);
const timer=setTimeout(()=>{child.kill();console.error('Startup recovery timed out');process.exitCode=1;},8000);
readline.createInterface({input:child.stdout}).on('line',line=>{const m=JSON.parse(line);let result;
 if(m.method==='host.fs.read')result={content:files.get(m.params.path)};
 else if(m.method==='host.fs.write'){files.set(m.params.path,m.params.content);result={};}
 else if(m.method==='host.fs.mkdir')result={};
 else if(m.method==='host.chat.getRunState')result={run:{running:false,status:'error',error,startedAt:1}};
 else if(m.method==='host.chat.getSession')result={session:{providerId:'p',model:'m',title:'task'}};
 else if(m.method==='host.chat.listMessages')result={messages:[{id:'u',role:'user',content:'continue',timestamp:1}],hasMore:false};
 else if(m.method==='host.chat.listSessions')result={sessions:[]};
 else if(m.method==='host.chat.createSession'){creates++;result={session:{id:'new',providerId:'p',model:'m'}};}
 else if(m.method==='host.chat.openSession')result={accepted:true};
 else if(m.method==='host.chat.sendMessage'){sends++;result={accepted:true};}
 else if(m.method==='host.notify'){result={};finished=true;setTimeout(()=>child.stdin.end(),20);}
 else throw Error('Unexpected '+m.method);
 child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result})+'\n');
});
child.on('exit',code=>{clearTimeout(timer);try{assert.equal(code,0,stderr);assert(finished);assert.equal(creates,1);assert.equal(sends,1);state=JSON.parse(files.get('data://state.json'));assert.equal(state.records[0].phase,'queued');assert.equal(state.pending.length,0);console.log('PASS real process startup restores persisted wait without requiring a UI or boot call');}catch(e){console.error(e);process.exitCode=1;}});

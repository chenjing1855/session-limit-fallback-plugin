'use strict';
function trimMessage(m) {
  const value = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
  return { id:m.id,role:m.role,content:value.slice(0,2000),contentTruncated:value.length>2000,timestamp:m.timestamp,toolName:m.toolName,isError:!!m.isError };
}
async function update(host, agent, limit=20) {
  const next={...agent};
  try {next.run=(await host('host.chat.getRunState',{sessionId:agent.id})).run;}catch(e){next.runReadError=String(e.message||e);}
  try {const r=await host('host.chat.listMessages',{sessionId:agent.id,limit});next.recentMessages=(r.messages||[]).map(trimMessage);next.hasMore=!!r.hasMore;}catch(e){next.messageReadError=String(e.message||e);}
  return next;
}
async function snapshotLinks(host,{sourceSessionId,ancestorIds=[]}) {
  const discovery={limit:200,returned:0,truncatedPossible:false,warnings:[]};
  let sessions;
  try {const r=await host('host.chat.listSessions',{includeSubagents:true,limit:200});if(!Array.isArray(r.sessions))throw new Error('会话列表格式无效');sessions=r.sessions;}
  catch(e){discovery.warnings.push(String(e.message||e));return {agents:[],discovery};}
  discovery.returned=sessions.length;discovery.truncatedPossible=sessions.length>=200;
  if(discovery.truncatedPossible)discovery.warnings.push('宿主只返回最多200个会话，子代理清单可能不完整。');
  const parents=new Set([sourceSessionId,...ancestorIds]),chosen=new Map();
  let changed=true;
  while(changed){changed=false;for(const s of sessions){if(s.parentId&&parents.has(s.parentId)&&!chosen.has(s.id)&&!parents.has(s.id)){chosen.set(s.id,s);parents.add(s.id);changed=true;}}}
  const agents=[];
  for(const s of chosen.values())agents.push({id:s.id,parentId:s.parentId,title:s.title,subagentType:s.subagentType,providerId:s.providerId,model:s.model,snapshotOnly:true});
  return {agents,discovery};
}
async function readLinkedAgents(host, links, {agentId,limit=3,offset=0}={}) {
  if(!Number.isInteger(limit)||limit<1||limit>50)throw new Error('limit须为1到50');
  if(!Number.isInteger(offset)||offset<0)throw new Error('offset须为非负整数');
  let agents=links.agents||[];
  const total=agents.length;
  if(agentId){agents=agents.filter(a=>a.id===agentId);if(!agents.length)throw new Error('该ID不属于此续接链');}
  else agents=agents.slice(offset,offset+10);
  const output=[];for(const agent of agents)output.push(await update(host,agent,agentId?limit:Math.min(limit,3)));
  return {agents:output,discovery:links.discovery,total,nextOffset:agentId?null:offset+agents.length,hasMore:!agentId&&offset+agents.length<total};
}
module.exports={snapshotLinks,readLinkedAgents};

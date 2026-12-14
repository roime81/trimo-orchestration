import {json} from '@sveltejs/kit';
import {randomUUID} from 'node:crypto';
import {database} from '$lib/server/db.js';
import {token,digest,hashPassword,verifyPassword,seal,planSteps} from '$lib/server/security.js';
import {providers,invoke} from '$lib/server/llm.js';
import {executeSteps} from '$lib/server/execution.js';
const cookie='orchas_session';
const fail=(message,status=400)=>json({error:message},{status});
const safeUser=u=>({id:u.id,username:u.username,email:u.email,must_change:u.must_change});
const txt=(v,max=10000)=>typeof v==='string'?v.trim().slice(0,max):'';
const passwordOk=p=>typeof p==='string'&&p.length>=12&&p.length<=256;
const limits=new Map();
function limited(ip){const now=Date.now();if(limits.size>10000)for(const [k,v] of limits)if(v.end<now)limits.delete(k);const x=limits.get(ip);if(!x||x.end<now){limits.set(ip,{n:1,end:now+60000});return false}return ++x.n>12}
async function current(db,cookies){const t=cookies.get(cookie);if(!t)return null;return (await db.query('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=$1 AND s.expires>now()',[digest(t)])).rows[0]}
async function startSession(db,cookies,user,url){const t=token();await db.query("INSERT INTO sessions VALUES($1,$2,now()+interval '7 days')",[digest(t),user.id]);cookies.set(cookie,t,{path:'/',httpOnly:true,sameSite:'strict',secure:url.protocol==='https:',maxAge:604800})}
async function snapshot(db,u){const id=u.id;return {user:safeUser(u),agents:(await db.query("SELECT id,name,description,prompt,provider,model,(secret<>'') AS has_key,x,y FROM agents WHERE user_id=$1 ORDER BY created_at,id",[id])).rows,links:(await db.query('SELECT source,target FROM links WHERE user_id=$1',[id])).rows,workflows:(await db.query('SELECT * FROM workflows WHERE user_id=$1 ORDER BY created_at DESC',[id])).rows,runs:(await db.query('SELECT * FROM runs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',[id])).rows,audit:(await db.query('SELECT action,detail,created_at FROM audit WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',[id])).rows}}
export async function GET({cookies}){const {db}=await database();const u=await current(db,cookies);return json(u?await snapshot(db,u):{user:null},{headers:{'cache-control':'no-store'}})}
export async function POST({request,cookies,url,getClientAddress}){
 if(request.headers.get('origin')!==url.origin)return fail('Request origin rejected. Configure ORIGIN for reverse proxies.',403);
 if(!request.headers.get('content-type')?.includes('application/json'))return fail('JSON required.',415);
 let b;try{const raw=await request.text();if(raw.length>100000)return fail('Request too large.',413);b=JSON.parse(raw)}catch{return fail('Invalid JSON.')}
 if(!b||typeof b!=='object'||Array.isArray(b))return fail('Invalid request.');
 const {db,key}=await database();const u=await current(db,cookies);
 const action=b.action;
 try{
 if(['login','register','recoverUsername','resetPassword'].includes(action)){
 let ip;try{ip=getClientAddress()}catch{ip='unknown'}if(limited(ip))return fail('Too many attempts. Try again in a minute.',429);
 }
 if(action==='login'){
 const username=txt(b.username,80).toLowerCase(),p=typeof b.password==='string'?b.password:'';
 if(p.length>256)return fail('Invalid credentials.',401);
 const user=(await db.query('SELECT * FROM users WHERE username=$1',[username])).rows[0];
 if(!user||!verifyPassword(p,user.password))return fail('Invalid credentials.',401);
 await startSession(db,cookies,user,url);return json({ok:true});
 }
 if(action==='register'){
 const username=txt(b.username,80).toLowerCase(),email=txt(b.email,254).toLowerCase();
 if(!/^[a-z0-9_.-]{3,40}$/.test(username)||!/^\S+@\S+\.\S+$/.test(email)||!passwordOk(b.password))return fail('Use a valid email, 3–40 character username and password of at least 12 characters.');
 const recovery=token();const id=randomUUID();
 const r=await db.query('INSERT INTO users(id,username,email,password,recovery) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id',[id,username,email,hashPassword(b.password),digest(recovery)]);
 if(!r.rows.length)return fail('Username or email unavailable.',409);
 await startSession(db,cookies,{id},url);return json({recovery});
 }
 if(action==='recoverUsername'||action==='resetPassword'){
 const code=txt(b.recovery,64);if(code.length!==64)return fail('Invalid recovery code.');
 const user=(await db.query('SELECT * FROM users WHERE recovery=$1',[digest(code)])).rows[0];
 if(!user)return fail('Invalid recovery code.');
 if(action==='recoverUsername')return json({username:user.username});
 if(!passwordOk(b.password))return fail('Use a password of 12–256 characters.');
 const recovery=token();
 const reset=await db.transaction(async tx=>{const r=await tx.query('UPDATE users SET password=$1,recovery=$2,must_change=false WHERE id=$3 AND recovery=$4 RETURNING id',[hashPassword(b.password),digest(recovery),user.id,digest(code)]);if(!r.rows.length)return false;await tx.query('DELETE FROM sessions WHERE user_id=$1',[user.id]);return true});
 if(!reset)return fail('Recovery code already used.');
 return json({recovery});
 }
 if(!u)return fail('Sign in required.',401);
 const id=u.id;
 const audit=async(a,d='')=>db.query('INSERT INTO audit(id,user_id,action,detail) VALUES($1,$2,$3,$4)',[randomUUID(),id,a,d]);
 const owned=async aid=>(await db.query('SELECT * FROM agents WHERE id=$1 AND user_id=$2',[aid,id])).rows[0];
 if(action==='logout'){await db.query('DELETE FROM sessions WHERE token=$1',[digest(cookies.get(cookie))]);cookies.delete(cookie,{path:'/'});return json({ok:true})}
 if(action==='changePassword'){
 if(typeof b.current!=='string'||b.current.length>256||!verifyPassword(b.current,u.password)||!passwordOk(b.password))return fail('Check your current password and use a new password of 12–256 characters.');
 const recovery=token();
 await db.transaction(async tx=>{await tx.query('UPDATE users SET password=$1,recovery=$2,must_change=false WHERE id=$3',[hashPassword(b.password),digest(recovery),id]);await tx.query('DELETE FROM sessions WHERE user_id=$1',[id])});
 await startSession(db,cookies,u,url);await audit(action);return json({recovery});
 }
 if(u.must_change)return fail('Change the default password in Settings before using your workspace.',403);
 if(action==='saveAgent'){
 const name=txt(b.name,80);if(!name)return fail('Agent name is required.');
 const provider=txt(b.provider,30);if(provider&&!providers.includes(provider))return fail('Unsupported provider.');
 const old=b.id?await owned(b.id):null;if(b.id&&!old)return fail('Agent not found.',404);
 const aid=old?.id||randomUUID(),model=txt(b.model,200);
 const secret=b.clearKey?'':txt(b.apiKey,4096)?seal(txt(b.apiKey,4096),key):old?.provider===provider?old.secret:'';
 if(old)await db.query('UPDATE agents SET name=$1,description=$2,prompt=$3,provider=$4,model=$5,secret=$6 WHERE id=$7 AND user_id=$8',[name,txt(b.description,1000),txt(b.prompt),provider,model,secret,aid,id]);
 else {const n=Number((await db.query('SELECT count(*) AS n FROM agents WHERE user_id=$1',[id])).rows[0].n);await db.query('INSERT INTO agents(id,user_id,name,description,prompt,provider,model,secret,x,y) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[aid,id,name,txt(b.description,1000),txt(b.prompt),provider,model,secret,60+n%3*250,80+Math.floor(n/3)*150])}
 await audit(action,aid);return json({id:aid});
 }
 if(action==='duplicateAgent'){
 const a=await owned(b.id);if(!a)return fail('Agent not found.',404);
 const aid=randomUUID();
 await db.query('INSERT INTO agents(id,user_id,name,description,prompt,provider,model,x,y) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[aid,id,(a.name.slice(0,73)+' (copy)'),a.description,a.prompt,a.provider,a.model,Math.min(a.x+35,10000),Math.min(a.y+105,10000)]);
 await audit(action,aid);return json({id:aid});
 }
 if(action==='layoutAgents'){
 const rows=(await db.query('SELECT id FROM agents WHERE user_id=$1 ORDER BY created_at,id',[id])).rows;
 await db.transaction(async tx=>{for(let i=0;i<rows.length;i++)await tx.query('UPDATE agents SET x=$1,y=$2 WHERE user_id=$3 AND id=$4',[60+i%4*240,60+Math.floor(i/4)*140,id,rows[i].id])});
 await audit(action);return json({ok:true});
 }
 if(action==='testModel'){
 const a=await owned(b.id);if(!a)return fail('Agent not found.',404);
 try{const answer=await invoke(a,[{role:'user',content:'Reply briefly to confirm this connection is working.'}],key);await audit(action,a.id);return json({answer})}catch(e){return fail(e.message,502)}
 }
 if(action==='clearChat'){
 const a=await owned(b.id);if(!a)return fail('Agent not found.',404);
 await db.query('DELETE FROM messages WHERE user_id=$1 AND agent_id=$2',[id,a.id]);await audit(action,a.id);return json({ok:true});
 }
 if(action==='deleteAgent'){
 if(!await owned(b.id))return fail('Agent not found.',404);
 await db.transaction(async tx=>{const w=(await tx.query('SELECT id,steps FROM workflows WHERE user_id=$1',[id])).rows;for(const f of w)if(f.steps.includes(b.id))await tx.query('UPDATE workflows SET steps=$1::jsonb WHERE id=$2 AND user_id=$3',[JSON.stringify(f.steps.filter(x=>x!==b.id)),f.id,id]);await tx.query('DELETE FROM agents WHERE id=$1 AND user_id=$2',[b.id,id])});
 await audit(action,b.id);return json({ok:true});
 }
 if(action==='moveAgent'){if(!await owned(b.id))return fail('Agent not found.',404);if(!Number.isFinite(b.x)||!Number.isFinite(b.y))return fail('Invalid position.');await db.query('UPDATE agents SET x=$1,y=$2 WHERE id=$3 AND user_id=$4',[Math.max(0,Math.min(10000,Math.round(b.x))),Math.max(0,Math.min(10000,Math.round(b.y))),b.id,id]);return json({ok:true})}
 if(action==='link'||action==='unlink'){
 if(b.source===b.target||!await owned(b.source)||!await owned(b.target))return fail('Choose two different agents in your account.');
 if(action==='link')await db.query('INSERT INTO links VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,b.source,b.target]);else await db.query('DELETE FROM links WHERE user_id=$1 AND source=$2 AND target=$3',[id,b.source,b.target]);await audit(action);return json({ok:true});
 }
 if(action==='history'||action==='chat'){
 const a=await owned(b.id);if(!a)return fail('Agent not found.',404);
 const history=async()=> (await db.query('SELECT role,content,created_at FROM (SELECT * FROM messages WHERE user_id=$1 AND agent_id=$2 ORDER BY created_at DESC,id DESC LIMIT 100) m ORDER BY created_at,id',[id,a.id])).rows;
 if(action==='history')return json({messages:await history()});
 const content=txt(b.content);if(!content)return fail('Message required.');
 const previous=(await history()).slice(-20).map(({role,content})=>({role,content}));
 const answer=await invoke(a,[...previous,{role:'user',content}],key);
 await db.transaction(async tx=>{await tx.query('INSERT INTO messages(id,user_id,agent_id,role,content) VALUES($1,$2,$3,$4,$5)',[randomUUID(),id,a.id,'user',content]);await tx.query("INSERT INTO messages(id,user_id,agent_id,role,content,created_at) VALUES($1,$2,$3,$4,$5,now()+interval '1 millisecond')",[randomUUID(),id,a.id,'assistant',answer])});
 await audit(action,a.id);return json({messages:await history()});
 }
 if(action==='saveWorkflow'){
 const name=txt(b.name,80);if(!name)return fail('Workflow name required.');
 const agents=(await db.query('SELECT id FROM agents WHERE user_id=$1',[id])).rows;
 let steps;try{steps=planSteps(b.steps,agents)}catch(e){return fail(e.message)}
 const mode=b.mode??'sequential';if(!['sequential','parallel'].includes(mode))return fail('Invalid execution mode.');
 const wid=b.id||randomUUID();
 if(b.id){const r=await db.query('UPDATE workflows SET name=$1,steps=$2::jsonb,mode=$5 WHERE id=$3 AND user_id=$4 RETURNING id',[name,JSON.stringify(steps),wid,id,mode]);if(!r.rows.length)return fail('Workflow not found.',404)}
 else await db.query('INSERT INTO workflows(id,user_id,name,steps,mode) VALUES($1,$2,$3,$4::jsonb,$5)',[wid,id,name,JSON.stringify(steps),mode]);
 await audit(action,wid);return json({id:wid});
 }
 if(action==='deleteWorkflow'){await db.query('DELETE FROM workflows WHERE id=$1 AND user_id=$2',[b.id,id]);await audit(action,b.id);return json({ok:true})}
 if(action==='runWorkflow'){
 const w=(await db.query('SELECT * FROM workflows WHERE id=$1 AND user_id=$2',[b.id,id])).rows[0];
 const input=txt(b.input);if(!w||!input||!w.steps.length)return fail('Choose a valid workflow and input.');
 const rid=randomUUID(),mode=w.mode||'sequential';
 const selected=[];for(const aid of w.steps){const a=await owned(aid);if(!a)return fail('A workflow agent was removed.');if(!a.provider||!a.model||(!a.secret&&a.provider!=='custom'))return fail('Configure the model and credentials for '+a.name+' first.');selected.push(a)}
 await db.query("INSERT INTO runs(id,user_id,workflow_id,status,input,mode) VALUES($1,$2,$3,'running',$4,$5)",[rid,id,w.id,input,mode]);
 try{
 const result=await executeSteps({agents:selected,input,mode,invoke:(a,content)=>invoke(a,[{role:'user',content}],key),onProgress:out=>db.query('UPDATE runs SET output=$1::jsonb WHERE id=$2 AND user_id=$3',[JSON.stringify(out),rid,id])});
 await db.query('UPDATE runs SET status=$1,output=$2::jsonb WHERE id=$3 AND user_id=$4',[result.status,JSON.stringify(result.output),rid,id]);
 }catch(e){await db.query("UPDATE runs SET status='failed' WHERE id=$1 AND user_id=$2",[rid,id]);}
 await audit(action,rid);return json({id:rid});
 }
 return fail('Unknown action.',404);
 }catch(e){console.error('Orchas operation failed',action,e.name);return fail('Operation failed. Check configuration and try again.',500)}
}

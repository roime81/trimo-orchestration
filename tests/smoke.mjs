import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=await mkdtemp(join(tmpdir(),'orchas-ci-'));
const origin='http://127.0.0.1:4178';
let child;
const model=createServer(async(req,res)=>{let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);res.setHeader('content-type','application/json');res.end(JSON.stringify({choices:[{message:{content:'Model: '+body.messages.at(-1).content}}]}))});
await new Promise(r=>model.listen(0,'127.0.0.1',r));
const endpoint='http://127.0.0.1:'+model.address().port+'/v1/chat/completions';
async function boot(){child=spawn(process.execPath,['build'],{env:{...process.env,PORT:'4178',HOST:'127.0.0.1',ORIGIN:origin,ORCHAS_DATA_DIR:dir,ORCHAS_ADMIN_PASSWORD:'admin',ORCHAS_CUSTOM_ENDPOINT:endpoint},stdio:'inherit'});for(let i=0;i<120;i++){try{const r=await fetch(origin+'/api');if(r.ok)return}catch{}await new Promise(r=>setTimeout(r,500))}throw Error('Server failed to start')}
async function stop(){if(!child||child.exitCode!==null)return;const exited=new Promise(r=>child.once('exit',r));child.kill();await exited}
let cookie='';
async function post(action,fields={},expected=200){const r=await fetch(origin+'/api',{method:'POST',headers:{origin,'content-type':'application/json',cookie},body:JSON.stringify({action,...fields})});const data=await r.json();assert.equal(r.status,expected,JSON.stringify(data));const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];return data}
async function state(){return (await fetch(origin+'/api',{headers:{cookie}})).json()}
try{
 await boot();assert.equal((await fetch(origin)).status,200);assert.equal((await fetch(origin+'/workspace')).status,200);
 await post('login',{username:'admin',password:'admin'});assert.equal((await state()).user.must_change,true);
 await post('saveAgent',{name:'blocked'},403);
 const admin=await post('changePassword',{current:'admin',password:'admin-password-long'});
 assert.equal(admin.recovery.length,64);
 const a=await post('saveAgent',{name:'Research',prompt:'Test',provider:'custom',model:'mock'});
 const b=await post('saveAgent',{name:'Reviewer',provider:'custom',model:'mock'});
 await post('link',{source:a.id,target:b.id});
 const w=await post('saveWorkflow',{name:'Research flow',steps:[a.id,b.id]});
 const chat=await post('chat',{id:a.id,content:'hello'});assert.equal(chat.messages.at(-1).content,'Model: hello');
 await post('runWorkflow',{id:w.id,input:'task'});const done=(await state()).runs[0];assert.equal(done.status,'completed');assert.equal(done.output[1].output,'Model: Model: task');
 const check=await post('testModel',{id:a.id});assert.ok(check.answer.startsWith('Model:'));
 const copy=await post('duplicateAgent',{id:a.id});assert.equal((await state()).agents.find(x=>x.id===copy.id).has_key,false);await post('deleteAgent',{id:copy.id});
 await post('layoutAgents');assert.equal((await state()).agents[0].x,60);
 const parallel=await post('saveWorkflow',{name:'Independent',steps:[a.id,b.id],mode:'parallel'});
 const pr=await post('runWorkflow',{id:parallel.id,input:'same task'});const parallelRun=(await state()).runs.find(x=>x.id===pr.id);assert.equal(parallelRun.status,'completed');assert.deepEqual(parallelRun.output.map(x=>x.output),['Model: same task','Model: same task']);
 await post('deleteWorkflow',{id:parallel.id});
 const firstCookie=cookie;
 await post('logout');await post('register',{username:'second',email:'second@example.com',password:'a-strong-password'});
 assert.equal((await state()).agents.length,0);await post('deleteAgent',{id:a.id},404);await post('duplicateAgent',{id:a.id},404);await post('testModel',{id:a.id},404);await post('clearChat',{id:a.id},404);
 await post('logout');cookie=firstCookie;await post('login',{username:'admin',password:'admin-password-long'});
 assert.equal((await state()).agents.length,2);
 const session=cookie;await stop();await boot();cookie=session;
 const restored=await state();assert.equal(restored.agents.length,2);assert.equal(restored.links.length,1);assert.equal(restored.workflows.length,1);assert.equal(restored.runs[0].status,'completed');assert.equal((await post('history',{id:a.id})).messages.length,2);await post('clearChat',{id:a.id});assert.equal((await post('history',{id:a.id})).messages.length,0);
 await post('logout');assert.equal((await post('recoverUsername',{recovery:admin.recovery})).username,'admin');
 const reset=await post('resetPassword',{recovery:admin.recovery,password:'new-admin-password'});assert.equal(reset.recovery.length,64);await post('resetPassword',{recovery:admin.recovery,password:'another-password'},400);
 await post('login',{username:'admin',password:'new-admin-password'});assert.equal((await state()).agents.length,2);
 console.log('Orchas HTTP smoke: authentication, account isolation, persistence, recovery passed');
}finally{await stop();await new Promise(r=>model.close(r));await rm(dir,{recursive:true,force:true})}

import test from 'node:test';
import assert from 'node:assert/strict';
import {executeSteps} from '../src/lib/server/execution.js';
const agents=[{name:'A'},{name:'B'},{name:'C'}];
test('sequential passes previous output',async()=>{const r=await executeSteps({agents,input:'task',invoke:async(a,x)=>a.name+':'+x});assert.equal(r.status,'completed');assert.equal(r.output[2].output,'C:B:A:task')});
test('parallel shares input and limits concurrency',async()=>{let active=0,peak=0;const many=Array.from({length:9},(_,i)=>({name:String(i)}));const r=await executeSteps({agents:many,input:'task',mode:'parallel',invoke:async(a,x)=>{active++;peak=Math.max(active,peak);await new Promise(r=>setTimeout(r,5));active--;return a.name+':'+x}});assert.equal(peak,4);assert.deepEqual(r.output.map(x=>x.output),many.map(a=>a.name+':task'))});
test('parallel partial success preserves failures and successful results',async()=>{const r=await executeSteps({agents,input:'x',mode:'parallel',invoke:async(a)=>{if(a.name==='B')throw Error('failure');return a.name}});assert.equal(r.status,'partial');assert.equal(r.output[1].error,'failure');assert.equal(r.output[2].output,'C')});
test('sequential fails closed',async()=>{const r=await executeSteps({agents,input:'x',invoke:async()=>{throw Error('failure')}});assert.equal(r.status,'failed');assert.equal(r.output.length,1)});

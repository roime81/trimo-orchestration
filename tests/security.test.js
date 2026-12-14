import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {hashPassword,verifyPassword,seal,unseal,digest,token,planSteps} from '../src/lib/server/security.js';
test('password hashing is salted and rejects wrong passwords',()=>{const a=hashPassword('a-long-password');assert.notEqual(a,hashPassword('a-long-password'));assert.ok(verifyPassword('a-long-password',a));assert.ok(!verifyPassword('incorrect',a))});
test('vault encryption is authenticated',()=>{const k=randomBytes(32),s=seal('api-secret',k);assert.equal(unseal(s,k),'api-secret');assert.throws(()=>unseal(s,randomBytes(32)))});
test('session token and recovery digests',()=>{assert.notEqual(token(),token());assert.equal(digest(token()).length,64)});
test('workflow rejects foreign and duplicate agents',()=>{const a=[{id:'a'},{id:'b'}];assert.deepEqual(planSteps(['b','a'],a),['b','a']);assert.throws(()=>planSteps(['a','x'],a));assert.throws(()=>planSteps(['a','a'],a))});

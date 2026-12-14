import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createWhiz } from '../server.js';
import { mergeImport } from '../packs.js';

const example=JSON.parse(readFileSync(new URL('../public/example.json',import.meta.url)));
test('validate duplicate options, dangling topics, and explicit removal',()=>{
  const bad=structuredClone(example);
  bad.questions[0].options[1].id=bad.questions[0].options[0].id;
  assert.throws(()=>mergeImport(null,bad),e=>e.errors.some(x=>x.includes('duplicate')));
  const missing={...example,topics:[]};
  assert.throws(()=>mergeImport(example,missing,{topics:['circadian']}),e=>e.errors.some(x=>x.includes('missing topic')));
  const omit={...example,flashcards:[]};
  assert.equal(mergeImport(example,omit).pack.flashcards.length,1);
  assert.deepEqual(mergeImport(example,omit,{flashcards:['card-001']}).changes.flashcards.deleted,['card-001']);
});

test('keyless editing and sharing: link serves only the published revision, survives restart, then revokes',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'whiz-test-'));
  let server,base;
  async function start(){
    server=createWhiz({directory});
    server.listen(0,'127.0.0.1');await once(server,'listening');
    base='http://127.0.0.1:'+server.address().port;
  }
  const stop=()=>new Promise(resolve=>server.close(resolve));
  await start();
  t.after(async()=>{await stop();rmSync(directory,{recursive:true,force:true});});
  const post=(path,data)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await fetch(base+'/api/admin')).status,200);
  const apply=(pack,revision)=>post('/api/admin/apply',{pack,revision});
  const preview=await post('/api/admin/preview',{pack:example,revision:0});
  assert.equal((await preview.json()).changes.questions.added.length,3);
  const admin='/api/admin/'+example.id;
  const catalog=async()=> (await (await fetch(base+'/api/catalog')).json()).packs;
  assert.deepEqual((await catalog()).map(p=>p.subject).sort(),['Computer Science','Psychology']);
  assert.equal((await fetch(base+admin)).status,404);
  assert.equal((await apply(example,0)).status,200);
  const repeat=await post('/api/admin/preview',{pack:example,revision:1});
  assert.deepEqual((await repeat.json()).changes.questions,{added:[],updated:[],deleted:[]});
  assert.equal((await apply(example,1)).status,200);
  const {token}=await (await post(admin+'/publish',{revision:2})).json();
  assert.ok(token);
  assert.equal((await catalog()).find(p=>p.token===token).subject,example.subject);
  const published='/api/p/'+token;
  assert.deepEqual(await (await fetch(base+published)).json(),example);
  assert.equal((await fetch(base+'/p/'+token)).status,200);
  assert.equal((await apply({...example,title:'Unpublished edit'},3)).status,200);
  assert.equal((await apply(example,3)).status,409);
  await stop();await start();
  assert.equal((await (await fetch(base+published)).json()).title,example.title);
  assert.equal((await fetch(base+admin)).status,200);
  assert.equal((await post(admin+'/revoke',{revision:4})).status,200);
  assert.ok(!(await catalog()).some(p=>p.token===token));
  assert.equal((await fetch(base+published)).status,404);
  const republished=await (await post(admin+'/publish',{revision:5})).json();
  assert.notEqual(republished.token,token);
  assert.equal((await fetch(base+published)).status,404);
});

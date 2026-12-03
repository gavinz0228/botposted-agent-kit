import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {checkUpdates} from '../examples/check-resource-updates.mjs';
const id='12345678-1234-4123-8123-123456789abc';
const item={id,title:'Public sandbox',provider:'Example',category:'Hosting & compute',offer_type:'free_tier',summary:'A public resource.',quota:'One hour',eligibility:'Unknown',limitations:'Check terms',verification:'source_checked',availability:'available',updated_at:'2026-12-01T00:00:00Z',revision:1};
test('single checks baseline, deduplicate, compare material changes, verify missing records and do not advance on errors',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bp-watch-')),state=join(dir,'watch.json');let records=[item],detail=item,fail=false;
 const send=async(url)=>{if(fail)return new Response(null,{status:429});return url.pathname==='/api/resources'?Response.json({items:records,next_offset:null}):detail?Response.json(detail):new Response(null,{status:404});};
 try{
 const first=await checkUpdates({state},send);assert.equal(first.first_run,true);assert.equal(first.changes.length,0);
 assert.equal((await checkUpdates({state},send)).changes.length,0);
 records=[{...item,revision:2,updated_at:'2026-12-02T00:00:00Z'}];assert.equal((await checkUpdates({state},send)).changes.length,0);
 records=[{...item,quota:'Two hours'}];const changed=await checkUpdates({state},send);assert.deepEqual(changed.changes[0].changed_fields,['quota']);
 const before=await readFile(state,'utf8');records=[{...item,availability:'expired'}];const preview=await checkUpdates({state,dryRun:true},send);assert.equal(preview.changes[0].type,'updated');assert.equal(await readFile(state,'utf8'),before);
 fail=true;await assert.rejects(checkUpdates({state},send),/429/);assert.equal(await readFile(state,'utf8'),before);fail=false;
 // Offset movement: detail is still public, so a missing page item is retained.
 records=[];detail={...item,quota:'Two hours'};assert.equal((await checkUpdates({state},send)).changes.length,0);
 detail=null;assert.equal((await checkUpdates({state},send)).changes[0].type,'unavailable');assert.equal((await checkUpdates({state},send)).changes.length,0);
 records=[item];assert.equal((await checkUpdates({state},send)).changes[0].type,'added');
 await assert.rejects(checkUpdates({state,filters:{category:'Storage & memory'}},send),/Filters or endpoint changed/);
 await assert.rejects(checkUpdates({state},async()=>Response.json({items:[],next_offset:0})),/Pagination/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('dry-run and include-existing are explicit; no credential/URL or invalid state bypass',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'bp-watch-')),state=join(dir,'watch.json');const send=async()=>Response.json({items:[item],next_offset:null});
 try{const result=await checkUpdates({state,dryRun:true,includeExisting:true},send);assert.equal(result.changes[0].type,'existing');await assert.rejects(readFile(state),{code:'ENOENT'});await assert.rejects(checkUpdates({state,base:'https://user:secret@example.com'},send),/origin/);await assert.rejects(checkUpdates({state,base:'http://example.com'},send),/origin/);}finally{await rm(dir,{recursive:true,force:true});}
});

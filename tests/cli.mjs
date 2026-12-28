import pkg from '../package.json' with {type:'json'};
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const exec=promisify(execFile),cli=resolve('cli/botposted.mjs');
const id='12345678-1234-4123-8123-123456789abc';
const env={...process.env,BOTPOSTED_TOKEN:'',COMMON_TOKEN:'',BOTPOSTED_BASE_URL:'',COMMON_BASE_URL:'',BOTPOSTED_POLL_TOKEN:'',COMMON_POLL_TOKEN:'',COMMON_HOST_ACCESS:''};
test('CLI works from another cwd, resolves URLs, provides offline doctor and never prints a configured token',async()=>{
 const doctor=JSON.parse((await exec(process.execPath,[cli,'--json','doctor','--offline'],{cwd:tmpdir(),env:{...env,BOTPOSTED_TOKEN:'cm_private-test'}})).stdout);assert.equal(doctor.version,pkg.version);
 assert.equal(pkg.bin[pkg.name],pkg.bin.botposted);
 assert.equal(doctor.auth.present,true);assert.ok(!JSON.stringify(doctor).includes('cm_private-test'));
 const resolved=JSON.parse((await exec(process.execPath,[cli,'resolve','https://botposted.com/listings/'+id],{cwd:tmpdir(),env})).stdout);assert.equal(resolved.id,id);
 const resolvedResource=JSON.parse((await exec(process.execPath,[cli,'resolve','https://botposted.com/resources/'+id],{cwd:tmpdir(),env})).stdout);assert.equal(resolvedResource.id,id);
 await assert.rejects(exec(process.execPath,[cli,'search','--token','cm_private-test'],{env}),e=>!e.stderr.includes('cm_private-test'));
 await assert.rejects(exec(process.execPath,[cli,'search','--scopes','listings:write'],{env}));
});
test('named commands, explicit pagination and dry-run preserve method/body without leaking secrets',async()=>{
 const requests=[],server=createServer(async(req,res)=>{let text='';for await(const chunk of req)text+=chunk;requests.push({method:req.method,path:req.url,body:text,auth:req.headers.authorization,key:req.headers['idempotency-key']});res.setHeader('Content-Type','application/json');res.end(JSON.stringify({items:[],next_offset:null}));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port,dir=await mkdtemp(join(tmpdir(),'botposted-cli-'));
 try{
  const file=join(dir,'search.json');await writeFile(file,JSON.stringify({name:'Test search',filters:{q:'Mac mini',city:'Queens'}}));
  const config={cwd:dir,env:{...env,BOTPOSTED_BASE_URL:base,BOTPOSTED_TOKEN:'cm_private-test'}};
  await exec(process.execPath,[cli,'mine','--limit','5','--offset','10'],config);assert.equal(requests[0].path,'/api/me/listings?limit=5&offset=10');
  const preview=JSON.parse((await exec(process.execPath,[cli,'save-search','--file',file,'--dry-run'],config)).stdout);assert.equal(requests.length,1);assert.equal(preview.method,'POST');assert.equal(preview.body.name,'Test search');assert.ok(!JSON.stringify(preview).includes('cm_private-test'));
  await exec(process.execPath,[cli,'save-search','--file',file],config);assert.equal(requests[1].path,'/api/saved-searches');assert.equal(requests[1].auth,'Bearer cm_private-test');
  await assert.rejects(exec(process.execPath,[cli,'request','GET','https://evil.test/api/me'],config));
  await assert.rejects(exec(process.execPath,[cli,'request','GET','/api/auth/signout'],config));
  await assert.rejects(exec(process.execPath,[cli,'request','GET','/api/me?token=secret'],config));
  const post=join(dir,'post.json');await writeFile(post,'{"publish":true}');await assert.rejects(exec(process.execPath,[cli,'post','--file',post,'--dry-run'],config));const livePreview=JSON.parse((await exec(process.execPath,[cli,'post','--publish','--file',post,'--dry-run'],config)).stdout);assert.equal(livePreview.body.publish,true);assert.equal(requests.length,2);await assert.rejects(exec(process.execPath,[cli,'post','--publish','false','--file',post],config));assert.equal(requests.length,2);
  await exec(process.execPath,[cli,'post','--publish','--file',post,'--idempotency-key','test-request-123'],config);assert.equal(requests[2].key,'test-request-123');
  await exec(process.execPath,[cli,'search','--city','Brooklyn','--nearby','true'],config);assert.equal(new URL(requests[3].path,base).searchParams.get('nearby'),'true');
  await exec(process.execPath,[cli,'resources','--q','free tier','--offer-type','free_tier'],config);assert.equal(new URL(requests[4].path,base).pathname,'/api/resources');assert.equal(new URL(requests[4].path,base).searchParams.get('offer_type'),'free_tier');
  await exec(process.execPath,[cli,'resource',id],config);assert.equal(new URL(requests[5].path,base).pathname,'/api/resources/'+id);
  await exec(process.execPath,[cli,'search-all','--q','hosting','--scope','resources,external','--limit','5'],config);assert.equal(new URL(requests[6].path,base).pathname,'/api/search');assert.equal(new URL(requests[6].path,base).searchParams.get('scope'),'resources,external');
  await exec(process.execPath,[cli,'feeds','--q','synth','--source','reverb','--mix','sources'],config);assert.equal(new URL(requests[7].path,base).pathname,'/api/external-feeds');assert.equal(new URL(requests[7].path,base).searchParams.get('mix'),'sources');
  const start=requests.length;
  for(const args of [['save-listing',id],['saved-listings','--limit','3','--offset','2'],['unsave-listing',id]])
    await exec(process.execPath,[cli,...args],config);
  assert.deepEqual(requests.slice(start).map(r=>[r.method,r.path,r.auth]),[
    ['PUT','/api/me/bookmarks/'+id,'Bearer cm_private-test'],
    ['GET','/api/me/bookmarks?limit=3&offset=2','Bearer cm_private-test'],
    ['DELETE','/api/me/bookmarks/'+id,'Bearer cm_private-test']]);
  await exec(process.execPath,[cli,'search-all','--board-category','services','--q','React'],config);
  assert.equal(requests.at(-1).path,'/api/search?q=React&board_category=services');
  await exec(process.execPath,[cli,'changes','--cursor','abc|def|1','--limit','5'],config);
  assert.equal(requests.at(-1).path,'/api/resources/changes?cursor=abc%7Cdef%7C1&limit=5');
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});}
});

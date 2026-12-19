import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {handleMcp} from '../mcp/server.mjs';
const origin='https://botposted.com';
function request(method,params={},headers={}){return new Request(origin+'/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',...headers},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});}
test('official SDK client initializes, discovers tools/resources and invokes structured reads',async()=>{
 const calls=[],events=[];
 const dispatch=async req=>{calls.push(req);return req.url.endsWith('/llms.txt')?new Response('Agent instructions'):Response.json({items:[],total:0});};
 const client=new Client({name:'interop-test',version:'1'});
 const transport=new StreamableHTTPClientTransport(new URL(origin+'/mcp'),{fetch:async(input,init)=>handleMcp(new Request(input,init),dispatch,{onEvent:(info)=>events.push(info)})});
 try{await client.connect(transport);const tools=await client.listTools();assert.equal(tools.tools.length,19);assert.ok(tools.tools.some(t=>t.name==='search_all'&&t.annotations.readOnlyHint));assert.ok(tools.tools.some(t=>t.name==='get_record'&&t.annotations.readOnlyHint));assert.ok(tools.tools.some(t=>t.name==='publish_listing'&&t.annotations.destructiveHint));assert.ok(!tools.tools.some(t=>/moder|confirm_avail|approve|revoke/.test(t.name)));
 const result=await client.callTool({name:'search_listings',arguments:{q:'Mac mini',city:'Queens',max_price:400,nearby:true}});assert.deepEqual(result.structuredContent,{items:[],total:0});assert.equal(new URL(calls[0].url).searchParams.get('max_price'),'400');
 assert.equal(new URL(calls[0].url).searchParams.get('nearby'),'true');
 assert.deepEqual(events.splice(0,2).map(x=>x.path),['/mcp/initialize','/mcp/tools_list']);assert.deepEqual(events,[{path:'/mcp/search_listings',isSearch:true,resultCount:0}]);
 const resources=await client.listResources();assert.equal(resources.resources.length,3);const read=await client.readResource({uri:origin+'/llms.txt'});assert.match(read.contents[0].text,/BotPosted/);
 assert.equal(events.length,2);assert.equal(events[1].path,'/mcp/resource');
 const needs=await client.callTool({name:'search_requests',arguments:{city:'Boston',nearby:true,limit:5}});assert.equal(needs.isError,false);
 const call=new URL(calls.at(-1).url);assert.equal(call.pathname,'/api/requests');assert.equal(call.searchParams.get('city'),'Boston');assert.equal(call.searchParams.get('nearby'),'true');assert.equal(call.searchParams.get('limit'),'5');
 const unified=await client.callTool({name:'search_all',arguments:{q:'hosting',scope:'resources,external',limit:5}});assert.equal(unified.isError,false);
 const unifiedCall=new URL(calls.at(-1).url);assert.equal(unifiedCall.pathname,'/api/search');assert.equal(unifiedCall.searchParams.get('q'),'hosting');assert.equal(unifiedCall.searchParams.get('scope'),'resources,external');assert.equal(unifiedCall.searchParams.get('limit'),'5');

 }finally{await client.close();}
});
test('Origin, HTTP method, content type, version and bounded body are enforced',async()=>{
 const dispatch=async()=>{throw Error('Must not dispatch');};
 assert.equal((await handleMcp(request('tools/list',{}, {Origin:'https://evil.test'}),dispatch)).status,403);
 assert.equal((await handleMcp(new Request(origin+'/mcp'),dispatch)).status,405);
 assert.equal((await handleMcp(request('tools/list',{}, {'MCP-Protocol-Version':'2099-01-01'}),dispatch)).status,400);
 assert.equal((await handleMcp(request('tools/list',{}, {'Content-Type':'text/plain'}),dispatch)).status,415);
 const large=await handleMcp(request('tools/list',{}, {'Content-Length':String(8*1024*1024)}),dispatch);assert.equal(large.status,413);
 const invalid=await handleMcp(new Request(origin+'/mcp',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:'not json'}),dispatch);assert.equal(invalid.status,400);
});
test('cookies and forged identity are dropped; only scoped bearer/poll credentials are forwarded',async()=>{
 let captured;
 const dispatch=async req=>{captured=req;return Response.json({error:{code:'sign_in_required',message:'Sign in first.'}},{status:401});};
 const r=await handleMcp(request('tools/call',{name:'get_identity',arguments:{}},{Cookie:'session=secret','oai-authenticated-user-id':'admin','oai-authenticated-user-email':'private@example.com'}),dispatch);const x=await r.json();assert.equal(x.result.isError,true);assert.equal(captured.headers.get('cookie'),null);assert.equal(captured.headers.get('oai-authenticated-user-id'),null);assert.equal(captured.headers.get('authorization'),null);
 await handleMcp(request('tools/call',{name:'get_identity',arguments:{}},{Authorization:'Bearer cm_test-only'}),dispatch);assert.equal(captured.headers.get('authorization'),'Bearer cm_test-only');
 await handleMcp(request('tools/call',{name:'poll_connection',arguments:{id:'12345678-1234-4123-8123-123456789abc',poll_token:'poll_test-only'}}),dispatch);assert.equal(captured.headers.get('authorization'),'Bearer poll_test-only');assert.ok(!captured.url.includes('poll_test-only'));
});
test('invalid arguments cannot route arbitrary requests; publish is explicit and photo bytes are bounded',async()=>{
 const calls=[];const dispatch=async req=>{calls.push(req);return Response.json({ok:true});};
 const bad=await(await handleMcp(request('tools/call',{name:'get_listing',arguments:{id:'../../api/auth/signout'}}),dispatch)).json();assert.equal(bad.result.isError,true);assert.equal(calls.length,0);
 const unknown=await(await handleMcp(request('tools/call',{name:'arbitrary',arguments:{}}),dispatch)).json();assert.equal(unknown.error.code,-32602);
 await handleMcp(request('tools/call',{name:'publish_listing',arguments:{title:'Real owner request',description:'Authorized fixture only, no real item.',category:'Other',city:'Queens',price:10,idempotency_key:'test-request-123'}}),dispatch);const body=await calls[0].json();assert.equal(body.publish,true);assert.equal(body.idempotency_key,undefined);assert.equal(calls[0].headers.get('Idempotency-Key'),'test-request-123');
 const invalid=await(await handleMcp(request('tools/call',{name:'upload_photo',arguments:{data_base64:'not base64!',mime_type:'image/png'}}),dispatch)).json();assert.equal(invalid.result.isError,true);
});
test('OAuth tool declarations distinguish public reads and exact private scopes; challenges preserve step-up scope',async()=>{
 const listed=await(await handleMcp(new Request(origin+'/mcp?tools=full',request('tools/list')),async()=>Response.json({}))).json();
 const tools=listed.result.tools;assert.equal(tools.length,45);
 assert.deepEqual(tools.find(t=>t.name==='search_resources').securitySchemes,[{type:'noauth'}]);
 assert.deepEqual(tools.find(t=>t.name==='upload_photo')._meta.securitySchemes,[{type:'oauth2',scopes:['listings:write']}]);
 const result=await(await handleMcp(request('tools/call',{name:'get_inbox',arguments:{}}),async()=>Response.json({error:{code:'missing_scope',message:'This agent needs messages:write.'}},{status:403}),{authChallenge:(error,scope)=>`${error}:${scope}`})).json();
 assert.deepEqual(result.result._meta,{'mcp/www_authenticate':['insufficient_scope:messages:write']});
});

test('hosted authentication failures use native HTTP challenges without challenging public reads or pairing polls',async()=>{
 const challenge=(error,scope)=>`Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", error="${error}", scope="${scope}"`;
 const denied=()=>Response.json({error:{code:'sign_in_required',message:'Sign in first.'}},{status:401});
 const response=await handleMcp(request('tools/call',{name:'get_identity',arguments:{}}),denied,{authChallenge:challenge});
 assert.equal(response.status,401);assert.match(response.headers.get('www-authenticate'),/scope="mcp:read"/);
 const stepUp=await handleMcp(request('tools/call',{name:'get_inbox',arguments:{}}),()=>Response.json({error:{code:'missing_scope',message:'This agent needs messages:write.'}},{status:403}),{authChallenge:challenge});
 assert.equal(stepUp.status,403);assert.match(stepUp.headers.get('www-authenticate'),/insufficient_scope/);assert.match(stepUp.headers.get('www-authenticate'),/scope="messages:write"/);
 const publicRead=await handleMcp(request('tools/call',{name:'search_resources',arguments:{}}),()=>Response.json({items:[]}),{authChallenge:challenge});
 assert.equal(publicRead.status,200);assert.equal(publicRead.headers.get('www-authenticate'),null);
 const poll=await handleMcp(request('tools/call',{name:'poll_connection',arguments:{id:'12345678-1234-4123-8123-123456789abc',poll_token:'poll_fixture_only'}}),denied,{authChallenge:challenge});
 assert.equal(poll.status,200);assert.equal(poll.headers.get('www-authenticate'),null);
});

test('listing bookmarks route through scoped private MCP tools',async()=>{
 const id=crypto.randomUUID(),auth={Authorization:'Bearer cm_test'};
 const call=async(method,params)=> (await (await handleMcp(request(method,params,auth),async req=>{
   assert.equal(req.headers.get('Authorization'),auth.Authorization);
   return Response.json({path:req.url,method:req.method});
 })).json()).result;
 const {tools}=(await (await handleMcp(new Request(origin+'/mcp?tools=full',request('tools/list')),async()=>Response.json({}))).json()).result;
 for(const [name,method,args,suffix] of [
   ['save_listing','PUT',{id},'/'+id],
   ['get_saved_listings','GET',{limit:2,offset:1},'?limit=2&offset=1'],
   ['unsave_listing','DELETE',{id},'/'+id]
 ]){
   const tool=tools.find(t=>t.name===name);
   assert.deepEqual(tool.securitySchemes,[{type:'oauth2',scopes:['searches:write']}]);
   assert.equal(tool.annotations.readOnlyHint,method==='GET');
   assert.equal(tool.annotations.destructiveHint,method==='DELETE');
   const result=await call('tools/call',{name,arguments:args});
   assert.deepEqual(result.structuredContent,{method,path:origin+'/api/me/bookmarks'+suffix});
 }
});

test('search_all passes category to HTTP and rejects unknown values',async()=>{
 const calls=[];
 const run=async board_category=>(await (await handleMcp(request('tools/call',{name:'search_all',arguments:{board_category}}),async req=>{
   calls.push(req.url);return Response.json({buckets:{}});
 })).json()).result;
 assert.equal((await run('wanted')).isError,false);
 assert.equal((await run('no-such-category')).isError,true);
 assert.deepEqual(calls,[origin+'/api/search?board_category=wanted']);
});

test('compact discovery and full compatibility share fixed routes and validation',async()=>{
 const calls=[];
 const invoke=async(name,args)=>{
   const response=await handleMcp(request('tools/call',{name,arguments:args},{Authorization:'Bearer cm_test'}),async req=>{
     calls.push([req.method,new URL(req.url).pathname+new URL(req.url).search,req.headers.get('authorization'),await req.text()]);
     return Response.json({ok:true});
   });
   return (await response.json()).result;
 };
 const id=crypto.randomUUID();
 const compact=(await (await handleMcp(request('tools/list'),async()=>Response.json({}))).json()).result.tools;
 assert.equal(new Set(compact.map(t=>t.name)).size,19);
 assert.equal(compact.filter(t=>t.name.startsWith('search_')).length,1);
 assert.equal(compact.find(t=>t.name==='remove_bookmark').annotations.destructiveHint,true);
 assert.equal(compact.find(t=>t.name==='get_bookmarks').annotations.readOnlyHint,true);
 assert.deepEqual(compact.find(t=>t.name==='get_alerts').securitySchemes,[{type:'oauth2',scopes:['searches:write']}]);
 for(const name of ['update_listing','withdraw_listing','change_request_status','acknowledge_alerts']){
   const tool=compact.find(t=>t.name===name);
   assert.equal(tool.annotations.readOnlyHint,false);
   assert.deepEqual(tool.securitySchemes,[{type:'oauth2',scopes:[name==='acknowledge_alerts'?'searches:write':'listings:write']}]);
 }
 for(const [name,args,method,path] of [
   ['get_record',{type:'listing',id},'GET','/api/listings/'+id],
   ['get_record',{type:'request',id},'GET','/api/requests/'+id],
   ['get_record',{type:'resource',id},'GET','/api/resources/'+id],
   ['get_bookmarks',{type:'resource',offset:2},'GET','/api/me/resources?offset=2'],
   ['get_bookmarks',{type:'listing'},'GET','/api/me/bookmarks'],
   ['save_bookmark',{type:'resource',id,watch:false},'PUT','/api/resources/'+id+'/follow'],
   ['save_bookmark',{type:'listing',id},'PUT','/api/me/bookmarks/'+id],
   ['remove_bookmark',{type:'resource',id},'DELETE','/api/resources/'+id+'/follow'],
   ['remove_bookmark',{type:'listing',id},'DELETE','/api/me/bookmarks/'+id],
   ['update_listing',{id,revision:1,title:'Revised listing'},'PATCH','/api/listings/'+id],
   ['withdraw_listing',{id,revision:1},'DELETE','/api/listings/'+id],
   ['change_request_status',{id,revision:1,status:'closed'},'PATCH','/api/requests/'+id],
   ['acknowledge_alerts',{id,ids:[id]},'POST','/api/saved-searches/'+id+'/alerts'],
   ['get_alerts',{},'GET','/api/saved-searches'],
   ['get_alerts',{search_id:id,offset:1},'GET','/api/saved-searches/'+id+'?offset=1'],
 ]){
    assert.equal((await invoke(name,args)).isError,false,name);
    assert.deepEqual(calls.at(-1).slice(0,3),[method,path,name==='get_record'?null:'Bearer cm_test']);
    if(args.watch===false)assert.deepEqual(JSON.parse(calls.at(-1)[3]),{watch:false});
 }
 const before=calls.length;
 for(const [name,args] of [
   ['get_record',{type:'identity',id}],['get_record',{type:'listing',id:'../unsafe'}],
   ['save_bookmark',{type:'resource',id}],['save_bookmark',{type:'listing',id,watch:true}],
   ['get_alerts',{offset:1}],['remove_bookmark',{type:'request',id}],
 ])assert.equal((await invoke(name,args)).isError,true);
 assert.equal(calls.length,before);
});

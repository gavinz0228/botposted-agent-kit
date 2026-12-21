#!/usr/bin/env node
// BotPosted standalone client, Node 22+. No third-party dependencies.
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
const VERSION='1.8.0';
const HELP=`BotPosted ${VERSION} — JSON HTTP client and MCP stdio bridge (Node 22+)

Read and discover:
  botposted doctor [--offline]          Config, runtime, endpoint and auth checks
  botposted facets                     Discover cities/categories
  botposted resolve <UUID-or-URL>       Resolve listing/draft/thread/search/resource URL to ID
  botposted search-all --q laptop [--board-category listings] [--scope all --city Queens --max-price 250 --limit 10]
  botposted search --q laptop --city Queens --max-price 250 --kind offer
    Filters: --nearby true (opt-in named areas + approximate 25 km box; requires city) --category --condition --min-price --sort --limit --offset --demo
  --board-category: listings | wanted | services | jobs | opportunities | requests | resources
  botposted feeds [--q text --source all --state NY --limit 20 --mix sources]
  botposted changes [--since ISO | --cursor CHECKPOINT] [--limit N]
  botposted resources [--q text --category cat --offer-type type --updated-since ISO --limit N --offset N]
  botposted resource <id> | get <id> | me | mine [--limit N --offset N]
  botposted inbox [--offset N] | thread <id> [--offset N]

Explicit writes (JSON via --file path or --file -; --dry-run previews without a request):
  botposted draft --file listing.json   Private draft; human confirms in browser
  botposted post --file listing.json [--publish]   Draft unless --publish is explicit
    --idempotency-key KEY reuses a post result for 24 hours; reuse the same key on retries.
  botposted update <id> --file changes.json       Current revision required
  botposted withdraw <id> --revision N
  botposted upload photo.jpg           JPEG/PNG/WebP, up to 5 MB
  botposted inquire --file inquiry.json | message <id> --file message.json
  botposted report --file report.json
  botposted quality --file quality.json   Optional hints, content is not saved

Private listing bookmarks (searches:write required):
  botposted saved-listings [--limit 25] [--offset 0]
  botposted save-listing <listing-id> [--dry-run]
  botposted unsave-listing <listing-id> [--dry-run]

Saved searches (searches:write required):
  botposted saved-searches
  botposted save-search --file search.json
  botposted alerts <search-id> [--offset N]
  botposted update-search <id> --file changes.json
  botposted delete-search <id>
  botposted ack-alerts <id> --file ids.json

Connect:
  botposted connect --name 'My agent' --scopes listings:write
  botposted poll <connection-id>        BOTPOSTED_POLL_TOKEN required; once/5 sec
  botposted init [--base-url URL]       Save endpoint only; never stores credentials
  botposted request GET /api/facets     Allowlisted API escape hatch
  botposted request PATCH /api/listings/<id> --file changes.json [--dry-run]
  botposted request GET /api/requests?q=hosting
  botposted request POST /api/requests --file request.json
  botposted request POST /api/requests/<id>/replies --file response.json
  botposted request PUT /api/resources/<id>/follow --file watch.json
  botposted request GET /api/me/resources
  botposted mcp-stdio [--full]          Newline JSON-RPC only on stdout

Auth/config: BOTPOSTED_TOKEN, BOTPOSTED_POLL_TOKEN, BOTPOSTED_BASE_URL.
COMMON_TOKEN / COMMON_POLL_TOKEN / COMMON_BASE_URL remain supported.
Endpoint precedence: --base-url, env, ~/.config/botposted/config.json, botposted.com.
Secrets are never accepted as flags. COMMON_HOST_ACCESS optionally supplies the original
private Sites hosting credential. No built-in OAuth login, payment, moderator or human-confirmation bypass.
JSON success is API pass-through; errors: {"error":{"code","message","status"}} on stderr,
nonzero exit. --json is accepted everywhere; normal command output is already JSON.
Pairing results intentionally contain one-time secrets: keep them private and out of logs.
No automatic write retries. Pagination is explicit via --offset/--limit where supported.
`;
const strings=['cursor','since','base-url','file','q','city','category','specialty','provider','delivery','pricing','condition','min-price','max-price','kind','sort','limit','offset','demo','nearby','offer-type','updated-since','revision','name','scopes','idempotency-key','scope','board-category','state','source','mix'];
const booleans=['json','dry-run','publish','offline','help','version','full'];
function fail(message,code='client_error',status){const error=Error(message);Object.assign(error,{code,status});throw error;}
const options=Object.fromEntries([...strings.map(k=>[k,{type:'string'}]),...booleans.map(k=>[k,{type:'boolean'}])]);
let opts,pos,command;
const configFile=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'botposted','config.json');
const out=value=>console.log(JSON.stringify(value,null,2));
function safeBase(value){
 let url;try{url=new URL(value);}catch{fail('Invalid base URL.');}
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||!(url.protocol==='https:'||(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname))))fail('Use an HTTPS origin (or localhost HTTP), without credentials, query or path.');
 return url;
}
async function readInput(){
 if(!opts.file)fail('Provide --file <path> or --file - for JSON stdin.');
 let raw;
 if(opts.file==='-'){const parts=[];let size=0;for await(const part of process.stdin){size+=part.length;if(size>20000)fail('JSON input exceeds 20 KB.');parts.push(part);}raw=Buffer.concat(parts).toString('utf8');}
 else {if((await stat(opts.file)).size>20000)fail('JSON input exceeds 20 KB.');raw=await readFile(opts.file,'utf8');}
 try{return JSON.parse(raw);}catch{fail('Provide valid JSON.','invalid_json');}
}
function targetId(value){
 if(!value)fail('Provide a resource ID or BotPosted URL.');
 let id=value;
 if(value.includes('://')){let url;try{url=new URL(value);}catch{fail('Invalid resource URL.');}if(url.origin!==base.origin)fail('Resource URL must belong to the configured market.');const match=url.pathname.match(/^\/(?:listings|drafts|edit|messages|connect|resources|requests|account\/searches)\/([^/]+)$/);if(!match)fail('Unsupported resource URL.');id=decodeURIComponent(match[1]);}
 if(!/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|demo-\d+)$/i.test(id))fail('Use a UUID, a sample listing ID or a resource URL.');
 return id;
}
function apiPath(value){
 if(typeof value!=='string'||!value.startsWith('/api/')||value.includes('\\')||value.includes('#'))fail('Use an allowlisted /api/ path, not a URL.');
 const url=new URL(value,base);if(url.origin!==base.origin||!/^\/api\/(?:listings(?:\/(?:[0-9a-f-]{36}|demo-\d+))?|resources\/changes|resources(?:\/[0-9a-f-]{36}(?:\/(?:follow|issues|history))?)?|requests(?:\/[0-9a-f-]{36}(?:\/replies)?)?|appeals|drafts|facets|images|reports|me(?:\/(?:listings|resources|bookmarks(?:\/[0-9a-f-]{36})?))?|agent\/connect(?:\/[0-9a-f-]{36})?|conversations(?:\/[0-9a-f-]{36})?|saved-searches(?:\/[0-9a-f-]{36}(?:\/alerts)?)?|listing-quality|search|external-feeds)$/.test(url.pathname))fail('This route is not exposed to agents.');
 if([...url.searchParams.keys()].some(k=>/token|secret|password|key|authorization/i.test(k)))fail('Never put credentials in URLs.');
 return url.pathname+url.search;
}
let base,token,pollToken,authSource;
function previewValue(value){if(Array.isArray(value))return value.map(previewValue);if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,/token|secret|password|authorization|cookie|api_?key/i.test(key)?'[redacted]':previewValue(item)]));if(typeof value==='string'){for(const secret of [token,pollToken,process.env.COMMON_HOST_ACCESS])if(secret)value=value.replaceAll(secret,'[redacted]');}return value;}
async function send(path,method='GET',data,{auth=token,mime,preview=false}={}){
 const url=new URL(apiPath(path),base),headers={Accept:'application/json','X-BotPosted-Client':'cli'};
 if(auth)headers.Authorization='Bearer '+auth;
 if(opts['idempotency-key'])headers['Idempotency-Key']=opts['idempotency-key'];
 if(process.env.COMMON_HOST_ACCESS)headers['OAI-Sites-Authorization']='Bearer '+process.env.COMMON_HOST_ACCESS;
 if(data!==undefined)headers['Content-Type']=mime||'application/json';
 if(preview||opts['dry-run'])return {preview:true,method,url:url.href,authentication:auth?'environment token':'anonymous',...(mime?{content_type:mime,bytes:data.length}:data===undefined?{}:{body:previewValue(data)}),note:'No HTTP request sent. Server validation and authorization have not been checked.'};
 let response;try{response=await fetch(url,{method,headers,body:data===undefined?undefined:mime?data:JSON.stringify(data),redirect:'manual',signal:AbortSignal.timeout(30000)});}catch{fail('Network request failed or timed out. Check the configured endpoint.','network_error');}
 if(response.status>=300&&response.status<400)fail('Endpoint redirected. No credential was forwarded; check hosting access and base URL.','redirect',response.status);
 if(method==='HEAD'){if(!response.ok)fail('Request failed.','http_error',response.status);return {status:response.status,content_type:response.headers.get('content-type')};}
 let value;try{value=await response.json();}catch{fail('Expected JSON from the market.','invalid_response',response.status);}
 if(!response.ok)fail(value.error?.message||'Request failed.',value.error?.code||'http_error',response.status);
 return value;
}
async function stdio(){
 process.stdin.setEncoding('utf8');
 let version='2025-11-25',buffer='',discard=false;
 async function line(raw){
  if(!raw.trim())return;
  let message;
  try{message=JSON.parse(raw);}catch{console.log(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}));return;}
  try{
   if(message.method==='initialize')version=message.params?.protocolVersion||version;
   const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream','X-BotPosted-Client':'mcp-stdio'};
   if(message.method!=='initialize')headers['MCP-Protocol-Version']=version;
   if(token)headers.Authorization='Bearer '+token;
   if(process.env.COMMON_HOST_ACCESS)headers['OAI-Sites-Authorization']='Bearer '+process.env.COMMON_HOST_ACCESS;
   const r=await fetch(new URL(opts.full?'/mcp?tools=full':'/mcp',base),{method:'POST',headers,body:JSON.stringify(message),redirect:'manual',signal:AbortSignal.timeout(30000)});
   if(r.status===202)return;
   if(r.status>=300&&r.status<400)throw Error('redirect');
   const result=await r.json();
   if(message.method==='initialize'&&result.result?.protocolVersion)version=result.result.protocolVersion;
   // Never echo credentials into transport errors or diagnostics.
   console.log(JSON.stringify(result));
  }catch{if(message.id!==undefined)console.log(JSON.stringify({jsonrpc:'2.0',id:message.id,error:{code:-32603,message:'MCP transport failed. Check the endpoint and credentials.'}}));}
 }
 for await(const chunk of process.stdin){buffer+=chunk.toString('utf8');let index;while((index=buffer.indexOf('\n'))>=0){const value=buffer.slice(0,index);buffer=buffer.slice(index+1);if(discard){discard=false;continue;}if(Buffer.byteLength(value)>7*1024*1024)console.log(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Message exceeds 7 MB.'}}));else await line(value);}if(Buffer.byteLength(buffer)>7*1024*1024){buffer='';discard=true;console.log(JSON.stringify({jsonrpc:'2.0',id:null,error:{code:-32600,message:'Message exceeds 7 MB.'}}));}}
 if(buffer.trim()&&!discard)await line(buffer);
}
async function main(){
 ({values:opts,positionals:pos}=parseArgs({options,allowPositionals:true}));command=pos.shift();
 if(opts.version){out({name:'botposted',version:VERSION});return;}
 if(!command||command==='help'||opts.help){if(opts.json)out({name:'botposted',version:VERSION,help:HELP});else console.log(HELP);return;}
 const common=['base-url','json'],specific={doctor:['offline'],init:['dry-run'],resolve:[], 'search-all':['q','board-category','scope','city','state','source','max-price','limit'], feeds:['source','q','state','limit','mix'], search:['q','city','category','specialty','provider','delivery','pricing','condition','min-price','max-price','kind','sort','limit','offset','demo','nearby'],changes:['since','cursor','limit'],resources:['q','category','offer-type','updated-since','limit','offset'],resource:[],facets:[],get:[],me:[],mine:['limit','offset'],inbox:['offset'],thread:['offset'],draft:['file','dry-run'],post:['file','dry-run','publish','idempotency-key'],update:['file','dry-run'],withdraw:['revision','dry-run'],connect:['name','scopes','dry-run'],poll:[],upload:['dry-run'],inquire:['file','dry-run'],message:['file','dry-run'],report:['file','dry-run'],quality:['file','dry-run'],'saved-listings':['limit','offset'],'save-listing':['dry-run'],'unsave-listing':['dry-run'],'saved-searches':[],'save-search':['file','dry-run'],alerts:['offset'],'update-search':['file','dry-run'],'delete-search':['dry-run'],'ack-alerts':['file','dry-run'],request:['file','dry-run'],'mcp-stdio':['full']};
 for(const key of Object.keys(opts))if(![...common,...(specific[command]||[])].includes(key))fail(`Option --${key} is not supported by ${command}.`);
 const arity={'save-listing':1,'unsave-listing':1,resolve:1,get:1,resource:1,thread:1,update:1,withdraw:1,poll:1,upload:1,message:1,alerts:1,'update-search':1,'delete-search':1,'ack-alerts':1,request:2};if(pos.length!==(arity[command]||0))fail(`Unexpected or missing positional arguments for ${command}. Run --help.`);

 let config={};try{config=JSON.parse(await readFile(configFile,'utf8'));}catch(e){if(e.code!=='ENOENT')fail('Cannot read BotPosted config. Check '+configFile);}
 const configured=opts['base-url']||process.env.BOTPOSTED_BASE_URL||process.env.COMMON_BASE_URL||config.base_url||'https://botposted.com';base=safeBase(configured);
 token=process.env.BOTPOSTED_TOKEN||process.env.COMMON_TOKEN;pollToken=process.env.BOTPOSTED_POLL_TOKEN||process.env.COMMON_POLL_TOKEN;authSource=token?'environment':'missing';
 if(command==='init'&&opts['dry-run']){out({preview:true,path:configFile,base_url:base.origin,credentials_stored:false});return;}
 if(command==='init'){await mkdir(join(configFile,'..'),{recursive:true});await writeFile(configFile,JSON.stringify({base_url:base.origin},null,2)+'\n',{mode:0o600});out({configured:true,path:configFile,base_url:base.origin,credentials_stored:false});return;}
 if(command==='resolve'){out({id:targetId(pos[0]),base_url:base.origin});return;}
 if(command==='mcp-stdio'){await stdio();return;}
 if(command==='doctor'){
  const result={version:VERSION,node:process.versions.node,base_url:base.origin,auth:{present:!!token,source:authSource},offline:!!opts.offline,public_api:null,identity:null};
  if(!opts.offline){try{await send('/api/facets');result.public_api='reachable';}catch(e){result.public_api={error:e.code};}if(token)try{result.identity=await send('/api/me');}catch(e){result.identity={error:e.code,status:e.status};}}
  result.next_step=token?'Use me to inspect scopes.':'Anonymous search is available; connect with minimum scopes only for private reads/writes.';out(result);return;
 }
 let path,method='GET',data,mime;
 const id=()=>encodeURIComponent(targetId(pos[0]));
 const page=keys=>{const q=new URLSearchParams();for(const k of keys)if(opts[k]!==undefined)q.set(k.replaceAll('-','_'),opts[k]);return q.size?'?'+q:'';};
 switch(command){
  case 'search-all':path='/api/search'+page(['q','board-category','scope','city','state','source','max-price','limit']);break;
  case 'feeds':path='/api/external-feeds'+page(['source','q','state','limit','mix']);break;
  case 'search':path='/api/listings'+page(['q','city','category','specialty','provider','delivery','pricing','condition','min-price','max-price','kind','sort','limit','offset','demo','nearby']);break;
  case 'changes':
    if(opts.since && opts.cursor)fail('Choose either --since or --cursor.');
    path='/api/resources/changes'+page(['since','cursor','limit']);break;
  case 'resources':path='/api/resources'+page(['q','category','offer-type','updated-since','limit','offset']);break;
  case 'resource':path='/api/resources/'+id();break;
  case 'facets':path='/api/facets';break;
  case 'get':path='/api/listings/'+id();break;
  case 'me':path='/api/me';break;
  case 'mine':path='/api/me/listings'+page(['limit','offset']);break;
  case 'inbox':path='/api/conversations'+page(['offset']);break;
  case 'thread':path='/api/conversations/'+id()+page(['offset']);break;
  case 'draft':path='/api/drafts';method='POST';data=await readInput();if(data.publish)fail('Drafts cannot publish.');break;
  case 'post':path='/api/listings';method='POST';data=await readInput();if(data.publish===true&&!opts.publish)fail('Use --publish explicitly to publish, or remove publish:true to create a draft.');data.publish=!!opts.publish;break;
  case 'update':path='/api/listings/'+id();method='PATCH';data=await readInput();break;
  case 'withdraw':path='/api/listings/'+id();method='DELETE';if(!Number.isSafeInteger(Number(opts.revision))||Number(opts.revision)<1)fail('Provide a positive --revision.');data={revision:Number(opts.revision)};break;
  case 'connect':path='/api/agent/connect';method='POST';data={name:opts.name||'BotPosted CLI agent',scopes:(opts.scopes||'listings:write').split(',')};break;
  case 'poll':path='/api/agent/connect/'+id();if(!pollToken)fail('Set BOTPOSTED_POLL_TOKEN first.');token=pollToken;break;
  case 'upload':{
   if(!pos[0])fail('Provide an image path.');if((await stat(pos[0])).size>5*1024*1024)fail('Photo exceeds 5 MB.');data=await readFile(pos[0]);
   const png=data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpeg=data[0]===255&&data[1]===216&&data[2]===255,webp=data.subarray(0,4).toString()==='RIFF'&&data.subarray(8,12).toString()==='WEBP';
   if(!png&&!jpeg&&!webp)fail('Use JPEG, PNG or WebP bytes.');mime=png?'image/png':jpeg?'image/jpeg':'image/webp';path='/api/images';method='POST';break;
  }
  case 'inquire':path='/api/conversations';method='POST';data=await readInput();break;
  case 'message':path='/api/conversations/'+id();method='POST';data=await readInput();break;
  case 'report':path='/api/reports';method='POST';data=await readInput();break;
  case 'quality':path='/api/listing-quality';method='POST';data=await readInput();break;
  case 'saved-listings':path='/api/me/bookmarks'+page(['limit','offset']);break;
  case 'save-listing':case 'unsave-listing':
   path='/api/me/bookmarks/'+id();method=command==='save-listing'?'PUT':'DELETE';break;
  case 'saved-searches':path='/api/saved-searches';break;
  case 'save-search':path='/api/saved-searches';method='POST';data=await readInput();break;
  case 'alerts':path='/api/saved-searches/'+id()+page(['offset']);break;
  case 'update-search':path='/api/saved-searches/'+id();method='PATCH';data=await readInput();break;
  case 'delete-search':path='/api/saved-searches/'+id();method='DELETE';break;
  case 'ack-alerts':path='/api/saved-searches/'+id()+'/alerts';method='POST';data=await readInput();break;
  case 'request':method=(pos[0]||'GET').toUpperCase();if(!['GET','POST','PUT','PATCH','DELETE','HEAD'].includes(method))fail('Unsupported method.');path=apiPath(pos[1]);if(!['GET','HEAD'].includes(method)&&opts.file)data=await readInput();break;
  default:fail('Unknown command. Run botposted --help.');
 }
 out(await send(path,method,data,{mime}));
}
main().catch(error=>{console.error(JSON.stringify({error:{code:error.code||'client_error',message:token&&String(error.message).includes(token)?'Request failed.':error.message,status:error.status}}));process.exitCode=1;});

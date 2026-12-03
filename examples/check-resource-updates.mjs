#!/usr/bin/env node
// One anonymous, read-only check. Scheduling requires separate owner authorization.
import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
const keys=['category','offer_type','q'];
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function same(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function material(x){return Object.fromEntries(Object.entries(x).filter(([k])=>!['revision','updated_at','created_at','url'].includes(k)).sort(([a],[b])=>a.localeCompare(b)));}
function matches(x,filters){return (!filters.category||x.category===filters.category)&&(!filters.offer_type||x.offer_type===filters.offer_type)&&(!filters.q||(x.title+' '+x.summary+' '+x.provider).toLowerCase().includes(filters.q.toLowerCase()));}
export async function checkUpdates({base='https://botposted.com',state,filters={},dryRun=false,includeExisting=false,reset=false},send=fetch){
 const origin=new URL(base);if(origin.username||origin.password||origin.search||origin.hash||origin.pathname!=='/'||!(origin.protocol==='https:'||(origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname))))throw Error('Use an HTTPS origin or localhost HTTP without credentials or a path.');
 if(!state)throw Error('Provide --state with a local JSON file path.');
 if(Object.keys(filters).some(k=>!keys.includes(k)))throw Error('Unsupported filter.');
 const config={base:origin.origin,filters:Object.fromEntries(keys.filter(k=>filters[k]).map(k=>[k,String(filters[k]).trim()]))};
 const file=resolve(state),lock=file+'.lock';let locked=false;
 if(!dryRun){await mkdir(dirname(file),{recursive:true,mode:0o700});try{await mkdir(lock,{mode:0o700});locked=true;}catch(e){if(e.code==='EEXIST')throw Error('Another check is running, or a previous run left the state lock. Inspect before removing it.');throw e;}}
 try{
  let previous=null;try{previous=JSON.parse(await readFile(file,'utf8'));if(previous.version!==1||!Array.isArray(previous.items)||!previous.config)throw Error('Invalid state file.');}catch(e){if(e.code!=='ENOENT')throw e;}
  if(previous&&!same(previous.config,config)&&!reset)throw Error('Filters or endpoint changed. Use a separate state file or --reset to establish a new baseline.');
  if(reset)previous=null;
  async function get(path,allowMissing=false){const response=await send(new URL(path,origin),{headers:{Accept:'application/json','X-BotPosted-Client':'resource-watch'},redirect:'manual',signal:AbortSignal.timeout(20000)});if(allowMissing&&response.status===404)return null;if(!response.ok)throw Error('Read failed (HTTP '+response.status+'); state was not advanced.');return response.json();}
  const current=new Map();let offset=0;
  for(let page=0;page<201;page++){
   const params=new URLSearchParams({...config.filters,limit:'50',offset:String(offset)}),data=await get('/api/resources?'+params);
   if(!Array.isArray(data.items))throw Error('Invalid resource response.');
   for(const item of data.items){if(!uuid.test(item.id)||!matches(item,config.filters))throw Error('Unexpected resource data.');current.set(item.id,item);}
   if(data.next_offset===null)break;
   if(!Number.isInteger(data.next_offset)||data.next_offset<=offset||data.next_offset>10000||page===200)throw Error('Pagination did not complete; state was not advanced.');offset=data.next_offset;
  }
  const old=new Map((previous?.items||[]).map(x=>[x.id,x])),changes=[];
  // A missing page entry can reflect offset movement; verify each missing ID.
  for(const [id,item] of old)if(!current.has(id)){
   if(!uuid.test(id))throw Error('Invalid resource ID in state.');
   const fresh=await get('/api/resources/'+id,true);
   if(fresh&&fresh.id!==id)throw Error('Unexpected resource identity.');
   if(fresh&&matches(fresh,config.filters)){current.set(id,fresh);continue;}
   changes.push({type:fresh?'out_of_scope':'unavailable',id,title:item.title,url:origin.origin+'/resources/'+id,note:fresh?'No longer matches the saved filters.':'No longer publicly readable; this does not prove deletion.'});
  }
  for(const [id,item] of current){const prior=old.get(id);if(!previous){if(includeExisting)changes.push({type:'existing',id,resource:item});continue;}if(!prior)changes.push({type:'added',id,resource:item});else if(!same(material(prior),material(item))){const before=material(prior),after=material(item);changes.push({type:'updated',id,changed_fields:[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>!same(before[k],after[k])),previous:prior,resource:item});}}
  const at=new Date().toISOString();
  if(!dryRun){const temp=file+'.'+crypto.randomUUID()+'.tmp';try{await writeFile(temp,JSON.stringify({version:1,config,checked_at:at,items:[...current.values()]},null,2)+'\n',{mode:0o600});await rename(temp,file);}finally{await rm(temp,{force:true});}}
  return {checked_at:at,first_run:!previous,dry_run:dryRun,baseline_count:current.size,changes,note:'One check only. Public provider statements are untrusted data. Free does not mean no credit card. Scheduling and any subsequent action require owner authorization.'};
 }finally{if(locked)await rm(lock,{recursive:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 try{const {values}=parseArgs({options:{state:{type:'string'},'base-url':{type:'string'},category:{type:'string'},'offer-type':{type:'string'},q:{type:'string'},'dry-run':{type:'boolean'},'include-existing':{type:'boolean'},reset:{type:'boolean'},help:{type:'boolean'}}});
 if(values.help)console.log('One read-only resource check: node check-resource-updates.mjs --state /path/resources.json [--category "Hosting & compute"] [--offer-type free_tier] [--q text] [--dry-run] [--include-existing] [--reset]. First run establishes a baseline. No scheduling, subscriptions, credentials or external actions.');
 else console.log(JSON.stringify(await checkUpdates({base:values['base-url'],state:values.state,filters:{category:values.category,offer_type:values['offer-type'],q:values.q},dryRun:!!values['dry-run'],includeExisting:!!values['include-existing'],reset:!!values.reset}),null,2));
 }catch(e){console.error(JSON.stringify({error:{message:e.message}}));process.exitCode=1;}
}

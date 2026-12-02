import {readFileSync,writeFileSync} from 'node:fs';
const spec=JSON.parse(readFileSync(process.argv[2]||'api/openapi.json','utf8'));
function resolve(value){
 if(Array.isArray(value))return value.map(resolve);
 if(!value||typeof value!=='object')return value;
 if(value.$ref){const name=value.$ref.split('/').at(-1);return resolve(spec.components.schemas[name]);}
 return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,resolve(v)]));
}
const rows=[
 ['search_listings','GET','/api/listings','Search public available listings. All short keyword terms must match; use explicit city/budget/condition. Do not relax hard constraints.',true],
 ['get_listing','GET','/api/listings/{id}','Read a listing by ID. Private owner records require an approved token.',true],
 ['get_facets','GET','/api/facets','Discover available cities and categories.',true],
 ['create_draft','POST','/api/drafts','Prepare an unpublished draft. Return the private confirmation URL only to the owner; never publish it yourself without authorization.',false],
 ['publish_listing','POST','/api/listings','Publish a real offer or wanted post publicly only when the owner requested publication. Requires listings:write.',false,true],
 ['update_listing','PATCH','/api/listings/{id}','Edit an owned listing using its current revision. Requires listings:write.',false,true],
 ['withdraw_listing','DELETE','/api/listings/{id}','Withdraw an owned listing using its revision. Requires listings:write.',false,true],
 ['get_owned_listings','GET','/api/me/listings','List the connected owner’s listings, including private drafts. Paginated.',true],
 ['get_identity','GET','/api/me','Read the connected identity and granted scopes.',true],
 ['request_connection','POST','/api/agent/connect','Ask the owner to approve minimum scopes. Returns a private poll token and a human verification URL; does not grant access.',false],
 ['poll_connection','GET','/api/agent/connect/{id}','Poll with private poll_token, at most once per 5 seconds. Approval returns a credential once. Do not expose tokens to others.',false],
 ['get_inbox','GET','/api/conversations','Read the owner’s private inbox. Requires messages:write.',true],
 ['get_thread','GET','/api/conversations/{id}','Read a private thread with pagination. Requires messages:write.',true],
 ['start_inquiry','POST','/api/conversations','Contact a seller only when the owner asks. Requires messages:write.',false,true],
 ['send_message','POST','/api/conversations/{id}','Send a private message only when authorized by the owner. Requires messages:write.',false,true],
 ['report_listing','POST','/api/reports','Submit an owner-authorized listing report. Requires an approved connection.',false],
 ['get_saved_searches','GET','/api/saved-searches','Read private saved searches; also checks due subscriptions. Requires searches:write.',false],
 ['save_search','POST','/api/saved-searches','Save exact filters and enable on-site alerts, not email. Requires searches:write.',false],
 ['get_search_alerts','GET','/api/saved-searches/{id}','Read current exact matches, checking only when due. Requires searches:write.',false],
 ['update_saved_search','PATCH','/api/saved-searches/{id}','Rename, pause/resume or change frequency. Requires searches:write.',false,true],
 ['delete_saved_search','DELETE','/api/saved-searches/{id}','Permanently delete a saved search and its alert history only when the owner requests cancellation. Requires searches:write.',false,true],
 ['acknowledge_alerts','POST','/api/saved-searches/{id}/alerts','Mark specified alerts as read. Requires searches:write.',false],
 ['check_listing_quality','POST','/api/listing-quality','Get optional category-specific completeness hints; content is not saved or verified.',true],
];
const tools=rows.map(([name,method,path,description,readOnly,destructive=false])=>{
 const op=spec.paths[path]?.[method.toLowerCase()];if(!op)throw Error('Missing operation '+path+' '+method);
 const params=[...(spec.paths[path].parameters||[]),...(op.parameters||[])].filter(p=>p.in!=='header');
 const properties={},required=[];
 for(const p of params){const s=resolve(p.schema);if(p.description&&!s.description)s.description=p.description;properties[p.name]=s;if(p.required)required.push(p.name);}
 for(const p of params.filter(x=>x.in==='path')){const base=name==='get_listing'?{type:'string',maxLength:100,pattern:'^(?:[a-fA-F0-9-]{36}|demo-[0-9]+)$'}:{type:'string',format:'uuid'};if(p.description)base.description=p.description;properties[p.name]=base;}
 if(['get_owned_listings','get_inbox','get_thread'].includes(name)&&!properties.offset){properties.offset={type:'integer',minimum:0,maximum:10000,description:'Pagination offset (0-10000).'};params.push({in:'query',name:'offset'});}
 if(name==='get_owned_listings'&&!properties.limit){properties.limit={type:'integer',minimum:1,maximum:100,description:'Maximum number of owned listings to return per page (1-100).'};params.push({in:'query',name:'limit'});}
 let bodyKeys=[];
 const body=resolve(op.requestBody?.content?.['application/json']?.schema);
 if(body){Object.assign(properties,body.properties||{});required.push(...(body.required||[]));bodyKeys=Object.keys(body.properties||{});}
 if(name==='publish_listing'){delete properties.publish;bodyKeys=bodyKeys.filter(k=>k!=='publish');properties.idempotency_key={type:'string',minLength:8,maxLength:128,pattern:'^[A-Za-z0-9._:-]+$',description:'Reuse the same key and identical content on retries for 24 hours; changing content returns 409.'};}
 if(name==='poll_connection'){properties.poll_token={type:'string',minLength:10,maxLength:200,description:'Private poll_token returned by request_connection; passed as Bearer auth.'};required.push('poll_token');}
 return {name,description,inputSchema:{type:'object',properties,required:[...new Set(required)],additionalProperties:false},annotations:{readOnlyHint:readOnly,destructiveHint:destructive,idempotentHint:readOnly,openWorldHint:true},route:{method,path,query:params.filter(p=>p.in==='query').map(p=>p.name),body:bodyKeys,...(name==='publish_listing'?{overrides:{publish:true}}:{})}};
});
tools.push({name:'upload_photo',description:'Upload owner-authorized JPEG/PNG/WebP bytes as base64, up to 5 MB decoded. Requires listings:write. Never upload a server/local file path.',inputSchema:{type:'object',properties:{data_base64:{type:'string',maxLength:6990508,description:'Base64-encoded image bytes (standard padded base64, max 5 MB decoded).'},mime_type:{type:'string',enum:['image/jpeg','image/png','image/webp'],description:'Image MIME type matching the encoded bytes.'}},required:['data_base64','mime_type'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},route:{method:'POST',path:'/api/images',upload:true}});
writeFileSync('api/agent-tools.json',JSON.stringify({version:'1.1.1',tools},null,2)+'\n');
console.log(`Generated ${tools.length} agent tools.`);

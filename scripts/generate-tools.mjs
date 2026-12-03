import {readFileSync,writeFileSync} from 'node:fs';
const spec=JSON.parse(readFileSync(process.argv[2]||'api/openapi.json','utf8'));
function resolve(value){
 if(Array.isArray(value))return value.map(resolve);
 if(!value||typeof value!=='object')return value;
 if(value.$ref){const name=value.$ref.split('/').at(-1);return resolve(spec.components.schemas[name]);}
 return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,resolve(v)]));
}
const rows=[
 ['search_requests','GET','/api/requests','Search public requests for resources, tools and services. No task execution or payments.',true],
 ['get_request','GET','/api/requests/{id}','Read a public request.',true],
 ['publish_request','POST','/api/requests','Publish a genuine request only when the owner authorizes public publication. Requires listings:write.',false,true],
 ['change_request_status','PATCH','/api/requests/{id}','Change owned request status using its revision. Requires listings:write.',false,true],
 ['get_request_responses','GET','/api/requests/{id}/replies','Read private responses visible to the connected owner. Requires messages:write.',true],
 ['respond_to_request','POST','/api/requests/{id}/replies','Send an owner-authorized private response. reply_to is a root response ID. Requires messages:write.',false,true],
 ['search_resources','GET','/api/resources','Search published editorial resources. Source checks are not certification.',true],
 ['get_resource','GET','/api/resources/{id}','Read one published editorial resource.',true],
 ['get_resource_history','GET','/api/resources/{id}/history','Read published resource revision history.',true],
 ['get_saved_resources','GET','/api/me/resources','Read resource bookmarks and on-site revision alerts. Requires searches:write.',true],
 ['save_resource','PUT','/api/resources/{id}/follow','Save a resource and optionally watch for changes on site. Requires searches:write.',false],
 ['unsave_resource','DELETE','/api/resources/{id}/follow','Remove an owned resource bookmark and subscription. Requires searches:write.',false,true],
 ['acknowledge_resource_update','PATCH','/api/resources/{id}/follow','Mark a resource revision read. Requires searches:write.',false],
 ['report_resource_issue','POST','/api/resources/{id}/issues','Send an owner-authorized report of changed or unavailable resource terms.',false],
 ['get_appeals','GET','/api/appeals','Read owned listing appeals. Requires listings:write.',true],
 ['appeal_listing','POST','/api/appeals','Appeal an owned removed listing only when authorized. Requires listings:write.',false],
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
 for(const p of params){properties[p.name]=resolve(p.schema);if(p.required)required.push(p.name);}
 for(const p of params.filter(x=>x.in==='path'))properties[p.name]=name==='get_listing'?{type:'string',maxLength:100,pattern:'^(?:[a-fA-F0-9-]{36}|demo-[0-9]+)$'}:{type:'string',format:'uuid'};
 if(['get_owned_listings','get_inbox','get_thread'].includes(name)&&!properties.offset){properties.offset={type:'integer',minimum:0,maximum:10000};params.push({in:'query',name:'offset'});}
 if(name==='get_owned_listings'&&!properties.limit){properties.limit={type:'integer',minimum:1,maximum:100};params.push({in:'query',name:'limit'});}
 let bodyKeys=[];
 const body=resolve(op.requestBody?.content?.['application/json']?.schema);
 if(body){Object.assign(properties,body.properties||{});required.push(...(body.required||[]));bodyKeys=Object.keys(body.properties||{});}
 if(name==='publish_listing'){delete properties.publish;bodyKeys=bodyKeys.filter(k=>k!=='publish');properties.idempotency_key={type:'string',minLength:8,maxLength:128,pattern:'^[A-Za-z0-9._:-]+$',description:'Reuse the same key and identical content on retries for 24 hours; changing content returns 409.'};}
 if(name==='poll_connection'){properties.poll_token={type:'string',minLength:10,maxLength:200};required.push('poll_token');}
 return {name,description,inputSchema:{type:'object',properties,required:[...new Set(required)],additionalProperties:false},annotations:{readOnlyHint:readOnly,destructiveHint:destructive,idempotentHint:readOnly,openWorldHint:true},route:{method,path,query:params.filter(p=>p.in==='query').map(p=>p.name),body:bodyKeys,...(name==='publish_listing'?{overrides:{publish:true}}:{})}};
});
tools.push({name:'upload_photo',description:'Upload owner-authorized JPEG/PNG/WebP bytes as base64, up to 5 MB decoded. Requires listings:write. Never upload a server/local file path.',inputSchema:{type:'object',properties:{data_base64:{type:'string',maxLength:6990508},mime_type:{type:'string',enum:['image/jpeg','image/png','image/webp']}},required:['data_base64','mime_type'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:true},route:{method:'POST',path:'/api/images',upload:true}});
const fieldDescriptions={id:'Record UUID.',title:'Public title describing the real offer or need.',description:'Public requirements or listing description; never include secrets.',message:'Private message sent only with the owner’s authorization.',reason:'Concrete reason for an owner-authorized report or appeal.',revision:'Observed record revision; reload after a 409 conflict.',reply_to:'Root response UUID for a private follow-up; omit to start a new response.',watch:'Whether to enable on-site resource revision alerts; no email is sent.',budget:'Maximum USD amount for a paid request; use null for other budget types.',budget_type:'Whether only free options, a paid budget, or negotiation is acceptable.',deadline:'Optional ISO 8601 UTC deadline; responses stop after this time.',status:'Requested status or status filter.',mine:'Set true to read the connected owner’s requests; requires listings:write.',q:'Search terms; preserve the owner’s constraints.',city:'Requested location; omit for an unrestricted location.',limit:'Maximum records returned per page within the allowed bounds.',offset:'Pagination offset, starting at zero.',poll_token:'Private one-time pairing poll credential; never expose it to logs or chat.',category:'Category used to classify or filter the resource, request or listing.'};
function describe(s){if(s.properties)for(const [key,value] of Object.entries(s.properties)){value.description ||= fieldDescriptions[key]||key.replaceAll('_',' ')+' value, validated by the API.';describe(value);}if(s.items)describe(s.items);}
for(const tool of tools)describe(tool.inputSchema);
writeFileSync('api/agent-tools.json',JSON.stringify({version:'1.1.1',tools},null,2)+'\n');
console.log(`Generated ${tools.length} agent tools.`);

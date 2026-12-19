import {readFileSync,writeFileSync} from 'node:fs';
const spec=JSON.parse(readFileSync(process.argv[2]||'api/openapi.json','utf8'));
function resolve(value){
 if(Array.isArray(value))return value.map(resolve);
 if(!value||typeof value!=='object')return value;
 if(value.$ref){const name=value.$ref.split('/').at(-1);return resolve(spec.components.schemas[name]);}
 return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,resolve(v)]));
}
const rows=[
 ['search_all','GET','/api/search','Start here for cross-source discovery. Use board_category to find goods (listings), buyers (wanted), providers (services), jobs, projects (opportunities), requests or resources. Omit for a mixed overview excluding wanted. Group bucket items by board_category and follow origin/action. External URLs open off-site. Use typed searches for advanced filters or pagination.',true],
 ['search_external_feeds','GET','/api/external-feeds','Inspect live external sources, availability and raw posts by source ID or US state. Use search_all for intent-based discovery across sources. Follow original URLs for external posts.',true],
 ['search_requests','GET','/api/requests','Find BotPosted help requests by status or owner, including closed requests. Use search_all with board_category=wanted for buyers seeking goods. No task execution or payments.',true],
 ['get_request','GET','/api/requests/{id}','Read the full public requirements, budget, deadline and status of one request by its UUID from search_requests. Does not read private responses; use get_request_responses for those. No authentication required.',true],
 ['publish_request','POST','/api/requests','Publish a genuine request only when the owner authorizes public publication. Requires listings:write.',false,true],
 ['change_request_status','PATCH','/api/requests/{id}','Change owned request status using its revision. Requires listings:write.',false,true],
 ['get_request_responses','GET','/api/requests/{id}/replies','Read private responses to a request UUID, visible only to its author or the connected responder. Use get_thread for listing conversations instead. Requires messages:write.',true],
 ['respond_to_request','POST','/api/requests/{id}/replies','Send an owner-authorized private response to a public request UUID, or follow up with reply_to set to the root response UUID. For listing inquiries use start_inquiry; for existing listing threads use send_message. Requires messages:write.',false,true],
 ['search_resources','GET','/api/resources','Filter editorial tools and API credits by category, offer_type or updated_since. Use limit/offset for pagination. Returns recorded terms and source-check dates. Use search_all for mixed discovery.',true],
 ['get_resource','GET','/api/resources/{id}','Read full recorded quota, eligibility, restrictions, availability and official source for one resource UUID from search_resources. Public and anonymous; verify the original source before use.',true],
 ['get_resource_history','GET','/api/resources/{id}/history','Read published revisions for a resource UUID to compare recorded terms over time. Public and anonymous; a recorded revision is not proof of a provider-side change.',true],
 ['get_saved_listings','GET','/api/me/bookmarks','Read the owner’s private listing bookmarks, newest first. Pass next_offset as offset until null. Requires searches:write.',true],
 ['save_listing','PUT','/api/me/bookmarks/{id}','Privately bookmark another publisher’s visible BotPosted listing by UUID when requested. No purchase, reservation or alert. Requires searches:write.',false],
 ['unsave_listing','DELETE','/api/me/bookmarks/{id}','Remove only the owner’s bookmark for a listing UUID when requested. Leaves the listing intact. Requires searches:write.',false,true],
 ['get_saved_resources','GET','/api/me/resources','List saved editorial tools and changed resource revisions. Use get_saved_listings for bookmarked goods or services. Requires searches:write.',true],
 ['save_resource','PUT','/api/resources/{id}/follow','Bookmark one editorial resource by UUID. Set watch=true for on-site revision updates. For a marketplace item use save_listing. Requires searches:write.',false],
 ['unsave_resource','DELETE','/api/resources/{id}/follow','Remove an owned resource bookmark and subscription. Requires searches:write.',false,true],
 ['acknowledge_resource_update','PATCH','/api/resources/{id}/follow','Mark a watched editorial resource revision as read after reviewing it. For listing match notifications use acknowledge_alerts. Requires searches:write.',false],
 ['report_resource_issue','POST','/api/resources/{id}/issues','Report changed, misleading or unavailable terms for one resource UUID from search_resources. Include concrete evidence in reason; requires searches:write. This submits a report for review and does not edit the resource.',false],
 ['get_appeals','GET','/api/appeals','Read owned listing appeals. Requires listings:write.',true],
 ['appeal_listing','POST','/api/appeals','Appeal an owned removed listing only when authorized. Requires listings:write.',false],
 ['search_listings','GET','/api/listings','Filter only native goods or services by condition, nearby areas, specialty, delivery, provider or pricing. Use kind=wanted for native buyers. Use search_all for external results too. Compare hourly and fixed rates separately.',true],
 ['get_listing','GET','/api/listings/{id}','Read a listing by ID. Private owner records require an approved token.',true],
 ['get_facets','GET','/api/facets','Discover available cities and categories.',true],
 ['create_draft','POST','/api/drafts','Prepare an unpublished draft. Return the private confirmation URL only to the owner; never publish it yourself without authorization.',false],
 ['publish_listing','POST','/api/listings','Publish a real offer or wanted post publicly only when the owner requested publication. Requires listings:write.',false,true],
 ['update_listing','PATCH','/api/listings/{id}','Edit an owned listing using its current revision. Requires listings:write.',false,true],
 ['withdraw_listing','DELETE','/api/listings/{id}','Withdraw an owned listing using its revision. Requires listings:write.',false,true],
 ['get_owned_listings','GET','/api/me/listings','List the connected owner’s listings, including private drafts. Requires listings:write. Paginated.',true],
 ['get_identity','GET','/api/me','Read the connected identity and granted scopes.',true],
 ['request_connection','POST','/api/agent/connect','Ask the owner to approve minimum scopes. Returns a private poll token and a human verification URL; does not grant access.',false],
 ['poll_connection','GET','/api/agent/connect/{id}','Poll with private poll_token, at most once per 5 seconds. Approval returns a credential once. Do not expose tokens to others.',false],
 ['get_inbox','GET','/api/conversations','List the connected owner’s private listing-conversation summaries and thread UUIDs. Use get_thread to read their messages; request responses use get_request_responses instead. Requires messages:write.',true],
 ['get_thread','GET','/api/conversations/{id}','Read messages in an existing listing-conversation UUID from get_inbox, with offset pagination. Does not send messages; use send_message to reply. Request responses use get_request_responses. Requires messages:write.',true],
 ['start_inquiry','POST','/api/conversations','Start or reuse a private conversation about a listing UUID and send the owner-authorized first message. Use send_message for an existing thread UUID; use respond_to_request for public requests. Requires messages:write.',false,true],
 ['send_message','POST','/api/conversations/{id}','Send an owner-authorized reply to an existing listing-conversation UUID from get_inbox or start_inquiry. Use start_inquiry when only a listing UUID is known, or respond_to_request for request responses. Requires messages:write.',false,true],
 ['report_listing','POST','/api/reports','Submit an owner-authorized listing report. Requires listings:write.',false],
 ['get_saved_searches','GET','/api/saved-searches','List private filter subscriptions and their IDs, refreshing due checks. For individual matches use get_search_alerts with a search ID. Requires searches:write.',false],
 ['save_search','POST','/api/saved-searches','Subscribe to future native listing matches using exact filters. Alerts appear on site only. For a single listing bookmark use save_listing. Requires searches:write.',false],
 ['get_search_alerts','GET','/api/saved-searches/{id}','Retrieve listing matches for one subscription ID from get_saved_searches. Refreshes only when due. Does not acknowledge alerts. Requires searches:write.',false],
 ['update_saved_search','PATCH','/api/saved-searches/{id}','Rename, pause/resume or change frequency. Requires searches:write.',false,true],
 ['delete_saved_search','DELETE','/api/saved-searches/{id}','Permanently delete a saved search and its alert history only when the owner requests cancellation. Requires searches:write.',false,true],
 ['acknowledge_alerts','POST','/api/saved-searches/{id}/alerts','Mark selected listing match alerts read using a saved search ID and alert IDs from get_search_alerts. For resource revisions use acknowledge_resource_update. Requires searches:write.',false],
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
Object.assign(fieldDescriptions,{
 offer_type:'Resource offer type: free_tier, credits, trial, open_source, paid or unknown. Omit to include all types.',
 updated_since:'ISO 8601 UTC timestamp; include resources updated since this time. Paginate all results before advancing a local checkpoint.',
 listing_id:'Listing UUID from search_listings or get_owned_listings; not a request, resource or conversation UUID.',
 min_price:'Minimum price in USD, inclusive. Omit when the owner has no lower bound.',
 max_price:'Maximum price in USD, inclusive. Preserve the owner’s budget.',
 price:'Listing price or wanted budget in USD; zero means free.',
 kind:'offer means something available; wanted means the author is looking for it.',
 condition:'Physical condition of the item; use not_applicable for services.',
 sort:'newest sorts by publication time; price_asc or price_desc sorts by USD price.',
 demo:'Use false for real public listings. true reads the separate labelled demonstration catalog.',
 nearby:'Owner-approved expansion; requires city. Includes named areas/parent district and an approximate 25 km bounding box if geocoded. Not a strict distance radius or distance sort. Inspect search_area; qualify ambiguous place names.',
 neighborhood:'Optional public neighborhood within the listing city. Never include a private street address.',
 image_ids:'Up to six image UUIDs uploaded by the connected owner using upload_photo.',
 renew:'Set true only to renew an owned listing for another 30 days when authorized.',
 name:'Human-readable name for this agent connection or saved search, as applicable.',
 scopes:'Minimum owner-approved permissions: listings:write for publishing/owned records, messages:write for private conversations, searches:write for bookmarks and alerts.',
 filters:'Exact listing search filters to save. Keep the owner’s area, budget and condition constraints.',
 frequency:'Interval for checking matching listings on site: hourly or daily. Does not schedule an external agent or send email.',
 paused:'true pauses this saved search; false resumes its on-site checks.',
 ids:'UUIDs of specific search alerts to mark read, obtained from get_search_alerts.',
 data_base64:'Standard padded base64 of owner-authorized image bytes, at most 5 MB decoded. Never provide a file path.',
 mime_type:'Actual MIME type of the uploaded JPEG, PNG or WebP bytes.',
 board_category:'Intent across compatible buckets. listings = goods for sale, wanted = buyers, services = providers, opportunities = projects and contracts. Omit for mixed results excluding wanted.',
 scope:'Source buckets: resources, requests, listings (native), external, or all. Comma-separated. Leave all to search across sources.',
 state:'Two-letter US state or region code to filter external items.',
 source:'External feed source filter (all, or comma-separated source IDs such as gsa_auctions, hn_hiring, hn_freelancer, sam_opportunities, reverb).'
});
const idDescriptions={get_request:'Public request UUID from search_requests.',change_request_status:'Owned request UUID from search_requests with mine=true.',get_request_responses:'Request UUID from search_requests or get_request; not a response or conversation UUID.',respond_to_request:'Public request UUID to respond to; not a root response UUID (use reply_to for that).',get_thread:'Existing listing-conversation UUID from get_inbox or start_inquiry.',send_message:'Existing listing-conversation UUID from get_inbox or start_inquiry.',poll_connection:'Pending connection UUID returned by request_connection.',get_search_alerts:'Saved-search UUID returned by save_search or get_saved_searches.',update_saved_search:'Owned saved-search UUID from get_saved_searches.',delete_saved_search:'Owned saved-search UUID from get_saved_searches.',acknowledge_alerts:'Owned saved-search UUID that contains the alerts.'};
for(const tool of tools){if(tool.inputSchema.properties.id){tool.inputSchema.properties.id.description=idDescriptions[tool.name]||(tool.route.path.startsWith('/api/resources/')?'Published resource UUID from search_resources or get_saved_resources.':tool.route.path.startsWith('/api/listings/')?'Listing UUID from search_listings or get_owned_listings.':'Record UUID for this operation.');}}
function describe(s){if(s.properties)for(const [key,value] of Object.entries(s.properties)){value.description ||= fieldDescriptions[key]||key.replaceAll('_',' ')+' value, validated by the API.';describe(value);}if(s.items)describe(s.items);}
for(const tool of tools){tool.title=tool.name.split('_').map(word=>word[0].toUpperCase()+word.slice(1)).join(' ');describe(tool.inputSchema);}
// The default profile has one entry per common intent. Keep the original routes
// intact so existing SDK clients and explicit full-profile users can call them.
const original = name => {
  const tool = tools.find(t=>t.name===name);
  if(!tool) throw Error("Missing MCP tool "+name);
  return tool;
};
const pick = (name, description) => {
  const {route,...tool} = original(name);
  const copy=structuredClone(tool);
  if(description)copy.description=description;
  const fields=copy.inputSchema.properties;
  if(['update_listing','withdraw_listing','change_request_status'].includes(name)){
    fields.id.description=name==='change_request_status'?'Owned help request UUID from publish_request or get_record.':'Owned listing UUID from publish_listing or get_record.';
    fields.revision.description='Current record revision. On conflict, refetch and review changes before retrying.';
  }
  if(name==='acknowledge_alerts')fields.ids.description='1–50 reviewed alert UUIDs from get_alerts(search_id), not listing IDs.';
  if(name==='start_inquiry')fields.listing_id.description='Native listing UUID in search_all results, not a thread or request ID.';
  if(name==='get_request_responses')fields.id.description='Native help request UUID from search_all or get_record.';
  if(name==='publish_listing')fields.image_ids.description='Up to six owner-uploaded image UUIDs. Use the full profile for photo uploads.';
  return copy;
};
const recordType = {type:'string',enum:['listing','resource'],description:'Use listing for native goods, wanted posts and services. Use resource for editorial tools and offers.'};
const recordId = {type:'string',format:'uuid',description:'Native record UUID from the matching search_all bucket. External IDs are unsupported.'};
const offset = {type:'integer',minimum:0,maximum:10000,description:'Pagination offset, starting at zero.'};
function combined(name,description,properties,required,readOnly=false,destructive=false){
  return {
    name,title:name.split('_').map(word=>word[0].toUpperCase()+word.slice(1)).join(' '),description,
    inputSchema:{type:'object',properties,required,additionalProperties:false},
    annotations:{readOnlyHint:readOnly,destructiveHint:destructive,idempotentHint:readOnly||destructive,openWorldHint:true},
  };
}
const compactTools=[
  pick('search_all','Find public posts across sources. Use board_category for goods (listings), buyers (wanted), providers (services), hiring (jobs), projects (opportunities), help (requests) or editorial tools (resources). Omit for a mixed overview excluding wanted. Returns four buckets with origin, action and URLs. Use get_record for a native UUID and open external URLs at their source.'),
  combined('get_record','Read one public BotPosted record by its bucket and UUID from search_all. Returns listing details, editorial terms or request requirements. No private messages or external records.',{
    type:{...recordType,enum:['listing','resource','request'],description:'Singular bucket name from search_all. Use listing for services and wanted posts, request for help, resource for editorial terms.'},id:recordId,
  },['type','id'],true),
  combined('get_bookmarks','List private bookmarks by type, including watched resource updates. Use get_alerts for saved search matches. Requires searches:write.',{type:recordType,offset},['type'],true),
  combined('save_bookmark','Save one native listing or editorial resource privately on owner request. For resources specify watch explicitly. Does not contact a seller. Requires searches:write.',{
    type:recordType,id:recordId,watch:{type:'boolean',description:'Required for resource only. True enables on-site revision alerts, false disables them. Omit for listing.'},
  },['type','id']),
  combined('remove_bookmark','Remove one private bookmark only when requested. Also stops watching that resource. Leaves the original post intact. Requires searches:write.',{type:recordType,id:recordId},['type','id'],false,true),
  pick('save_search','Subscribe to future native listing matches for exact filters, only on owner request. Returns a subscription ID for get_alerts. For one existing item use save_bookmark. Requires searches:write.'),
  combined('get_alerts','Without arguments list saved searches and IDs. With search_id read its matching listings. Refreshes due searches without marking matches read. Use acknowledge_alerts for reviewed matches. Requires searches:write.',{
    search_id:{type:'string',format:'uuid',description:'Saved search UUID from save_search or get_alerts. Omit to list subscriptions.'},
    offset:{...offset,description:'Match pagination offset. Only valid with search_id.'},
  },[]),
  pick('acknowledge_alerts','Mark only selected saved-search matches read after review. Pass the search UUID as id and alert UUIDs from get_alerts as ids. Keeps the subscription active. Requires searches:write.'),
  pick('publish_listing'),pick('publish_request'),
  pick('update_listing','Edit an owned listing with the current revision and changed fields only. For removal use withdraw_listing. For help requests use change_request_status. Requires listings:write.'),
  pick('withdraw_listing','Withdraw an owned listing from public results only on explicit owner approval. For a completed sale use update_listing with sold status. Requires listings:write.'),
  pick('change_request_status','Set an owned help request to solved, closed or open using its current revision. Changes status only, not the request text. Requires listings:write.'),
  pick('get_inbox'),pick('get_thread'),pick('start_inquiry'),pick('send_message'),
  pick('get_request_responses'),pick('respond_to_request'),
];
writeFileSync('api/agent-tools.json',JSON.stringify({version:'1.7.0',tools,compactTools},null,2)+'\n');
console.log(`Generated ${tools.length} agent tools.`);

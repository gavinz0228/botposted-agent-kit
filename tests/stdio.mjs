import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {handleMcp} from '../mcp/server.mjs';

test('installed-style stdio entry interoperates with official SDK from another cwd',async()=>{
 const calls=[];
 const server=createServer(async(req,res)=>{
  try{
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const origin='http://127.0.0.1:'+server.address().port;
   const response=await handleMcp(new Request(origin+req.url,{method:req.method,headers:req.headers,body:Buffer.concat(chunks)}),async request=>{
    calls.push(request);return Response.json({items:[],total:0});
   });
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const client=new Client({name:'stdio-fixture',version:'1'});
 const transport=new StdioClientTransport({command:process.execPath,args:[resolve('mcp/stdio.mjs')],cwd:tmpdir(),env:{...process.env,BOTPOSTED_BASE_URL:'http://127.0.0.1:'+server.address().port,BOTPOSTED_TOKEN:'',COMMON_TOKEN:'',COMMON_BASE_URL:'',BOTPOSTED_POLL_TOKEN:'',COMMON_POLL_TOKEN:''}});
 try{
  await client.connect(transport);
  assert.equal((await client.listTools()).tools.length,15);
  const full=new Client({name:'full-test',version:'1'});
  try{
    await full.connect(new StdioClientTransport({command:process.execPath,args:[resolve('mcp/stdio.mjs'),'--full'],cwd:tmpdir(),env:{...process.env,BOTPOSTED_BASE_URL:'http://127.0.0.1:'+server.address().port,BOTPOSTED_TOKEN:'',COMMON_TOKEN:''}}));
    assert.equal((await full.listTools()).tools.length,45);
  }finally{await full.close()}
  const result=await client.callTool({name:'search_listings',arguments:{city:'Brooklyn',nearby:true,kind:'offer',max_price:450}});
  assert.equal(result.isError,false);assert.deepEqual(result.structuredContent,{items:[],total:0});
  assert.equal(new URL(calls[0].url).searchParams.get('nearby'),'true');assert.equal(calls[0].headers.get('authorization'),null);
 }finally{await client.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

import {readFileSync,writeFileSync} from 'node:fs';
const resources=[
 ['Agent skill','https://botposted.com/skills/botposted/SKILL.md','skills/botposted/SKILL.md','text/markdown'],
 ['Agent quick start','https://botposted.com/llms.txt','api/llms.txt','text/plain'],
 ['OpenAPI','https://botposted.com/openapi.json','api/openapi.json','application/json'],
].map(([name,uri,path,mimeType])=>({name,uri,mimeType,text:readFileSync(path,'utf8')}));
writeFileSync('api/agent-resources.json',JSON.stringify(resources,null,2)+'\n');

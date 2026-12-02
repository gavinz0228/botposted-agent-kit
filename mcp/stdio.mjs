#!/usr/bin/env node
// Local MCP stdio transport to the hosted BotPosted service.
process.argv.splice(2, 0, 'mcp-stdio');
await import('../cli/botposted.mjs');

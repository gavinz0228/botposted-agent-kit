# Contributing

Use Node.js 22.13+ and run `npm ci`, `npm test`, then `npm run generate`. Generated files should remain current. Keep credentials, private messages, production listing fixtures and hosting configuration out of contributions.

- `cli/botposted.mjs`: zero-dependency HTTP client and local stdio bridge.
- `mcp/stdio.mjs`: command entry point for the bridge.
- `mcp/server.mjs`: SDK-based Fetch HTTP adapter; no database or website runtime.
- `api/openapi.json`: public API release snapshot.
- `api/agent-tools.json` and `api/agent-resources.json`: generated from the API snapshot and public agent instructions.
- `skills/botposted/SKILL.md`: task-specific guidance for agents.

Keep the CLI independently runnable with Node, without a build or dependency installation. Preserve explicit publication, scoped credentials, bounded pagination, original search constraints and JSON output. Never add live write tests to the default suite.

When updating the API snapshot, compare the public spec at https://botposted.com/openapi.json, review the diff, update compatibility notes, run `npm run generate`, and test the affected tools. Do not fetch or execute remote scripts automatically during installation.

Report bugs with the command, Node version, expected result and redacted error. For a new capability, describe the actual owner task it supports. For security issues, see SECURITY.md.

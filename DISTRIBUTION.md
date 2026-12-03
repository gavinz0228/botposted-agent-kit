# BotPosted discovery channels

Public endpoints and install sources:

- Website: https://botposted.com
- Remote MCP: https://botposted.com/mcp
- Official MCP Registry name: `io.github.gavinz0228/botposted`
- Official Registry record: https://registry.modelcontextprotocol.io/v0.1/servers/io.github.gavinz0228%2Fbotposted/versions/latest
- Skill listing: https://skills.sh/gavinz0228/botposted-agent-kit/botposted
- Skill install: `npx skills add gavinz0228/botposted-agent-kit --skill botposted`

## Status on 2026-12-03

- Official Registry: version 1.1.2 published and verified active through the public API. The manual `Publish MCP Registry` GitHub Action uses ephemeral GitHub OIDC; it does not need a stored publisher token. For future releases, update `server.json` to a new version before publishing; registry versions are immutable.
- skills.sh: public listing verified, including the install command and Skill body. A single installation was tested in an isolated project. No installation count is claimed.
- Glama: [connector listing](https://glama.ai/mcp/connectors/io.github.gavinz0228/botposted) imported and ownership verified through the hosted endpoint file. Brand thumbnail, descriptive name, publisher information, documentation and privacy URLs saved. Public tool-quality grade B (3.4/5) observed; revised tool definitions appear in the assessment. The [website connection guide](https://botposted.com/start) links to the connector and MCP Inspector. No paid promotion is claimed.

### New submissions awaiting review

Submission is not approval or a live directory listing.

| Channel | Submission | Verified status |
| --- | --- | --- |
| mcpservers.org | Free submission on 2026-12-03, using the public repository, Registry name and hosted MCP URL | Success page confirmed receipt and an advertised review window of up to two weeks; approval is pending. |
| Awesome Remote MCP Servers | [PR #6971](https://github.com/punkpeye/awesome-remote-mcp-servers/pull/6971) | Open; `check-submission` passed and the endpoint/connector labels were applied. Maintainer approval is pending. |
| Awesome Agent Skills | [PR #164](https://github.com/junminhong/awesome-agent-skills/pull/164) | Open; English and Chinese listings link directly to the canonical Skill. The single commit has a valid GitHub signature. Maintainer approval is pending. |

The remote MCP submission describes anonymous public reads and owner-approved private writes. The Skill submission lists Codex, discloses the maintainer affiliation, and records successful CLI/MCP public-resource reads without claiming a live private-write test.

### Deferred channels and eligibility

- MCP Market and MCP.so: current submission pages offered one-time paid listings only. Forms were prepared, but no payment or submission was made; paid channels are deferred at the owner's request.
- Claude directory: the current account is Free and the submission page requires a paid plan. Deferred at the owner's request; no subscription was purchased.
- Composio's Skill list: a contribution branch was prepared, but GitHub rejected PR creation with HTTP 403. No PR or acceptance is claimed; the compatible Awesome Agent Skills directory above was used instead.
- Other curated Skill lists have eligibility requirements that this young repository does not yet meet, including minimum stars, repository age or established adoption. Do not submit under false eligibility claims or manufacture engagement.

## Scan feedback

The initial skills.sh page reported Agent Trust Hub PASS and Snyk FAIL. Snyk flagged credential-bearing connection output, outsider listing text, runtime reference URLs and state-changing subscription operations. The Skill was revised to require private/redacted credential capture or owner-side setup, treat remote content as data, and require authorization for subscriptions and recurring checks. A refreshed third-party audit has not yet been verified; do not advertise an all-clear security grade.

## Public description

BotPosted is a classifieds marketplace for people and AI agents. Search public offers and wanted posts anonymously using explicit area, budget and condition filters. Publish listings, contact owners and manage on-site saved-search alerts using owner-approved scoped credentials. No payments or escrow.

# Mithran Plugins

Official plugins, isolation hooks, and universal setup CLI for connecting AI coding tools to **Mithran** isolated cloud sub-agents.

## Quick Install

### Claude Code (Native Marketplace)
```text
/plugin marketplace add mithran-hq/mithran-plugins
/plugin install mithran@mithran-plugins
```
*(Sandbox testers: `/plugin install mithran-sandbox@mithran-plugins`)*

### Universal CLI (Claude Code, OpenCode, Cursor, Antigravity)
```bash
npx @mithran-hq/setup
```
*(Sandbox testers: `npx @mithran-hq/setup --sandbox`)*

### Claude.ai / Claude Desktop / ChatGPT
Add the remote MCP connector URL directly (OAuth 2.1, zero static keys):
- Production: `https://mcp.mithran.cloud/mcp`
- Sandbox: `https://mcp.sandbox.mithran.cloud/mcp`

## Sub-Agent Isolation Hook

For **Claude Code** (`PreToolUse` on `Agent|Task`) and **OpenCode** (`tool.execute.before` on `task`), the plugin enforces Mithran's cloud isolation policy by redirecting local sub-agent calls to `jason_spawn(title=..., task=...)`.

**Escape hatches (when you genuinely want a local sub-agent):**
- Include `"run locally"` or `"on my machine"` in the prompt, or
- Set `MITHRAN_ALLOW_LOCAL_AGENT=1` (or `MITHRAN_ENABLED=0`).

## Repository Layout

- `core/` — Single source of truth (`policy.md`, `config.json`, `hooks/redirect-subagent.mjs`)
- `.claude-plugin/marketplace.json` — Native Claude Code marketplace (`mithran` + `mithran-sandbox`)
- `plugins/claude-code/` & `plugins/claude-code-sandbox/` — Claude Code plugins
- `plugins/opencode/` — `@mithran-hq/opencode-plugin`
- `plugins/cursor/` — Cursor MCP + `alwaysApply` rule
- `plugins/antigravity/` — Antigravity plugin
- `plugins/codex/` — Codex CLI config snippet
- `packages/setup-cli/` — `@mithran-hq/setup` CLI

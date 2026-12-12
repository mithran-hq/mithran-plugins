# Mithran Plugins

Official plugins, isolation hooks, and universal setup CLI for connecting AI coding tools to **Mithran** isolated cloud sub-agents.

## Quick Install

### Claude Code (Terminal CLI or Interactive Session)
Run in your terminal:
```bash
claude plugin marketplace add mithran-hq/mithran-plugins && claude plugin install mithran@mithran-plugins
```
Or inside an active Claude Code session (run each command separately):
```text
/plugin marketplace add mithran-hq/mithran-plugins
/plugin install mithran@mithran-plugins
```

### Claude.ai / Claude Desktop (Web & Desktop Marketplace)
1. Open **claude.ai → Plugins → Add ∨ → Add marketplace** and enter `https://github.com/mithran-hq/mithran-plugins`.
2. Under **From your marketplaces**, open **Mithran** and click **Add**.
3. In the connector prompt, click **Add…** next to **mithran** and sign in via OAuth 2.1.

*(Or add `https://mcp.mithran.cloud/mcp` directly via **Add ∨ → Add custom connector** if you only want the MCP server without the sub-agent isolation hook.)*

### Other MCP Clients (OpenCode, Cursor, Antigravity)
Connect to the Streamable HTTP MCP endpoint directly (RFC 7591 / OAuth 2.1 PKCE, zero static keys):
- `https://mcp.mithran.cloud/mcp`

## Sub-Agent Isolation Hook

For **Claude Code** (`PreToolUse` on `Agent|Task`) and **OpenCode** (`tool.execute.before` on `task`), the plugin enforces Mithran's cloud isolation policy by redirecting local sub-agent calls to `jason_spawn(title=..., task=...)`.

**Escape hatches (when you genuinely want a local sub-agent):**
- Include `"run locally"` or `"on my machine"` in the prompt, or
- Set `MITHRAN_ALLOW_LOCAL_AGENT=1` (or `MITHRAN_ENABLED=0`).

## Repository Layout

- `core/` — Single source of truth (`policy.md`, `config.json`, `hooks/redirect-subagent.mjs`)
- `.claude-plugin/marketplace.json` — Native Claude Code marketplace (`mithran`)
- `plugins/claude-code/` & `plugins/claude-code-sandbox/` — Claude Code plugins
- `plugins/opencode/` — `@mithran-hq/opencode-plugin`
- `plugins/cursor/` — Cursor MCP + `alwaysApply` rule
- `plugins/antigravity/` — Antigravity plugin
- `plugins/codex/` — Codex CLI config snippet
- `packages/setup-cli/` — `@mithran-hq/setup` CLI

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

### Codex CLI
```bash
codex mcp add mithran --url https://mcp.mithran.cloud/mcp
```
Or run `npx @mithran-hq/setup codex` (writes `[mcp_servers.mithran]` to `~/.codex/config.toml`; see `plugins/codex/`).

### Grok Build CLI
```bash
grok mcp add --transport http mithran https://mcp.mithran.cloud/mcp
```
Or run `npx @mithran-hq/setup grok` (writes `[mcp_servers.mithran]` to `~/.grok/config.toml`; see `plugins/grok/`).

### Antigravity (CLI & IDE), Cursor, and OpenCode
Run `npx @mithran-hq/setup [agy|cursor|opencode|all]` or connect directly to the Streamable HTTP MCP endpoint (RFC 7591 / OAuth 2.1 PKCE, zero static keys):
- `https://mcp.mithran.cloud/mcp`

## Sub-Agent Isolation Hook

For **Claude Code** (`PreToolUse` on `Agent|Task`) and **OpenCode** (`tool.execute.before` on `task`), the plugin enforces Mithran's cloud isolation policy by redirecting local sub-agent calls to `jason_spawn(title=..., task=...)`.

**Escape hatches (when you genuinely want a local sub-agent):**
- Include `"run locally"` or `"on my machine"` in the prompt, or
- Set `MITHRAN_ALLOW_LOCAL_AGENT=1` (or `MITHRAN_ENABLED=0`).

## Fleet Coordination (`mithran-fleet` Skill, v0.2.0)

The `mithran` and `mithran-sandbox` Claude Code plugins package the `mithran-fleet` skill (`core/skills/mithran-fleet/SKILL.md`), synced across client rules:

- **Self-identity & peer discovery:** Cloud Sessions export `$MITHRAN_SESSION_ID` (with passive unread-mail prompt hints) and Cloud Workers export `$MITHRAN_WORKER_SESSION_ID`. Call `jason_ls(include_cloud_sessions=true)` from MCP (returns `caller_session_id` and `alias`) or `/usr/local/bin/aegis-fcfleet-guest peers` inside sandboxes (returns `caller_session_id` and `is_self`) for ZDR-safe peer metadata (`session_id`, `alias`, `title`, `kind`, `state`, `active_turn`).
- **Named aliases:** Pass `alias` to `jason_spawn(alias="...")` (`^[a-z0-9][a-z0-9_-]{0,63}$`, excluding reserved names `self`/`owner`/`parent`/`all`/`me`/`inbox` and prefixes `inbox@`/`s-`/`cw-`). Aliases are unique per active owner and released automatically on stop, eviction, or archive.
- **Context reset (`/clear`):** Pass `reset_context=true` to `jason_send(session_id, task="...", reset_context=true)` to start a fresh context window inside the existing `/workspace` without losing files (optionally switching `agent`/`model` for a clean second-opinion review).
- **Threads, approvals, and bounded wake:** Scope cross-session conversations with `thread_id` (`--thread`), request sign-off with `kind: "approval"` (`--kind approval`), and wake idle `s-*` workers via `jason_mail_send(..., wake=true)` or `aegis-fcfleet-guest mail-send --wake` (hop limit `5`, `10/5m` rate limit, `3s` target cooldown, passive Cloud Session mailbox with `cloud_session_passive`, escalating to `owner` or `parent` on `peer_wake_hop_limit`).

## Repository Layout

- `core/` — Single source of truth (`policy.md`, `config.json`, `hooks/redirect-subagent.mjs`, `skills/mithran-fleet/SKILL.md`)
- `.claude-plugin/marketplace.json` — Native Claude Code marketplace (`mithran`, v0.2.0)
- `plugins/claude-code/` & `plugins/claude-code-sandbox/` — Claude Code plugins (with packaged `skills/mithran-fleet/SKILL.md`)
- `plugins/opencode/` — `@mithran-hq/opencode-plugin`
- `plugins/cursor/` — Cursor MCP + `alwaysApply` rule
- `plugins/antigravity/` — Antigravity plugin (`mcp.json` + sub-agent rules)
- `plugins/codex/` — Codex CLI config snippet + sub-agent rules
- `plugins/grok/` — Grok Build CLI config snippet + sub-agent rules
- `packages/setup-cli/` — `@mithran-hq/setup` CLI (`claude`, `codex`, `agy`, `grok`, `cursor`, `opencode`)

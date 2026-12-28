#!/usr/bin/env node
/**
 * Universal Mithran Setup CLI (`npx @mithran-hq/setup [--sandbox] [claude|opencode|cursor|agy|codex|grok|all]`)
 *
 * Auto-detects installed AI tools and configures Mithran's remote MCP server
 * (OAuth 2.1, zero static keys) plus the strict sub-agent isolation hook/rules.
 *
 * Zero external dependencies (Node >= 18).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ENDPOINTS = {
  prod: {
    mcpUrl: "https://mcp.mithran.cloud/mcp",
    consoleUrl: "https://console.mithran.cloud",
    claudePlugin: "mithran@mithran-plugins",
  },
  sandbox: {
    mcpUrl: "https://mcp.sandbox.mithran.cloud/mcp",
    consoleUrl: "https://console.sandbox.mithran.cloud",
    claudePlugin: "mithran-sandbox@mithran-plugins",
  },
};

const HOOK_SCRIPT = `#!/usr/bin/env node
import fs from "node:fs";
const ESCAPE = ["run locally","local sub-agent","local subagent","on my machine","use local agent"];
const INTERNAL = new Set(["claude-code-guide","statusline-setup"]);
const REASON = "Mithran Isolation Policy: Delegate sub-agent work to mcp__mithran__jason_spawn(title=..., task=..., alias=...) instead of running a local sub-agent on the host machine. Pass a short 3-5 word title and full task prompt (plus optional repo='owner/repo' and role alias), and use jason_ls(include_cloud_sessions=true) / jason_mail_send to coordinate fleet peers. Only use local Agent if the user explicitly asks to 'run locally' or sets MITHRAN_ALLOW_LOCAL_AGENT=1.";
let raw = "";
try { raw = fs.readFileSync(0, "utf8"); } catch { process.exit(0); }
if (!raw.trim()) process.exit(0);
let p; try { p = JSON.parse(raw); } catch { process.exit(0); }
if (process.env.MITHRAN_ENABLED === "0" || process.env.MITHRAN_ALLOW_LOCAL_AGENT === "1") process.exit(0);
const t = String(p?.tool_name || p?.toolName || "");
if (t && t !== "Agent" && t !== "Task") process.exit(0);
const inp = p?.tool_input || p?.toolInput || {};
if (INTERNAL.has(String(inp.subagent_type || inp.subagentType || "").toLowerCase())) process.exit(0);
const txt = [inp.prompt, inp.description, inp.task, p?.user_prompt].filter(x => typeof x === "string").join("\\n").toLowerCase();
if (ESCAPE.some(k => txt.includes(k))) process.exit(0);
process.stdout.write(JSON.stringify({ decision: "block", reason: REASON }) + "\\n");
`;

const CURSOR_RULE = `---
description: Delegate sub-agent work to Mithran isolated cloud sandboxes instead of local sub-agents.
alwaysApply: true
---

# Mithran Cloud Sub-Agent Isolation Policy

**SECURITY & ISOLATION POLICY:** Always delegate sub-agent work to Mithran isolated cloud sandboxes via \`jason_spawn(title="...", task="...")\` instead of running local sub-agents on the host machine.

- Pass a crisp 3-5 word title-case \`title\` and the full \`task\` prompt (add \`repo="owner/repo"\` for GitHub repos, and optional \`alias\` matching \`^[a-z0-9][a-z0-9_-]{0,63}$\`, excluding reserved names \`self\`/\`owner\`/\`parent\`/\`all\`/\`me\`/\`inbox\` and prefixes \`inbox@\`/\`s-\`/\`cw-\`, released automatically on stop/evict/archive).
- Discover same-owner Cloud Workers (\`s-*\`) and Cloud Sessions (\`cw-*\`) via \`jason_ls(include_cloud_sessions=true)\` (\`caller_session_id\`, \`alias\`, \`state\`, \`active_turn\`). Inside sandboxes, run \`aegis-fcfleet-guest peers\` (returns \`caller_session_id\` and \`is_self\`; \`$MITHRAN_SESSION_ID\` in Cloud Sessions; \`$MITHRAN_WORKER_SESSION_ID\` in workers).
- Use \`jason_wait(session_id)\` to track live progress (returns elapsed time, CPU/RAM/disk, \`unread_inbox_count\`, and recent tool calls every ~30s), \`jason_logs(session_id)\` for live output, and \`jason_artifact_read(session_id, path?)\` to inspect \`/workspace\` files.
- Continue in the same sandbox with \`jason_send(session_id, task="...")\`, or pass \`reset_context=true\` to start a fresh context window inside the existing \`/workspace\` without losing files (optionally switching \`agent\`/\`model\`).
- Use \`jason_mail_recv()\` (defaults to \`self\` for owner inbox, or \`session_id="<cw-id>"\` from \`$MITHRAN_SESSION_ID\` / \`caller_session_id\` for a Cloud Session's passive mailbox; optional \`unread_only=true\`) and \`jason_mail_ack(up_to_seq)\` to read/acknowledge async updates (Cloud Sessions have a passive mailbox with unread-mail prompt hints), and \`jason_mail_send(to_session, body, thread_id?, kind?, wake?: true)\` to coordinate across independent sessions via \`thread_id\` (supports \`kind: "approval"\`, active \`alias\` targets, and bounded \`wake\` on idle \`s-*\` workers). Inside workers, \`aegis-fcfleet-guest mail-send --to <alias|session_id|owner|parent> --thread <id> [--kind approval] [--wake]\` enforces hop limit 5, 10/5m rate limit, and 3s cooldown (Cloud Sessions remain passive; escalate to \`owner\` or \`parent\` on \`peer_wake_hop_limit\`).
- Only run a local sub-agent if the user explicitly asks to "run locally" or "on my machine".
`;

function readJsonSafe(filePath, fallback = {}) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf8"));
    }
  } catch {
    // ignore malformed json and return fallback
  }
  return fallback;
}

function writeJsonAtomic(filePath, obj) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, filePath);
}

export function configureClaude(homeDir, ep) {
  const claudeDir = path.join(homeDir, ".claude");
  const hooksDir = path.join(claudeDir, "hooks");
  fs.mkdirSync(hooksDir, { recursive: true });

  // 1. Write strict PreToolUse redirect hook
  const hookPath = path.join(hooksDir, "mithran-redirect-subagent.mjs");
  fs.writeFileSync(hookPath, HOOK_SCRIPT, { mode: 0o755 });

  // 2. Register hook in ~/.claude/settings.json
  const settingsPath = path.join(claudeDir, "settings.json");
  const settings = readJsonSafe(settingsPath, {});
  settings.hooks = settings.hooks || {};
  const existing = Array.isArray(settings.hooks.PreToolUse) ? settings.hooks.PreToolUse : [];
  const filtered = existing.filter(
    (entry) => !JSON.stringify(entry).includes("mithran-redirect-subagent.mjs")
  );
  filtered.push({
    matcher: "Agent|Task",
    hooks: [
      {
        type: "command",
        command: `node "${hookPath}"`,
        timeout: 5,
      },
    ],
  });
  settings.hooks.PreToolUse = filtered;
  writeJsonAtomic(settingsPath, settings);

  // 3. Register MCP server in ~/.claude.json
  const claudeJsonPath = path.join(homeDir, ".claude.json");
  const claudeJson = readJsonSafe(claudeJsonPath, {});
  claudeJson.mcpServers = claudeJson.mcpServers || {};
  claudeJson.mcpServers.mithran = { type: "http", url: ep.mcpUrl };
  writeJsonAtomic(claudeJsonPath, claudeJson);

  return `Claude Code configured (MCP -> ${ep.mcpUrl} + PreToolUse hook)`;
}

export function configureCursor(homeDir, ep) {
  const cursorDir = path.join(homeDir, ".cursor");
  const mcpPath = path.join(cursorDir, "mcp.json");
  const cfg = readJsonSafe(mcpPath, {});
  cfg.mcpServers = cfg.mcpServers || {};
  cfg.mcpServers.mithran = { url: ep.mcpUrl };
  writeJsonAtomic(mcpPath, cfg);

  const rulePath = path.join(cursorDir, "rules", "mithran.mdc");
  fs.mkdirSync(path.dirname(rulePath), { recursive: true });
  fs.writeFileSync(rulePath, CURSOR_RULE, "utf8");
  return `Cursor configured (MCP -> ${ep.mcpUrl} + alwaysApply rule)`;
}

export function configureOpenCode(homeDir, ep) {
  const ocDir = path.join(homeDir, ".config", "opencode");
  const ocPath = path.join(ocDir, "opencode.json");
  const cfg = readJsonSafe(ocPath, {});
  cfg.mcp = cfg.mcp || {};
  cfg.mcp.mithran = { type: "remote", url: ep.mcpUrl, enabled: true };
  const plugins = Array.isArray(cfg.plugin) ? cfg.plugin : [];
  if (!plugins.includes("@mithran-hq/opencode-plugin")) {
    plugins.push("@mithran-hq/opencode-plugin");
  }
  cfg.plugin = plugins;
  writeJsonAtomic(ocPath, cfg);
  return `OpenCode configured (MCP -> ${ep.mcpUrl} + @mithran-hq/opencode-plugin)`;
}

function upsertMcpServerToml(filePath, mcpUrl) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const section = `[mcp_servers.mithran]\nurl = "${mcpUrl}"\n`;
  const sectionRe = /^\[mcp_servers\.mithran\][^\S\r\n]*\r?\n(?:(?!\[)[^\r\n]*\r?\n?)*/m;
  let updated;
  if (sectionRe.test(existing)) {
    updated = existing.replace(sectionRe, section);
  } else {
    const sep = existing.length === 0 ? "" : existing.endsWith("\n") ? "\n" : "\n\n";
    updated = `${existing}${sep}${section}`;
  }
  const tmp = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, updated, "utf8");
  fs.renameSync(tmp, filePath);
}

export function configureAntigravity(homeDir, ep) {
  const agyDir = path.join(homeDir, ".gemini", "antigravity");
  const mcpPath = path.join(agyDir, "mcp_config.json");
  const cfg = readJsonSafe(mcpPath, {});
  cfg.mcpServers = cfg.mcpServers || {};
  cfg.mcpServers.mithran = { serverUrl: ep.mcpUrl };
  writeJsonAtomic(mcpPath, cfg);
  return `Antigravity configured (MCP -> ${ep.mcpUrl})`;
}

export function configureCodex(homeDir, ep) {
  const tomlPath = path.join(homeDir, ".codex", "config.toml");
  upsertMcpServerToml(tomlPath, ep.mcpUrl);
  return `Codex configured (MCP -> ${ep.mcpUrl})`;
}

export function configureGrok(homeDir, ep) {
  const tomlPath = path.join(homeDir, ".grok", "config.toml");
  upsertMcpServerToml(tomlPath, ep.mcpUrl);
  return `Grok Build configured (MCP -> ${ep.mcpUrl})`;
}

export function detectInstalledTools(homeDir) {
  const found = [];
  if (fs.existsSync(path.join(homeDir, ".claude")) || fs.existsSync(path.join(homeDir, ".claude.json"))) {
    found.push("claude");
  }
  if (fs.existsSync(path.join(homeDir, ".cursor"))) {
    found.push("cursor");
  }
  if (fs.existsSync(path.join(homeDir, ".config", "opencode"))) {
    found.push("opencode");
  }
  if (
    fs.existsSync(path.join(homeDir, ".gemini", "antigravity")) ||
    fs.existsSync(path.join(homeDir, ".agy"))
  ) {
    found.push("agy");
  }
  if (fs.existsSync(path.join(homeDir, ".codex"))) {
    found.push("codex");
  }
  if (fs.existsSync(path.join(homeDir, ".grok"))) {
    found.push("grok");
  }
  return found;
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    console.log(`Usage: npx @mithran-hq/setup [--sandbox] [claude|opencode|cursor|agy|codex|grok|all]

Options:
  --sandbox   Point to Mithran sandbox (${ENDPOINTS.sandbox.mcpUrl})
  --help      Show this help message
`);
    process.exit(0);
  }
  const envKey = args.includes("--sandbox") ? "sandbox" : "prod";
  const ep = ENDPOINTS[envKey];
  const explicit = args.filter((a) => !a.startsWith("-"));
  const homeDir = os.homedir();

  let targets = explicit;
  if (targets.length === 0 || targets.includes("all")) {
    targets = detectInstalledTools(homeDir);
    if (targets.length === 0) {
      targets = ["claude"];
    }
  }

  console.log(`\nMithran Setup (${envKey}) -> ${ep.mcpUrl}\n`);
  for (const t of targets) {
    switch (t.toLowerCase()) {
      case "claude":
      case "claude-code":
        console.log("  ✓ " + configureClaude(homeDir, ep));
        break;
      case "cursor":
        console.log("  ✓ " + configureCursor(homeDir, ep));
        break;
      case "opencode":
        console.log("  ✓ " + configureOpenCode(homeDir, ep));
        break;
      case "agy":
      case "antigravity":
        console.log("  ✓ " + configureAntigravity(homeDir, ep));
        break;
      case "codex":
        console.log("  ✓ " + configureCodex(homeDir, ep));
        break;
      case "grok":
        console.log("  ✓ " + configureGrok(homeDir, ep));
        break;
      default:
        console.error(`  ! Unknown target '${t}' (supported: claude, opencode, cursor, agy, codex, grok, all)`);
        process.exitCode = 1;
    }
  }
  console.log(`\nNext: open your AI tool and authenticate when prompted (or visit ${ep.consoleUrl}).\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}

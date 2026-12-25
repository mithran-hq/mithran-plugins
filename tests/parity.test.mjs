import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { configureCursor } from "../packages/setup-cli/bin/mithran-setup.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function readUtf8(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function readBuf(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath));
}

test("All JSON manifests are valid and versioned at 0.2.0", () => {
  const jsonPaths = [
    ".claude-plugin/marketplace.json",
    "plugins/claude-code/.claude-plugin/plugin.json",
    "plugins/claude-code-sandbox/.claude-plugin/plugin.json",
    "core/config.json",
    "package.json",
    "plugins/claude-code/hooks/hooks.json",
    "plugins/claude-code/.mcp.json",
    "plugins/claude-code-sandbox/hooks/hooks.json",
    "plugins/claude-code-sandbox/.mcp.json",
    "plugins/antigravity/.antigravity-plugin/plugin.json",
    "plugins/antigravity/mcp.json",
    "packages/setup-cli/package.json",
    "plugins/opencode/package.json",
  ];

  const parsed = {};
  for (const rel of jsonPaths) {
    parsed[rel] = JSON.parse(readUtf8(rel));
  }

  assert.equal(parsed[".claude-plugin/marketplace.json"].metadata.version, "0.2.0");
  assert.equal(parsed[".claude-plugin/marketplace.json"].plugins[0].version, "0.2.0");
  assert.equal(parsed["plugins/claude-code/.claude-plugin/plugin.json"].version, "0.2.0");
  assert.equal(parsed["plugins/claude-code-sandbox/.claude-plugin/plugin.json"].version, "0.2.0");
  assert.equal(parsed["core/config.json"].version, "0.2.0");
  assert.equal(parsed["package.json"].version, "0.2.0");

  const sourcePath = path.resolve(ROOT, parsed[".claude-plugin/marketplace.json"].plugins[0].source);
  assert.ok(fs.existsSync(sourcePath), "marketplace plugin source directory must exist");
});

test("mithran-fleet SKILL.md exists with valid frontmatter and exact byte parity across plugins", () => {
  const coreRel = "core/skills/mithran-fleet/SKILL.md";
  const coreBuf = readBuf(coreRel);
  const coreText = coreBuf.toString("utf8");

  assert.match(coreText, /^---\nname: mithran-fleet\ndescription: .+\n---\n/);

  for (const pluginDir of ["claude-code", "claude-code-sandbox"]) {
    const copyRel = `plugins/${pluginDir}/skills/mithran-fleet/SKILL.md`;
    const copyBuf = readBuf(copyRel);
    assert.equal(
      Buffer.compare(coreBuf, copyBuf),
      0,
      `${copyRel} must be an exact byte-for-byte copy of ${coreRel}`
    );
  }
});

test("mithran-fleet SKILL.md documents exact ADR 0048 tool, flag, grammar, and wake contracts", () => {
  const skill = readUtf8("core/skills/mithran-fleet/SKILL.md");
  const requiredTokens = [
    "$MITHRAN_SESSION_ID",
    "caller_session_id",
    "$MITHRAN_WORKER_SESSION_ID",
    "jason_ls(include_cloud_sessions=true)",
    "aegis-fcfleet-guest peers",
    "jason_spawn(",
    "alias=",
    "^[a-z0-9][a-z0-9_-]{0,63}$",
    "`self`",
    "`owner`",
    "`parent`",
    "`all`",
    "`me`",
    "`inbox`",
    "`inbox@`",
    "`s-`",
    "`cw-`",
    "thread_id",
    "aegis-fcfleet-guest mail-send",
    "--wake",
    "MAX_PEER_WAKE_HOPS = 5",
    "10/5m",
    "3s",
    "cloud_session_passive",
    "peer_wake_hop_limit",
    'kind: "approval"',
    "--kind approval",
    "UserPromptSubmit",
  ];

  for (const token of requiredTokens) {
    assert.ok(skill.includes(token), `SKILL.md missing required ADR 0048 contract token: ${token}`);
  }
});

test("Policy, Cursor, Antigravity, OpenCode, Setup CLI, and README stay in parity on fleet rules", () => {
  const ruleDocs = [
    "core/policy.md",
    "plugins/cursor/rules/mithran.mdc",
    "plugins/antigravity/rules/mithran-subagents.md",
    "README.md",
  ];
  const sharedTokens = [
    "jason_spawn",
    "alias",
    "jason_ls(include_cloud_sessions=true)",
    "aegis-fcfleet-guest peers",
    "MITHRAN_SESSION_ID",
    "MITHRAN_WORKER_SESSION_ID",
    "jason_mail_send",
    "thread_id",
    "approval",
    "aegis-fcfleet-guest mail-send",
    "--wake",
    "peer_wake_hop_limit",
  ];

  for (const rel of ruleDocs) {
    const content = readUtf8(rel);
    for (const token of sharedTokens) {
      assert.ok(content.includes(token), `${rel} missing synced fleet token: ${token}`);
    }
  }

  const opencode = readUtf8("plugins/opencode/index.mjs");
  for (const token of [
    "jason_spawn",
    "alias",
    "jason_ls(include_cloud_sessions=true)",
    "jason_mail_send",
    "approval",
    "aegis-fcfleet-guest peers",
    "mail-send --wake",
  ]) {
    assert.ok(opencode.includes(token), `plugins/opencode/index.mjs missing token: ${token}`);
  }

  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "mithran-cursor-parity-"));
  try {
    configureCursor(tmpHome, {
      mcpUrl: "https://mcp.mithran.cloud/mcp",
      consoleUrl: "https://console.mithran.cloud",
    });
    const generated = fs.readFileSync(path.join(tmpHome, ".cursor", "rules", "mithran.mdc"), "utf8").trim();
    const canonical = readUtf8("plugins/cursor/rules/mithran.mdc").trim();
    assert.equal(generated, canonical, "setup-cli CURSOR_RULE must match plugins/cursor/rules/mithran.mdc");
  } finally {
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test("Zero internal LLM/cloud/infra provider names appear in skills, rules, manifests, or docs", () => {
  const forbiddenPatterns = [
    /\blunaroute\b/i,
    /\bfireworks\b/i,
    /\banthropic\b/i,
    /\bopenai\b/i,
    /\bvertex(?:ai)?\b/i,
    /\bbedrock\b/i,
    /\bcloudflare\b/i,
    /\baws\b/i,
    /\bgcp\b/i,
    /\bazure\b/i,
    /\bmodal\b/i,
    /\be2b\b/i,
    /\btailscale\b/i,
    /\bredpanda\b/i,
    /\bblackduck\b/i,
    /\bfirecracker\b/i,
    /\bhostd\b/i,
    /\bvsock\b/i,
    /\bsupabase\b/i,
    /\bgoogle\s+cloud\b/i,
    /\bgke\b/i,
    /\bcloud\s+run\b/i,
  ];

  const allCheckedFiles = [
    "core/skills/mithran-fleet/SKILL.md",
    "plugins/claude-code/skills/mithran-fleet/SKILL.md",
    "plugins/claude-code-sandbox/skills/mithran-fleet/SKILL.md",
    "core/policy.md",
    "plugins/cursor/rules/mithran.mdc",
    "plugins/antigravity/rules/mithran-subagents.md",
    "plugins/opencode/index.mjs",
    "packages/setup-cli/bin/mithran-setup.mjs",
    "README.md",
    ".claude-plugin/marketplace.json",
    "plugins/claude-code/.claude-plugin/plugin.json",
    "plugins/claude-code-sandbox/.claude-plugin/plugin.json",
    "core/config.json",
    "package.json",
  ];

  for (const rel of allCheckedFiles) {
    const content = readUtf8(rel);
    for (const pat of forbiddenPatterns) {
      assert.doesNotMatch(content, pat, `${rel} leaked forbidden provider/infra pattern ${pat}`);
    }
  }

  // New/skill & standalone rule files must not contain bare "Google" either.
  for (const rel of [
    "core/skills/mithran-fleet/SKILL.md",
    "plugins/claude-code/skills/mithran-fleet/SKILL.md",
    "plugins/claude-code-sandbox/skills/mithran-fleet/SKILL.md",
    "plugins/cursor/rules/mithran.mdc",
    "plugins/antigravity/rules/mithran-subagents.md",
    "packages/setup-cli/bin/mithran-setup.mjs",
    "README.md",
  ]) {
    assert.doesNotMatch(readUtf8(rel), /\bgoogle\b/i, `${rel} must not mention Google`);
  }
});

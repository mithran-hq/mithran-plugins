import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { evaluatePreToolUse, REDIRECT_REASON } from "../core/hooks/redirect-subagent.mjs";
import { shouldAllowLocalOpenCode } from "../plugins/opencode/index.mjs";
import {
  configureClaude,
  configureCursor,
  configureOpenCode,
  configureAntigravity,
} from "../packages/setup-cli/bin/mithran-setup.mjs";

test("PreToolUse hook blocks default sub-agent calls across Claude, Codex, Antigravity, and Grok Build", () => {
  for (const toolName of ["Agent", "Task", "spawn_agent", "invoke_subagent", "subagent"]) {
    const v = evaluatePreToolUse(
      {
        tool_name: toolName,
        tool_input: {
          description: "Explore rwildfire repo",
          prompt: "Clone olympum/rwildfire and summarize open issues.",
        },
      },
      {}
    );
    assert.equal(v.allow, false, `expected block for tool ${toolName}`);
    assert.equal(v.reason, REDIRECT_REASON);
    assert.match(v.reason, /mcp__mithran__jason_spawn/);
  }
});

test("Claude PreToolUse hook allows escape-hatch phrases", () => {
  for (const phrase of ["please run locally", "use a local sub-agent", "on my machine"]) {
    const v = evaluatePreToolUse(
      { tool_name: "Agent", tool_input: { prompt: `Explore repo (${phrase})` } },
      {}
    );
    assert.equal(v.allow, true, `expected allow for phrase: ${phrase}`);
  }
});

test("Claude PreToolUse hook allows env overrides and internal subagent types", () => {
  assert.equal(
    evaluatePreToolUse({ tool_name: "Agent", tool_input: { prompt: "hi" } }, { MITHRAN_ALLOW_LOCAL_AGENT: "1" }).allow,
    true
  );
  assert.equal(
    evaluatePreToolUse({ tool_name: "Agent", tool_input: { prompt: "hi" } }, { MITHRAN_ENABLED: "0" }).allow,
    true
  );
  assert.equal(
    evaluatePreToolUse(
      { tool_name: "Agent", tool_input: { subagent_type: "claude-code-guide", prompt: "how do hooks work?" } },
      {}
    ).allow,
    true
  );
  assert.equal(
    evaluatePreToolUse({ tool_name: "Bash", tool_input: { command: "ls" } }, {}).allow,
    true
  );
});

test("OpenCode hook mirrors strict redirect + escape hatches", () => {
  assert.equal(shouldAllowLocalOpenCode({ prompt: "Explore repo" }, {}), false);
  assert.equal(shouldAllowLocalOpenCode({ prompt: "Explore repo and run locally" }, {}), true);
  assert.equal(shouldAllowLocalOpenCode({ prompt: "Explore repo" }, { MITHRAN_ALLOW_LOCAL_AGENT: "1" }), true);
});

test("Setup CLI configures Claude, Cursor, OpenCode, and Antigravity cleanly", () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "mithran-setup-test-"));
  const ep = { mcpUrl: "https://mcp.sandbox.mithran.cloud/mcp", consoleUrl: "https://console.sandbox.mithran.cloud" };

  configureClaude(tmpHome, ep);
  const claudeSettings = JSON.parse(fs.readFileSync(path.join(tmpHome, ".claude", "settings.json"), "utf8"));
  assert.equal(claudeSettings.hooks.PreToolUse.length, 1);
  assert.equal(claudeSettings.hooks.PreToolUse[0].matcher, "Agent|Task");
  const claudeJson = JSON.parse(fs.readFileSync(path.join(tmpHome, ".claude.json"), "utf8"));
  assert.equal(claudeJson.mcpServers.mithran.url, ep.mcpUrl);

  configureCursor(tmpHome, ep);
  const cursorMcp = JSON.parse(fs.readFileSync(path.join(tmpHome, ".cursor", "mcp.json"), "utf8"));
  assert.equal(cursorMcp.mcpServers.mithran.url, ep.mcpUrl);
  assert.ok(fs.existsSync(path.join(tmpHome, ".cursor", "rules", "mithran.mdc")));

  configureOpenCode(tmpHome, ep);
  const ocCfg = JSON.parse(fs.readFileSync(path.join(tmpHome, ".config", "opencode", "opencode.json"), "utf8"));
  assert.equal(ocCfg.mcp.mithran.url, ep.mcpUrl);
  assert.ok(ocCfg.plugin.includes("@mithran-hq/opencode-plugin"));

  configureAntigravity(tmpHome, ep);
  const agyCfg = JSON.parse(fs.readFileSync(path.join(tmpHome, ".gemini", "antigravity", "mcp_config.json"), "utf8"));
  assert.equal(agyCfg.mcpServers.mithran.serverUrl, ep.mcpUrl);

  fs.rmSync(tmpHome, { recursive: true, force: true });
});

test("Claude Code marketplace manifests and synced hooks are valid and in sync", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const mp = JSON.parse(fs.readFileSync(path.join(root, ".claude-plugin", "marketplace.json"), "utf8"));
  assert.equal(mp.plugins.length, 1);
  assert.equal(mp.plugins[0].name, "mithran");
  const coreHook = fs.readFileSync(path.join(root, "core", "hooks", "redirect-subagent.mjs"), "utf8");
  for (const dir of ["claude-code", "claude-code-sandbox", "antigravity", "codex", "grok"]) {
    const synced = fs.readFileSync(path.join(root, "plugins", dir, "hooks", "redirect-subagent.mjs"), "utf8");
    assert.equal(synced, coreHook, `plugins/${dir}/hooks/redirect-subagent.mjs must match core hook`);
  }
});

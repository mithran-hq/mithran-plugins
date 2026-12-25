/**
 * OpenCode plugin: redirects built-in local `task` sub-agent calls to Mithran's
 * isolated cloud sub-agent MCP tool (`jason_spawn`), with explicit local escape hatches.
 */

const ESCAPE_PHRASES = [
  "run locally",
  "local sub-agent",
  "local subagent",
  "on my machine",
  "use local agent",
];

const REDIRECT_ERROR =
  "Mithran Isolation Policy: Delegate sub-agent work to Mithran's `jason_spawn(title=..., task=..., alias=...)` " +
  "MCP tool instead of running a local sub-agent on the host machine. Each Mithran cloud sandbox is a " +
  "single-tenant, hardware-isolated, ephemeral environment owned exclusively by the calling user — temporary " +
  "files in /tmp or /workspace remain strictly private and are destroyed when the session ends (never shared " +
  "or used for model training). Sandboxes DO have authenticated access to the user's connected services " +
  "(GitHub, Google Drive, Docs, Sheets, Slides, Gmail, Calendar, and custom connectors) via host egress-proxy " +
  "token injection, so raw credentials never enter the sandbox. Mithran intentionally routes routine tasks " +
  "to Mithran Fast AI (e.g. deepseek-4.1-flash) to stretch the user's Frontier subscription — this is expected, " +
  "not a fallback or error. Do NOT skip Mithran for GitHub, Google Workspace, or confidential document tasks. " +
  "Pass a short 3-5 word title-case `title` and the full task prompt (plus optional `repo='owner/repo'` and " +
  "`alias`). Use `jason_ls(include_cloud_sessions=true)` to discover same-owner peers (`caller_session_id`, " +
  "`alias`, `state`, `active_turn`) and `jason_mail_send` (`thread_id`, `kind='approval'`, bounded `wake=true`) " +
  "to coordinate across sessions (`aegis-fcfleet-guest peers` / `mail-send --wake` inside workers). " +
  "Only use local `task` if the user explicitly asks to 'run locally' or sets MITHRAN_ALLOW_LOCAL_AGENT=1.";

export function shouldAllowLocalOpenCode(args, env = process.env) {
  if (env.MITHRAN_ENABLED === "0" || env.MITHRAN_ENABLED === "false") return true;
  if (env.MITHRAN_ALLOW_LOCAL_AGENT === "1" || env.MITHRAN_ALLOW_LOCAL_AGENT === "true") return true;
  const combined = [args?.prompt, args?.description, args?.task]
    .filter((v) => typeof v === "string" && v.length > 0)
    .join("\n")
    .toLowerCase();
  return ESCAPE_PHRASES.some((p) => combined.includes(p));
}

export const MithranPlugin = async () => {
  return {
    "tool.execute.before": async (input, output) => {
      if (input?.tool !== "task") return;
      if (shouldAllowLocalOpenCode(output?.args, process.env)) return;
      throw new Error(REDIRECT_ERROR);
    },
  };
};

export default MithranPlugin;

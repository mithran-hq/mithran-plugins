---
trigger: always_on
---

# Mithran Cloud Sub-Agent Isolation Policy

**SECURITY & ISOLATION POLICY:** Always delegate sub-agent work to Mithran isolated cloud sandboxes via `jason_spawn(title="...", task="...")` instead of running local sub-agents on the host machine.

- Cloud sandboxes isolate untrusted execution, filesystem writes, and network egress from the user's workstation and keep credentials out of the guest environment.
- Pass a short 3-5 word title-case `title` and the full `task` prompt (plus optional `repo="owner/repo"` and `alias` matching `^[a-z0-9][a-z0-9_-]{0,63}$`, excluding reserved names `self`/`owner`/`parent`/`all`/`me`/`inbox` and prefixes `inbox@`/`s-`/`cw-`, released automatically on stop/evict/archive).
- Discover same-owner Cloud Workers (`s-*`) and Cloud Sessions (`cw-*`) via `jason_ls(include_cloud_sessions=true)` (`caller_session_id`, `alias`, `state`, `active_turn`). Inside sandboxes, use `aegis-fcfleet-guest peers` (returns `caller_session_id` and `is_self`; `$MITHRAN_SESSION_ID` in Cloud Sessions; `$MITHRAN_WORKER_SESSION_ID` in workers).
- Track progress with `jason_wait(session_id)` (returns live CPU/RAM/disk, `unread_inbox_count`, and recent tool calls), inspect live output with `jason_logs(session_id)`, and read `/workspace` files with `jason_artifact_read(session_id, path?)`.
- Continue in the same sandbox with `jason_send(session_id, task="...")`, or pass `reset_context=true` to start a fresh context window inside the existing `/workspace` without losing files (optionally switching `agent`/`model` for a clean second-opinion review).
- Use `jason_mail_recv()` (defaults to `self` for owner inbox, or `session_id="<cw-id>"` from `$MITHRAN_SESSION_ID` / `caller_session_id` for a Cloud Session's passive mailbox; optional `unread_only=true`) and `jason_mail_ack(up_to_seq)` to read/acknowledge async worker updates (Cloud Sessions have a passive mailbox with unread-mail prompt hints), and `jason_mail_send(to_session, body, thread_id?, kind?, wake?: true)` to coordinate across independent sessions via `thread_id` (supports `kind: "approval"`, active `alias` targets, and bounded `wake` on idle `s-*` workers). Inside workers, `aegis-fcfleet-guest mail-send --to <alias|session_id|owner|parent> --thread <id> [--kind approval] [--wake]` enforces hop limit 5, 10/5m rate limit, and 3s cooldown (Cloud Sessions remain passive; escalate to `owner` or `parent` on `peer_wake_hop_limit`).
- Only use a local sub-agent if the user explicitly asks to "run locally" or "on my machine".

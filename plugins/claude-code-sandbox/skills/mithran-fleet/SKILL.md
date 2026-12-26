---
name: mithran-fleet
description: Coordinate Mithran Cloud Sessions and Cloud Workers using fleet peer discovery, self-identity, named aliases, cross-session threads, approval messages, and bounded peer wake.
---

# Mithran Fleet Coordination

Use this skill when coordinating across multiple Mithran Cloud Workers (`s-*`) and Cloud Sessions (`cw-*`) from an interactive client (`jason_*` MCP tools) or from inside a sandbox (`/usr/local/bin/aegis-fcfleet-guest`).

## 1. Self-Identity

- **Cloud Sessions (`cw-*`):** Your session ID is exported in `$MITHRAN_SESSION_ID` and printed in `/etc/claude-code/CLAUDE.md`. When calling `jason_ls(include_cloud_sessions=true)`, the response includes top-level `caller_session_id` (derived from `X-Jason-Parent-Session` when owned by you, matching `$MITHRAN_SESSION_ID`) and each session's `alias`. Inside a sandbox, calling `aegis-fcfleet-guest peers` (`GET /v1/mail/peers`) returns `caller_session_id` and marks your entry with `is_self: true`.
- **Cloud Workers (`s-*`):** Your worker session ID is exported in `$MITHRAN_WORKER_SESSION_ID` and printed in `/etc/claude-code/CLAUDE.md`. Calling `aegis-fcfleet-guest peers` returns top-level `caller_session_id` and marks your worker entry with `is_self: true`.

## 2. Fleet Peer Discovery (ZDR-Safe)

List all same-owner active Cloud Workers and Cloud Sessions without exposing prompts, transcripts, workspace paths, environment variables, or secrets:

- **From MCP (Cloud Session or local client):**
  ```text
  jason_ls(include_cloud_sessions=true)
  ```
  (`include_cloud_sessions` defaults to `true` when omitted unless `hosts=true`.)
- **From inside a sandbox (worker or Cloud Session):**
  ```bash
  /usr/local/bin/aegis-fcfleet-guest peers [--kind worker|cloud_session] [--state active|evicted|completed|cancelled|failed|stopped] [--include-stopped] [--json]
  ```
  - Without `--json`, prints `caller_session_id` and an aligned table (`SESSION_ID`, `ALIAS`, `KIND`, `STATE`, `TITLE`, `IS_SELF`).
  - With `--json`, returns `{"ok":true,"data":{"caller_session_id":...,"peers":[...]}}`.
  - Each peer includes `session_id`, `alias`, `title` (omitted when Zero Data Retention is enabled), `kind` (`worker` | `cloud_session`), `parent_session_id`, `state`, `active_turn`, `host_id`, `created_at_ms`, `last_activity_ms`, and `is_self`.
  - Terminal sessions are hidden by default unless `--include-stopped` or an explicit terminal `--state` is passed.

## 3. Named Aliases

Assign optional human-readable role aliases when spawning workers so peers and operators can address workers by role instead of raw `s-*` IDs:

```text
jason_spawn(title="Review Auth Diff", task="...", alias="reviewer")
```

- **Grammar:** `^[a-z0-9][a-z0-9_-]{0,63}$` (1 to 64 ASCII characters; lowercase alphanumeric first character, `[a-z0-9_-]` thereafter).
- **Reserved exact names (rejected with `400`):** `self`, `owner`, `parent`, `all`, `me`, `inbox`.
- **Reserved prefixes (rejected with `400`):** `inbox@`, `s-`, `cw-`.
- **Uniqueness & automatic release:** Unique per `(tenant_id, owner_principal_id)` among active, non-evicted sessions (`409 Conflict` / `alias_conflict` on live duplicate). Aliases are automatically released when a session stops, completes/cancels/fails, is archived, or is evicted (`/sleep` or idle eviction).
- **Resolution precedence in `mail_send`:**
  1. Symbolic targets (`owner`, `parent`, `self`, `me`, `inbox`, or owner principal)
  2. Exact `session_id` (`s-*` or `cw-*`)
  3. Active owner `alias`

## 4. Thread Scoping (`thread_id`) & Message Kinds (`kind: "approval"`)

- **Cross-session threads:** Always pass an explicit `thread_id` (MCP `jason_mail_send`) or `--thread <id>` (`aegis-fcfleet-guest mail-send`) so messages across independent workers and Cloud Sessions correlate on one thread, share wake budgets, and group cleanly in Inbox.
- **Message kinds:** `needs_input`, `approval`, `completed`, `update`, `failed`.
- **Approval requests:** Use `kind: "approval"` (`--kind approval`) when a worker or coordinator needs explicit human or parent sign-off before proceeding with a gated action:
  ```bash
  /usr/local/bin/aegis-fcfleet-guest mail-send \
    --to owner \
    --thread "<thread_id>" \
    --kind approval \
    --subject "Approve schema migration" \
    --body "Ready to apply migration; awaiting sign-off."
  ```

## 5. Bounded Worker-to-Worker Wake (`--wake`) & Passive Cloud Sessions

Send mail and optionally wake an idle target `s-*` worker:

- **From MCP:**
  ```text
  jason_mail_send(to_session="reviewer", body="...", thread_id="...", kind="update", wake=true)
  ```
- **From inside a worker (`s-*`):**
  ```bash
  /usr/local/bin/aegis-fcfleet-guest mail-send \
    --to reviewer \
    --thread "<thread_id>" \
    --kind update \
    --body "Branch pushed; please review." \
    --wake
  ```

### Wake Bounds, Skip Reasons, and Escalation

Mail is **always persisted durably first**. If a wake cannot be dispatched, the call succeeds with `woke: false` and a structured `wake_skipped_reason`:

- **Hop limit (`5`):** `MAX_PEER_WAKE_HOPS = 5` per thread (`peer_wake_hop` increments on each admitted worker-to-worker wake and resets to `0` whenever a human sends a message on that thread). Skips with `peer_wake_hop_limit` once reached.
- **Rate limit (`10/5m`):** Maximum `10` wakes per rolling `5`-minute window per thread (`peer_wake_rate_limited`).
- **Target cooldown (`3s`):** Minimum `3s` cooldown between wakes to the same target worker (`target_cooldown`).
- **Self-wake & busy/terminal targets:** Self-wake is denied (`self_wake_forbidden`); busy active-turn workers (`target_busy`), stopped/terminal workers (`target_not_wakeable`), and the owner inbox (`owner_inbox_passive`) are never woken.
- **Cloud Session passive mailbox (`cw-*`):** Interactive Cloud Sessions never receive unsolicited autonomous turns. Targeting a `cw-*` session with `--wake` / `wake: true` persists the mail durably and skips wake with `wake_skipped_reason: "cloud_session_passive"`. Cloud Sessions surface unread mail via a lightweight fail-open `UserPromptSubmit` hook hint (metadata only: count, senders, threads, optional subjects — never bodies); read the Cloud Session mailbox with `jason_mail_recv(session_id="<cw-id>", unread_only=true)` (using `<cw-id>` from `$MITHRAN_SESSION_ID` or `caller_session_id`; `session_id="self"` reads the owner inbox) and acknowledge with `jason_mail_ack(up_to_seq)`.
- **Escalation rule:** When `wake_skipped_reason` is `peer_wake_hop_limit` (or `peer_wake_rate_limited`), do **not** retry peer wake in a loop. Escalate to `owner` or `parent`:
  ```bash
  /usr/local/bin/aegis-fcfleet-guest mail-send \
    --to owner \
    --thread "<thread_id>" \
    --kind needs_input \
    --body "Peer wake hop limit reached; escalating thread to owner/parent."
  ```
  (Use `--to parent` to report to the spawning session when applicable, or `--kind approval` when requesting explicit sign-off.)

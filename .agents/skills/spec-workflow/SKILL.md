---
name: spec-workflow
description: Operate this repository's Spec-Driven Flow through the shared kernel. Use when the user asks to create, continue, inspect, approve, implement, verify, hand off, audit, archive, or close a feature under sprints/, or mentions spec-new, spec-next, spec-status, or spec-handoff.
---

# Spec Workflow

Use the repository's `.ai/spec-workflow/` protocol, adapter, state, scripts, and templates as the only workflow kernel. Do not duplicate or reinterpret their state machine in this skill.

## Route the action

1. Read `.ai/spec-workflow/protocol.md`, `.ai/spec-workflow/gates.md`, and the project adapter.
2. Map the user's action to the matching `.ai/spec-workflow/scripts/spec-*.mjs` command:
   - `help [action]` → do not run a script; show the help table or one action's details
   - `new` → `spec-new.mjs`
   - `next` → `spec-next.mjs`
   - `status` → `spec-status.mjs`
   - `project-status` → `spec-project-status.mjs`
   - `handoff` → `spec-handoff.mjs`
   - approvals → `spec-guard.mjs`
   - implementation → `spec-implement.mjs`
   - normal finishing → unified `spec-verify.mjs`, then orchestrated `spec-close.mjs`
   - advanced diagnostics → same-named review/sync/archive/audit script
3. Pass an explicit feature when supplied. Otherwise let the shared resolver use `.ai/spec-workflow/active-feature.json`; never choose among multiple candidates.
4. Preserve raw failure reasons and stop at human Gates. Never synthesize `--user-confirmed` without explicit approval in the current conversation.
5. Before business edits, run the implement `prepare` and `check-write` checks. Keep all writes inside approvedScope and record real validation evidence.
6. Do not modify `requirement.md`, bypass Guard, or automatically commit, push, publish, deploy, write production, or expand scope.
7. A normal feature finish requires only `verify` then `close`. Verify includes tests, manual acceptance, approved-scope review, and spec-consistency review. Close prepares archive, stops for explicit approval when a capability delta exists, then applies, audits, and closes.
8. Never pass `--user-confirmed` to close unless the user explicitly approved the currently displayed proposal in the current conversation. A changed proposal invalidates that approval.

## Help action

When invoked with `help`, stay read-only and show this interface:

| Action | Arguments | Empty/default behavior |
| --- | --- | --- |
| `help` | `[action]` | Show all actions |
| `new` | `<sprintId> <featureName> <full\|tweak\|hotfix> [summary]` | Ask for missing required arguments |
| `next` | `[sprints/<sprintId>/<featureName>]` | Use active pointer |
| `status` | `[feature path]` | Use active pointer |
| `project-status` | `[sprints subdirectory] [stale days]` | Aggregate all sprints |
| `handoff` | `[feature path]` | Use active pointer |
| `approve` | `<clarify\|plan-review> [feature path]` | Ask for the gate |
| `implement` | `<T-xxx> [feature path]` | Ask for the task |
| `verify` | `[feature path]` | Unified tests, acceptance, scope, and spec-consistency gate |
| `close` | `[feature path]` | Orchestrate archive, audit, and close; stop for capability-delta approval |
| `review` | `[feature path]` | Advanced read-only diagnostic |
| `sync` | `[feature path]` | Advanced spec-drift diagnostic |
| `archive` | `<prepare\|apply> [feature path]` | Advanced manual archive control |
| `audit` | `[feature path]` | Advanced historical/CI drift check |

For `help <action>`, show only that action's purpose, syntax, write behavior, Gate behavior, and one example. If the action is unknown, list valid actions without guessing.

Examples:

```text
$spec-workflow help
$spec-workflow help next
$spec-workflow status
$spec-workflow next sprints/002/daily-report
```

## Present results

Report feature, phase/status, current task, blocking reason, evidence path, and next action. Use the acceptance status vocabulary defined by the shared templates.

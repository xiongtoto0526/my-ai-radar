---
description: 生成 Spec Workflow 跨 session 交接快照
argument-hint: "[sprints/<sprintId>/<featureName>]"
---

# /spec-handoff

Feature 参数：`$ARGUMENTS`

执行 `.ai/spec-workflow/scripts/spec-handoff.mjs`；参数非空时传 `--feature=<参数>`，否则使用 active pointer。

只允许更新所选 feature 的 `state.json` 和可覆盖的 `recover-context.md`。输出交接快照路径、当前 phase/status、nextAction，并提示新 session 先运行 `/spec-status` 或 `/spec-next`。不得推进 phase、修改业务代码或执行 Git 发布动作。

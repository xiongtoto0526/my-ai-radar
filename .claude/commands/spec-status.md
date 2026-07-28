---
description: 只读查看当前 Spec Workflow 状态
argument-hint: "[sprints/<sprintId>/<featureName>]"
---

# /spec-status

Feature 参数：`$ARGUMENTS`

执行 `.ai/spec-workflow/scripts/spec-status.mjs`；参数非空时传 `--feature=<参数>`，否则使用 active pointer。

以紧凑表格展示 feature、phase/status、批准范围、task 进度、阻塞、最近验证、workspace drift 和 next gate。该命令严格只读，不修复、不推进、不批准、不修改任何文件。

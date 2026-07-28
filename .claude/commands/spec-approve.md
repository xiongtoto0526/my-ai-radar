---
description: 明确批准当前 Clarify 或 Plan Review Gate
argument-hint: "<clarify|plan-review> [sprints/<sprintId>/<featureName>]"
---

# /spec-approve

参数：`$ARGUMENTS`

调用本命令表示用户明确批准当前展示且未变化的产物，但仍须先校验：

1. 解析 gate 和可选 feature；缺少 gate 时询问。使用 status/resume 定位唯一 feature，读取 `state.json`。
2. `clarify`：展示 spec 路径和当前 SHA256，确认不存在 blocking 项后执行：

   ```bash
   node .ai/spec-workflow/scripts/spec-guard.mjs approve <state.json> clarify --user-confirmed --project-root=.
   ```

3. `plan-review`：先从 plan 的影响范围提取最小路径列表并展示；执行：

   ```bash
   node .ai/spec-workflow/scripts/spec-guard.mjs approve <state.json> planReview --user-confirmed --scope=<逗号分隔路径> --project-root=.
   ```

4. 如果产物已变化、范围为空、存在 blocking 或 feature 不唯一，停止并报告，不得绕过。
5. 批准后只报告批准产物哈希、approvedScope 和建议运行的 `/spec-next`；不得自动进入业务实现。

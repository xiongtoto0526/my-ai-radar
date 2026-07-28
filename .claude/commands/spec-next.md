---
description: 推进当前 Spec Workflow，遇到人工 Gate 时停止并明确列出确认项
argument-hint: "[sprints/<sprintId>/<featureName>]"
---

# /spec-next

Feature 参数：`$ARGUMENTS`

严格遵循 `.ai/spec-workflow/protocol.md`、`.ai/spec-workflow/gates.md` 与项目 adapter。

1. 参数非空时使用 `--feature=<参数>`；为空时由恢复器按 active pointer 定位。不得擅自在多个 active feature/task 中选择。
2. 执行 `.ai/spec-workflow/scripts/spec-next.mjs`。
3. 若返回 `requires_agent_action`：
   - `spec-clarify`：读取只读 `requirement.md`、现有代码和能力文档，补齐 `feat.md` 与三列表格确认项，再运行 readiness；不得替用户填写 blocking 决策。
   - `spec-plan`：根据已批准 spec 生成最小方案，补齐需求追踪、影响范围、风险和表格化验证方案。
   - `spec-tasks`：生成带追踪、依赖、测试和表格化验收状态的独立 task 文件。
   完成对应产物后再次运行编排器。
4. 若到 Clarify 或 Plan Review 人工 Gate，停止并用表格输出：`问题/风险 | 推荐 | 用户确认`。未经当前对话中用户明确批准，不得调用 `spec-guard approve ... --user-confirmed`。
5. 到 `implement / waiting_for_human` 必须停止；本命令不得修改业务代码。
6. 最终明确输出 phase、status、证据路径、阻塞原因和下一条可执行命令。

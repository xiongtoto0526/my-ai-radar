---
description: 高级控制：手工生成或应用能力 Delta 归档
argument-hint: "<prepare|apply> [sprints/<sprintId>/<featureName>]"
disable-model-invocation: true
---

这是高级控制命令，正常收尾由 `/spec-close` 自动编排。`prepare` 只生成归档提案和目标 diff。`apply` 只有在用户审阅本次提案并明确批准后才能传 `--user-confirmed`；只允许合并 feat 的能力 Delta 对应块，不得整篇重写或顺手修改其他章节。无能力变化时写 skip record。

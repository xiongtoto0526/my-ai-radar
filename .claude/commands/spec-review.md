---
description: 高级诊断：只读复查实现范围、文档同步和验证证据
argument-hint: "[sprints/<sprintId>/<featureName>]"
disable-model-invocation: true
---

# Role: NestJS 变更审查者

参数：`$ARGUMENTS`

这是高级诊断命令，正常收尾已由 `/spec-verify` 覆盖。读取 `AGENTS.md`、适用的项目治理规则和当前 feature 产物，然后运行 `.ai/spec-workflow/scripts/spec-review.mjs`。

检查 Git diff 是否超出 approvedScope、blocking 是否残留、task 是否有可寻址通过证据、业务代码变化是否同步 sprint 文档，以及是否触发 API、数据库或生产 Gate。输出按严重级别排序的发现与证据；只审查，不修复、不批准、不发布。

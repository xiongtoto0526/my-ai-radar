---
description: 高级诊断：复查归档记录与能力活文档漂移
argument-hint: "[sprints/<sprintId>/<featureName>]"
disable-model-invocation: true
---

这是用于历史复查或 CI 的高级诊断命令；正常归档后由 `/spec-close` 自动执行。运行 `spec-audit.mjs audit`，核对 archive record、目标能力文档、feature marker 和 Delta 内容；输出可寻址审计证据。

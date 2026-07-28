---
description: 高级诊断：检查 code/tests 到 spec/plan/tasks 的规格漂移
argument-hint: "[sprints/<sprintId>/<featureName>]"
disable-model-invocation: true
---

这是高级诊断命令，正常收尾已由 `/spec-verify` 覆盖。运行 `spec-sync.mjs` 生成只读提案，按项目文档治理规则判断实际实现、测试与 feature 产物差异。不得修改 `requirement.md`，不得把错误实现包装成需求；高影响语义变化必须回到人工确认。

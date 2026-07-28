---
description: 统一验证测试、人工验收、修改范围和规格一致性
argument-hint: "[sprints/<sprintId>/<featureName>]"
disable-model-invocation: true
---

读取 `test-plan.md`、全部 task、Git diff、`feat.md`、`plan.md` 和项目验证规则：

1. 执行最小充分的真实测试、lint、typecheck 或 build。
2. 检查人工验收表不存在待验收项。
3. 检查所有业务变更位于 `approvedScope`。
4. 对照代码与测试检查 `feat.md`、`plan.md`、task 是否发生语义漂移；不得修改 `requirement.md`，不得把错误实现反向包装成需求。
5. 将命令、退出码、`checks` 以及下面的字段写入临时 JSON 报告：

   ```json
   {
     "passed": true,
     "checks": [],
     "specConsistency": {
       "passed": true,
       "findings": [],
       "comparedArtifacts": ["feat.md", "plan.md", "task files"]
     }
   }
   ```

6. 调用 `spec-verify.mjs verify --report=<报告> --state=<state.json>`。脚本会再次执行确定性的 task、人工验收和 approvedScope 检查，并生成统一 evidence。

任一检查失败时不得宣称通过。通过后的普通用户下一步只有 `/spec-close`；无需再依次调用 sync 或 review。

---
description: 创建 Spec Workflow feature，只生成规格产物，不写业务代码
argument-hint: "<sprintId> <featureName> <full|tweak|hotfix> [需求摘要]"
---

# /spec-new

参数：`$ARGUMENTS`

严格遵循 `.ai/spec-workflow/protocol.md` 与项目 adapter。

1. 从参数读取 `sprintId`、`featureName`、profile 和可选摘要；缺少前三项时，给出示例并询问，不得猜测。
2. 确认 `sprints/<sprintId>/<featureName>/requirement.md` 已由用户填写；不得创建、补写或修改它。
3. 执行：

   ```bash
   node .ai/spec-workflow/scripts/spec-new.mjs --sprint=<sprintId> --feature=<featureName> --profile=<profile> --summary="<摘要>"
   ```

4. 返回创建的产物、当前 phase/status 和下一步。创建失败时保留原始错误，不删除或覆盖现有文件。
5. 不修改 `src/`、数据库、部署配置，不执行 commit/push/publish/deploy。

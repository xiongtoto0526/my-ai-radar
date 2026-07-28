---
description: 查看 Spec Workflow 日常命令、高级诊断和安全边界
argument-hint: "[new|next|approve|implement|verify|close|status|help]"
disable-model-invocation: true
---

# /spec-help

查询参数：`$ARGUMENTS`

这是只读帮助命令，不运行工作流脚本、不读取或修改 feature、不执行 Git 或业务操作。

如果参数为空，优先输出“日常命令”；传入命令名时只展开对应说明。

## 日常命令

| 命令 | 用途 | 参数 | 留空行为 | 是否写文件 |
| --- | --- | --- | --- | --- |
| `/spec-new` | 初始化一个 feature 的规格工作流 | `<sprintId> <featureName> <full\|tweak\|hotfix> [摘要]` | 缺少必填参数时询问 | 是，仅规格产物 |
| `/spec-next` | 推进当前规格流程 | `[sprints/<sprintId>/<featureName>]` | 使用 active pointer | 是，仅规格产物和 state |
| `/spec-approve` | 批准 Clarify 或 Plan Review | `<clarify\|plan-review> [feature路径]` | gate 缺失时询问 | 是，仅批准记录和 state |
| `/spec-implement` | 受控实现一个 task | `<T-xxx> [feature路径]` | task 缺失时询问 | 是，限 approvedScope |
| `/spec-verify` | 统一验证测试、人工验收、修改范围和规格一致性 | `[feature路径]` | 使用 active pointer | 是，写验证证据和 state |
| `/spec-close` | 编排归档、确认、审计并关闭 Feature | `[feature路径]` | 使用 active pointer | 是；能力 Delta 需人工确认 |
| `/spec-status` | 只读查看状态 | `[feature路径]` | 使用 active pointer | 否 |
| `/spec-help` | 查看本帮助 | `[命令名]` | 显示全部命令 | 否 |

正常收尾只需：

```text
/spec-verify
→ /spec-close
```

## 高级诊断命令

`/spec-sync`、`/spec-review`、`/spec-archive`、`/spec-audit` 供单独排查和 CI 使用，不是正常收尾的必经步骤。`/spec-project-status` 用于项目聚合，`/spec-handoff` 用于跨 session 交接。

## 通用说明

- VS Code 菜单中点击 slash command 可能立即提交；需要显式参数时，请完整输入命令和参数。
- `active pointer` 位于 `.ai/spec-workflow/active-feature.json`，由 `/spec-new` 更新。
- `full` 使用独立 plan 与 task 文件；`tweak/hotfix` 使用 simple-plan。
- `/spec-next` 到人工 Gate、失败或 `implement / waiting_for_human` 时必须停止。
- `/spec-verify` 已包含 review 和 sync consistency 检查；通过后直接运行 `/spec-close`。
- `/spec-close` 自动编排 archive 和 audit；存在能力 Delta 时必须展示提案并等待明确批准。
- P0 命令不修改业务代码，不执行 commit、push、publish、deploy 或生产变更。

## 单项帮助内容

### new

```text
/spec-new <sprintId> <featureName> <full|tweak|hotfix> [需求摘要]
```

前置条件：用户已创建并填写 `sprints/<sprintId>/<featureName>/requirement.md`。该文件是只读原始需求，命令不会代写或覆盖。

示例：

```text
/spec-new 002 daily-report full 每日汇总销售数据并发送到飞书
```

### next

```text
/spec-next [sprints/<sprintId>/<featureName>]
```

留空时恢复 active feature；显式传路径时推进指定 feature。遇到 Clarify、Plan Review 或 implement Gate 会停止并给出下一步。

示例：

```text
/spec-next sprints/002/daily-report
```

### approve

```text
/spec-approve <clarify|plan-review> [sprints/<sprintId>/<featureName>]
```

只有在已审阅当前产物后使用。批准绑定产物 SHA256；产物变化后旧批准自动失效。Plan Review 同时记录 approvedScope。

示例：

```text
/spec-approve plan-review sprints/002/daily-report
```

### implement

```text
/spec-implement <T-xxx> [sprints/<sprintId>/<featureName>]
```

只执行一个依赖已满足的 task；先检查 blocking 和 approvedScope，验证通过后才允许标记完成。

### verify

```text
/spec-verify [sprints/<sprintId>/<featureName>]
```

统一执行测试、人工验收、approvedScope 和规格一致性检查，生成一份可寻址证据。失败时修复并重跑；通过后直接执行 `/spec-close`。

### close

```text
/spec-close [sprints/<sprintId>/<featureName>]
```

自动准备归档提案。有能力 Delta 时首次运行展示 diff 并停止；用户明确批准当前提案后再次运行，自动 apply、audit 并关闭。无能力变化时可直接完成 skip、audit 和关闭。

### review

```text
/spec-review [sprints/<sprintId>/<featureName>]
```

高级只读诊断：单独审查 Git diff、批准范围、Sprint 文档同步和验证证据。正常流程已由 `/spec-verify` 覆盖。

### status

```text
/spec-status [sprints/<sprintId>/<featureName>]
```

严格只读。留空时展示 active feature；输出 phase/status、task 进度、阻塞、验证、workspace drift 和 next gate。

### handoff

```text
/spec-handoff [sprints/<sprintId>/<featureName>]
```

生成可覆盖的 `recover-context.md` 并刷新 state，供新 session 优先恢复；不推进 phase。

# Spec Workflow Protocol

## 1. 目的与边界

本协议定义已安装项目的 Spec-Driven Flow 行为。它是 Claude Code、Codex 和 CLI 共享的工作流契约，不包含客户端专有逻辑。

P0 只允许推进到：

```text
draft → clarify → spec_ready → plan → plan_review
      → tasks → analyze → implement / waiting_for_human
```

到达 `implement` gate 后必须停止。P0 禁止：

- 修改 `src/**`、`db-migrate/**`、前端仓库或其他业务实现文件；
- 执行 task 中的业务实现；
- 数据库写入或迁移；
- commit、push、publish、deploy；
- 完整 verify、sync、review、archive 或 close；
- 依赖客户端 hook 保证状态正确性。

P1 获得用户明确批准后允许逐 task 实现，但必须先通过 task blocking、依赖和 approvedScope 检查；每个 batch 必须记录真实验证证据。验证失败不得完成 task。

## 2. 事实来源与优先级

1. 用户明确确认的业务决策；
2. `requirement.md` 原始需求记录；
3. 已获批准且哈希仍有效的 `feat.md`；
4. 本协议、`gates.md` 和项目 adapter；
5. 项目 `AGENTS.md`、`.github/copilot-instructions.md` 与按路径生效的 `.github/instructions/*`；
6. `plan.md`、`task-*.md`、`test-plan.md` 等派生产物；
7. `state.json` 中的机器状态。

`state.json` 不能覆盖真实文件和 Git 工作区事实。发现不一致时必须暂停、报告并修复来源，不得盲目推进。

`requirement.md` 是只读输入，任何工作流能力都不得创建、修改或反向同步它。

## 3. 逻辑产物

| 逻辑名 | 职责 | P0 写入 |
| --- | --- | --- |
| originalRequirement | 用户原始需求输入 | 禁止 |
| spec | 本次变更的目标、范围、规则、验收和能力 Delta | 允许 |
| plan | 最小改动技术方案 | 允许 |
| tasks | 依赖有序的原子执行任务 | 允许 |
| clarify | 特性级待确认事项 | 允许 |
| featureVerification | full 模式的特性级验证方案 | 仅生成模板/方案 |
| todo | 用户长期待办与延期项 | 允许；不得由 archive 清空 |
| workflowState | 阶段、批准、进度、证据和下一动作 | 仅由受控命令写入 |
| recoverySnapshot | 一次性交接快照 | 允许；不提交 Git |
| livingSpec | 系统当前能力真相 | P0 禁止写入 |

所有物理路径由 adapter 决定，协议不得硬编码项目路径。

## 4. Profile 与 Plan Mode

| profile | planMode | 适用范围 | P0 裁剪 |
| --- | --- | --- | --- |
| `full` | `plan` | 新功能、跨模块、对外能力变化 | 完整 P0 阶段 |
| `tweak` | `simple-plan` | 局部增强、单模块小改 | 无 blocking 时可跳过 clarify；可跳 analyze |
| `hotfix` | `simple-plan` | 紧急修复、纯字段或文案 | 可直达 implement gate；必须生成 `to-do.md` 并记录补规格事项 |

规则：

- `/spec-new` 只建议 profile，最终选择由用户确认并记录。
- profile 只能裁剪阶段，不能绕过 blocking、批准哈希、数据库/生产、publish/deploy 等硬 Gate。
- `simple-plan → plan` 可以升级；不得静默降级。
- P0 无论 profile 都不得修改业务代码。

## 5. Phase 与 Status

### 5.1 Phase

P0 支持：

```text
draft
clarify
spec_ready
plan
plan_review
tasks
analyze
implement
```

后续 schema 可预留但 P0 不执行：

```text
verify
sync
review
ready_to_close
archive
closed
```

### 5.2 Status

```text
not_started
in_progress
waiting_for_human
blocked
failed
completed
superseded
```

phase 表示工作类型，status 表示当前执行情况。

## 6. P0 转换

| From | To | 最低条件 |
| --- | --- | --- |
| `draft` | `clarify` | spec 草案和 clarify 载体存在 |
| `clarify` | `spec_ready` | blocking 清零；clarify 批准绑定当前 spec 哈希 |
| `spec_ready` | `plan` | spec readiness 通过 |
| `plan` | `plan_review` | plan 存在且绑定当前 spec 哈希 |
| `plan_review` | `tasks` | 必要的 Plan Review 批准绑定当前 plan 哈希 |
| `tasks` | `analyze` | tasks 存在、依赖可解析、绑定当前 plan 哈希 |
| `analyze` | `implement` | analyze 无 error；批准和产物哈希仍有效 |

允许的回退：

- `analyze → clarify`
- `analyze → plan`
- `analyze → tasks`
- `plan_review → plan`
- `tasks → plan`

任何未列出的转换都必须被 guard 拒绝。

`simple-plan` 的 task 清单是 `plan.md` 的组成部分，因此必须在 Plan Review 批准前写入 plan；写入后清空旧 Plan Review 批准并重新请求审批。通过审批后仍经过 `plan_review → tasks` 状态转换，但该转换只确认内联 tasks 已存在且哈希有效，不再次改写 plan。

## 7. 批准与哈希

- 人工批准必须记录批准类型、产物路径、文件 SHA256 和批准时间。
- SHA256 按文件原始字节计算。
- 一个 Gate 依赖多个文件时，按 adapter 解析后的规范化路径排序，逐文件记录哈希。
- 任一受批准文件发生变化，对应批准立即失效。
- 普通生成、分析或状态恢复流程不得自行写入人工批准。

## 8. Active Feature

定位优先级：

1. 命令显式传入的 feature；
2. `.ai/spec-workflow/active-feature.json`；
3. 扫描未关闭 state 后：
   - 唯一候选：可以选择；
   - 多个候选：返回候选并等待用户选择；
   - 无候选：提示 `/spec-new`。

不得只依赖聊天上下文、分支名或最近修改时间。

## 9. 自动推进

`/spec-next` 的语义是：

> 自动完成所有安全、已授权、可验证的后续步骤，直到完成 P0、失败或遇到必须由人判断的 Gate。

自动步骤可以包含：

- 创建/刷新 P0 文档产物；
- readiness 检查；
- plan、tasks 生成；
- analyze；
- checkpoint 和状态更新。

必须暂停：

- 存在 blocking；
- 需要业务取舍或扩大批准范围；
- 多个 active feature/task；
- spec/plan/tasks 与 state 或 Git 事实冲突；
- 需要数据库、生产、publish、deploy 等高影响操作；
- 到达 implement gate。

## 10. Checkpoint 与恢复

每个安全 batch 后记录：

- phase/status；
- 当前 task 和已完成 task；
- 修改的工作流文件；
- 运行的校验及结果；
- blockedBy；
- nextAction；
- Git 工作区摘要；
- 下一人工 Gate。

恢复顺序：

1. 读取 state；
2. 读取 recover-context（若存在）；
3. 检查真实 Git 工作区；
4. 检查 spec/plan/tasks 与哈希；
5. 检查批准和证据是否仍有效；
6. 报告或修复偏差；
7. 仅在下一步唯一确定时继续。

## 11. 兼容策略

- 新 feature 使用本协议和模板。
- 历史 `todo.md` 可作为 `to-do.md` 的只读别名；两者同时存在时报告冲突。
- 历史 task 状态文本可兼容读取，但写回新状态必须使用 schema 枚举。
- 不批量迁移历史 sprint 文档。
- `.github` 规则只引用，不复制进 `.ai/spec-workflow/`。

## 12. P1 受控实现

- `spec-implement prepare` 是 task 开工闸门；只选择依赖已完成的单一 task。
- 写文件前用 `check-write` 校验完整路径集合，范围扩大必须回到 Plan Review。
- task 内 blocking 未确认时禁止业务写入；non-blocking 按已记录推荐推进。
- `record-validation` 只接受可寻址 JSON 证据；失败写入 failed 状态但不完成 task。
- 项目治理事实来源依次引用 `AGENTS.md`、`.github/copilot-instructions.md`、适用的 `.github/instructions/*` 和现有 prompts/commands。
- `spec-review` 只读检查范围、文档同步和验证证据，不代替人工验收。

## 13. P2 验证、同步与关闭

- 普通用户收尾路径只有 `spec-verify → spec-close`。
- `spec-verify` 汇总 task、feature、人工验收、approvedScope review 和规格一致性；任一失败都不得通过。
- `spec-close` 编排 archive prepare、人工确认、apply、audit 和最终关闭。
- 有能力 Delta 时首次 close 生成绑定 hash 的提案并停止；只有明确批准当前提案后才能 apply。
- 无能力变化时 close 可自动写 skip record、audit 并关闭。
- `spec-sync`、`spec-review`、`spec-archive`、`spec-audit` 保留为高级诊断能力，不是正常收尾的额外用户步骤。
- `spec-sync` 和统一 verify 均不得修改只读 requirement，也不得自动把错误实现包装成需求。

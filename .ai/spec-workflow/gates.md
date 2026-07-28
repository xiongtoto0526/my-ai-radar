# Spec Workflow Gates

## 1. Gate 原则

- Gate 是否通过由 `spec-guard` 的确定性检查决定，不以 Agent 的“已完成”叙述代替。
- 人工 Gate 必须绑定当前产物哈希。
- 客户端 hook 只能改善体验，不能成为正确性的前提。
- P0 到达 Implement Gate 后停止，不修改业务代码。

## 2. Clarify Gate

进入 `spec_ready` 前必须满足：

- 目标和非目标明确；
- 用户/调用方明确；
- 关键业务规则、边界和异常已覆盖；
- 兼容性、迁移与验收要求已说明；
- blocking 问题为零；
- 人工批准绑定当前 spec 哈希。

`non_blocking` 可按记录的推荐方案推进；`deferred` 必须进入 todo 或明确的延期范围。

## 3. Plan Review Gate

进入 `tasks` 前检查：

- 影响范围和最小改动策略；
- 兼容性、数据和接口变化；
- 错误反馈与安全边界；
- 测试、回滚和部署影响；
- 是否扩大 approvedScope。

以下变化必须人工批准：

- 数据库结构或生产数据；
- 公共接口或兼容性破坏；
- 安全、权限和敏感数据边界；
- 部署方式变化；
- approvedScope 扩大；
- adapter 额外声明的高风险变化。

没有高风险项时仍需记录 Plan Review 检查结果；是否要求人工批准由 adapter 策略决定。

## 4. Analyze Gate

进入 `implement` 前必须确认：

- 每个需求有对应 plan；
- 每个 plan 项有对应 task；
- 每个 task 可独立验证；
- task 不包含 spec 范围外功能；
- 验收条件进入 task 用例或 feature test-plan；
- spec、plan、tasks 没有 error 级矛盾；
- 产物和批准哈希仍有效。

分级：

- `error`：范围越界、需求无 plan、plan 无 task、验收无覆盖、依赖无效；阻止推进。
- `warning`：重复、维护风险或非阻塞缺口；记录但不自动阻止。
- `info`：改进建议。

## 5. Implement Gate（P0 终点）

满足 Analyze Gate 后：

- phase 可以变为 `implement`；
- status 必须为 `waiting_for_human`；
- nextAction 必须说明需要用户批准后才能进入 P1 实现；
- P0 不得写业务代码。

## 6. Task Implement Gate（P1）

- task 依赖必须完成；
- task 级 blocking 必须清零；
- 所有计划写入路径必须位于 approvedScope；
- 动手前必须保留实现方案概览和 task 级确认表；
- 验证失败不得把 task 标为完成；
- 每个 batch 后写入 checkpoint 与可寻址证据。

## 7. Verify Gate（P2）

P0 不执行。后续至少要求：

- task 级用例全部通过；
- full 模式 test-plan 场景完成；
- 项目要求的 typecheck/lint/build/test 有可寻址证据；
- 人工验收由人记录；
- Git 业务变更全部位于 approvedScope；
- 代码、测试与 feat/plan/tasks 不存在未处理的规格漂移；
- 临时方案进入 todo。

## 8. Archive / Audit / Close Gate（P2）

- 正常路径由 close 自动 prepare archive；有能力 Delta 时实际合并必须人工批准；
- 无能力变化允许跳过文档写入，但必须写 archive record；
- apply 后由 close 自动执行 audit，独立 audit 只用于历史漂移复查和 CI；
- 最近 spec-verify、人工验收或 audit 任一未通过时禁止 close；
- close 只能写为 `closed / completed / active=false`。

## 9. Publish / Deploy Gate

所有阶段都不得静默跨越。必须明确：

- 目标环境；
- 影响范围；
- 权限与配置；
- 回滚方式；
- 人工批准；
- 执行结果。

## 10. 禁止伪造批准

- Agent 可以生成推荐、风险说明和待批准摘要。
- Agent 不得根据“看起来合理”自行把人工批准写为 true。
- 只有用户明确批准后，批准命令才能写入批准记录。
- 用户批准后若产物变化，旧批准自动失效。

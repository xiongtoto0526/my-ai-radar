# Project Status Metrics

| 字段 | 口径 | 缺失处理 | 来源 |
| --- | --- | --- | --- |
| feature phase/status | state 当前值 | state 损坏时进入 damaged，不猜测 | `state.json` |
| task 完成度 | `completed` 或 `✅` 数量 / task 总数 | task 缺失计入总数并标记 missing | state task 列表与 task 文件 |
| blocked | blockedBy 非空或 status=blocked | 无 | `state.json` |
| waitingForHuman | status=waiting_for_human | 无 | `state.json` |
| stale | active 且 `now-updatedAt > staleDays` | 日期无效时不判定 stale，并由 schema 错误报告 | `state.json` |
| drift | 有哈希产物的实际 SHA256 与 state 不同，或文件缺失 | 没有记录哈希的产物只检查存在性 | state artifact 与真实文件 |
| validationMissing | verify 之后阶段没有 passed validation | 早期阶段不要求 | lastValidation 与 evidencePath |
| task cycle time | `Completed At - Started At` | 任一时间缺失/无效则为 null，并报告 measuredTasks 覆盖率 | task 文件 |

聚合命令严格只读。损坏 feature 单列在 `damaged`，不得阻断或污染有效 feature 汇总；所有详情保留 state、task 和 evidence 来源路径。

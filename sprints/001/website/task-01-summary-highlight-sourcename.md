# task-01 历史写入补齐 summary highlight sourceName

> ID：T-001　阶段：P1　依赖：无　状态：completed
>
> 基于 plan SHA256：`1babbea94adeff8aae702c04bbe94dc4917f946512cbfd5d822cfe5eea8a928c`　追踪：R-001, R-002
>
> Started At：2026-07-28T03:05:20.377Z　Completed At：2026-07-28T03:29:54.087Z

## 目标

让雷达运行写入 MongoDB 历史条目时一并持久化 summary、highlight、sourceName 三个可选字段，且不改变既有去重与淘汰行为。

## 影响范围

- `src/processor.js`
- `src/historyStore.js`

## 非目标

- 不回填存量文档（$setOnInsert 语义保持，见 C-008 / TODO-001）
- 不修改 createFingerprint 的组成
- 不新增或修改数据库索引
- 不扩大已批准范围

## 实现方案概览

1. 在 src/processor.js 的 sanitizeItems 输出对象中追加 sourceName: source.name，保持其余字段与过滤条件不变
2. 在 src/historyStore.js 的 appendHistory 中，把 summary、highlight、sourceName 加入 $setOnInsert 字段清单，缺失时写入空字符串兜底
3. 确认 createFingerprint 不引用新字段，去重逻辑零改动
4. 确认 maxHistoryItems 淘汰逻辑不受新字段影响
5. 执行 npm run check 与两次 npm run radar 验证

## To Be Confirm

| 问题 | 推荐 | 类型 | 用户确认 |
| --- | --- | --- | --- |
| 无 | — | resolved | 已确认无待确认项 |

## 测试用例

| 用例 | 前置/数据 | 步骤/命令 | 预期 | 方式 | 结果 |
| --- | --- | --- | --- | --- | --- |
| T-001-TC-01 | 配置好 .env，MongoDB 可连通 | npm run check | 退出码 0，无语法错误 | 自动 | ✅ |
| T-001-TC-02 | 历史库可写 | npm run radar 后查询 history_items 中 createdAt 最新的文档 | 文档同时含 summary、highlight、sourceName，且 sourceName 等于配置中的来源名 | 手动 | ✅ |
| T-001-TC-03 | 紧接上一条用例 | 再次执行 npm run radar，观察日志 totalDeduplicated 与集合文档数 | totalDeduplicated 为 0，集合无重复 fingerprint，文档数不异常增长 | 手动 | ✅ |
| T-001-TC-04 | 库中存在改动前写入的存量文档 | 查询任意一条存量文档 | 存量文档未被改写，仍无 summary/highlight/sourceName，符合 $setOnInsert 预期 | 手动 | ✅ |

## 验收

| 验收项 | 验收方式或证据 | 状态 |
| --- | --- | --- |
| 让雷达运行写入 MongoDB 历史条目时一并持久化 summary、highlight、sourceName 三个可选字段，且不改变既有去重与淘汰行为。 | 执行本 task 测试用例并记录证据 | ✅ 已通过 |

## 实际结果

- `src/processor.js`：`sanitizeItems` 输出追加 `sourceName: String(source.name || '').trim()`，其余字段与过滤条件未动。
- `src/historyStore.js`：`$setOnInsert` 增补 `summary` / `highlight` / `sourceName`，均以空字符串兜底；`createFingerprint`、索引、淘汰逻辑一行未改。
- 隔离验证（`MONGODB_DB_NAME=my_ai_radar_t001_verify` + `runRadar({notify:false})` 连跑两次）：3/3 文档含全部新字段，`summary`/`highlight` 均非空，`sourceName` 分别为 `Gemini API Changelog`、`GitHub Copilot Changelog`、`Cursor Changelog`，与 `config.js` 中 `DEFAULT_TARGET_SITES` 的 `name` 精确一致；`duplicateFingerprints=0`。
- 生产库验证前后均为 80 条、`withSummary=0`，未被触碰；临时库已 `dropDatabase` 清理。
- 证据：`sprints/001/website/validation/T-001-validation.json`

## 发现的问题

- **验证方式偏离（已记录在证据 deviations 中）**：TC-02/TC-03 原定跑 `npm run radar`，实际会写生产集合并向企业微信推送。改用隔离数据库 + `notify:false` 完成等价端到端验证，未写生产、未对外推送。真实 `npm run radar` 的端到端确认留待 T-004 线上验收阶段，需用户授权。
- **TC-03 实测值与预期文案不符但非回归**：预期写「totalDeduplicated 为 0」，实测 RUN2 为 1。原因是 Gemini API 源在 RUN1 因 `Failed to parse structured JSON from LLM response` 抓取失败，RUN2 才首次入库；RUN1 已入库的两条被正确去重（3→1）。属既有的 LLM 偶发解析失败，与本次改动无关。
- **既有稳定性问题（超出本 task 范围，未处理）**：`processSource` 对 Gemini API 源存在偶发 JSON 解析失败，本次两轮运行中出现 1 次。建议后续单独评估是否登记为 TODO。

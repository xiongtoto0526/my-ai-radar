# website To Be Confirm

> 状态：waiting_for_human
> 
> “用户确认”必须由用户明确填写或通过批准命令记录，Agent 不得预填。

| ID | 问题 | 推荐 | 类型 | 用户确认 |
| --- | --- | --- | --- | --- |
| C-001 | 存量历史条目没有 summary/highlight，页面如何呈现？A. 完全不展示无摘要条目；B. 展示但标注「无摘要（旧数据）」，只给名称+时间+链接；C. 全部展示且不作区分 | 选 B：保留历史可追溯性，同时用明确标注避免读者误以为内容缺失；且 500 条上限会让存量在数月内自然淘汰 | blocking | B |
| C-002 | 公开只读接口如何落地，才能不放宽 `POST /run`？A. 新增独立公开路由（如 `GET /api/public/history`），`GET /history` 保持鉴权不变；B. 把 `GET /history` 改为免密只读，`POST /run` 单独保留鉴权；C. `GET /history` 带密钥返回全量、不带密钥返回裁剪字段 | 选 A：鉴权边界最清晰，现有带密钥调用方零影响，公开路由可独立限定返回字段与查询参数，也便于单独加缓存 | blocking | a |
| C-003 | 「按产品来源筛选」的筛选维度与数据来源是什么？历史文档目前不存来源站点名。A. 写入时新增 `sourceName` 字段（取 `source.name`，如 "Cursor Changelog"）；B. 复用已有 `item.name`（LLM 产出的产品名，同源可能不一致）；C. 从 `sourceUrl` 的 host 推断 | 选 A：来源站点是配置里的稳定枚举，筛选项可控且不受 LLM 输出波动影响；B 会因产品名漂移产生碎片化筛选项，C 无法区分同域名下的不同栏目 | blocking | A（2026-07-28 用户确认「全部按推荐的来」）：新增可选字段 `sourceName` |
| C-004 | 「按天/时间段浏览」以哪个时间为基准？`publishedAt` 是 LLM 提取的官方发布时间，允许为空且格式不统一；`createdAt` 是抓取写入时间，必定存在且为 ISO 字符串 | 选「`publishedAt` 可解析时优先，否则回落 `createdAt`」：读者关心官方发布时间，同时保证每条都能归入某个分组；plan 中需明确日期解析与时区（建议统一按 Asia/Shanghai 归组） | blocking | 按推荐（2026-07-28 用户确认）：`publishedAt` 可解析优先，否则回落 `createdAt`，按 Asia/Shanghai 归组 |
| C-005 | 静态页面如何托管？A. 新增 `public/index.html` 等静态文件，线上依赖 Vercel 默认静态目录，本地在 `src/server.js` 增加静态文件路由；B. 由一个 `api/` 处理函数直接返回 HTML 字符串 | 选 A：符合零构建约定，本地与线上都能打开页面；需在 plan 阶段验证当前 Vercel 配置对 `public/` 的实际处理，避免线上 404 | non_blocking | A（2026-07-28 用户确认）：`public/` 静态文件 + 本地 server 静态路由，plan 阶段须验证 Vercel 实际处理 |
| C-006 | 公开只读接口是否需要缓存或限流？现状无任何保护，每次请求直连 MongoDB | 加轻量 `Cache-Control`（如 60s）即可，不引入限流中间件和新依赖；数据按天更新，缓存对新鲜度影响可忽略 | non_blocking | 按推荐（2026-07-28 用户确认）：加 60s `Cache-Control`，不引入限流依赖 |
| C-007 | `maxHistoryItems = 500` 的上限是否随网站化调整？页面要「翻历史」，500 条按当前 3 个来源的节奏约覆盖数月 | 本次不调整，保持 500；上限变更涉及存储成本与淘汰逻辑，等页面上线后按实际浏览深度再评估 | non_blocking | 按推荐（2026-07-28 用户确认）：保持 500 不变 |
| C-008 | 存量条目的摘要/亮点是否回填？需要重新抓取或重新调用 LLM | 本次不做，登记为 TODO-001；回填成本与 LLM 配额影响需独立评估，与 C-001 选 B 不冲突 | deferred | 延期（2026-07-28 用户确认）：见 `to-do.md` TODO-001 |

## 分类规则

- `blocking`：未确认不得进入 plan。
- `non_blocking`：按推荐动作推进，除非用户否决。
- `deferred`：明确延期，并同步到 `to-do.md` 或 spec 延期范围。
- `resolved`：已获得用户确认并记录。

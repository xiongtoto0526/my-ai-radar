# 001/website 技术方案

> Feature ID：001/website　基于 spec SHA256：`bebedcb3f5aad383a19a229a4bd6a230a4965e220363a7365eadded8291903c9`　状态：草案

## 方案摘要

在现有零构建 Node 服务上，新增一条免密公开只读路由与一套原生 HTML/CSS/JS 静态页面，并让雷达写入历史时补齐 summary、highlight、sourceName 三个可选字段。写操作鉴权与既有 GET /history 语义完全不动，公开能力通过独立路由承载。

补充说明（澄清阶段实测得出，修正了初始设计假设）：`summary` 与 `highlight` 本就由 `processor.sanitizeItems` 产出并挂在 item 上，一路传到 `appendHistory`，仅在落库时被 `$setOnInsert` 的字段清单丢弃。因此 R-001 无需改动 `src/radarRunner.js`，只改 `src/historyStore.js` 的写入字段即可。`sourceName` 是唯一需要在 `processor.js` 补产出的新字段。

## 需求追踪

| Spec 需求 ID | 设计项 | 影响范围 |
| --- | --- | --- |
| R-001 | `appendHistory` 的 `$setOnInsert` 增补 `summary` / `highlight`（值已存在于入参 item 上，无需改 radarRunner） | `src/historyStore.js` |
| R-002 | `sanitizeItems` 产出补 `sourceName: source.name`；`appendHistory` 一并落库 | `src/processor.js`、`src/historyStore.js` |
| R-003 | 新增免密公开只读路由 `GET /api/public/history`，查询条件下推 MongoDB | `src/httpHandlers.js`、`api/public/history.js`、`src/server.js` |
| R-004 | `handleRun` / `handleHistory` 与 `ensureAuthorized` 零改动；公开 handler 独立实现，不引用鉴权函数 | `src/httpHandlers.js`（仅新增函数） |
| R-005 | 公开 handler 按字段白名单构造响应；catch 分支返回固定文案，不透传 `error.message` | `src/httpHandlers.js` |
| R-006 | 服务端为每条计算 `groupDate`：`publishedAt` 可解析优先，否则回落 `createdAt`，按 Asia/Shanghai 取 YYYY-MM-DD | `src/httpHandlers.js`、`public/app.js` |
| R-007 | 公开路由支持 `source` 查询参数；新增 `readPublicHistory` 下推过滤；前端渲染来源筛选器 | `src/historyStore.js`、`src/httpHandlers.js`、`public/app.js` |
| R-008 | 前端对缺 `summary` 的条目渲染「无摘要（旧数据）」标注，只显示名称/时间/链接 | `public/app.js`、`public/styles.css` |
| R-009 | 响应式 CSS，375px 视口单列布局，长 URL 与代码文本强制换行，无横向滚动 | `public/styles.css` |
| R-010 | 全部使用 Node 内置模块与既有 `mongodb` 驱动；`package.json` 仅改 `check` 脚本，不动 dependencies | `package.json` |

## 影响范围

| 模块/文件 | 变化 | 原因 |
| --- | --- | --- |
| `src/historyStore.js` | 修改：`$setOnInsert` 增补 `summary`/`highlight`/`sourceName`；新增 `readPublicHistory(config, options)` 支持 source 过滤、limit、before 游标 | R-001 / R-002 / R-007 |
| `src/processor.js` | 修改：`sanitizeItems` 输出增加 `sourceName: source.name` | R-002 |
| `src/config.js` | 新增：`validatePublicHistoryEnv(config)`，只校验 `MONGODB_URI` | R-003（现有 `validateHistoryApiEnv` 强制要求 `RADAR_API_KEY`，公开路由不能复用） |
| `src/httpHandlers.js` | 新增：`handlePublicHistory`、`parsePublicQuery`、`toPublicItem`、`resolveGroupDate`；导出新 handler。既有 `handleRun`/`handleHistory`/`ensureAuthorized` 不动 | R-003 ~ R-007 |
| `api/public/history.js` | 新增：Vercel serverless 入口，转调 `handlePublicHistory` | R-003（线上路径 `/api/public/history` 由目录结构直接映射，无需新增 rewrite） |
| `src/server.js` | 修改：新增 `GET /api/public/history` 路由；新增 `public/` 静态文件服务（扩展名白名单 + 路径穿越防护），根路径回退 `index.html` | R-003 / R-009（本地 `npm start` 需能打开页面） |
| `public/index.html` | 新增：页面骨架 | R-002 ~ R-009 |
| `public/styles.css` | 新增：响应式样式 | R-008 / R-009 |
| `public/app.js` | 新增：拉取数据、按天分组渲染、来源筛选、加载更多、空态与错误态 | R-003 ~ R-009 |
| `vercel.json` | 评估后可能不改（见「部署影响」）；若线上根路径不指向 `public/`，退回 C-005 的 B 方案再调整 | 部署验证结果决定 |
| `package.json` | 修改：`check` 脚本追加新增的 `.js` 文件 | R-010（`npm run check` 是本项目唯一的自动化验证手段） |
| `docs/feat.md` | 修改：补写公开浏览站与历史字段扩展的能力描述 | 能力活文档同步，在 `/spec-close` 阶段执行 |

## 最小改动策略

- 不新建服务、不拆包、不引框架；所有新增逻辑落在既有 `src/*.js` 模块内，页面是三个静态文件。
- 鉴权代码一行不改：`ensureAuthorized`、`handleRun`、`handleHistory` 保持原样，公开能力用独立 handler + 独立 env 校验函数实现，从物理上杜绝「改鉴权时误伤写接口」。
- 数据层只做加法：`$setOnInsert` 增补字段，不改 `createFingerprint`、不改索引、不改淘汰逻辑、不写迁移脚本。
- 查询下推而非应用层过滤：`readPublicHistory` 直接在 MongoDB 上做 `sourceName` 过滤与 `limit`，不复用一次性拉满 500 条的 `readHistory`。
- 前端不做客户端路由、不做虚拟滚动；分组与筛选逻辑尽量放服务端（`groupDate` 由服务端算），页面只负责渲染。
- 暂不新增数据库索引：集合有 `maxHistoryItems = 500` 硬上限，全集合扫描代价可忽略；若后续放开上限再补 `{ sourceName: 1, createdAt: -1 }` 复合索引。

## 数据与接口

- 数据库：
  - 集合 `history_items` 新增三个**可选**字段：`summary`（string）、`highlight`（string）、`sourceName`（string，取配置中的 `source.name`，如 `Cursor Changelog`）。
  - 写入方式仍为 `updateOne({fingerprint}, {$setOnInsert: {...}}, {upsert: true})`，即**只对新插入文档生效**；已存在的存量文档不会被补写（对应 E-009，与 C-008 延期决策一致）。
  - `createFingerprint` 组成保持 `name|publishedAt|sourceUrl`，去重行为零变化。
  - 索引不变：`fingerprint`（unique）、`createdAt: -1`。
  - 不执行任何迁移、回填、删除或字段重命名。

- API：
  - 新增 `GET /api/public/history`（**免鉴权**）
    - 查询参数：`source`（可选，精确匹配 `sourceName`，长度上限 100）、`limit`（可选，默认 50，上限 100，必须为正整数）、`before`（可选，ISO 时间字符串游标，用于「加载更多」，返回 `createdAt < before` 的条目）
    - 参数非法 → `400 {"error":"Invalid query parameter"}`
    - 成功 → `200`，响应头 `Cache-Control: public, max-age=60, s-maxage=60`
    - 响应体：`{ updatedAt, total, sources: string[], items: PublicItem[], nextBefore: string|null }`
    - `PublicItem` 字段白名单：`name`、`summary`、`highlight`、`publishedAt`、`sourceUrl`、`sourceName`、`createdAt`、`groupDate`。**不返回** `fingerprint` 与 `_id`。
    - 失败 → `500 {"error":"Service temporarily unavailable"}`（固定文案，不透传 `error.message`）
  - 既有接口零变化：`GET /health`、`GET /history`（仍需 `x-api-key`）、`POST /run`（仍需 `x-api-key`，无 key 返回 401）。

- 前端契约：
  - 页面以匿名身份 `fetch('/api/public/history?...')`，无任何 header。
  - 渲染按 `groupDate` 分组，组间与组内均按 `createdAt` 倒序。
  - `summary` 为空 → 渲染「无摘要（旧数据）」标注，只显示名称、时间、原文链接。
  - `sourceName` 为空 → 归入「未知来源」，且该分类可被选中，不会因筛选而永久不可见（E-005）。
  - `publishedAt` 为空或不可解析 → 显示「发布时间未知」，绝不输出 `Invalid Date`（E-003）。
  - 「加载更多」用上一次响应的 `nextBefore` 作为游标；`nextBefore` 为 `null` 时隐藏按钮。

## 兼容策略

- 接口层：新增路由是纯增量，既有三条路由的路径、方法、鉴权与响应结构均不变；`GET /history` 的调用方无感知。
- 数据层：新增字段全部可选，读取侧（页面与公开接口）对缺失值做兜底；旧代码读到带新字段的文档也不受影响（多余字段被 projection 忽略）。
- 存量数据：不改写、不删除。存量条目缺 `summary`/`highlight`/`sourceName`，按 R-008 与 E-005 在展示层降级处理。
- 推送链路：企业微信消息格式与内容不变；`runRadar` 的返回结构不变；GitHub Actions 定时任务不变。
- 双运行环境一致性：新增路由必须同时在 `src/server.js`（本地）与 `api/` 目录（Vercel）落地，避免本地能开、线上 404 的漂移。

## 错误反馈与安全边界

- 公开接口是本次唯一新增的攻击面，边界如下：
  - 只读：仅 `GET`，其余方法返回 405；不接受任何请求体。
  - 无鉴权但也无权限：handler 不读取、不校验、不回显 `RADAR_API_KEY`，代码路径与 `ensureAuthorized` 完全隔离。
  - 字段白名单：响应逐字段构造，不 `spread` 数据库文档，杜绝将来新增内部字段被动泄露。
  - 错误不透传：catch 分支返回固定文案；`error.message` 只写服务端日志。对比现有 `handleHistory` 会把 `error.message` 直接回给调用方（带密钥接口可接受，公开接口不可）。
  - 参数校验前置：`limit` 必须正整数且 ≤100，`source` 长度 ≤100 且按精确匹配传入（不拼接正则，避免 ReDoS 与注入）；`before` 必须能被 `Date` 解析。
  - 环境校验收敛：公开路由用新增的 `validatePublicHistoryEnv` 只校验 `MONGODB_URI`，不因缺 `RADAR_API_KEY` 而 500，也不因此暴露配置状态。
- 静态文件服务（仅本地 `src/server.js`）：扩展名白名单（`.html/.css/.js/.svg/.ico`），路径先 `path.normalize` 再校验解析结果必须位于 `public/` 内，拒绝 `..` 穿越；未命中返回 404 而非目录列表。
- 写操作边界：`POST /run` 的鉴权、并发锁（`isRunning`）与 401 行为完全不动，本次不得因任何理由放宽（R-004，验收项之一）。

## 验证方案

| 验证项 | 层级 | 验证方式或命令 | 预期结果 | 证据路径或记录 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 全量语法检查（含新增文件） | task | `npm run check` | 退出码 0 | 命令输出 | ⬜ 待验收 |
| 历史写入含新字段 | task | 本地 `npm run radar` 后查询 MongoDB 最新文档 | 新增文档含非空 `summary`/`highlight`/`sourceName` | 查询结果记录 | ⬜ 待验收 |
| 去重行为未破坏 | task | 连续执行两次 `npm run radar` | 第二次 `totalDeduplicated` 为 0；集合无重复 fingerprint | 两次运行日志 | ⬜ 待验收 |
| 公开接口免密可读 | task | `curl -i localhost:3000/api/public/history` | 200，含 items，响应头带 `Cache-Control` | curl 输出 | ⬜ 待验收 |
| 公开接口参数校验 | task | `curl -i '.../api/public/history?limit=-1'`、`?limit=abc`、`?before=xx` | 均返回 400 且文案固定 | curl 输出 | ⬜ 待验收 |
| 公开接口不泄露内部字段 | task | 检查响应 JSON 键集合 | 无 `fingerprint`、无 `_id` | curl 输出 | ⬜ 待验收 |
| 来源筛选下推正确 | task | `curl '.../api/public/history?source=Cursor%20Changelog'` | 返回项 `sourceName` 全部一致 | curl 输出 | ⬜ 待验收 |
| 按天分组与时间回落 | feature | 构造 `publishedAt` 为空、非法、合法三类数据 | 三类均归入正确 `groupDate`，无 `Invalid Date` | 页面截图 + 接口输出 | ⬜ 待验收 |
| 存量无摘要条目降级展示 | feature | 页面查看历史存量条目 | 带「无摘要（旧数据）」标注，只显示名称/时间/链接 | 页面截图 | ⬜ 待验收 |
| 空数据与数据库故障降级 | feature | 临时指向空集合；临时用错误 `MONGODB_URI` | 空态提示；故障时 500 + 固定文案，页面显示可读失败提示 | 页面截图 + curl 输出 | ⬜ 待验收 |
| 加载更多游标翻页 | feature | 页面点击「加载更多」直到按钮消失 | 无重复条目、无跳条，`nextBefore` 为 null 时按钮隐藏 | 页面截图 | ⬜ 待验收 |
| 写接口鉴权未被放宽 | feature | `curl -i -X POST <host>/run`（不带 header） | 401 Unauthorized | curl 输出 | ⬜ 待验收 |
| 带密钥历史接口语义不变 | feature | `curl -i <host>/history` 与 `curl -i -H 'x-api-key: ...' <host>/history` | 前者 401，后者 200 且结构同改动前 | curl 输出 | ⬜ 待验收 |
| 线上根路径可直接打开页面 | manual | 部署预览后浏览器无痕访问站点根路径 | 200 且渲染出列表（**若 404 则退回 C-005 的 B 方案**，见部署影响） | 浏览器截图 | ⬜ 待验收 |
| 移动端排版 | manual | 浏览器 375px 视口浏览 | 单列布局，无横向滚动，正文可读 | 截图 | ⬜ 待验收 |
| 端到端：新跑一次雷达后页面可见 | manual | 触发一次雷达 → 刷新页面 | 新条目带摘要与亮点出现在最新分组 | 截图 | ⬜ 待验收 |
| 未新增运行时依赖 | manual | `git diff package.json` | dependencies 无新增项 | diff 输出 | ⬜ 待验收 |

## 回滚方式

- 代码回滚：`git revert` 本特性提交即可。新增文件（`public/*`、`api/public/history.js`）删除后线上路径自然 404，不留残留路由。
- 数据回滚：**无需回滚**。三个新字段是纯增量可选字段，旧版本代码读取时被 projection 忽略；不存在结构破坏，也没有需要撤销的迁移。
- 部分回滚：若仅公开接口出问题，可单独删除 `api/public/history.js` 与 `src/server.js` 中的对应路由，保留数据字段增强（页面失效但雷达链路与推送不受影响）。
- 兜底：整套变更不触碰推送链路与定时任务，最坏情况回滚后系统回到当前纯后端形态，无数据损失。

## 部署影响

- 平台不变，仍为现有 Vercel 项目；不新增环境变量，不改 GitHub Actions。
- 新增 1 个 serverless function（`api/public/history.js`），线上路径由目录结构直接映射为 `/api/public/history`，**无需新增 rewrite**。
- 静态资源：`public/index.html` 等由 Vercel 静态托管，根路径 `/` 应指向 `public/index.html`。
  - **这是本方案唯一的部署侧未验证假设**：该行为取决于 Vercel 项目的 Output Directory 设置，本地无法验证，必须在部署预览后实测（见验证方案 manual 项）。
  - 若根路径 404，退回 C-005 的 B 方案：新增 `api/index.js` 直接返回 HTML，并在 `vercel.json` 增加 `/` → `/api/index` 的 rewrite。该退路不影响其余设计。
- 公开接口会新增来自匿名流量的函数调用与 MongoDB 连接；以 `Cache-Control: s-maxage=60` 交由 Vercel CDN 兜住重复请求，本次不引入限流依赖（C-006）。
- `POST /run`、`GET /history`、`GET /health` 的线上行为与鉴权不变。

## 风险与 Plan Review

| 风险 | 级别 | 推荐动作 | 是否需要人工批准 |
| --- | --- | --- | --- |
| database_or_production_data | high | 只做可选字段增补与 `$setOnInsert` 扩展，不迁移不回填不改索引不改 fingerprint | 是 |
| public_api_or_breaking_change | high | 公开接口为纯新增路由，既有三条路由零改动；字段白名单输出 | 是 |
| security_or_permission_boundary | high | 免鉴权只读 handler 与 `ensureAuthorized` 代码路径物理隔离；错误不透传；参数强校验；`POST /run` 401 行为进入验收项 | 是 |
| deployment_model | high | 新增 1 个 serverless function 与静态资源；根路径托管方式为未验证假设，已备好 C-005 B 方案退路 | 是 |

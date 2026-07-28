# task-02 公开只读接口 api public history

> ID：T-002　阶段：P1　依赖：T-001　状态：completed
>
> 基于 plan SHA256：`1babbea94adeff8aae702c04bbe94dc4917f946512cbfd5d822cfe5eea8a928c`　追踪：R-003, R-004, R-005, R-006, R-007, R-010
>
> Started At：2026-07-28T03:24:20.540Z　Completed At：2026-07-28T03:26:10.277Z

## 目标

新增免鉴权只读路由 GET /api/public/history，支持 source 过滤、limit 与 before 游标，按字段白名单输出并计算 groupDate，同时保证既有三条路由与鉴权代码零改动。

## 影响范围

- `src/config.js`
- `src/historyStore.js`
- `src/httpHandlers.js`
- `api/public/history.js`
- `src/server.js`

## 非目标

- 不修改 ensureAuthorized、handleRun、handleHistory 的任何逻辑
- 不放宽 POST /run 与 GET /history 的鉴权
- 不新增运行时依赖
- 不实现静态页面（属 T-003）

## 实现方案概览

1. 在 src/config.js 新增 validatePublicHistoryEnv(config)，只校验 MONGODB_URI，不校验 RADAR_API_KEY
2. 在 src/historyStore.js 新增 readPublicHistory(config, {source, limit, before})，把 sourceName 过滤、createdAt 游标与 limit 下推到 MongoDB 查询，projection 排除 _id
3. 在 src/httpHandlers.js 新增 parsePublicQuery（limit 正整数上限 100、source 长度上限 100、before 可被 Date 解析，非法返回 400）
4. 在 src/httpHandlers.js 新增 resolveGroupDate（publishedAt 可解析优先，否则回落 createdAt，按 Asia/Shanghai 取 YYYY-MM-DD）
5. 在 src/httpHandlers.js 新增 toPublicItem 字段白名单构造函数与 handlePublicHistory；非 GET 返回 405；异常返回固定文案 500 且仅在服务端日志记录 error.message；成功设置 Cache-Control: public, max-age=60, s-maxage=60
6. 新增 api/public/history.js 转调 handlePublicHistory
7. 在 src/server.js 注册 GET /api/public/history 路由
8. 执行 npm run check 与 curl 用例验证

## To Be Confirm

| 问题 | 推荐 | 类型 | 用户确认 |
| --- | --- | --- | --- |
| 无 | — | resolved | 已确认无待确认项 |

## 测试用例

| 用例 | 前置/数据 | 步骤/命令 | 预期 | 方式 | 结果 |
| --- | --- | --- | --- | --- | --- |
| T-002-TC-01 | 新增文件已加入 check 脚本或单独执行 node --check | npm run check | 退出码 0 | 自动 | ✅ |
| T-002-TC-02 | npm start 本地服务已启动，库中有数据 | curl -i 'http://localhost:3000/api/public/history' | 200，响应含 items/sources/nextBefore，响应头含 Cache-Control | 手动 | ✅ |
| T-002-TC-03 | 同上 | 检查响应 JSON 的键集合 | 不含 fingerprint、不含 _id；每条含 groupDate | 手动 | ✅ |
| T-002-TC-04 | 同上 | curl -i '.../api/public/history?limit=-1'、'?limit=abc'、'?before=xx' | 三者均返回 400 且文案固定，不返回堆栈 | 手动 | ✅ |
| T-002-TC-05 | 库中存在带 sourceName 的条目 | curl '.../api/public/history?source=Cursor%20Changelog' | 返回项 sourceName 全部一致 | 手动 | ✅ |
| T-002-TC-06 | 同上 | curl -i -X POST http://localhost:3000/run（不带 header） | 401 Unauthorized，证明写接口鉴权未被放宽 | 手动 | ✅ |
| T-002-TC-07 | 同上 | curl -i http://localhost:3000/history 与带 x-api-key 的同一请求 | 前者 401，后者 200 且结构与改动前一致 | 手动 | ✅ |
| T-002-TC-08 | 临时把 MONGODB_URI 改为不可达地址 | curl -i '.../api/public/history' | 500 且响应体为固定文案，不透传 error.message | 手动 | ✅ |

## 验收

| 验收项 | 验收方式或证据 | 状态 |
| --- | --- | --- |
| 新增免鉴权只读路由 GET /api/public/history，支持 source 过滤、limit 与 before 游标，按字段白名单输出并计算 groupDate，同时保证既有三条路由与鉴权代码零改动。 | 执行本 task 测试用例并记录证据 | ✅ 已通过 |

## 实际结果

- 

## 发现的问题

- 

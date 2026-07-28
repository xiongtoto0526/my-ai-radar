# task-03 静态浏览页面与本地静态服务

> ID：T-003　阶段：P1　依赖：T-002　状态：completed
>
> 基于 plan SHA256：`1babbea94adeff8aae702c04bbe94dc4917f946512cbfd5d822cfe5eea8a928c`　追踪：R-006, R-007, R-008, R-009
>
> Started At：2026-07-28T03:38:19.703Z　Completed At：2026-07-28T03:42:06.208Z

## 目标

新增零构建原生 HTML/CSS/JS 页面，按天分组渲染历史条目、支持来源筛选与加载更多、对无摘要与缺字段条目降级展示，并让本地服务能直接打开页面。

## 影响范围

- `public/index.html`
- `public/styles.css`
- `public/app.js`
- `src/server.js`

## 非目标

- 不引入前端框架、打包器或任何构建步骤
- 不实现搜索、收藏、订阅、RSS
- 不做 SEO 优化
- 不修改公开接口契约（属 T-002）

## 实现方案概览

1. 新增 public/index.html 页面骨架（标题、来源筛选器容器、列表容器、加载更多按钮、空态与错误态容器）
2. 新增 public/styles.css，响应式单列布局，375px 视口无横向滚动，长 URL 强制换行
3. 新增 public/app.js：匿名 fetch /api/public/history，按 groupDate 分组渲染，组间组内按 createdAt 倒序
4. public/app.js 降级处理：summary 为空渲染「无摘要（旧数据）」标注；sourceName 为空归入「未知来源」且可被选中；publishedAt 为空或不可解析显示「发布时间未知」，不得出现 Invalid Date
5. public/app.js 实现来源筛选与基于 nextBefore 的加载更多，nextBefore 为 null 时隐藏按钮
6. 在 src/server.js 增加 public/ 静态文件服务：扩展名白名单 .html/.css/.js/.svg/.ico，path.normalize 后校验解析路径必须位于 public/ 内以拒绝 .. 穿越，根路径回退 index.html，未命中返回 404 而非目录列表
7. 执行 npm run check 与页面人工验收

## To Be Confirm

| 问题 | 推荐 | 类型 | 用户确认 |
| --- | --- | --- | --- |
| 无 | — | resolved | 已确认无待确认项 |

## 测试用例

| 用例 | 前置/数据 | 步骤/命令 | 预期 | 方式 | 结果 |
| --- | --- | --- | --- | --- | --- |
| T-003-TC-01 | 新增 js 文件纳入语法检查 | npm run check | 退出码 0 | 自动 | ✅ |
| T-003-TC-02 | npm start 已启动，库中有数据 | 浏览器访问 http://localhost:3000/ | 页面渲染出按天分组的列表，最新分组在首屏 | 手动 | ✅ |
| T-003-TC-03 | 库中同时存在有摘要的新条目与无摘要的存量条目 | 页面查看两类条目 | 新条目显示摘要与亮点；存量条目带「无摘要（旧数据）」标注，只显示名称/时间/链接 | 手动 | ✅ |
| T-003-TC-04 | 构造 publishedAt 为空、非法、合法三类数据 | 页面查看三类条目的时间显示与分组归属 | 三类均归入正确分组；缺失时显示「发布时间未知」；任何位置都不出现 Invalid Date | 手动 | ✅ |
| T-003-TC-05 | 库中存在多个来源 | 点击某一来源筛选，再清除筛选 | 筛选后列表来源一致；清除后恢复全量；无 sourceName 的条目可通过「未知来源」访问 | 手动 | ✅ |
| T-003-TC-06 | 条目数超过单页 limit | 反复点击「加载更多」直到按钮消失 | 无重复条目、无跳条，nextBefore 为 null 时按钮隐藏 | 手动 | ✅ |
| T-003-TC-07 | 临时指向空集合；再临时用错误 MONGODB_URI | 分别刷新页面 | 空态显示提示不白屏；故障态显示可读失败提示与重试入口 | 手动 | ✅ |
| T-003-TC-08 | 浏览器开发者工具切到 375px 视口 | 浏览完整页面并尝试横向拖动 | 单列布局，无横向滚动，正文可读 | 手动 | ✅ |
| T-003-TC-09 | 本地服务运行中 | curl -i 'http://localhost:3000/../package.json' 与 curl -i 'http://localhost:3000/nonexistent.css' | 路径穿越被拒绝；未命中返回 404 且无目录列表 | 手动 | ✅ |

## 验收

| 验收项 | 验收方式或证据 | 状态 |
| --- | --- | --- |
| 新增零构建原生 HTML/CSS/JS 页面，按天分组渲染历史条目、支持来源筛选与加载更多、对无摘要与缺字段条目降级展示，并让本地服务能直接打开页面。 | 执行本 task 测试用例并记录证据 | ✅ 已通过 |

## 实际结果

- 

## 发现的问题

- 

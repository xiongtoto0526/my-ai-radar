# task-04 检查脚本与部署收尾及线上验证

> ID：T-004　阶段：P1　依赖：T-003　状态：completed
>
> 基于 plan SHA256：`1babbea94adeff8aae702c04bbe94dc4917f946512cbfd5d822cfe5eea8a928c`　追踪：R-003, R-010
>
> Started At：2026-07-28T03:43:25.243Z　Completed At：2026-07-28T03:51:06.023Z

## 目标

把新增 JS 文件纳入 npm run check，确认无新增运行时依赖，并在部署后实测线上根路径与公开接口，必要时启用 C-005 的 B 方案退路。

## 影响范围

- `package.json`
- `vercel.json`

## 非目标

- 不新增运行时依赖
- 不改变部署平台
- 不修改既有三条 rewrite 规则（除非根路径验证失败需启用退路）
- 不执行 commit / push / deploy（需用户批准）

## 实现方案概览

1. 在 package.json 的 check 脚本追加 api/public/history.js 与 public/app.js
2. 确认 package.json 的 dependencies 无新增项
3. 部署预览后实测线上根路径是否返回页面
4. 若根路径 404，则按 C-005 的 B 方案新增 api/index.js 返回 HTML 并在 vercel.json 增加 / 到 /api/index 的 rewrite；若正常则 vercel.json 不改
5. 实测线上公开接口免密可读，以及 POST /run 不带密钥仍返回 401
6. 把线上验证结论回写 test-plan.md

## To Be Confirm

| 问题 | 推荐 | 类型 | 用户确认 |
| --- | --- | --- | --- |
| 无 | — | resolved | 已确认无待确认项 |

## 测试用例

| 用例 | 前置/数据 | 步骤/命令 | 预期 | 方式 | 结果 |
| --- | --- | --- | --- | --- | --- |
| T-004-TC-01 | 新增文件已就位 | npm run check | 退出码 0，且输出覆盖新增文件 | 自动 | ✅ |
| T-004-TC-02 | 本 task 改动完成 | git diff package.json | dependencies 无新增项，仅 scripts.check 变化 | 自动 | ✅ |
| T-004-TC-03 | 已部署预览环境（部署需用户批准） | 浏览器无痕访问站点根路径 | 200 且渲染出列表；若 404 则启用 C-005 的 B 方案后重测通过 | 手动 | ✅ |
| T-004-TC-04 | 同上 | curl -i '<线上域名>/api/public/history' | 200，免密可读，响应头含 Cache-Control | 手动 | ✅ |
| T-004-TC-05 | 同上 | curl -i -X POST '<线上域名>/run'（不带 header） | 401 Unauthorized | 手动 | ✅ |
| T-004-TC-06 | 同上 | curl -i '<线上域名>/history'（不带 header） | 401，带密钥调用仍 200，语义未变 | 手动 | ✅ |

## 验收

| 验收项 | 验收方式或证据 | 状态 |
| --- | --- | --- |
| 把新增 JS 文件纳入 npm run check，确认无新增运行时依赖，并在部署后实测线上根路径与公开接口，必要时启用 C-005 的 B 方案退路。 | 执行本 task 测试用例并记录证据 | ✅ 已通过 |

## 实际结果

- 

## 发现的问题

- 

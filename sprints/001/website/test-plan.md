# website Test Plan

> 仅 full / plan 模式生成。
>
> 只记录跨 task 的特性级场景，不复制 task 内的原子测试用例。

## 环境与数据构造

- 环境：本地 Node 服务；Vercel Preview `dpl_7R6B9sgmdfX1uRkSxzoCmRuGt5Zo`
- 账号/权限：公开页面与公开历史接口免业务鉴权；Vercel Preview 本身启用 Deployment Protection，由 Vercel CLI bypass 或已登录浏览器访问
- 数据准备：既有 MongoDB 历史数据 80 条；公开接口首屏 50 条；存量数据无新增可选字段
- 固定执行顺序：本地 check → 本地接口与页面 → Vercel Preview 构建 → 线上根页面 → 公开接口 → 鉴权回归

## 端到端场景

| 场景 | 前置数据 | 步骤序列 | 预期 | 方式 | 结果 |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | Vercel Preview 已 READY，MongoDB 有存量历史 | 登录浏览器打开预览根路径；页面匿名请求 `/api/public/history` | 页面渲染按日分组列表，旧数据有降级提示，公开接口无需业务密钥 | 半自动/手动 | ✅ 已通过 |
| E2E-02 | 历史条目超过单页上限 | 本地页面点击加载更多并检查前后条目 | 20 → 40 条，无横向溢出、无 `Invalid Date` | 半自动 | ✅ 已通过 |

## 回归场景

| 场景 | 受影响既有行为 | 步骤 | 预期 | 方式 | 结果 |
| --- | --- | --- | --- | --- | --- |
| REG-01 | `POST /run` 鉴权 | 对 Vercel Preview 不带密钥发送 POST `/run` | 401 Unauthorized | 自动 | ✅ 已通过 |
| REG-02 | `GET /history` 鉴权与响应 | 分别匿名和携带既有密钥请求 Vercel Preview `/history` | 匿名 401；携带密钥 200 且返回既有 items 结构 | 自动 | ✅ 已通过 |

## 覆盖矩阵

| Spec 需求 ID | Task 用例引用 | Feature 场景 | 覆盖状态 |
| --- | --- | --- | --- |
| R-001, R-002 | T-001-TC-01 ~ 04 | E2E-01 | ✅ 已覆盖 |
| R-003 ~ R-007 | T-002-TC-01 ~ 08 | E2E-01, REG-01, REG-02 | ✅ 已覆盖 |
| R-008, R-009 | T-003-TC-01 ~ 09 | E2E-01, E2E-02 | ✅ 已覆盖 |
| R-010 | T-004-TC-01 ~ 02 | E2E-01 | ✅ 已覆盖 |

## 验证证据

| 类型 | 命令/方式 | 证据路径 | 结果 |
| --- | --- | --- | --- |
| build/typecheck | `npm run check`；Vercel Preview build | `validation/T-004-validation.json` | ✅ 已通过 |
| 接口与鉴权 | `vercel curl` + Deployment Protection bypass | `validation/T-004-validation.json` | ✅ 已通过 |
| 页面 | 本地 375px 浏览器验收；已登录浏览器打开 Vercel Preview | `validation/T-003-validation.json`、`validation/T-004-validation.json` | ✅ 已通过 |

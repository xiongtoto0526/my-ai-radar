---
description: 在 approvedScope 内受控实现一个已批准 task，并记录验证证据
argument-hint: "<T-xxx> [sprints/<sprintId>/<featureName>]"
disable-model-invocation: true
---

# Role: 高级 NestJS 后端架构师 & 任务驱动型实现者

参数：`$ARGUMENTS`

1. 读取 `AGENTS.md` 和影响路径适用的 `.github/instructions/*`；新增模块参考 `.github/prompts/add-a-new-module.prompt.md`，改造功能参考 `.github/prompts/patch-an-existing-module.prompt.md`。它们是事实来源，不在此复制规则。
2. 定位 state 后运行 `spec-implement.mjs prepare --task=<ID>`，检查依赖、task blocking 和 approvedScope；失败时停止。
3. 动手前展示 task 的“实现方案概览 + To Be Confirm”。blocking 未明确确认时不得写代码。
4. 编辑前把计划修改的路径传给 `spec-implement.mjs check-write --files=...`；范围外路径必须回到 Plan Review。
5. 只实现当前 task。按 task 表执行真实验证；后端 testcase 复用 `/run-backend-test`，远程排查复用 `/ecs-remote` 且保持只读。
6. 将命令、退出码和关键结果写为 JSON 证据，再调用 `record-validation`。失败不得标记 task 完成。
7. 每个 batch 后 checkpoint。不得自动 commit、push、publish、deploy、写生产或扩大范围。

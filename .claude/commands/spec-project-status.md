---
description: 只读聚合全部 Sprint Feature 的进度、阻塞、漂移和验证状态
argument-hint: "[sprints子目录] [stale-days]"
disable-model-invocation: true
---

运行 `.ai/spec-workflow/scripts/spec-project-status.mjs`，以表格展示 feature、phase/status、task 完成度、blocked、waiting_for_human、长期未关闭、漂移和验证缺失。每项保留 state/task/evidence 来源路径。损坏 feature 单列报告，不影响其余结果。严格只读，不反向修改任何 feature。

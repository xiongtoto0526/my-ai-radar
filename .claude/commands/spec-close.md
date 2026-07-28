---
description: 编排归档提案、确认、应用、审计并关闭 feature
argument-hint: "[sprints/<sprintId>/<featureName>]"
disable-model-invocation: true
---

定位 state 后运行 `spec-close.mjs close --state=<state.json>`：

1. 最近统一 `/spec-verify` 未通过或仍有人工验收待办时，原样报告阻塞。
2. 无能力变化时，命令自动写 skip record、执行 audit 并关闭 Feature。
3. 有能力 Delta 时，首次运行只生成并展示归档目标、proposal hash 和完整 diff，随后停在 `waiting_for_human`。
4. 只有用户在当前对话中明确批准所展示的未变化提案后，才可再次运行并附加 `--user-confirmed`。
5. 第二次运行自动执行 archive apply、audit 和 close；proposal hash 已变化、apply 或 audit 失败时禁止关闭。

不得仅根据历史批准或“继续”等模糊表达传入 `--user-confirmed`。正常用户无需单独调用 archive 或 audit；它们只用于高级诊断。

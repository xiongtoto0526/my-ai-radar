# {{featureName}} To Be Confirm

> 状态：waiting_for_human
>
> “用户确认”必须由用户明确填写或通过批准命令记录，Agent 不得预填。

| ID | 问题 | 推荐 | 类型 | 用户确认 |
| --- | --- | --- | --- | --- |
| C-001 |  |  | blocking/non_blocking/deferred | 【待填写】 |

## 分类规则

- `blocking`：未确认不得进入 plan。
- `non_blocking`：按推荐动作推进，除非用户否决。
- `deferred`：明确延期，并同步到 `to-do.md` 或 spec 延期范围。
- `resolved`：已获得用户确认并记录。


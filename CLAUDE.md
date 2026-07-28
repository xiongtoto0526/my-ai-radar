# my-ai-radar

Daily AI radar：抓取（Jina Reader）→ LLM 处理 → 企业微信 webhook 推送。入口 `src/index.js`（任务）和 `src/server.js`（HTTP）。

## 开发流程：Spec Workflow

本项目已安装 spec-workflow v0.2.0（`.ai/spec-workflow`）。**所有功能开发走 spec 流程，不要直接改业务代码。**

- 规格产物位于 `sprints/{sprintId}/{featureName}/`
- 命令定义在 `.claude/commands/spec-*.md`，底层脚本在 `.ai/spec-workflow/scripts/`
- 适配配置：`.ai/spec-workflow/project-adapter.json` → `adapters/default.json`（不受 upgrade 覆盖）

标准闭环：

```text
用户手写 sprints/<sprint>/<feature>/requirement.md
→ /spec-new <sprintId> <featureName> <full|tweak|hotfix> [摘要]
→ /spec-next                  → Clarify Gate
→ /spec-approve clarify
→ /spec-next                  → Plan Review Gate
→ /spec-approve plan-review
→ /spec-next                  → Implement Gate（拆 Task）
→ /spec-implement T-001 ...
→ 按 test-plan.md 完成人工验收
→ /spec-verify → /spec-close
```

人工 Gate（clarify / plan-review / implement / 归档 apply）必须等用户明确确认，不得自行越过。`requirement.md` 由用户编写，工作流只读。

## 验证

- 语法检查：`npm run check`
- 本地运行：`npm run radar`（跑一次任务）、`npm start`（起服务）
- 项目无自动化测试套件；Task 级验证以 `npm run check` + 明确的人工验收步骤为准。

## 约定

- Node >= 20.19，CommonJS，无构建步骤
- 密钥只从 `.env` 读取，不写入仓库；`.env` 已被 gitignore
- 能力文档根目录：`docs/`
- Do not ask for confirmation for non-destructive commands.

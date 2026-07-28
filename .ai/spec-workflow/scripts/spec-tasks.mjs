#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Ajv = require('ajv');
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workflowRoot = path.resolve(scriptDir, '..');
const schema = JSON.parse(fs.readFileSync(path.join(workflowRoot, 'state.schema.json'), 'utf8'));
const validate = new Ajv({ allErrors: true, jsonPointers: true, format: 'full' }).compile(schema);
const adapterPointer = path.join(workflowRoot, 'project-adapter.json');
const adapterConfig = fs.existsSync(adapterPointer)
  ? JSON.parse(fs.readFileSync(adapterPointer, 'utf8')).adapterPath
  : 'adapters/default.json';
const adapter = JSON.parse(fs.readFileSync(path.resolve(workflowRoot, adapterConfig), 'utf8'));
const args = process.argv.slice(2);
const command = args[0] ?? 'create';
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const stateInput = option('state');
const definitionsInput = option('definitions');
const output = (value, code = 0) => {
  console.log(JSON.stringify(value, null, 2));
  process.exit(code);
};
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const hashText = (text) => crypto.createHash('sha256').update(text).digest('hex');
const atomicWrite = (file, content) => {
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(temporary, content, { flag: 'wx' });
    fs.renameSync(temporary, file);
  } catch (error) {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    throw error;
  }
};

if (!stateInput) output({ ok: false, reason: 'state_required' }, 2);
const statePath = path.resolve(projectRoot, stateInput);
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
if (!validate(state)) output({ ok: false, reason: 'state_invalid', errors: validate.errors }, 1);
const planPath = path.resolve(projectRoot, state.artifacts.plan?.path ?? '');
if (!state.artifacts.plan || !fs.existsSync(planPath)) output({ ok: false, reason: 'plan_missing' }, 1);
const planHash = hash(planPath);
const planTraceIds = new Set(
  [...fs.readFileSync(planPath, 'utf8').matchAll(/^\|\s*(R-\d+)\s*\|/gmu)].map(
    (match) => match[1]
  )
);
const stripInlineTasks = (content) =>
  content
    .replace(/\n<!-- SPEC-TASKS:START [\s\S]*?<!-- SPEC-TASKS:END -->\n?/gu, '\n')
    .trimEnd();
const sourcePlanHash =
  state.planMode === 'simple-plan'
    ? hashText(stripInlineTasks(fs.readFileSync(planPath, 'utf8')))
    : planHash;

function checkFreshness() {
  const sources =
    state.planMode === 'simple-plan'
      ? [fs.readFileSync(planPath, 'utf8')]
      : state.artifacts.tasks.files
          .map((item) => path.resolve(projectRoot, item.path))
          .filter(fs.existsSync)
          .map((file) => fs.readFileSync(file, 'utf8'));
  if (sources.length === 0) output({ fresh: false, reason: 'tasks_missing' }, 1);
  const recorded = sources[0].match(/(?:基于 plan SHA256：`|SPEC-TASKS:START )([a-f0-9]{64})/u)?.[1] ?? null;
  output(
    {
      fresh: recorded === sourcePlanHash,
      recordedPlanSha256: recorded,
      actualPlanSha256: sourcePlanHash,
      reason: recorded === sourcePlanHash ? 'current' : 'plan_changed'
    },
    recorded === sourcePlanHash ? 0 : 1
  );
}
if (command === 'check') checkFreshness();
if (command !== 'create' || !definitionsInput) {
  output({ ok: false, reason: 'create_requires_definitions' }, 2);
}

const definitions = JSON.parse(fs.readFileSync(path.resolve(definitionsInput), 'utf8'));
if (!Array.isArray(definitions) || definitions.length === 0) {
  output({ ok: false, reason: 'task_definitions_empty' }, 2);
}
const ids = new Set();
for (const task of definitions) {
  if (!/^T-\d{3}$/u.test(task.id ?? '')) output({ ok: false, reason: 'invalid_task_id', task: task.id }, 2);
  if (ids.has(task.id)) output({ ok: false, reason: 'duplicate_task_id', task: task.id }, 2);
  ids.add(task.id);
  for (const field of ['title', 'goal']) {
    if (!task[field]) output({ ok: false, reason: 'task_field_missing', task: task.id, field }, 2);
  }
  if (!Array.isArray(task.traceIds) || task.traceIds.length === 0) {
    output({ ok: false, reason: 'task_trace_missing', task: task.id }, 2);
  }
  const unknownTraceIds = task.traceIds.filter((id) => !planTraceIds.has(id));
  if (unknownTraceIds.length > 0) {
    output(
      { ok: false, reason: 'task_trace_not_in_plan', task: task.id, traceIds: unknownTraceIds },
      2
    );
  }
}
for (const task of definitions) {
  for (const dependency of task.dependencies ?? []) {
    if (!ids.has(dependency)) output({ ok: false, reason: 'unknown_dependency', task: task.id, dependency }, 2);
  }
}
const visiting = new Set();
const visited = new Set();
const byId = new Map(definitions.map((task) => [task.id, task]));
function visit(id) {
  if (visiting.has(id)) output({ ok: false, reason: 'dependency_cycle', task: id }, 1);
  if (visited.has(id)) return;
  visiting.add(id);
  for (const dependency of byId.get(id).dependencies ?? []) visit(dependency);
  visiting.delete(id);
  visited.add(id);
}
for (const id of ids) visit(id);

const slug = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '') || 'task';
const renderTask = (task, index) => {
  const confirms = (task.confirms ?? [])
    .map(
      (item) =>
        `| ${item.question} | ${item.recommendation} | ${item.type ?? 'non_blocking'} | 【待填写】 |`
    )
    .join('\n') || '| 无 | — | resolved | 已确认无待确认项 |';
  const tests = (task.tests ?? [])
    .map(
      (item, testIndex) =>
        `| ${task.id}-TC-${String(testIndex + 1).padStart(2, '0')} | ${item.precondition ?? '—'} | ${item.method} | ${item.expected} | ${item.kind ?? '自动'} | ⬜ |`
    )
    .join('\n') || `| ${task.id}-TC-01 | — | 【待补充】 | 【待补充】 | 自动/手动 | ⬜ |`;
  return `# task-${String(index + 1).padStart(2, '0')} ${task.title}

> ID：${task.id}　阶段：${task.stage ?? 'P0'}　依赖：${(task.dependencies ?? []).join(', ') || '无'}　状态：not_started
>
> 基于 plan SHA256：\`${sourcePlanHash}\`　追踪：${task.traceIds.join(', ')}
>
> Started At：—　Completed At：—

## 目标

${task.goal}

## 影响范围

${(task.impactFiles ?? []).map((item) => `- \`${item}\``).join('\n') || '- 【待补充】'}

## 非目标

${(task.nonGoals ?? ['不扩大已批准范围']).map((item) => `- ${item}`).join('\n')}

## 实现方案概览

${(task.steps ?? ['【进入实现前补充】']).map((item, step) => `${step + 1}. ${item}`).join('\n')}

## To Be Confirm

| 问题 | 推荐 | 类型 | 用户确认 |
| --- | --- | --- | --- |
${confirms}

## 测试用例

| 用例 | 前置/数据 | 步骤/命令 | 预期 | 方式 | 结果 |
| --- | --- | --- | --- | --- | --- |
${tests}

## 验收

| 验收项 | 验收方式或证据 | 状态 |
| --- | --- | --- |
| ${task.goal} | 执行本 task 测试用例并记录证据 | ⬜ 待验收 |

## 实际结果

- 

## 发现的问题

- 
`;
};

if (state.planMode === 'plan') {
  const approval = state.approvals.planReview;
  if (
    !approval?.approved ||
    !approval.artifacts.some(
      (item) => item.path === state.artifacts.plan.path && item.sha256 === planHash
    )
  ) {
    output({ ok: false, reason: 'plan_review_approval_missing_or_stale' }, 1);
  }
  if (state.artifacts.tasks.files.length > 0 && !args.includes('--refresh')) {
    output({ ok: false, reason: 'tasks_exist_use_refresh' }, 1);
  }
  const files = definitions.map((task, index) => {
    const filename = `task-${String(index + 1).padStart(2, '0')}-${slug(task.title)}.md`;
    const file = path.join(path.dirname(statePath), filename);
    atomicWrite(file, renderTask(task, index));
    return { path: path.relative(projectRoot, file), sha256: hash(file) };
  });
  state.artifacts.tasks.files = files;
  state.artifacts.tasks.sha256 = hashText(
    files.map((item) => `${item.path}:${item.sha256}`).sort().join('\n')
  );
} else {
  const originalPlan = stripInlineTasks(fs.readFileSync(planPath, 'utf8'));
  const block = `\n<!-- SPEC-TASKS:START ${sourcePlanHash} -->\n${definitions
    .map(
      (task) =>
        `- [ ] ${task.id} ${task.title}；依赖：${(task.dependencies ?? []).join(', ') || '无'}；追踪：${task.traceIds.join(', ')}；验收：${task.goal}；用例：${(task.tests ?? []).map((item) => `${item.method}→${item.expected}`).join('、') || '【待补充】'}`
    )
    .join('\n')}\n<!-- SPEC-TASKS:END -->\n`;
  atomicWrite(planPath, `${originalPlan.trimEnd()}${block}`);
  state.artifacts.plan.sha256 = hash(planPath);
  state.artifacts.tasks.files = [{ path: state.artifacts.plan.path, sha256: state.artifacts.plan.sha256 }];
  state.artifacts.tasks.sha256 = state.artifacts.plan.sha256;
  state.approvals.planReview = null;
  state.status = 'waiting_for_human';
  state.nextAction = 'request_plan_review_approval';
}
state.currentTask = null;
state.updatedAt = new Date().toISOString();
if (!validate(state)) output({ ok: false, reason: 'updated_state_invalid', errors: validate.errors }, 1);
atomicWrite(statePath, `${JSON.stringify(state, null, 2)}\n`);
output({
  ok: true,
  mode: state.planMode,
  tasks: definitions.map((task) => task.id),
  nextExecutable: definitions.filter((task) => (task.dependencies ?? []).length === 0).map((task) => task.id),
  nextAction: state.nextAction
});

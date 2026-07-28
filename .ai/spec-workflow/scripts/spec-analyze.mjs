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
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const stateInput = option('state');
const output = (value, code = 0) => {
  console.log(JSON.stringify(value, null, 2));
  process.exit(code);
};
if (!stateInput) output({ passed: false, reason: 'state_required' }, 2);

const statePath = path.resolve(projectRoot, stateInput);
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
if (!validate(state)) output({ passed: false, reason: 'state_invalid', errors: validate.errors }, 2);
const readArtifact = (artifact) => fs.readFileSync(path.resolve(projectRoot, artifact.path), 'utf8');
const spec = readArtifact(state.artifacts.spec);
const plan = readArtifact(state.artifacts.plan);
const ids = (markdown) =>
  new Set([...markdown.matchAll(/^\|\s*(R-\d+)\s*\|/gmu)].map((match) => match[1]));
const specIds = ids(spec);
const planIds = ids(plan);
const findings = [];
const add = (level, code, message, location, details = {}) =>
  findings.push({ level, code, message, location, ...details });
const section = (markdown, title) => {
  const match = new RegExp(`^## ${title}\\s*$`, 'mu').exec(markdown);
  if (!match) return '';
  const remainder = markdown.slice(match.index + match[0].length);
  const next = remainder.search(/^##\s+/mu);
  return next >= 0 ? remainder.slice(0, next) : remainder;
};

for (const id of specIds) {
  if (!planIds.has(id)) add('error', 'requirement_without_plan', `${id} 没有对应 plan`, state.artifacts.plan.path, { requirementId: id });
}
for (const id of planIds) {
  if (!specIds.has(id)) add('error', 'plan_outside_spec', `${id} 不存在于 spec`, state.artifacts.plan.path, { requirementId: id });
}

const tasks = [];
if (state.planMode === 'plan') {
  for (const artifact of state.artifacts.tasks.files) {
    const markdown = readArtifact(artifact);
    const taskId = markdown.match(/^>\s*ID：(\S+)/mu)?.[1] ?? path.basename(artifact.path);
    const trace = (
      markdown.match(/追踪：([^\n]+)/u)?.[1] ?? ''
    ).split(',').map((item) => item.trim()).filter(Boolean);
    const impactSection = section(markdown, '影响范围');
    const impactFiles = [...impactSection.matchAll(/`([^`]+)`/gu)].map((match) => match[1]);
    const hasTests = new RegExp(`\\|\\s*${taskId}-TC-\\d+\\s*\\|`, 'u').test(markdown);
    const hasAcceptanceTable = markdown.includes('| 验收项 | 验收方式或证据 | 状态 |');
    tasks.push({ id: taskId, path: artifact.path, trace, impactFiles, hasTests, hasAcceptanceTable });
  }
} else {
  for (const match of plan.matchAll(
    /^- \[[ x]\] (T-\d{3}) ([^；]+)；依赖：([^；]+)；追踪：([^；]+)；验收：([^；]+)；用例：(.+)$/gmu
  )) {
    tasks.push({
      id: match[1],
      path: state.artifacts.plan.path,
      trace: match[4].split(',').map((item) => item.trim()),
      impactFiles: [],
      hasTests: match[6] !== '【待补充】',
      hasAcceptanceTable: Boolean(match[5].trim())
    });
  }
}

const covered = new Set(tasks.flatMap((task) => task.trace));
for (const id of planIds) {
  if (!covered.has(id)) add('error', 'plan_without_task', `${id} 没有对应 task`, state.artifacts.plan.path, { requirementId: id });
}
for (const task of tasks) {
  for (const traceId of task.trace) {
    if (!planIds.has(traceId)) add('error', 'task_outside_plan', `${task.id} 追踪不存在的 ${traceId}`, task.path, { taskId: task.id, traceId });
  }
  if (!task.hasTests) add('error', 'task_without_test', `${task.id} 没有有效测试用例`, task.path, { taskId: task.id });
  if (!task.hasAcceptanceTable) add('error', 'task_without_acceptance', `${task.id} 没有验收状态`, task.path, { taskId: task.id });
  if (state.approvedScope.length > 0) {
    for (const file of task.impactFiles) {
      if (!state.approvedScope.some((scope) => file === scope || file.startsWith(`${scope}/`))) {
        add('error', 'scope_violation', `${task.id} 影响文件超出 approvedScope`, task.path, { taskId: task.id, file });
      }
    }
  }
}
if (state.approvedScope.length === 0) {
  add('warning', 'approved_scope_empty', 'approvedScope 为空，无法执行文件范围检查', stateInput);
}
if (tasks.length === 0) add('error', 'tasks_missing', '没有可分析的 task', stateInput);

const errors = findings.filter((item) => item.level === 'error');
const warnings = findings.filter((item) => item.level === 'warning');
const reportCore = {
  feature: state.feature,
  specRequirements: [...specIds],
  planRequirements: [...planIds],
  tasks: tasks.map(({ id, path: taskPath, trace }) => ({ id, path: taskPath, trace })),
  findings
};
const digest = crypto
  .createHash('sha256')
  .update(JSON.stringify(reportCore))
  .digest('hex');
output(
  {
    passed: errors.length === 0,
    summary: { errors: errors.length, warnings: warnings.length, tasks: tasks.length },
    digest,
    ...reportCore,
    nextAction: errors.length === 0 ? 'request_analyze_gate' : 'fix_source_artifacts'
  },
  errors.length === 0 ? 0 : 1
);

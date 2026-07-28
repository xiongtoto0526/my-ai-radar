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
const result = (value, code = 0) => {
  console.log(JSON.stringify(value, null, 2));
  process.exit(code);
};
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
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

if (!stateInput) result({ ok: false, reason: 'state_required' }, 2);
const statePath = path.resolve(projectRoot, stateInput);
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
if (!validate(state)) result({ ok: false, reason: 'state_invalid', errors: validate.errors }, 1);
const specPath = path.resolve(projectRoot, state.artifacts.spec.path);
const actualSpecHash = hash(specPath);
const featureRoot = path.dirname(statePath);
const planPath = path.join(featureRoot, adapter.artifacts.plan.path);
if (command === 'check') {
  if (!fs.existsSync(planPath)) result({ fresh: false, reason: 'plan_missing' }, 1);
  const plan = fs.readFileSync(planPath, 'utf8');
  const recorded = plan.match(/基于 spec SHA256：`([a-f0-9]{64})`/u)?.[1] ?? null;
  result({
    fresh: recorded === actualSpecHash,
    recordedSpecSha256: recorded,
    actualSpecSha256: actualSpecHash,
    reason: recorded === actualSpecHash ? 'current' : 'spec_changed'
  }, recorded === actualSpecHash ? 0 : 1);
}
if (command !== 'create') result({ ok: false, reason: 'unknown_command' }, 2);
const clarifyApproval = state.approvals.clarify;
if (
  !clarifyApproval?.approved ||
  !clarifyApproval.artifacts.some(
    (item) => item.path === state.artifacts.spec.path && item.sha256 === actualSpecHash
  )
) {
  result({ ok: false, reason: 'clarify_approval_missing_or_stale' }, 1);
}
if (!['spec_ready', 'plan'].includes(state.phase)) {
  result({ ok: false, reason: 'invalid_phase', phase: state.phase }, 1);
}
if (fs.existsSync(planPath) && !args.includes('--refresh')) {
  result({ ok: false, reason: 'plan_exists_use_refresh' }, 1);
}

const requirementIds = (option('requirement-ids') ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);
if (requirementIds.length === 0) result({ ok: false, reason: 'requirement_ids_required' }, 2);
const designMap = Object.fromEntries(
  (option('design-map') ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const separator = item.indexOf('=');
      return separator > 0
        ? [item.slice(0, separator).trim(), item.slice(separator + 1).trim()]
        : [item, ''];
    })
);
const unmapped = requirementIds.filter((id) => !designMap[id]);
if (unmapped.length > 0) {
  result({ ok: false, reason: 'requirement_design_mapping_missing', requirementIds: unmapped }, 2);
}
const summary = option('summary') ?? '【待补充最小改动方案摘要】';
const risks = (option('risks') ?? '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);
const mandatoryRisks = new Set(adapter.policies.planReviewHumanRequiredFor);
const highRisks = risks.filter((risk) => mandatoryRisks.has(risk));

let plan = fs
  .readFileSync(path.join(workflowRoot, 'templates/plan.md'), 'utf8')
  .replaceAll('{{featureName}}', state.feature)
  .replaceAll('{{featureId}}', state.feature)
  .replaceAll('{{specSha256}}', actualSpecHash);
plan = plan.replace('## 方案摘要\n', `## 方案摘要\n\n${summary}\n`);
const traceRows = requirementIds
  .map((id) => `| ${id} | ${designMap[id]} | 【待补充影响范围】 |`)
  .join('\n');
plan = plan.replace('| R-001 |  |  |', traceRows);
if (risks.length > 0) {
  const rows = risks
    .map(
      (risk) =>
        `| ${risk} | ${mandatoryRisks.has(risk) ? 'high' : 'normal'} | 进入 Plan Review | ${mandatoryRisks.has(risk) ? '是' : '否'} |`
    )
    .join('\n');
  plan = plan.replace('|  |  |  |  |', rows);
}
atomicWrite(planPath, plan);

const next = structuredClone(state);
next.artifacts.plan = { path: path.relative(projectRoot, planPath), sha256: hash(planPath) };
next.approvals.planReview = null;
next.status = highRisks.length > 0 ? 'waiting_for_human' : 'in_progress';
next.nextAction = highRisks.length > 0 ? 'request_plan_review_approval' : 'run_plan_review';
next.updatedAt = new Date().toISOString();
if (!validate(next)) result({ ok: false, reason: 'updated_state_invalid', errors: validate.errors }, 1);
atomicWrite(statePath, `${JSON.stringify(next, null, 2)}\n`);
result({
  ok: true,
  plan: path.relative(projectRoot, planPath),
  specSha256: actualSpecHash,
  requirementIds,
  risks,
  highRisks,
  status: next.status,
  nextAction: next.nextAction
});

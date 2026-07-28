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
const [command, ...args] = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const stateInput = option('state');
const taskInput = option('task');
const output = (value, code = 0) => { console.log(JSON.stringify(value, null, 2)); process.exit(code); };
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const hashText = (text) => crypto.createHash('sha256').update(text).digest('hex');
const atomicWrite = (file, content) => {
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temporary, content, { flag: 'wx' });
  fs.renameSync(temporary, file);
};
if (!stateInput) output({ ok: false, reason: 'state_required' }, 2);
const statePath = path.resolve(projectRoot, stateInput);
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
if (!validate(state)) output({ ok: false, reason: 'state_invalid', errors: validate.errors }, 1);
if (state.phase !== 'implement') output({ ok: false, reason: 'invalid_phase', phase: state.phase }, 1);

const taskRecords = state.artifacts.tasks.files.map((artifact) => {
  const file = path.resolve(projectRoot, artifact.path);
  const body = fs.readFileSync(file, 'utf8');
  return {
    artifact, file, body,
    id: body.match(/^>\s*ID：(\S+)/mu)?.[1],
    status: body.match(/状态：([^\s]+)/u)?.[1],
    dependencies: (body.match(/依赖：([^\s　]+)/u)?.[1] ?? '无').split(',').filter((id) => id !== '无')
  };
});
const selected = taskRecords.find((task) => task.id === taskInput || task.artifact.path === taskInput);
const scopeAllows = (file) => state.approvedScope.some((scope) => file === scope || file.startsWith(`${scope}/`));
const impacts = (body) => {
  const start = body.search(/^## 影响范围\s*$/mu);
  if (start < 0) return [];
  const remainder = body.slice(start).replace(/^## 影响范围\s*$/mu, '');
  const next = remainder.search(/^##\s/mu);
  const section = next >= 0 ? remainder.slice(0, next) : remainder;
  return [...section.matchAll(/`([^`]+)`/gu)].map((match) => match[1]);
};
const blocking = (body) => body
  .split(/\r?\n/u)
  .filter((line) => /^\|.+\|$/u.test(line))
  .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
  .filter((cells) => cells.length >= 4 && cells[2] === 'blocking' && /待填写|未确认|⬜/u.test(cells[3]))
  .map((cells) => cells[0]);

if (command === 'check-write') {
  const files = (option('files') ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  if (files.length === 0) output({ allowed: false, reason: 'files_required' }, 2);
  const outside = files.filter((file) => !scopeAllows(file));
  output({ allowed: outside.length === 0, files, outsideScope: outside }, outside.length ? 1 : 0);
}
if (!selected) output({ ok: false, reason: 'task_not_found', task: taskInput }, 1);
if (command === 'prepare') {
  const unresolved = blocking(selected.body);
  if (unresolved.length) output({ ok: false, reason: 'blocking_unconfirmed', blockedBy: unresolved }, 1);
  const incomplete = selected.dependencies.filter((dependency) => {
    const task = taskRecords.find((item) => item.id === dependency);
    return !task || !['completed', '✅'].includes(task.status);
  });
  if (incomplete.length) output({ ok: false, reason: 'dependencies_incomplete', dependencies: incomplete }, 1);
  const outside = impacts(selected.body).filter((file) => !scopeAllows(file));
  if (outside.length) output({ ok: false, reason: 'scope_violation', files: outside }, 1);
  const startedAt = new Date().toISOString();
  let nextBody = selected.body.replace(/状态：([^\s]+)/u, '状态：in_progress');
  nextBody = /Started At：/u.test(nextBody)
    ? nextBody.replace(/Started At：(.+?)(?=　Completed At：|\n)/u, `Started At：${startedAt}`)
    : nextBody.replace(/(基于 plan SHA256：[^\n]+\n)/u, `$1>\n> Started At：${startedAt}　Completed At：—\n`);
  atomicWrite(selected.file, nextBody);
  state.currentTask = selected.id;
  state.status = 'in_progress';
  state.blockedBy = [];
  state.nextAction = `implement_${selected.id}`;
  state.updatedAt = new Date().toISOString();
  atomicWrite(statePath, `${JSON.stringify(state, null, 2)}\n`);
  output({ ok: true, task: selected.id, impactFiles: impacts(nextBody), nextAction: state.nextAction });
}
if (command === 'record-validation') {
  const evidenceInput = option('evidence');
  if (!evidenceInput) output({ ok: false, reason: 'evidence_required' }, 2);
  const evidencePath = path.resolve(projectRoot, evidenceInput);
  const evidence = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
  state.lastValidation = {
    command: evidence.command ?? `task-validation:${selected.id}`,
    passed: evidence.passed === true,
    executedAt: new Date().toISOString(),
    evidencePath: path.relative(projectRoot, evidencePath)
  };
  state.validationEvidence = [...new Set([...state.validationEvidence, state.lastValidation.evidencePath])];
  if (evidence.passed !== true) {
    state.status = 'failed';
    state.nextAction = `fix_${selected.id}`;
    state.updatedAt = new Date().toISOString();
    atomicWrite(statePath, `${JSON.stringify(state, null, 2)}\n`);
    output({ ok: false, reason: 'validation_failed', task: selected.id }, 1);
  }
  let nextBody = selected.body
    .replace(/状态：([^\s]+)/u, '状态：completed')
    .replace(/Completed At：([^\n]+)/u, `Completed At：${new Date().toISOString()}`)
    .replace(/\|\s*⬜\s*\|/gu, '| ✅ |')
    .replace(/\|\s*⬜ 待验收\s*\|/gu, '| ✅ 已通过 |');
  atomicWrite(selected.file, nextBody);
  const artifact = state.artifacts.tasks.files.find((item) => item.path === selected.artifact.path);
  artifact.sha256 = sha(selected.file);
  state.artifacts.tasks.sha256 = hashText(
    state.artifacts.tasks.files.map((item) => `${item.path}:${item.sha256}`).sort().join('\n')
  );
  state.currentTask = null;
  state.status = 'waiting_for_human';
  state.nextAction = taskRecords.some((task) => task.id !== selected.id && task.status !== 'completed')
    ? 'prepare_next_task'
    : 'enter_verify_gate';
  state.updatedAt = new Date().toISOString();
  atomicWrite(statePath, `${JSON.stringify(state, null, 2)}\n`);
  output({ ok: true, task: selected.id, completed: true, evidence: state.lastValidation.evidencePath });
}
output({ ok: false, reason: 'unknown_command' }, 2);

#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Ajv = require('ajv');
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workflowRoot = path.resolve(scriptDir, '..');
const schema = JSON.parse(fs.readFileSync(path.join(workflowRoot, 'state.schema.json'), 'utf8'));
const validate = new Ajv({ allErrors: true, jsonPointers: true, format: 'full' }).compile(schema);

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function walkForStateFiles(root) {
  if (!fs.existsSync(root)) return [];
  const found = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const target = path.join(root, entry.name);
    if (entry.isDirectory()) found.push(...walkForStateFiles(target));
    else if (entry.isFile() && entry.name === 'state.json') found.push(target);
  }
  return found.sort();
}

function readState(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    return validate(state)
      ? { file, root: path.dirname(file), state, errors: [] }
      : { file, root: path.dirname(file), state, errors: validate.errors ?? [] };
  } catch (error) {
    return { file, root: path.dirname(file), state: null, errors: [String(error)] };
  }
}

function artifactDrift(projectRoot, state) {
  const artifacts = [];
  for (const [name, value] of Object.entries(state.artifacts)) {
    const entries = name === 'tasks' ? value.files : value ? [value] : [];
    for (const artifact of entries) {
      if (!artifact.path) continue;
      const file = path.resolve(projectRoot, artifact.path);
      if (!fs.existsSync(file)) {
        artifacts.push({ name, path: artifact.path, issue: 'missing' });
      } else if (artifact.sha256 && sha256(file) !== artifact.sha256) {
        artifacts.push({ name, path: artifact.path, issue: 'hash_mismatch' });
      }
    }
  }
  return artifacts;
}

function activeTasks(projectRoot, state) {
  return state.artifacts.tasks.files
    .filter(({ path: taskPath }) => {
      const file = path.resolve(projectRoot, taskPath);
      return fs.existsSync(file) && /状态[：:]\s*(?:in_progress|⏳|进行中)/u.test(fs.readFileSync(file, 'utf8'));
    })
    .map(({ path: taskPath }) => taskPath);
}

function gitSummary(projectRoot) {
  const result = spawnSync('git', ['status', '--porcelain'], {
    cwd: projectRoot,
    encoding: 'utf8'
  });
  return result.status === 0 ? result.stdout.trim().split('\n').filter(Boolean) : [];
}

function atomicWrite(file, value) {
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
    fs.renameSync(temporary, file);
  } catch (error) {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    throw error;
  }
}

const [command = 'probe', ...args] = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const explicitFeature = option('feature');
const activePointer = path.join(projectRoot, '.ai/spec-workflow/active-feature.json');

if (command === 'checkpoint') {
  const stateInput = option('state');
  const nextAction = option('next-action');
  if (!stateInput || !nextAction) {
    console.error(JSON.stringify({ ok: false, reason: 'state_and_next_action_required' }));
    process.exit(2);
  }
  const statePath = path.resolve(projectRoot, stateInput);
  const record = readState(statePath);
  if (!record.state || record.errors.length > 0) {
    console.error(JSON.stringify({ ok: false, reason: 'state_invalid', errors: record.errors }));
    process.exit(1);
  }
  const next = structuredClone(record.state);
  next.nextAction = nextAction;
  next.currentTask = option('current-task') ?? next.currentTask;
  next.blockedBy = option('blocked-by') ? option('blocked-by').split(',').filter(Boolean) : next.blockedBy;
  next.updatedAt = new Date().toISOString();
  if (!validate(next)) {
    console.error(JSON.stringify({ ok: false, reason: 'checkpoint_invalid', errors: validate.errors }));
    process.exit(1);
  }
  atomicWrite(statePath, next);
  console.log(JSON.stringify({ ok: true, state: stateInput, nextAction }));
  process.exit(0);
}

if (command !== 'probe') {
  console.error(JSON.stringify({ action: 'none', reason: 'unknown_command' }));
  process.exit(2);
}

let candidates = walkForStateFiles(path.join(projectRoot, 'sprints'))
  .map(readState)
  .filter((record) => record.state?.active && record.state.phase !== 'closed');

if (explicitFeature) {
  const selectedRoot = path.resolve(projectRoot, explicitFeature);
  candidates = candidates.filter((record) => record.root === selectedRoot);
} else if (fs.existsSync(activePointer)) {
  try {
    const pointer = JSON.parse(fs.readFileSync(activePointer, 'utf8'));
    const selectedRoot = path.resolve(projectRoot, pointer.featureRoot);
    candidates = candidates.filter((record) => record.root === selectedRoot);
  } catch (error) {
    console.log(JSON.stringify({ action: 'ask_user', reason: 'active_pointer_invalid', details: [String(error)] }));
    process.exit(0);
  }
}

if (candidates.length === 0) {
  console.log(JSON.stringify({ action: 'none', reason: 'no_active_feature' }));
  process.exit(0);
}
if (candidates.length > 1) {
  console.log(
    JSON.stringify({
      action: 'ask_user',
      reason: 'multiple_active_features',
      candidates: candidates.map(({ root, state }) => ({ featureRoot: path.relative(projectRoot, root), phase: state.phase }))
    })
  );
  process.exit(0);
}

const selected = candidates[0];
if (selected.errors.length > 0) {
  console.log(JSON.stringify({ action: 'blocked', reason: 'state_invalid', errors: selected.errors }));
  process.exit(0);
}
const drift = artifactDrift(projectRoot, selected.state);
if (drift.length > 0) {
  console.log(JSON.stringify({ action: 'blocked', reason: 'artifact_drift', feature: selected.state.feature, drift }));
  process.exit(0);
}
const tasks = activeTasks(projectRoot, selected.state);
if (tasks.length > 1) {
  console.log(JSON.stringify({ action: 'ask_user', reason: 'multiple_active_tasks', tasks }));
  process.exit(0);
}

console.log(
  JSON.stringify({
    action: 'auto_resume',
    feature: selected.state.feature,
    featureRoot: path.relative(projectRoot, selected.root),
    recoveryContext: selected.state.artifacts.recoverySnapshot?.path ?? null,
    phase: selected.state.phase,
    status: selected.state.status,
    currentTask: tasks[0] ?? selected.state.currentTask,
    nextAction: selected.state.nextAction,
    gitChanges: gitSummary(projectRoot)
  })
);

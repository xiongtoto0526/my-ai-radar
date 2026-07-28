#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const explicitFeature = option('feature');

function findStates(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(root, entry.name);
    if (entry.isDirectory()) return findStates(target);
    return entry.isFile() && entry.name === 'state.json' ? [target] : [];
  });
}

function selectState() {
  let files = findStates(path.join(projectRoot, 'sprints'));
  if (explicitFeature) {
    const selectedRoot = path.resolve(projectRoot, explicitFeature);
    files = files.filter((file) => path.dirname(file) === selectedRoot);
  } else {
    const pointer = path.join(projectRoot, '.ai/spec-workflow/active-feature.json');
    if (fs.existsSync(pointer)) {
      const selectedRoot = path.resolve(projectRoot, JSON.parse(fs.readFileSync(pointer, 'utf8')).featureRoot);
      files = files.filter((file) => path.dirname(file) === selectedRoot);
    }
  }
  const active = files
    .map((file) => ({ file, state: JSON.parse(fs.readFileSync(file, 'utf8')) }))
    .filter(({ state }) => state.active && state.phase !== 'closed');
  if (active.length !== 1) {
    console.log(JSON.stringify({
      ok: false,
      reason: active.length === 0 ? 'no_active_feature' : 'multiple_active_features',
      candidates: active.map(({ file }) => path.relative(projectRoot, path.dirname(file)))
    }));
    process.exit(0);
  }
  return active[0];
}

function taskProgress(state) {
  const counts = { total: 0, completed: 0, inProgress: 0, waiting: 0 };
  for (const task of state.artifacts.tasks.files) {
    const file = path.resolve(projectRoot, task.path);
    if (!fs.existsSync(file)) continue;
    counts.total += 1;
    const body = fs.readFileSync(file, 'utf8');
    if (/状态[：:][^\n]*(?:✅|已完成|completed)/u.test(body)) counts.completed += 1;
    else if (/状态[：:][^\n]*(?:⏳|进行中|in_progress)/u.test(body)) counts.inProgress += 1;
    else counts.waiting += 1;
  }
  return counts;
}

const { file, state } = selectState();
const drift = [];
for (const [name, value] of Object.entries(state.artifacts)) {
  const artifacts = name === 'tasks' ? value.files : value ? [value] : [];
  for (const artifact of artifacts) {
    const target = path.resolve(projectRoot, artifact.path);
    if (!fs.existsSync(target)) drift.push({ name, path: artifact.path, issue: 'missing' });
    else if (artifact.sha256 && sha256(target) !== artifact.sha256) {
      drift.push({ name, path: artifact.path, issue: 'hash_mismatch' });
    }
  }
}
const git = spawnSync('git', ['status', '--porcelain'], { cwd: projectRoot, encoding: 'utf8' });
console.log(JSON.stringify({
  ok: true,
  feature: state.feature,
  featureRoot: path.relative(projectRoot, path.dirname(file)),
  phase: state.phase,
  status: state.status,
  profile: state.profile,
  planMode: state.planMode,
  approvedScope: state.approvedScope,
  currentTask: state.currentTask,
  taskProgress: taskProgress(state),
  blockedBy: state.blockedBy,
  lastValidation: state.lastValidation ?? null,
  validationEvidence: state.validationEvidence,
  workspace: {
    drift,
    gitChanges: git.status === 0 ? git.stdout.trim().split('\n').filter(Boolean) : []
  },
  nextGate: state.nextAction
}));

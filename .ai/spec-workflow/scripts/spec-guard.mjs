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

const transitions = {
  draft: ['clarify'],
  clarify: ['spec_ready'],
  spec_ready: ['plan'],
  plan: ['plan_review'],
  plan_review: ['plan', 'tasks'],
  tasks: ['plan', 'analyze'],
  analyze: ['clarify', 'plan', 'tasks', 'implement']
};

function fail(reason, details = [], exitCode = 1) {
  console.error(JSON.stringify({ allowed: false, reason, details }, null, 2));
  process.exit(exitCode);
}

function readState(statePath) {
  let state;
  try {
    state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  } catch (error) {
    fail('state_read_failed', [error instanceof Error ? error.message : String(error)]);
  }
  if (!validate(state)) fail('state_schema_invalid', validate.errors ?? []);
  return state;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function resolveArtifact(projectRoot, artifact) {
  if (!artifact?.path) fail('artifact_missing_path');
  return path.resolve(projectRoot, artifact.path);
}

function assertArtifact(projectRoot, artifact, label) {
  const file = resolveArtifact(projectRoot, artifact);
  if (!fs.existsSync(file) || fs.statSync(file).size === 0) fail('artifact_missing', [label, file]);
  return { file, sha256: sha256(file) };
}

function assertApproval(projectRoot, approval, label) {
  if (!approval?.approved || !Array.isArray(approval.artifacts) || approval.artifacts.length === 0) {
    fail('approval_missing', [label]);
  }
  const stale = approval.artifacts.flatMap((artifact) => {
    const file = path.resolve(projectRoot, artifact.path);
    if (!fs.existsSync(file)) return [{ path: artifact.path, reason: 'missing' }];
    const actual = sha256(file);
    return actual === artifact.sha256
      ? []
      : [{ path: artifact.path, expected: artifact.sha256, actual }];
  });
  if (stale.length > 0) fail('approval_stale', [label, ...stale]);
}

function checkTransition(state, target, projectRoot) {
  if (!(transitions[state.phase] ?? []).includes(target)) {
    fail('illegal_transition', [`${state.phase} -> ${target}`]);
  }
  if (state.blockedBy.length > 0 && target !== 'clarify') {
    fail('blocked', state.blockedBy);
  }

  assertArtifact(projectRoot, state.artifacts.spec, 'spec');
  if (target === 'spec_ready') assertApproval(projectRoot, state.approvals.clarify, 'clarify');

  if (['plan_review', 'tasks', 'analyze', 'implement'].includes(target) && state.profile === 'full') {
    assertArtifact(projectRoot, state.artifacts.plan, 'plan');
  }
  if (['tasks', 'analyze', 'implement'].includes(target)) {
    assertApproval(projectRoot, state.approvals.planReview, 'planReview');
  }
  if (['analyze', 'implement'].includes(target) && state.artifacts.tasks.files.length === 0) {
    fail('tasks_missing');
  }
  if (target === 'implement') {
    const validation = state.lastValidation;
    if (!validation?.passed || validation.command !== 'spec-analyze') {
      fail('analyze_evidence_missing');
    }
    const evidenceFile = path.resolve(projectRoot, validation.evidencePath);
    if (!fs.existsSync(evidenceFile)) fail('analyze_evidence_file_missing', [validation.evidencePath]);
    let evidence;
    try {
      evidence = JSON.parse(fs.readFileSync(evidenceFile, 'utf8'));
    } catch (error) {
      fail('analyze_evidence_invalid', [String(error)]);
    }
    if (evidence.passed !== true || !/^[a-f0-9]{64}$/u.test(evidence.digest ?? '')) {
      fail('analyze_evidence_failed', [validation.evidencePath]);
    }
  }
}

function atomicWriteJson(file, value) {
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
    fs.renameSync(temporary, file);
  } catch (error) {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    throw error;
  }
}

function applyTransition(statePath, state, target) {
  const next = structuredClone(state);
  next.phase = target;
  next.status = target === 'implement' ? 'waiting_for_human' : 'in_progress';
  next.nextAction =
    target === 'implement' ? 'wait_for_implementation_approval' : `continue_${target}`;
  next.updatedAt = new Date().toISOString();
  if (!validate(next)) fail('target_state_schema_invalid', validate.errors ?? []);
  atomicWriteJson(statePath, next);
  return next;
}

function approve(statePath, state, gate, projectRoot, flags) {
  if (!flags.includes('--user-confirmed')) fail('explicit_user_confirmation_required');
  const artifactKey = gate === 'clarify' ? 'spec' : gate === 'planReview' ? 'plan' : null;
  if (!artifactKey) fail('unknown_approval', [gate]);
  const artifact = assertArtifact(projectRoot, state.artifacts[artifactKey], artifactKey);
  const next = structuredClone(state);
  next.artifacts[artifactKey].sha256 = artifact.sha256;
  next.approvals[gate] = {
    approved: true,
    artifacts: [
      {
        path: state.artifacts[artifactKey].path,
        sha256: artifact.sha256
      }
    ],
    approvedAt: new Date().toISOString()
  };
  if (gate === 'planReview') {
    const scopeFlag = flags.find((flag) => flag.startsWith('--scope='));
    if (scopeFlag) {
      const scope = scopeFlag
        .slice('--scope='.length)
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      if (scope.length === 0) fail('approved_scope_empty');
      next.approvedScope = [...new Set(scope)];
    }
  }
  next.updatedAt = new Date().toISOString();
  if (!validate(next)) fail('approved_state_schema_invalid', validate.errors ?? []);
  atomicWriteJson(statePath, next);
  return next.approvals[gate];
}

function recordEvidence(statePath, state, kind, projectRoot, flags) {
  if (kind !== 'analyze') fail('unknown_evidence_kind', [kind]);
  const fileFlag = flags.find((flag) => flag.startsWith('--file='));
  if (!fileFlag) fail('evidence_file_required');
  const evidenceFile = path.resolve(projectRoot, fileFlag.slice('--file='.length));
  if (!fs.existsSync(evidenceFile)) fail('evidence_file_missing', [evidenceFile]);
  let evidence;
  try {
    evidence = JSON.parse(fs.readFileSync(evidenceFile, 'utf8'));
  } catch (error) {
    fail('evidence_invalid_json', [String(error)]);
  }
  if (evidence.passed !== true || !/^[a-f0-9]{64}$/u.test(evidence.digest ?? '')) {
    fail('evidence_not_passed', [evidenceFile]);
  }
  const relative = path.relative(projectRoot, evidenceFile);
  const next = structuredClone(state);
  next.lastValidation = {
    command: 'spec-analyze',
    passed: true,
    executedAt: new Date().toISOString(),
    evidencePath: relative
  };
  next.validationEvidence = [...new Set([...next.validationEvidence, relative])];
  next.nextAction = 'enter_implement_gate';
  next.updatedAt = new Date().toISOString();
  if (!validate(next)) fail('evidence_state_schema_invalid', validate.errors ?? []);
  atomicWriteJson(statePath, next);
  return { path: relative, digest: evidence.digest };
}

const [command, stateInput, argument, ...flags] = process.argv.slice(2);
if (!command || !stateInput) {
  fail(
    'usage',
    [
      'spec-guard.mjs check <state.json> <target-phase>',
      'spec-guard.mjs apply <state.json> <target-phase>',
      'spec-guard.mjs approve <state.json> <clarify|planReview> --user-confirmed'
    ],
    2
  );
}

const statePath = path.resolve(stateInput);
const projectRootFlag = flags.find((flag) => flag.startsWith('--project-root='));
const projectRoot = path.resolve(projectRootFlag?.slice('--project-root='.length) ?? process.cwd());
const state = readState(statePath);

if (command === 'approve') {
  const approval = approve(statePath, state, argument, projectRoot, flags);
  const approvedState = readState(statePath);
  console.log(JSON.stringify({
    approved: true,
    gate: argument,
    approval,
    approvedScope: approvedState.approvedScope
  }));
  process.exit(0);
}
if (command === 'record-evidence') {
  const evidence = recordEvidence(statePath, state, argument, projectRoot, flags);
  console.log(JSON.stringify({ recorded: true, kind: argument, evidence }));
  process.exit(0);
}
if (!['check', 'apply'].includes(command) || !argument) fail('unknown_command', [command], 2);

checkTransition(state, argument, projectRoot);
if (command === 'check') {
  console.log(JSON.stringify({ allowed: true, from: state.phase, to: argument, applied: false }));
} else {
  const next = applyTransition(statePath, state, argument);
  console.log(JSON.stringify({ allowed: true, from: state.phase, to: argument, applied: true, state: next }));
}

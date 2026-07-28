#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const explicitFeature = option('feature');
const scripts = {
  resume: path.join(scriptDir, 'spec-resume.mjs'),
  clarify: path.join(scriptDir, 'spec-clarify.mjs'),
  analyze: path.join(scriptDir, 'spec-analyze.mjs'),
  guard: path.join(scriptDir, 'spec-guard.mjs')
};
const finish = (value, code = 0) => {
  console.log(JSON.stringify(value, null, 2));
  process.exit(code);
};
function run(script, commandArgs) {
  const result = spawnSync(
    process.execPath,
    [script, ...commandArgs, `--project-root=${projectRoot}`],
    { cwd: projectRoot, encoding: 'utf8' }
  );
  let json = null;
  const raw = result.status === 0 ? result.stdout : result.stderr || result.stdout;
  try {
    json = JSON.parse(raw);
  } catch {
    json = { raw };
  }
  return { status: result.status, json };
}
function stateAt(relativeFeatureRoot) {
  const file = path.join(projectRoot, relativeFeatureRoot, 'state.json');
  return { file, relative: path.relative(projectRoot, file), state: JSON.parse(fs.readFileSync(file, 'utf8')) };
}
const steps = [];
const probeArgs = ['probe'];
if (explicitFeature) probeArgs.push(`--feature=${explicitFeature}`);
const probe = run(scripts.resume, probeArgs);
if (probe.status !== 0) finish({ outcome: 'failed', step: 'resume', details: probe.json }, 1);
if (probe.json.action !== 'auto_resume') {
  finish({
    outcome: probe.json.action === 'none' ? 'idle' : 'paused',
    step: 'resume',
    details: probe.json
  });
}
let record = stateAt(probe.json.featureRoot);

for (let iteration = 0; iteration < 20; iteration += 1) {
  const state = record.state;
  if (state.phase === 'implement') {
    finish({
      outcome: 'waiting_for_human',
      phase: state.phase,
      status: state.status,
      steps,
      nextAction: state.nextAction
    });
  }
  if (state.phase === 'draft') {
    finish({
      outcome: 'requires_agent_action',
      capability: 'spec-clarify',
      reason: 'spec_draft_requires_content',
      steps
    });
  }
  if (state.phase === 'clarify') {
    const clarify = run(scripts.clarify, [`--state=${record.relative}`]);
    if (clarify.status !== 0) finish({ outcome: 'failed', step: 'spec-clarify', details: clarify.json, steps }, 1);
    steps.push({ capability: 'spec-clarify', ready: clarify.json.ready });
    if (!clarify.json.ready) {
      finish({
        outcome: 'waiting_for_human',
        phase: 'clarify',
        reason: clarify.json.blockedBy.length > 0 ? 'blocking_questions' : 'spec_not_ready',
        nextAction:
          clarify.json.blockedBy.length > 0
            ? '回答 blocking 问题并记录用户确认'
            : '补齐 spec 结构与内容',
        details: clarify.json,
        steps
      });
    }
    const transition = run(scripts.guard, ['apply', record.file, 'spec_ready']);
    if (transition.status !== 0) {
      finish({
        outcome: 'waiting_for_human',
        phase: 'clarify',
        reason: transition.json.reason,
        nextAction: '明确批准当前 spec，或先修正已失效的批准',
        details: transition.json,
        steps
      });
    }
    steps.push({ capability: 'spec-guard', transition: 'clarify -> spec_ready' });
    record = stateAt(probe.json.featureRoot);
    continue;
  }
  if (state.phase === 'spec_ready') {
    if (!state.artifacts.plan) {
      finish({
        outcome: 'requires_agent_action',
        capability: 'spec-plan',
        reason: 'plan_content_required',
        requiredInputs: ['requirement-ids', 'design-map', 'risk assessment'],
        steps
      });
    }
    const transition = run(scripts.guard, ['apply', record.file, 'plan']);
    if (transition.status !== 0) finish({ outcome: 'failed', step: 'enter_plan', details: transition.json, steps }, 1);
    steps.push({ capability: 'spec-guard', transition: 'spec_ready -> plan' });
    record = stateAt(probe.json.featureRoot);
    continue;
  }
  if (state.phase === 'plan') {
    if (!state.artifacts.plan) {
      finish({ outcome: 'requires_agent_action', capability: 'spec-plan', reason: 'plan_missing', steps });
    }
    const transition = run(scripts.guard, ['apply', record.file, 'plan_review']);
    if (transition.status !== 0) finish({ outcome: 'failed', step: 'plan_review', details: transition.json, steps }, 1);
    steps.push({ capability: 'spec-guard', transition: 'plan -> plan_review' });
    record = stateAt(probe.json.featureRoot);
    continue;
  }
  if (state.phase === 'plan_review') {
    const transition = run(scripts.guard, ['apply', record.file, 'tasks']);
    if (transition.status !== 0) {
      finish({
        outcome: 'waiting_for_human',
        phase: 'plan_review',
        reason: transition.json.reason,
        nextAction: '审阅 plan 风险与范围后明确批准 Plan Review',
        details: transition.json,
        steps
      });
    }
    steps.push({ capability: 'spec-guard', transition: 'plan_review -> tasks' });
    record = stateAt(probe.json.featureRoot);
    continue;
  }
  if (state.phase === 'tasks') {
    if (state.artifacts.tasks.files.length === 0) {
      finish({
        outcome: 'requires_agent_action',
        capability: 'spec-tasks',
        reason: 'task_definitions_required',
        steps
      });
    }
    const transition = run(scripts.guard, ['apply', record.file, 'analyze']);
    if (transition.status !== 0) finish({ outcome: 'failed', step: 'enter_analyze', details: transition.json, steps }, 1);
    steps.push({ capability: 'spec-guard', transition: 'tasks -> analyze' });
    record = stateAt(probe.json.featureRoot);
    continue;
  }
  if (state.phase === 'analyze') {
    const analysis = run(scripts.analyze, [`--state=${record.relative}`]);
    if (analysis.status !== 0) {
      finish({
        outcome: 'failed',
        phase: 'analyze',
        reason: 'analyze_failed',
        nextAction: '按 findings 修正 spec、plan 或 tasks 后重新 analyze',
        details: analysis.json,
        steps
      }, 1);
    }
    const validationDir = path.join(path.dirname(record.file), 'validation');
    fs.mkdirSync(validationDir, { recursive: true });
    const evidenceFile = path.join(validationDir, `analyze-${analysis.json.digest}.json`);
    if (!fs.existsSync(evidenceFile)) {
      fs.writeFileSync(evidenceFile, `${JSON.stringify(analysis.json, null, 2)}\n`, { flag: 'wx' });
    }
    const evidenceRelative = path.relative(projectRoot, evidenceFile);
    const recorded = run(scripts.guard, [
      'record-evidence',
      record.file,
      'analyze',
      `--file=${evidenceRelative}`
    ]);
    if (recorded.status !== 0) finish({ outcome: 'failed', step: 'record_evidence', details: recorded.json, steps }, 1);
    steps.push({ capability: 'spec-analyze', evidence: evidenceRelative });
    record = stateAt(probe.json.featureRoot);
    const transition = run(scripts.guard, ['apply', record.file, 'implement']);
    if (transition.status !== 0) finish({ outcome: 'failed', step: 'implement_gate', details: transition.json, steps }, 1);
    steps.push({ capability: 'spec-guard', transition: 'analyze -> implement' });
    record = stateAt(probe.json.featureRoot);
    continue;
  }
  finish({ outcome: 'failed', reason: 'unsupported_p0_phase', phase: state.phase, steps }, 1);
}
finish({ outcome: 'failed', reason: 'iteration_limit', steps }, 1);

#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workflowRoot = path.resolve(scriptDir, '..');
const templateRoot = path.join(workflowRoot, 'templates');
const projectAdapterPointer = path.join(workflowRoot, 'project-adapter.json');
const pointer = fs.existsSync(projectAdapterPointer)
  ? JSON.parse(fs.readFileSync(projectAdapterPointer, 'utf8'))
  : null;
const defaultAdapter = pointer?.adapterPath
  ? path.resolve(workflowRoot, pointer.adapterPath)
  : path.join(workflowRoot, 'adapters/default.json');

function output(value, exitCode = 0) {
  console.log(JSON.stringify(value, null, 2));
  process.exit(exitCode);
}

const args = process.argv.slice(2);
const option = (name) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const adapterPath = path.resolve(option('adapter') ?? defaultAdapter);
const sprintId = option('sprint');
const featureName = option('feature');
const profile = option('profile');
const summary = option('summary') ?? '';

if (!sprintId || !featureName || !profile) {
  output(
    {
      created: false,
      reason: 'required_arguments_missing',
      usage:
        'spec-new.mjs --sprint=<id> --feature=<kebab-case> --profile=<full|tweak|hotfix> [--summary=<text>]'
    },
    2
  );
}
if (!/^[a-z0-9][a-z0-9-]*$/u.test(sprintId)) {
  output({ created: false, reason: 'invalid_sprint_id' }, 2);
}
if (!/^[a-z0-9][a-z0-9-]*$/u.test(featureName)) {
  output({ created: false, reason: 'invalid_feature_name' }, 2);
}
if (!['full', 'tweak', 'hotfix'].includes(profile)) {
  output({ created: false, reason: 'invalid_profile' }, 2);
}

const adapter = JSON.parse(fs.readFileSync(adapterPath, 'utf8'));
const featureRelative = adapter.featureRootPattern
  .replace('{sprintId}', sprintId)
  .replace('{featureName}', featureName);
const featureRoot = path.resolve(projectRoot, featureRelative);
const requirementPath = path.join(
  featureRoot,
  adapter.artifacts.originalRequirement.path
);

if (!fs.existsSync(requirementPath) || fs.statSync(requirementPath).size === 0) {
  output(
    {
      created: false,
      reason: 'original_requirement_missing',
      requiredPath: path.relative(projectRoot, requirementPath),
      nextAction: '由用户创建并填写 requirement.md；工作流不会代写原始需求'
    },
    1
  );
}

const allowedExisting = new Set([adapter.artifacts.originalRequirement.path]);
const existing = fs
  .readdirSync(featureRoot, { withFileTypes: true })
  .filter((entry) => !allowedExisting.has(entry.name))
  .map((entry) => entry.name);
if (existing.length > 0) {
  output(
    {
      created: false,
      reason: 'feature_already_exists',
      featureRoot: featureRelative,
      existing
    },
    1
  );
}

const planMode = profile === 'full' ? 'plan' : 'simple-plan';
const featureId = `${sprintId}/${featureName}`;
const render = (template, replacements) => {
  let content = fs.readFileSync(path.join(templateRoot, template), 'utf8');
  for (const [key, value] of Object.entries(replacements)) {
    content = content.replaceAll(`{{${key}}}`, value);
  }
  return content;
};
const replacements = {
  featureName,
  featureId,
  profile,
  domainDocument: '【待确认】'
};

let spec = render('spec.md', replacements);
if (summary) {
  spec = spec.replace(
    '<!-- 为什么要做，以及与当前能力的关系。 -->',
    summary
  );
}
const specPath = path.join(featureRoot, adapter.artifacts.spec.path);
fs.writeFileSync(specPath, spec, { flag: 'wx' });

const todoPath = path.join(featureRoot, adapter.artifacts.todo.path);
fs.writeFileSync(todoPath, render('to-do.md', replacements), { flag: 'wx' });

let clarifyPath = null;
let planPath = null;
if (profile === 'full') {
  clarifyPath = path.join(featureRoot, adapter.artifacts.clarify.path);
  fs.writeFileSync(
    clarifyPath,
    render('to-be-confirm.md', replacements),
    { flag: 'wx' }
  );
} else {
  planPath = path.join(featureRoot, adapter.artifacts.plan.path);
  fs.writeFileSync(
    planPath,
    render('plan.md', {
      ...replacements,
      specSha256: crypto.createHash('sha256').update(spec).digest('hex')
    }),
    { flag: 'wx' }
  );
}

const relative = (file) => path.relative(projectRoot, file);
const specHash = crypto.createHash('sha256').update(fs.readFileSync(specPath)).digest('hex');
const state = {
  schemaVersion: 1,
  feature: featureId,
  profile,
  planMode,
  active: true,
  phase: 'clarify',
  status: 'waiting_for_human',
  artifacts: {
    originalRequirement: { path: relative(requirementPath) },
    spec: { path: relative(specPath), sha256: specHash },
    plan: planPath
      ? {
          path: relative(planPath),
          sha256: crypto.createHash('sha256').update(fs.readFileSync(planPath)).digest('hex')
        }
      : null,
    tasks: {
      glob: `${featureRelative}/${adapter.artifacts.tasks.glob}`,
      files: []
    },
    clarify: clarifyPath ? { path: relative(clarifyPath) } : null,
    featureVerification:
      profile === 'full'
        ? { path: `${featureRelative}/${adapter.artifacts.featureVerification.path}` }
        : null,
    todo: { path: relative(todoPath) },
    recoverySnapshot: null
  },
  approvals: { clarify: null, planReview: null },
  approvedScope: [],
  currentTask: null,
  blockedBy: [],
  lastValidation: null,
  validationEvidence: [],
  nextAction: 'run_spec_clarify',
  requiresApprovalBefore: ['push', 'publish', 'deploy'],
  updatedAt: new Date().toISOString()
};
const statePath = path.join(featureRoot, adapter.artifacts.workflowState.path);
fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, {
  flag: 'wx'
});

const activePath = path.resolve(projectRoot, adapter.activeFeaturePath);
fs.mkdirSync(path.dirname(activePath), { recursive: true });
fs.writeFileSync(
  activePath,
  `${JSON.stringify({ featureRoot: featureRelative }, null, 2)}\n`,
  { flag: fs.existsSync(activePath) ? 'w' : 'wx' }
);

const validation = spawnSync(
  process.execPath,
  [
    path.join(scriptDir, 'validate-state.mjs'),
    statePath
  ],
  { cwd: projectRoot, encoding: 'utf8' }
);
if (validation.status !== 0) {
  output(
    {
      created: false,
      reason: 'created_state_invalid',
      statePath: relative(statePath),
      details: validation.stderr
    },
    1
  );
}

output({
  created: true,
  feature: featureId,
  featureRoot: featureRelative,
  profile,
  planMode,
  phase: 'clarify',
  status: 'waiting_for_human',
  artifacts: fs.readdirSync(featureRoot).sort(),
  nextAction: '运行 spec-clarify，填写 blocking 项后请求 Clarify 批准'
});

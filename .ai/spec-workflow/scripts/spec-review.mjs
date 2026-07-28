#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const stateInput = option('state');
if (!stateInput) { console.log(JSON.stringify({ passed: false, reason: 'state_required' })); process.exit(2); }
const state = JSON.parse(fs.readFileSync(path.resolve(projectRoot, stateInput), 'utf8'));
const diff = spawnSync('git', ['diff', '--name-only'], { cwd: projectRoot, encoding: 'utf8' });
const changedFiles = diff.status === 0 ? diff.stdout.trim().split('\n').filter(Boolean) : [];
const scopeAllows = (file) => state.approvedScope.some((scope) => file === scope || file.startsWith(`${scope}/`));
const findings = [];
for (const file of changedFiles) {
  if (!scopeAllows(file) && !file.startsWith('sprints/') && !file.startsWith('.ai/spec-workflow/')) {
    findings.push({ level: 'error', code: 'scope_violation', file });
  }
}
if (changedFiles.some((file) => file.startsWith('src/'))) {
  const featureRoot = path.dirname(path.resolve(projectRoot, stateInput));
  if (!changedFiles.some((file) => file.startsWith(path.relative(projectRoot, featureRoot)))) {
    findings.push({ level: 'error', code: 'sprint_docs_not_updated' });
  }
}
if (!state.lastValidation?.passed) findings.push({ level: 'error', code: 'validation_not_passed' });
const passed = findings.length === 0;
console.log(JSON.stringify({
  passed, feature: state.feature, changedFiles,
  governanceSources: ['AGENTS.md', '.github/copilot-instructions.md', '.github/instructions/backend-rules.instructions.md', '.github/instructions/update-docs-on-code-change.instructions.md'],
  findings, nextAction: passed ? 'ready_for_verify' : 'fix_review_findings'
}, null, 2));
process.exit(passed ? 0 : 1);

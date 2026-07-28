#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const statePath = path.resolve(projectRoot, option('state') ?? '');
if (!option('state') || !fs.existsSync(statePath)) {
  console.log(JSON.stringify({ ok: false, reason: 'state_required' })); process.exit(2);
}
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
const diff = spawnSync('git', ['diff', '--name-only'], { cwd: projectRoot, encoding: 'utf8' });
const changedFiles = diff.status === 0 ? diff.stdout.trim().split('\n').filter(Boolean) : [];
console.log(JSON.stringify({
  ok: true, mode: 'proposal_only', feature: state.feature, changedFiles,
  sources: ['code', 'tests', state.artifacts.spec.path, state.artifacts.plan?.path, ...state.artifacts.tasks.files.map((item) => item.path)],
  nextAction: 'review_sync_proposal_before_editing_approved_spec'
}, null, 2));

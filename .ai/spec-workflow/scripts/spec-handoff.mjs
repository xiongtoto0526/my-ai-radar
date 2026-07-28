#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const featureInput = option('feature');

function resolveFeatureRoot() {
  if (featureInput) return path.resolve(projectRoot, featureInput);
  const pointer = path.join(projectRoot, '.ai/spec-workflow/active-feature.json');
  if (!fs.existsSync(pointer)) throw new Error('feature_required');
  return path.resolve(projectRoot, JSON.parse(fs.readFileSync(pointer, 'utf8')).featureRoot);
}

function atomicWrite(file, content) {
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temporary, content, { flag: 'wx' });
  fs.renameSync(temporary, file);
}

const featureRoot = resolveFeatureRoot();
const statePath = path.join(featureRoot, 'state.json');
if (!fs.existsSync(statePath)) {
  console.error(JSON.stringify({ ok: false, reason: 'state_missing' }));
  process.exit(1);
}
const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
const git = spawnSync('git', ['status', '--porcelain'], { cwd: projectRoot, encoding: 'utf8' });
const gitChanges = git.status === 0 ? git.stdout.trim().split('\n').filter(Boolean) : [];
const approvalArtifacts = Object.entries(state.approvals)
  .flatMap(([gate, approval]) => approval?.approved
    ? approval.artifacts.map((artifact) => `${gate}: ${artifact.path} @ ${artifact.sha256}`)
    : []);
const validation = state.lastValidation;
const recoveryPath = path.join(featureRoot, 'recover-context.md');
const recoveryRelative = path.relative(projectRoot, recoveryPath);
const content = `# ${state.feature} Recovery Context

> Agent 自动生成的一次性交接快照；不提交 Git；下次交接可覆盖。

## 当前定位

- Profile / Plan Mode：${state.profile} / ${state.planMode}
- Phase / Status：${state.phase} / ${state.status}
- Current Task：${state.currentTask ?? '无'}
- Next Action：${state.nextAction}
- 下一人工 Gate：${state.status === 'waiting_for_human' ? state.nextAction : '无'}

## 已批准范围

- Approved Scope：${state.approvedScope.length ? state.approvedScope.join(', ') : '无'}
- 批准产物与 SHA256：${approvalArtifacts.length ? approvalArtifacts.join('; ') : '无'}

## 当前工作集

- 未提交文件：${gitChanges.length ? gitChanges.join('; ') : '无'}
- 本 batch 修改：state.json、recover-context.md

## 阻塞与待确认

- blockedBy：${state.blockedBy.length ? state.blockedBy.join(', ') : '无'}
- 详细指针：${state.blockedBy.length ? '见 state.json 与 to-be-confirm.md' : '无'}

## 最近验证

- 命令/方式：${validation?.kind ?? '无'}
- 结果：${validation?.passed === true ? '通过' : validation?.passed === false ? '未通过' : '无'}
- 证据路径：${validation?.evidencePath ?? '无'}

## 下一步

- 从这里继续：先读取本文件和 state.json，再执行 ${state.nextAction}
- 本 feature 特有注意事项：不得越过人工 Gate；只在 approvedScope 内工作。
`;
atomicWrite(recoveryPath, content);
state.artifacts.recoverySnapshot = { path: recoveryRelative, sha256: sha256(recoveryPath) };
state.updatedAt = new Date().toISOString();
atomicWrite(statePath, `${JSON.stringify(state, null, 2)}\n`);
console.log(JSON.stringify({
  ok: true,
  feature: state.feature,
  state: path.relative(projectRoot, statePath),
  recoverySnapshot: recoveryRelative,
  nextAction: state.nextAction
}));

#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const [command, ...args] = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const statePath = path.resolve(projectRoot, option('state') ?? '');
const out = (value, code = 0) => { console.log(JSON.stringify(value, null, 2)); process.exit(code); };
if (!option('state') || !fs.existsSync(statePath)) out({ ok: false, reason: 'state_required' }, 2);

const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
const featureRoot = path.dirname(statePath);
const featureRelative = path.relative(projectRoot, featureRoot);
const validationDir = path.join(featureRoot, 'validation');
fs.mkdirSync(validationDir, { recursive: true });
const relative = (file) => path.relative(projectRoot, file);
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const sha256Text = (value) => crypto.createHash('sha256').update(value).digest('hex');
const taskBodies = state.artifacts.tasks.files.map((item) => fs.readFileSync(path.resolve(projectRoot, item.path), 'utf8'));
const allTasksComplete = taskBodies.length > 0 && taskBodies.every((body) => /状态：(?:completed|✅)/u.test(body));
const testPlanPath = state.artifacts.featureVerification?.path
  ? path.resolve(projectRoot, state.artifacts.featureVerification.path) : null;
const manualPending = testPlanPath && fs.existsSync(testPlanPath)
  ? /^\|[^\n]*(?:手动|manual|半自动)[^\n]*⬜[^\n]*\|$/imu.test(fs.readFileSync(testPlanPath, 'utf8')) : false;
const feat = fs.readFileSync(path.resolve(projectRoot, state.artifacts.spec.path), 'utf8');
const targetMatch = feat.match(/相对能力活文档：`([^`]+)`/u);
const deltaSection = feat.match(/^## 能力 Delta[\s\S]*$/mu)?.[0] ?? '';
// 判定「无能力变化」时必须忽略 Markdown 引用行：spec 模板在本节末尾自带的说明文字
// 里就含有「无能力变化」字样，若参与匹配，则任何按模板生成的 feature 都会被误判为
// 无能力变化，导致 archive 静默跳过、audit 因 skipped 直接放行、能力活文档永不更新。
const deltaDeclaration = deltaSection
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('>'))
  .join('\n');
const noDelta = /### ADDED\s*\n\s*-\s*无\s+### MODIFIED\s*\n\s*-\s*无\s+### REMOVED\s*\n\s*-\s*无/iu.test(deltaDeclaration)
  || /无能力变化/u.test(deltaDeclaration);

function changedFiles() {
  const commands = [
    ['diff', '--name-only'],
    ['diff', '--cached', '--name-only'],
    ['ls-files', '--others', '--exclude-standard']
  ];
  return [...new Set(commands.flatMap((gitArgs) => {
    const result = spawnSync('git', gitArgs, { cwd: projectRoot, encoding: 'utf8' });
    return result.status === 0 ? result.stdout.trim().split('\n').filter(Boolean) : [];
  }))].sort();
}

function scopeReview(files) {
  const exempt = (file) => file === featureRelative
    || file.startsWith(`${featureRelative}/`)
    || file.startsWith('.ai/spec-workflow/')
    || file.startsWith('.claude/commands/')
    || file.startsWith('.agents/skills/spec-workflow/');
  const allowed = (file) => state.approvedScope.some((scope) => file === scope || file.startsWith(`${scope}/`));
  const violations = files.filter((file) => !exempt(file) && !allowed(file));
  return { passed: violations.length === 0, changedFiles: files, violations };
}

function archiveProposal() {
  if (!targetMatch && !noDelta) return { ok: false, reason: 'living_doc_target_missing' };
  const target = targetMatch?.[1] ?? null;
  const targetFile = target ? path.resolve(projectRoot, target) : null;
  if (!noDelta && !fs.existsSync(targetFile)) return { ok: false, reason: 'living_doc_target_missing' };
  const targetSha256 = targetFile && fs.existsSync(targetFile)
    ? sha256Text(fs.readFileSync(targetFile, 'utf8')) : null;
  const deltaSha256 = sha256Text(deltaSection);
  const proposalHash = sha256Text(JSON.stringify({
    feature: state.feature, target, targetSha256, deltaSha256, noDelta
  }));
  const marker = `<!-- SPEC-ARCHIVE:${state.feature} -->`;
  const proposedAppend = noDelta ? null : `## Archived Feature Deltas\n\n${marker}\n${deltaSection}\n`;
  return {
    ok: true,
    feature: state.feature,
    target,
    targetSha256,
    noCapabilityChange: noDelta,
    deltaSha256,
    proposalHash,
    proposedAppend,
    requiresHumanApproval: !noDelta
  };
}

function saveProposal(proposal) {
  const file = path.join(validationDir, 'archive-proposal.json');
  const value = { ...proposal, proposedAt: new Date().toISOString() };
  delete value.ok;
  writeJson(file, value);
  return { file, value };
}

function applyArchive(proposal) {
  if (!proposal.noCapabilityChange) {
    const target = path.resolve(projectRoot, proposal.target);
    if (!fs.existsSync(target)) return { ok: false, reason: 'living_doc_target_missing' };
    const original = fs.readFileSync(target, 'utf8');
    const marker = `<!-- SPEC-ARCHIVE:${state.feature} -->`;
    if (!original.includes(marker)) {
      fs.writeFileSync(target, `${original.trimEnd()}\n\n${proposal.proposedAppend}`);
    }
  }
  const record = {
    passed: true,
    feature: state.feature,
    skipped: proposal.noCapabilityChange,
    target: proposal.target,
    deltaSha256: proposal.deltaSha256,
    proposalHash: proposal.proposalHash,
    appliedAt: new Date().toISOString()
  };
  const file = path.join(validationDir, 'archive-record.json');
  writeJson(file, record);
  state.phase = 'archive';
  state.status = 'in_progress';
  state.validationEvidence = [...new Set([...state.validationEvidence, relative(file)])];
  state.nextAction = 'run_spec_close';
  state.updatedAt = record.appliedAt;
  writeJson(statePath, state);
  return { ok: true, record: relative(file), ...record };
}

function runAudit() {
  const archiveRecord = path.join(validationDir, 'archive-record.json');
  let passed = fs.existsSync(archiveRecord);
  let reason = passed ? null : 'archive_record_missing';
  if (passed) {
    const record = JSON.parse(fs.readFileSync(archiveRecord, 'utf8'));
    if (!record.skipped) {
      const target = path.resolve(projectRoot, record.target);
      const targetBody = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
      passed = targetBody.includes(`<!-- SPEC-ARCHIVE:${state.feature} -->`)
        && targetBody.includes(deltaSection)
        && record.deltaSha256 === sha256Text(deltaSection);
      if (!passed) reason = 'living_doc_drift';
    }
  }
  const evidence = { passed, command: 'spec-audit', reason, auditedAt: new Date().toISOString() };
  const file = path.join(validationDir, 'audit.json');
  writeJson(file, evidence);
  if (passed) state.validationEvidence = [...new Set([...state.validationEvidence, relative(file)])];
  state.phase = passed ? 'archive' : 'archive';
  state.status = passed ? 'in_progress' : 'failed';
  state.nextAction = passed ? 'run_spec_close' : 'fix_living_doc_drift';
  state.updatedAt = evidence.auditedAt;
  writeJson(statePath, state);
  return { ...evidence, evidence: relative(file) };
}

function createRepairTask(evidenceFile) {
  const repairId = `T-REPAIR-${Date.now()}`;
  const repairFile = path.join(featureRoot, `task-repair-${Date.now()}.md`);
  fs.writeFileSync(repairFile, `# Verify Failure Repair

> ID：${repairId}　阶段：P2　依赖：无　状态：not_started

## 目标

修复 Feature verify 失败项并重新运行统一验证。

## 影响范围

- 【根据失败证据确认；扩大 approvedScope 前必须回到 Plan Review】

## 测试用例

| 用例 | 前置/数据 | 步骤/命令 | 预期 | 方式 | 结果 |
| --- | --- | --- | --- | --- | --- |
| ${repairId}-TC-01 | 见 \`${relative(evidenceFile)}\` | 重跑失败检查 | 全部通过 | 自动/手动 | ⬜ |

## 验收

| 验收项 | 验收方式或证据 | 状态 |
| --- | --- | --- |
| verify 失败已修复 | 新的 spec-verify 证据 | ⬜ 待验收 |
`);
  state.artifacts.tasks.files.push({ path: relative(repairFile) });
  return relative(repairFile);
}

if (command === 'verify') {
  const reportInput = option('report');
  if (!reportInput) out({ ok: false, reason: 'report_required' }, 2);
  const report = JSON.parse(fs.readFileSync(path.resolve(projectRoot, reportInput), 'utf8'));
  const tests = { passed: report.passed === true, checks: report.checks ?? [] };
  const scope = scopeReview(changedFiles());
  const legacyConsistencyReport = report.specConsistency === undefined;
  const specConsistency = {
    passed: legacyConsistencyReport || report.specConsistency?.passed === true,
    findings: legacyConsistencyReport
      ? [{ level: 'warning', code: 'legacy_report_without_spec_consistency' }]
      : (report.specConsistency?.findings ?? []),
    comparedArtifacts: report.specConsistency?.comparedArtifacts ?? []
  };
  const passed = tests.passed && allTasksComplete && !manualPending && scope.passed && specConsistency.passed;
  const evidence = {
    passed,
    command: 'spec-verify',
    tests,
    tasks: { passed: allTasksComplete },
    manualAcceptance: { passed: !manualPending, pending: manualPending },
    scopeReview: scope,
    specConsistency,
    executedAt: new Date().toISOString()
  };
  const file = path.join(validationDir, `verify-${Date.now()}.json`);
  writeJson(file, evidence);
  state.lastValidation = { command: 'spec-verify', passed, executedAt: evidence.executedAt, evidencePath: relative(file) };
  state.validationEvidence = [...new Set([...state.validationEvidence, relative(file)])];
  state.phase = 'verify';
  state.status = passed ? 'in_progress' : (scope.passed && specConsistency.passed ? 'failed' : 'waiting_for_human');
  state.nextAction = passed ? 'run_spec_close' : 'fix_verify_findings_and_rerun_spec_verify';
  state.updatedAt = evidence.executedAt;
  if (!passed && scope.passed && specConsistency.passed) createRepairTask(file);
  writeJson(statePath, state);
  out({ passed, evidence: relative(file), tests, allTasksComplete, manualPending, scopeReview: scope, specConsistency }, passed ? 0 : 1);
}

if (command === 'archive-prepare') {
  const proposal = archiveProposal();
  if (!proposal.ok) out(proposal, 1);
  const saved = saveProposal(proposal);
  out({ ok: true, proposal: relative(saved.file), ...saved.value });
}

if (command === 'archive-apply') {
  const proposalPath = path.join(validationDir, 'archive-proposal.json');
  if (!fs.existsSync(proposalPath)) out({ ok: false, reason: 'archive_proposal_missing' }, 1);
  const stored = JSON.parse(fs.readFileSync(proposalPath, 'utf8'));
  const current = archiveProposal();
  if (!current.ok) out(current, 1);
  if (stored.proposalHash !== current.proposalHash) out({ ok: false, reason: 'archive_proposal_changed' }, 1);
  if (!current.noCapabilityChange && !args.includes('--user-confirmed')) {
    out({ ok: false, reason: 'explicit_user_confirmation_required', proposalHash: current.proposalHash }, 1);
  }
  out(applyArchive(current));
}

if (command === 'audit') {
  const evidence = runAudit();
  out(evidence, evidence.passed ? 0 : 1);
}

if (command === 'close') {
  if (!state.lastValidation?.passed || state.lastValidation.command !== 'spec-verify') {
    out({ closed: false, reason: 'verify_not_passed', nextAction: 'run_spec_verify' }, 1);
  }
  if (manualPending) out({ closed: false, reason: 'manual_acceptance_pending' }, 1);
  const existingRecord = path.join(validationDir, 'archive-record.json');
  if (fs.existsSync(existingRecord)) {
    const audit = runAudit();
    if (!audit.passed) out({ closed: false, reason: 'audit_not_passed', audit }, 1);
    state.phase = 'closed';
    state.status = 'completed';
    state.active = false;
    state.nextAction = 'feature_closed';
    state.updatedAt = new Date().toISOString();
    writeJson(statePath, state);
    out({ closed: true, feature: state.feature, archive: relative(existingRecord), audit: audit.evidence });
  }
  const current = archiveProposal();
  if (!current.ok) out({ closed: false, ...current }, 1);
  const proposalPath = path.join(validationDir, 'archive-proposal.json');
  const stored = fs.existsSync(proposalPath) ? JSON.parse(fs.readFileSync(proposalPath, 'utf8')) : null;
  if (!current.noCapabilityChange && (!stored || stored.proposalHash !== current.proposalHash)) {
    if (args.includes('--user-confirmed')) out({ closed: false, reason: 'archive_proposal_changed' }, 1);
    const saved = saveProposal(current);
    state.phase = 'ready_to_close';
    state.status = 'waiting_for_human';
    state.nextAction = 'confirm_archive_proposal_then_run_spec_close';
    state.updatedAt = saved.value.proposedAt;
    writeJson(statePath, state);
    out({
      closed: false,
      outcome: 'waiting_for_human',
      reason: 'archive_approval_required',
      proposal: relative(saved.file),
      proposalHash: current.proposalHash,
      target: current.target,
      proposedAppend: current.proposedAppend
    });
  }
  if (!current.noCapabilityChange && !args.includes('--user-confirmed')) {
    out({
      closed: false,
      outcome: 'waiting_for_human',
      reason: 'archive_approval_required',
      proposal: relative(proposalPath),
      proposalHash: current.proposalHash,
      target: current.target,
      proposedAppend: current.proposedAppend
    });
  }
  const applied = applyArchive(current);
  if (!applied.ok) out({ closed: false, ...applied }, 1);
  const audit = runAudit();
  if (!audit.passed) out({ closed: false, reason: 'audit_not_passed', audit }, 1);
  state.phase = 'closed';
  state.status = 'completed';
  state.active = false;
  state.nextAction = 'feature_closed';
  state.updatedAt = new Date().toISOString();
  writeJson(statePath, state);
  out({ closed: true, feature: state.feature, archive: applied.record, audit: audit.evidence });
}

out({ ok: false, reason: 'unknown_command' }, 2);

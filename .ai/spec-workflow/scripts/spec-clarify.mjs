#!/usr/bin/env node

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

const requiredSpecSections = [
  '背景',
  '目标',
  '非目标',
  '用户与调用方',
  '业务规则',
  '异常与边界',
  '兼容性与迁移',
  '验收标准',
  '延期项',
  '能力 Delta'
];

function parseArgs() {
  const args = process.argv.slice(2);
  const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  return {
    state: option('state'),
    projectRoot: path.resolve(option('project-root') ?? process.cwd())
  };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function headings(markdown) {
  return [...markdown.matchAll(/^##\s+(.+?)\s*$/gmu)].map((match) =>
    match[1].replace(/^\d+(?:\.\d+)*\.?\s*/u, '').trim()
  );
}

function hasMeaningfulContent(markdown, heading) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const expression = new RegExp(
    `^##\\s+(?:\\d+(?:\\.\\d+)*\\.?\\s*)?${escaped}\\s*$`,
    'mu'
  );
  const match = expression.exec(markdown);
  if (!match) return false;
  const remainder = markdown.slice(match.index + match[0].length);
  const nextHeading = remainder.search(/^##\s+/mu);
  const section = nextHeading >= 0 ? remainder.slice(0, nextHeading) : remainder;
  const content = section
    .replace(/<!--[\s\S]*?-->/gu, '')
    .replace(/^[\s|:\-]+$/gmu, '')
    .trim();
  return content.length > 0;
}

function parseClarifyRows(markdown) {
  return markdown
    .split(/\r?\n/u)
    .filter((line) => /^\|.+\|$/u.test(line))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
    .filter((cells) => cells.length >= 5)
    .filter(([id]) => !['ID', '---'].includes(id) && !/^[-:]+$/u.test(id))
    .map(([id, question, recommendation, type, confirmation]) => ({
      id,
      question,
      recommendation,
      type,
      confirmation,
      resolved:
        type === 'resolved' ||
        (confirmation.length > 0 && !/待填写|未确认|⬜/u.test(confirmation))
    }));
}

const options = parseArgs();
if (!options.state) {
  console.error(JSON.stringify({ ready: false, reason: 'state_required' }));
  process.exit(2);
}

const statePath = path.resolve(options.projectRoot, options.state);
let state;
try {
  state = readJson(statePath);
} catch (error) {
  console.error(JSON.stringify({ ready: false, reason: 'state_read_failed', details: [String(error)] }));
  process.exit(1);
}
if (!validate(state)) {
  console.error(JSON.stringify({ ready: false, reason: 'state_invalid', details: validate.errors }));
  process.exit(1);
}

const specPath = path.resolve(options.projectRoot, state.artifacts.spec.path);
const clarifyArtifact = state.artifacts.clarify;
const structuralGaps = [];
if (!fs.existsSync(specPath)) structuralGaps.push({ artifact: 'spec', issue: 'missing' });

const spec = fs.existsSync(specPath) ? fs.readFileSync(specPath, 'utf8') : '';
const presentHeadings = headings(spec);
for (const section of requiredSpecSections) {
  if (!presentHeadings.includes(section)) structuralGaps.push({ artifact: 'spec', section, issue: 'missing_section' });
  else if (!hasMeaningfulContent(spec, section)) {
    structuralGaps.push({ artifact: 'spec', section, issue: 'empty_section' });
  }
}

let clarifyRows = [];
if (state.profile === 'full') {
  if (!clarifyArtifact?.path) structuralGaps.push({ artifact: 'clarify', issue: 'missing_path' });
  else {
    const clarifyPath = path.resolve(options.projectRoot, clarifyArtifact.path);
    if (!fs.existsSync(clarifyPath)) structuralGaps.push({ artifact: 'clarify', issue: 'missing' });
    else clarifyRows = parseClarifyRows(fs.readFileSync(clarifyPath, 'utf8'));
  }
}

const blocking = clarifyRows.filter((row) => row.type === 'blocking' && !row.resolved);
const nonBlocking = clarifyRows.filter((row) => row.type === 'non_blocking' && !row.resolved);
const deferred = clarifyRows.filter((row) => row.type === 'deferred' && !row.resolved);
const ready = structuralGaps.length === 0 && blocking.length === 0;

console.log(
  JSON.stringify(
    {
      ready,
      feature: state.feature,
      structuralGaps,
      blockedBy: blocking.map((row) => row.id),
      questions: { blocking, nonBlocking, deferred },
      recommendation: ready
        ? 'request_clarify_approval'
        : blocking.length > 0
          ? 'wait_for_blocking_answers'
          : 'complete_spec_structure',
      humanReview: [
        '目标、非目标和调用方是否符合真实需求',
        '业务规则、异常和兼容性是否存在语义遗漏',
        '验收标准是否足以判断需求完成',
        '能力 Delta 是否正确指向当前能力文档'
      ]
    },
    null,
    2
  )
);

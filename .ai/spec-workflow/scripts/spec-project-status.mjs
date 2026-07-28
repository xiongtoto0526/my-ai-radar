#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const Ajv = require('ajv');
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(fs.readFileSync(path.join(scriptDir, '../state.schema.json'), 'utf8'));
const validate = new Ajv({ allErrors: true, jsonPointers: true, format: 'full' }).compile(schema);
const args = process.argv.slice(2);
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const projectRoot = path.resolve(option('project-root') ?? process.cwd());
const sprintRoot = path.resolve(projectRoot, option('root') ?? 'sprints');
const staleDays = Number(option('stale-days') ?? 30);
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function findStates(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(root, entry.name);
    return entry.isDirectory() ? findStates(target) : entry.name === 'state.json' ? [target] : [];
  });
}
const damaged = [];
const features = [];
for (const stateFile of findStates(sprintRoot).sort()) {
  let state;
  try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); }
  catch (error) { damaged.push({ source: path.relative(projectRoot, stateFile), reason: 'invalid_json', details: String(error) }); continue; }
  if (!validate(state)) {
    damaged.push({ source: path.relative(projectRoot, stateFile), reason: 'schema_invalid', details: validate.errors });
    continue;
  }
  const tasks = state.artifacts.tasks.files.map((artifact) => {
    const file = path.resolve(projectRoot, artifact.path);
    if (!fs.existsSync(file)) return { source: artifact.path, status: 'missing', cycleTimeMs: null };
    const body = fs.readFileSync(file, 'utf8');
    const started = body.match(/Started At：(.+?)(?:　Completed At：|\n)/u)?.[1].trim();
    const completed = body.match(/Completed At：([^\n]+)/u)?.[1].trim();
    const startMs = started && started !== '—' ? Date.parse(started) : NaN;
    const completeMs = completed && completed !== '—' ? Date.parse(completed) : NaN;
    return {
      source: artifact.path,
      id: body.match(/^>\s*ID：(\S+)/mu)?.[1] ?? path.basename(file),
      status: body.match(/状态：([^\s]+)/u)?.[1] ?? 'unknown',
      cycleTimeMs: Number.isFinite(startMs) && Number.isFinite(completeMs) && completeMs >= startMs ? completeMs - startMs : null
    };
  });
  const drift = [];
  for (const [name, value] of Object.entries(state.artifacts)) {
    const artifacts = name === 'tasks' ? value.files : value ? [value] : [];
    for (const artifact of artifacts) {
      const file = path.resolve(projectRoot, artifact.path);
      if (!fs.existsSync(file)) drift.push({ artifact: name, source: artifact.path, issue: 'missing' });
      else if (artifact.sha256 && sha(file) !== artifact.sha256) drift.push({ artifact: name, source: artifact.path, issue: 'hash_mismatch' });
    }
  }
  const completed = tasks.filter((task) => ['completed', '✅'].includes(task.status)).length;
  const cycleValues = tasks.map((task) => task.cycleTimeMs).filter(Number.isFinite);
  features.push({
    feature: state.feature,
    source: path.relative(projectRoot, stateFile),
    phase: state.phase, status: state.status,
    taskProgress: { completed, total: tasks.length },
    tasks,
    blockedBy: state.blockedBy,
    waitingForHuman: state.status === 'waiting_for_human',
    stale: state.active && Date.now() - Date.parse(state.updatedAt) > staleDays * 86400000,
    validation: state.lastValidation ? { ...state.lastValidation, source: state.lastValidation.evidencePath } : null,
    validationMissing: ['verify', 'sync', 'review', 'ready_to_close', 'archive', 'closed'].includes(state.phase) && !state.lastValidation?.passed,
    drift,
    cycleTime: {
      measuredTasks: cycleValues.length,
      totalTasks: tasks.length,
      averageMs: cycleValues.length ? Math.round(cycleValues.reduce((a, b) => a + b, 0) / cycleValues.length) : null
    }
  });
}
console.log(JSON.stringify({
  generatedAt: new Date().toISOString(),
  sourceRoot: path.relative(projectRoot, sprintRoot),
  summary: {
    features: features.length,
    damaged: damaged.length,
    blocked: features.filter((feature) => feature.blockedBy.length || feature.status === 'blocked').length,
    waitingForHuman: features.filter((feature) => feature.waitingForHuman).length,
    stale: features.filter((feature) => feature.stale).length,
    drifted: features.filter((feature) => feature.drift.length).length
  },
  features,
  damaged
}, null, 2));

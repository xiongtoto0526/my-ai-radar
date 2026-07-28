#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Ajv = require('ajv');

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workflowRoot = path.resolve(scriptDir, '..');
const schemaPath = path.join(workflowRoot, 'state.schema.json');
const inputPath = process.argv[2];

if (!inputPath) {
  console.error('Usage: node .ai/spec-workflow/scripts/validate-state.mjs <state.json>');
  process.exit(2);
}

try {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const state = JSON.parse(fs.readFileSync(path.resolve(inputPath), 'utf8'));
  const ajv = new Ajv({ allErrors: true, jsonPointers: true, format: 'full' });
  const validate = ajv.compile(schema);

  if (!validate(state)) {
    console.error(JSON.stringify({ valid: false, errors: validate.errors }, null, 2));
    process.exit(1);
  }

  console.log(JSON.stringify({ valid: true, file: path.resolve(inputPath) }));
} catch (error) {
  console.error(
    JSON.stringify({
      valid: false,
      error: error instanceof Error ? error.message : String(error)
    })
  );
  process.exit(1);
}


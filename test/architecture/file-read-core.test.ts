// FILL-FROM-FILE A20: one file-reading core. A file becomes model content in
// exactly one place (packages/runtime/src/file-read.ts builds the parts; the
// Anthropic adapter alone turns a part into a provider block). A second
// builder -- the AI employee's S5b included -- extends this core instead.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { globSync } from 'node:fs';
import test from 'node:test';

const sources = globSync('{packages,apps}/*/src/**/*.ts');

const holders = (pattern: RegExp) =>
  sources.filter((file) => pattern.test(readFileSync(file, 'utf8'))).sort();

test('only the file-read core builds document or image parts from files', () => {
  assert.deepEqual(holders(/kind: 'document',/u), [
    'packages/runtime/src/file-read.ts',
  ]);
});

test('only the Anthropic adapter builds base64 provider content blocks', () => {
  assert.deepEqual(holders(/type: 'base64'/u), [
    'packages/operations-agent/src/anthropic-model.ts',
  ]);
});

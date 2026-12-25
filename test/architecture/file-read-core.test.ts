// FILL-FROM-FILE-2: one file-reading core. A file becomes model content in
// exactly one place, and one parser reads spreadsheets.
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

// The record import's CSV reader predates the core.
const scripts = globSync('{packages,apps}/*/src/**/*.{ts,mjs}');
const scriptHolders = (pattern: RegExp) =>
  scripts.filter((file) => pattern.test(readFileSync(file, 'utf8'))).sort();

// xlsx-writer.ts writes workbooks and reads none.
test('only the file-read core parses a workbook', () => {
  assert.deepEqual(scriptHolders(/sharedStrings|vbaProject|xl\/workbook/u), [
    'packages/runtime/src/file-table.mjs',
    'packages/runtime/src/xlsx-writer.ts',
  ]);
});

test('only the file-read core and the record import read CSV', () => {
  assert.deepEqual(scriptHolders(/function\s+read\w*Csv\w*\s*\(/u), [
    'packages/postgres-provider/src/record-import-csv.ts',
    'packages/runtime/src/file-table.mjs',
  ]);
});

// The compiled start sends only TypeScript to dist: a plain module imported by
// a relative path would be looked for beside the compiled file, where it is not.
test('no compiled module imports a plain .mjs by a relative path', () => {
  assert.deepEqual(
    holders(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+'\.[^']*\.mjs'/mu),
    [],
  );
});

test('the fill route invokes no operation: it can propose, never save', () => {
  assert.doesNotMatch(
    readFileSync('apps/web/src/form-fill.ts', 'utf8'),
    /\.invoke\(|issueInvocation|issueConfirmation/u,
  );
});

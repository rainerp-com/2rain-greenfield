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

// FILL-FROM-FILE s2a (A20): one spreadsheet parser. CSV and XLSX bytes become
// tables in packages/runtime/src/file-table.mjs only; the form fill, AI-IMPORT
// (AIM-1a) and every-type import (INT-4) read its FileTable. The record
// import's CSV reader predates it (E18); INT-4 moves it onto the FileTable.
const scripts = globSync('{packages,apps}/*/src/**/*.{ts,mjs}');
const scriptHolders = (pattern: RegExp) =>
  scripts.filter((file) => pattern.test(readFileSync(file, 'utf8'))).sort();

test('only the file-read core parses a workbook', () => {
  assert.deepEqual(scriptHolders(/sharedStrings|vbaProject|xl\/workbook/u), [
    'packages/runtime/src/file-table.mjs',
  ]);
});

test('only the file-read core and the record import read CSV', () => {
  assert.deepEqual(scriptHolders(/function\s+read\w*Csv\w*\s*\(/u), [
    'packages/postgres-provider/src/record-import-csv.ts',
    'packages/runtime/src/file-table.mjs',
  ]);
});

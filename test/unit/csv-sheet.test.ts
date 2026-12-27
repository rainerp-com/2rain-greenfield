/**
 * LEDGER-FILE-1: how a cell of a file is written. Everything is invented.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { csvCell, csvSheet } from '../../apps/web/src/list-declaration.js';

test('a cell never starts a formula, and a negative amount stays a number', () => {
  for (const text of ['=A1', '+1x', '-x', '@x', '\tx', '-', '-1.', '-1+2'])
    assert.equal(
      csvCell(text),
      `'${text}`,
      `${JSON.stringify(text)} could become a formula`,
    );
  // `csvCell` alone takes every cell for text; `csvSheet` knows a figure.
  assert.equal(csvCell('-5.00'), "'-5.00");
  assert.equal(
    csvSheet([
      ['-5.00', '0.00', '12', '=1+1', '-1+2', '2026-01-31', 'a, "b"'],
      ['+7.00', '-5.00\n', '1,234.50'],
    ]),
    `-5.00,0.00,12,'=1+1,'-1+2,2026-01-31,"a, ""b"""\r\n'+7.00,"'-5.00\n","1,234.50"\r\n`,
  );
});

test('the whole ledger is offered nowhere until the shared act carries it', () => {
  for (const root of ['pilot-composition-root.ts', 'composition-root.ts'])
    assert.doesNotMatch(
      readFileSync(`apps/api/src/${root}`, 'utf8'),
      /ledgerFiles/u,
    );
});

/**
 * PROOF-2, SCENARIOS-HIRE.md: scenarios that no change of Customize sets up
 * today, each with the words it is refused in. The cure turns the test over.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { moveId } from '../helpers/move-number-fixture.js';
import { hireSteps, hireType, INVOICE } from '../helpers/proof-hire-designs.js';
import { entity } from '../helpers/proof-names.js';
import {
  tryStepsOn,
  threeInOneInitial,
  type Step,
} from '../helpers/three-in-one-setup.js';

const taxed: Step = {
  name: 'The hire invoice is taxed',
  draft: () => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: entity(INVOICE),
    lineExemptions: true,
  }),
};
const HIRES = hireSteps([hireType('Hires')]);

test('S34: an invoice that rent is billed on can be taxed', () => {
  // Cured by SALES-TAX-T3A: what was refused here compiles, also with a second
  // price rule onto an invoice that is taxed already. The figures by the code
  // of each line are in `proof2-cured`, those of drafted rent in
  // `sales-tax-amounts`.
  assert.ok(threeInOneInitial([...HIRES, taxed]));
  const both = hireSteps([hireType('Hires'), hireType('More hires')]);
  const second = both.slice(HIRES.length);
  const { failed } = tryStepsOn(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Record<string, unknown>,
    [...HIRES, taxed, ...second],
  );
  assert.deepEqual(failed, []);
});

test('S34, S36: one page enters tax codes and registrations', () => {
  const files = (folder: string): string[] =>
    readdirSync(folder).flatMap((name) => {
      const path = join(folder, name);
      if (name === 'node_modules' || name === 'dist') return [];
      return statSync(path).isDirectory()
        ? files(path)
        : /\.tsx?$/u.test(name)
          ? [path]
          : [];
    });
  // SALES-TAX-T2: "Sales tax", closed in the real sign-in until it is opened.
  assert.deepEqual(
    [...files('apps'), ...files('packages')].filter(
      (path) =>
        !path.endsWith('tax-catalog.ts') &&
        /PostgresTaxCatalog/u.test(readFileSync(path, 'utf8')),
    ),
    ['packages/postgres-provider/src/tax-settings-page.ts'],
  );
});

test('S41: a hire has its quote number when it is made, and its contract number when it is agreed', () => {
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const number = (label: string, prefix: string, action?: string): Step => ({
    name: label,
    draft: (authored) => ({
      kind: 'declareNumbering',
      entity: entity('custom_hires'),
      label,
      prefix,
      start: '1',
      ...(action
        ? { onMoves: [moveId(authored, 'custom_hires', action)] }
        : { earlier: 'inOrder' }),
    }),
  });
  const quote = number('Quote number', 'Q');
  assert.deepEqual(tryStepsOn(shipped, [...HIRES, quote]).failed, []);
  // SMALL-GAPS-275: the contract's own number comes with the action.
  assert.deepEqual(
    tryStepsOn(shipped, [
      ...HIRES,
      quote,
      number('Contract number', 'C', 'Agree'),
    ]).failed,
    [],
  );
  // Two numbers at the first save are still refused.
  const { failed } = tryStepsOn(shipped, [
    ...HIRES,
    quote,
    number('Contract number', 'C'),
  ]);
  assert.deepEqual(
    failed.map(({ name }) => name),
    ['Contract number'],
  );
  assert.match(failed[0]!.why, /number/iu);
});

/**
 * PROOF-2, SCENARIOS-HIRE.md: scenarios that no change of Customize sets up
 * today, each with the words it is refused in. The cure turns the test over.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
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

test('S34, S36: an invoice that rent is billed on cannot be taxed', () => {
  assert.throws(
    () => threeInOneInitial([...HIRES, taxed]),
    /BILLING_DRAFT_TARGET_INVALID: every component on a taxed document names a tax code/u,
  );
  // And a price rule onto an invoice that is taxed already asks for a code the
  // price form has no place for.
  const both = hireSteps([hireType('Hires'), hireType('More hires')]);
  const second = both.slice(HIRES.length);
  const { failed } = tryStepsOn(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Record<string, unknown>,
    [...HIRES, taxed, ...second],
  );
  assert.deepEqual(failed, [
    {
      name: 'More hires: price rule',
      why: 'Hire invoice is taxed: choose a tax code for more_hires_rate.',
    },
  ]);
});

test('S34, S36: no page and no operation enters a tax code or a registration', () => {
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
  assert.deepEqual(
    [...files('apps'), ...files('packages')].filter(
      (path) =>
        !path.endsWith('tax-catalog.ts') &&
        /PostgresTaxCatalog/u.test(readFileSync(path, 'utf8')),
    ),
    [],
    'something serves the tax catalogue now: run S34 and S36 on a database',
  );
});

test('S41: a hire cannot give itself a number; only money documents have one', () => {
  const parsed = parseCustomizationPatch({
    kind: 'addField',
    entity: entity('custom_hires'),
    field: { label: 'Contract number', type: 'documentNumber', prefix: 'C' },
  });
  assert.equal(parsed.status, 'invalid');
  assert.match(
    JSON.stringify(parsed),
    /field\.type: Invalid option: expected one of /u,
  );
});

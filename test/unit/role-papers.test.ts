/**
 * ROLE-PDF-1: which papers may stand beside a role that does not see a field,
 * or sees only its own records. Everything a paper prints of its own record is
 * asked when it is made and opened; what it reads elsewhere is refused still.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  ROLE_PAPERS_OPERATION_READER,
} from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { roleReadLines } from '../../packages/customization/src/role-read-words.js';
import { documentOffers } from '../../packages/customization/src/targets.js';
import {
  entity,
  field,
  HIRE,
  NS,
  PAPER_TYPES,
  paperOf,
  QUOTE,
  relation,
  SHEET,
  TECHNICIAN,
} from '../helpers/role-papers-design.js';

type Authored = Parameters<typeof applyCustomizationPatches>[0];
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Authored;
const change = (from: Authored, ...patches: readonly unknown[]) => {
  let at = from;
  for (const patch of patches) {
    const parsed = parseCustomizationPatch(patch);
    assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    const applied = applyCustomizationPatches(
      at,
      [parsed.patch],
      undefined,
      true,
    );
    if (applied.status !== 'applied') throw new Error(JSON.stringify(applied));
    at = applied.authored as Authored;
  }
  return at;
};
const typed = change(base, { kind: 'changeSet', patches: PAPER_TYPES });
const paper = (of: string, edit: object) =>
  paperOf(
    documentOffers(catalogDefinition(typed as never) as never)
      .documentTemplateTargets ?? [],
    of,
    edit,
  );
const quote = paper('hire', QUOTE);
const sheet = paper('job', SHEET);
const clerk = {
  kind: 'saveStaffRole',
  role: {
    roleKey: 'clerk',
    label: 'Clerk',
    applicationPermissions: HIRE.map((one) => `${NS}permission.${one}_read`),
  },
};
const hides = (hidden: string, of = 'hire') => ({
  kind: 'declareRoleReads',
  roleKey: 'clerk',
  entity: entity(of),
  hiddenFields: [hidden],
});
const reader = (authored: Authored) =>
  postingOperationReaderFloors(
    normalizeApplicationPackage(authored as never),
  )[0] ?? 0;

test('a printed field may be hidden from a role, in both orders, and an older runtime does not open it', () => {
  const price = hides(field('hire_price'));
  const before = change(typed, quote, clerk);
  assert.ok(reader(before) < ROLE_PAPERS_OPERATION_READER);
  const after = change(before, price);
  assert.equal(reader(after), ROLE_PAPERS_OPERATION_READER);
  assert.equal(
    reader(change(typed, clerk, price, quote)),
    ROLE_PAPERS_OPERATION_READER,
  );
  // A line's amount as well as the record's own.
  change(before, hides(field('hire_lines_rate'), 'hire_lines'));
  const said = roleReadLines(before, after).join(' ');
  assert.match(
    said,
    /A paper that prints “Price” is neither made nor opened by this role, the earlier ones included\./u,
  );
  // Where no paper prints it, nothing is said of one.
  assert.doesNotMatch(
    roleReadLines(change(typed, clerk), change(typed, clerk, price)).join(' '),
    /A paper that prints/u,
  );
});

test('the number a paper is filed under stays seen: it stands in the name of the file', () => {
  const noted = paper('hire', { ...QUOTE, identityField: field('hire_note') });
  assert.throws(
    () => change(typed, noted, clerk, hides(field('hire_note'))),
    /a printed paper \(“Quote”\) would still show it/u,
  );
});

test('a paper of own records stands beside them; one that reaches others is refused', () => {
  const own = change(typed, sheet, ...TECHNICIAN);
  assert.equal(reader(own), ROLE_PAPERS_OPERATION_READER);
  change(typed, ...TECHNICIAN, sheet);
  const reaches = paper('job', {
    ...SHEET,
    fields: [...SHEET.fields, `${relation('job_hire')}>${field('hire_name')}`],
  });
  for (const both of [
    [reaches, ...TECHNICIAN],
    [...TECHNICIAN, reaches],
  ])
    assert.throws(
      () => change(typed, ...both),
      /cannot be kept to its own records of Job: a printed paper/u,
    );
});

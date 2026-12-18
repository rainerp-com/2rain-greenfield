/**
 * UNIVERSAL-CALCULATIONS-2: the one derived-value language reaches beyond
 * the record and its header. (a) a formula reads a number of the record a
 * link of its record points to: `[Client].[Discount percent]`, typed in the
 * Customize formula editor, placed through `addDerivedValue`, drafted by the
 * AI through the same member. Silent-harm claims carry expected-red
 * controls (test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  declaresLinkReads,
  LINK_READ_OPERATION_READER,
} from '../../packages/canonical-model/src/header-reads.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindLineTotals,
  evaluateDerivedChain,
} from '../../packages/canonical-model/src/line-totals.js';
import {
  classifyLinkDependents,
  linkSetMayBeEmitted,
} from '../../packages/canonical-model/src/link-set-dependents.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  customizationTargets,
  formulaText,
  parseFormula,
  renderReleaseDiff,
  type DerivedValueTerm,
} from '../../packages/customization/src/index.js';
import { formulaFields } from '../../apps/web/src/customize-formula.js';
import type { Authored } from '../helpers/line-totals-fixture.js';
import {
  CURRENCY_CREATE_ONLY,
  HEADER_LIFECYCLE,
} from '../helpers/universal-calculations-fixture.js';
import {
  applyLinked,
  c,
  CLIENT_LINK,
  CONTRACT,
  h,
  HEADER_PICKER_2,
  linkedAuthored,
  linkedPatched,
  linkFormulaMember,
} from '../helpers/universal-calculations-2-fixture.js';

type Json = Record<string, unknown>;
const bind = (authored: Authored) =>
  bindLineTotals(normalizeApplicationPackage(authored));
const authored = linkedAuthored();
const bound = (() => {
  const result = bind(authored);
  assert.ok(result.status === 'bound', JSON.stringify(result));
  return result.binding;
})();

// -------------------------------------------------- (a) linked record reads

test('(a) the editor reads [Link].[Field] into a path through the link and prints it back', () => {
  const parsed = parseFormula(
    'round([Revenue] * [Client].[Rebate rate], 2, half_even)',
    HEADER_PICKER_2,
  );
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  const term = (parsed as { term: DerivedValueTerm }).term;
  assert.deepEqual((term as { operand: { right: unknown } }).operand.right, {
    kind: 'path',
    relationIds: [CLIENT_LINK],
    fieldId: c('rebate_rate'),
  });
  assert.equal(
    formulaText(term, HEADER_PICKER_2),
    'round([Revenue] * [Client].[Rebate rate], 2, half_even)',
  );
  const unknownLink = parseFormula('[Supplier].[Rebate rate]', HEADER_PICKER_2);
  assert.equal(unknownLink.status, 'refused');
  assert.match(
    (unknownLink as { message: string }).message,
    /There is no link named “Supplier”\. You can read through \[Client\]\./u,
  );
  const unknownField = parseFormula('[Client].[Credit]', HEADER_PICKER_2);
  assert.match(
    (unknownField as { message: string }).message,
    /The record \[Client\] points to has no number named “Credit”/u,
  );
});

test('(a) a formula reading a linked record takes rung 128 and binds; the chain evaluates', () => {
  assert.equal(declaresLinkReads(authored), true);
  assert.ok(
    postingOperationReaderFloors(authored).includes(LINK_READ_OPERATION_READER),
  );
  assert.ok(LINK_READ_OPERATION_READER <= OPERATION_READER_MAXIMUM);
  const values = evaluateDerivedChain([...bound.derived.get(CONTRACT)!], {
    [h('revenue')]: '1000.5',
    [c('discount_percent')]: '10',
    [c('rebate_rate')]: '0.0125',
  }).values;
  assert.equal(values[h('linked_discount')], '10');
  assert.equal(values[h('client_rebate')], '12.51');
});

test('(a) the link a formula reads gets no set-later operation: the read cannot go stale by relinking', () => {
  const classification = classifyLinkDependents(
    normalizeApplicationPackage(authored),
    CLIENT_LINK,
  );
  assert.equal(
    linkSetMayBeEmitted(classification),
    false,
    'a link a formula reads could be changed after create',
  );
});

test('(a) a path through a link to a field of another record type is refused by name', () => {
  const members = [
    HEADER_LIFECYCLE,
    CURRENCY_CREATE_ONLY,
    linkFormulaMember([
      CONTRACT,
      'Linked discount',
      '[Client].[Discount percent]',
    ]),
  ];
  const applied = applyLinked(members);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  // A path through a link to a field of another record type is refused.
  const wrong = applyLinked([
    CURRENCY_CREATE_ONLY,
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: CONTRACT,
      value: {
        kind: 'derived',
        fieldId: h('linked_discount'),
        expression: {
          kind: 'path',
          relationIds: [CLIENT_LINK],
          fieldId: h('hours'),
        },
      },
    },
  ]);
  const refused =
    wrong.status === 'applied'
      ? bind((wrong as { authored: Authored }).authored)
      : wrong;
  assert.equal(refused.status, 'refused', JSON.stringify(refused));
  assert.match(
    (refused as { message: string }).message,
    /Hours is not a field of the record this link points to\./u,
  );
});

test('(a) Customize offers the linked numbers to the editor and the AI drafter, and the review names the link', () => {
  const targets = customizationTargets(
    normalizeApplicationPackage(linkedPatched()) as never,
  );
  const contract = targets.validationTargets!.find(
    (target) => target.entityId === CONTRACT,
  )!;
  assert.deepEqual(
    contract.linkFields?.map(({ link, label }) => `${link}.${label}`),
    ['Client.Discount percent', 'Client.Rebate rate'],
  );
  const picker = formulaFields(contract).picker;
  assert.ok(
    picker.some(
      (entry) => entry.link === 'Client' && entry.label === 'Discount percent',
    ),
  );
  const before = applyLinked([HEADER_LIFECYCLE, CURRENCY_CREATE_ONLY]);
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: (before as { authored: Json }).authored as never,
    storage: [],
    to: authored as never,
  }).text;
  assert.match(
    text,
    /the “Discount percent” of the linked Client \(read when this record is saved\)/u,
  );
});

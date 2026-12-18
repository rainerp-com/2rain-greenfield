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
import {
  isPostedState,
  postedAmountRules,
} from '../../packages/canonical-model/src/posted-amounts.js';
import { OPERATION_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  customizationTargets,
  formulaText,
  parseFormula,
  renderReleaseDiff,
  type DerivedValueTerm,
  type FormulaAggregate,
} from '../../packages/customization/src/index.js';
import {
  formulaFields,
  formulaSubmission,
  NEW_VALUE,
} from '../../apps/web/src/customize-formula.js';
import type { Authored } from '../helpers/line-totals-fixture.js';
import {
  CURRENCY_CREATE_ONLY,
  FORMULAS,
  HEADER_LIFECYCLE,
  l,
  PARENT,
} from '../helpers/universal-calculations-fixture.js';
import {
  applyLinked,
  c,
  CLIENT,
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

// ------------------------------------------- (b) totals inside a formula

const contractTarget = () =>
  customizationTargets(
    normalizeApplicationPackage(linkedPatched()) as never,
  ).validationTargets!.find((target) => target.entityId === CONTRACT)!;
const clientTarget = () =>
  customizationTargets(
    normalizeApplicationPackage(linkedPatched()) as never,
  ).validationTargets!.find((target) => target.entityId === CLIENT)!;

/** Draft a formula through the editor's own submission, then apply it. */
const draftFormula = (
  target: ReturnType<typeof contractTarget>,
  fields: Record<string, string>,
) => {
  const result = formulaSubmission(target, { step: 'draft', ...fields });
  assert.equal(result.status, 'draft', JSON.stringify(result).slice(0, 600));
  return (result as { member: unknown }).member;
};

test('(b) the editor totals a collection inside a formula: one changeSet of a total and a derived total, sampled by the total', () => {
  const target = contractTarget();
  assert.ok(
    target.collections?.some(
      (entry) => entry.collection === 'Lines' && entry.label === 'Rental net',
    ),
  );
  const formula =
    'round(sum([Lines].[Rental net]) * (1 - [Commission rate]), 2, half_even)';
  const check = formulaSubmission(target, {
    step: 'check',
    fieldId: NEW_VALUE,
    newLabel: 'Net of commission',
    newScale: '2',
    formula,
    'sample:total:Sum of Rental net (Lines)': '300.05',
    [`sample:${h('commission_rate')}`]: '0.1',
  });
  assert.equal(check.status, 'form');
  // 300.05 x 0.9 = 270.045 -> half even 270.04
  assert.match(
    (check as { html: string }).html,
    /data-formula-sample="270\.04"/u,
  );
  const member = draftFormula(target, {
    fieldId: NEW_VALUE,
    newLabel: 'Net of commission',
    newScale: '2',
    formula,
  }) as { kind: string; patches: { value: Json }[] };
  assert.equal(member.kind, 'changeSet');
  assert.deepEqual(
    member.patches[0]!.value,
    {
      kind: 'total',
      label: 'Sum of Rental net (Lines)',
      relationId: PARENT,
      operator: 'sum',
      aggregandFieldId: l('rental_net'),
    },
    'the formula totals another column than the one named',
  );
  assert.equal(member.patches[1]!.value.kind, 'derivedTotal');
  const applied = applyLinked([
    HEADER_LIFECYCLE,
    CURRENCY_CREATE_ONLY,
    ...FORMULAS.map(linkFormulaMember),
    member,
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const result = bind((applied as { authored: Authored }).authored);
  assert.equal(result.status, 'bound', JSON.stringify(result));
  // A stored field cannot hold a formula over totals: the owner is told why.
  const stored = formulaSubmission(target, {
    step: 'draft',
    fieldId: h('hours'),
    formula: 'sum([Lines].[Rental net])',
  });
  assert.match(
    (stored as { html: string }).html,
    /A formula over totals is a new value of the record/u,
  );
});

test('(b) a total over the records linking to this one: count and sum on the client', () => {
  const target = clientTarget();
  const member = draftFormula(target, {
    fieldId: NEW_VALUE,
    newLabel: 'Hours per contract',
    newScale: '2',
    formula:
      'if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)',
  }) as { kind: string; patches: { value: Json }[] };
  assert.deepEqual(
    member.patches.map(
      ({ value }) => `${String(value.kind)}:${String(value.label)}`,
    ),
    [
      'total:Count of Rental contract',
      'total:Sum of Regular hours (Rental contract)',
      'derivedTotal:Hours per contract',
    ],
  );
  const applied = applyLinked([
    HEADER_LIFECYCLE,
    CURRENCY_CREATE_ONLY,
    ...FORMULAS.map(linkFormulaMember),
    member,
  ]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const result = bind((applied as { authored: Authored }).authored);
  assert.equal(result.status, 'bound', JSON.stringify(result));
  const text = formulaText(
    (member.patches[2]!.value as { expression: DerivedValueTerm }).expression,
    [],
    (
      parseFormula(
        'if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)',
        formulaFields(target).picker,
      ) as unknown as { aggregates: FormulaAggregate[] }
    ).aggregates,
  );
  assert.equal(
    text,
    'if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)',
  );
});

// ----------------------------- (d) posted amounts are a platform rule

test('(d) the platform reads each posted or issued document, and its lines, from the operation catalog', () => {
  const catalog = [
    {
      operationId: 'x:operation.slip_post',
      documentPosting: {
        header: { entity: 'x:entity.slip' },
        lines: { relation: 'x:relation.slip_line_parent' },
        state: {
          field: 'x:field.slip_state',
          from: 'x:state.draft',
          to: 'x:state.posted',
        },
      },
    },
    {
      operationId: 'x:operation.invoice_issue',
      openItem: {
        entityId: 'x:entity.invoice',
        stateFieldId: 'x:field.invoice_state',
        states: {
          draft: 'x:state.invoice_draft',
          open: 'x:state.invoice_open',
        },
        lines: {
          entityId: 'x:entity.invoice_line',
          relationId: 'x:relation.invoice_line_parent',
        },
      },
    },
    { operationId: 'x:operation.other' },
  ];
  const [slip] = postedAmountRules(catalog, 'x:entity.slip').filter(
    (rule) => rule.relationId === null,
  );
  assert.ok(slip, 'a posted document has no rule');
  assert.equal(isPostedState(slip, 'x:state.posted'), true);
  assert.equal(isPostedState(slip, 'x:state.draft'), false);
  assert.equal(isPostedState(slip, null), false);
  // A line follows its document through its link.
  assert.ok(
    postedAmountRules(catalog, 'x:entity.slip_line').some(
      (rule) => rule.relationId === 'x:relation.slip_line_parent',
    ),
  );
  const [invoice] = postedAmountRules(catalog, 'x:entity.invoice').filter(
    (rule) => rule.relationId === null,
  );
  assert.equal(
    isPostedState(invoice!, 'x:state.invoice_open'),
    true,
    'an issued open item would be recalculated',
  );
  assert.equal(isPostedState(invoice!, 'x:state.invoice_draft'), false);
  assert.deepEqual(
    postedAmountRules(catalog, 'x:entity.invoice_line').filter(
      (rule) => rule.relationId === 'x:relation.invoice_line_parent',
    ),
    [
      {
        relationId: 'x:relation.invoice_line_parent',
        stateFieldId: 'x:field.invoice_state',
        draft: 'x:state.invoice_draft',
      },
    ],
  );
  assert.deepEqual(
    postedAmountRules(catalog, 'x:entity.unrelated').filter(
      (rule) => rule.relationId === null,
    ),
    [],
  );
});

/**
 * CUSTOMER-TERMS-1: the days themselves, and the change in Customize that
 * offers them: where, what it adds, its refusals and sentences, and that the
 * form and the assistant propose the same.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  declaresDueTerms,
  dueDateOf,
  dueOrderWords,
  readDueAnswer,
  type DueTerms,
} from '../../packages/canonical-model/src/due-terms.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindOpenItems } from '../../packages/canonical-model/src/open-item.js';
import * as customization from '../../packages/customization/src/index.js';
import { dueTermsKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  dueTermsOffers,
  dueTermsSentences,
} from '../../packages/customization/src/due-terms-offers.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { BILL, INVOICE, MOVE_IN_STEPS } from '../helpers/move-in-design.js';
import { composeSteps, entity } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const { authored: plain } = composeSteps(MOVE_IN_STEPS.slice(0, -2));
const apply = (base: Row, ...patches: Row[]) =>
  customization.applyCustomizationPatches(
    base,
    patches.map((p) => customization.CustomizationPatchSchema.parse(p)),
    undefined,
    true,
  );
const applied = (base: Row, ...patches: Row[]): Row => {
  const result = apply(base, ...patches);
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
  return result.authored as Row;
};
const refused = (base: Row, patch: Row): string => {
  const result = apply(base, patch) as unknown as Row;
  assert.equal(result.status, 'refused');
  assert.equal(result.code, 'CUSTOMIZE_DUE_TERMS_INVALID');
  return String(result.message);
};
const says = (local: string, more: Row = {}) => ({
  kind: 'declareDueTerms',
  entity: entity(local),
  companyDays: '30',
  ...more,
});
const itemOf = (def: Row, local: string) =>
  (def.openItems as Row[]).find((i) => i.entityId === entity(local))!;
const termsOf = (def: Row, local: string) =>
  itemOf(def, local).dueTerms as DueTerms;

test('a day is counted from the document date', () => {
  const days = (count: number) => ({ kind: 'days', days: count }) as const;
  const month = { kind: 'endOfNextMonth' } as const;
  for (const [from, answer, due] of [
    ['2026-06-03', days(30), '2026-07-03'],
    ['2026-06-03', days(14), '2026-06-17'],
    ['2026-06-03', days(45), '2026-07-18'],
    ['2026-06-03', days(0), '2026-06-03'],
    ['2026-12-31', days(1), '2027-01-01'],
    ['2026-06-03', month, '2026-07-31'],
    ['2026-01-31', month, '2026-02-28'],
    ['2028-01-31', month, '2028-02-29'],
    ['2026-11-30', month, '2026-12-31'],
    ['2026-12-01', month, '2027-01-31'],
  ] as const)
    assert.equal(dueDateOf(from, answer), due);
});

test('nothing filled in is no answer, 0 is one, and two answers are none', () => {
  assert.deepEqual(readDueAnswer(null, null), { status: 'none' });
  assert.deepEqual(readDueAnswer(null, false), { status: 'none' });
  assert.deepEqual(readDueAnswer(0, null), {
    status: 'said',
    answer: { kind: 'days', days: 0 },
  });
  assert.equal(readDueAnswer('14', true).status, 'both');
  for (const bad of ['-1', '3651', '99999'])
    assert.equal(readDueAnswer(bad, null).status, 'range', bad);
});

test('today: an invoice cannot start with the days of its customer', () => {
  const rate = { label: 'Agreed days', type: 'number' };
  const invoice = entity(INVOICE);
  const fielded = applied(
    plain,
    { kind: 'addField', entity: 'northstar.app:entity.party', field: rate },
    { kind: 'addField', entity: invoice, field: rate },
  );
  const link = itemOf(fielded, INVOICE).counterpartyRelationId as string;
  const result = apply(fielded, {
    kind: 'declareStartingValue',
    entity: invoice,
    fieldId: `northstar.app:field.${INVOICE}_agreed_days`,
    from: `${link} northstar.app:field.custom_party_agreed_days`,
  }) as unknown as Row;
  assert.equal(result.status, 'refused');
  assert.match(
    String(result.message),
    /made from what is billed; let the field start on the record that is billed/u,
  );
});

test('it brings its own fields, on a built-in customer too', () => {
  const live = applied(plain, says(INVOICE));
  const terms = termsOf(live, INVOICE);
  assert.equal(terms.counterparty.entityId, 'northstar.app:entity.party');
  assert.deepEqual(terms.company, { kind: 'days', days: 30 });
  const labels = (live.fields as Row[])
    .filter((f) =>
      [
        terms.counterparty.daysFieldId,
        terms.counterparty.endOfNextMonthFieldId,
        itemOf(live, INVOICE).dueDateFieldId,
      ].includes(String(f.fieldId)),
    )
    .map((f) => f.label)
    .sort();
  assert.deepEqual(labels, [
    'Days to pay',
    'Due at the end of the next month',
    'Due date',
  ]);
  // Bills use the same two of the one record type.
  const both = applied(
    live,
    says(BILL, { companyDays: undefined, companyEnd: 'yes' }),
  );
  assert.deepEqual(termsOf(both, BILL).counterparty, {
    ...terms.counterparty,
    name: 'Supplier',
  });
  assert.equal(terms.counterparty.name, 'Customer');
  assert.match(
    dueTermsSentences(plain, live).join(' '),
    /“Payment terms”, which the ready-made Customer has already, is not read\./u,
  );
  // Only Issue of that type carries it, and an older runtime refuses it.
  const revision = normalizeApplicationPackage(live);
  const bound = bindOpenItems(revision);
  assert.ok(bound.status === 'bound');
  const carrying = [...bound.binding.operations].filter(
    ([, one]) => 'dueTerms' in one,
  );
  assert.deepEqual(
    carrying.map(([id]) => id),
    [`northstar.app:operation.${INVOICE}_action_issue`],
  );
  assert.ok(declaresDueTerms(revision));
  assert.ok(!declaresDueTerms(normalizeApplicationPackage(plain)));
});

test('naming it again changes it, and it can be taken off', () => {
  const live = applied(plain, says(INVOICE));
  assert.match(refused(live, says(INVOICE)), /already due this way/u);
  const fields = (live.fields as Row[]).length;
  const more = applied(live, says(INVOICE, { companyDays: '45' }));
  assert.equal((more.fields as Row[]).length, fields);
  assert.match(
    dueTermsSentences(live, more).join('\n'),
    /now gets its “Due date” when it is issued\..*else the company \(45 days for every company here\)\. Before: .*\(30 days for every company here\)\./u,
  );
  const off = applied(more, {
    kind: 'declareDueTerms',
    entity: entity(INVOICE),
    remove: 'yes',
  });
  assert.equal(itemOf(off, INVOICE).dueTerms, undefined);
  assert.ok(itemOf(off, INVOICE).dueDateFieldId);
  assert.match(
    dueTermsSentences(more, off).join('\n'),
    /no longer gets a due date.*Those issued keep theirs/u,
  );
});

test('what cannot be is refused in words', () => {
  for (const [patch, words] of [
    [says(INVOICE, { companyEnd: 'yes' }), /one of the two/u],
    [says(INVOICE, { companyDays: undefined }), /one of the two/u],
    [says(INVOICE, { companyDays: '3651' }), /At most 3650/u],
    [
      says('custom_customer_credits'),
      /A credit note, a deposit or money paid back has no days to pay/u,
    ],
    [says('custom_customer_payments'), /has no days to pay/u],
    [
      says(INVOICE, { partyDays: 'northstar.app:field.party_name' }),
      /whole-number field/u,
    ],
    [
      says(INVOICE, { orders: ['northstar.app:entity.party new'] }),
      /listed records/u,
    ],
    [
      { kind: 'declareDueTerms', entity: entity(INVOICE), remove: 'yes' },
      /no days to pay to take off/u,
    ],
  ] as const)
    assert.match(refused(plain, patch), words);
  const offered = dueTermsOffers(plain).map((o) => o.entityId);
  assert.ok(offered.includes(entity(INVOICE)));
  assert.ok(offered.includes(entity(BILL)));
  assert.ok(!offered.some((id) => /credit|payment/u.test(id)), offered.join());
});

test('an order is asked before the customer', () => {
  const offer = dueTermsOffers(plain).find(
    (o) => o.entityId === entity(INVOICE),
  )!;
  assert.ok(offer.orders.length, 'no record this is made from is offered');
  const live = applied(
    plain,
    says(INVOICE, { orders: [offer.orders[0]!.value] }),
  );
  const terms = termsOf(live, INVOICE);
  assert.equal(terms.orders?.length, 1);
  assert.match(
    dueOrderWords(terms),
    /^the date typed on the draft itself, else the .+ it is made from, else the Customer, else the company \(30 days for every company here\)$/u,
  );
});

test('the form and the assistant propose the same; it waits for its own review', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(plain) as never,
  );
  const offers = customization.changeKindOffers(dueTermsKind, targets);
  const offer = offers.find(
    (o) => (o as { entityId: string }).entityId === entity(INVOICE),
  );
  const input = customization.changeKindFormInput(dueTermsKind, offer, {
    companyDays: '30',
  });
  assert.deepEqual(input, says(INVOICE, { orders: [] }));
  const [built] = customization.changeKindMembers(dueTermsKind, input, targets);
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareDueTerms'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-due-terms',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(answers.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Invoices are due after 30 days unless the customer has other days',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareDueTerms'));
});

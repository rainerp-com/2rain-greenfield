/**
 * ACCRUE-1: what is expected, as Customize, the assistant and the approver see
 * it. A company that did not ask for it keeps every byte and is offered no list.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import {
  NO_BILL_YET_OPERATION_READER,
  noBillYetProblem,
} from '../../packages/canonical-model/src/no-bill-yet.js';
import { NO_BILL_YET_SOURCE } from '../../packages/canonical-model/src/no-bill-yet-source.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  noBillYetKind,
  noBillYetOffers,
  noBillYetSentences,
} from '../../packages/customization/src/change-kinds/declare-no-bill-yet.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { STAFF_KINDS_AFTER_OWN_REVIEW } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { applied } from '../helpers/books-ask-design.js';
import { markedDesign } from '../helpers/result-marks-design.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const KILN = `${NS}:entity.custom_kiln_report`;
const kiln = (local: string) => `${NS}:field.custom_kiln_report_${local}`;
/** Bills of made-up types, and a report of one no code names. */
const base = (): Json =>
  applied(markedDesign('bill').authored as never, [
    {
      kind: 'addRecordType',
      label: 'Kiln report',
      companyOwnership: 'entityOwned',
      fields: [
        { type: 'text', label: 'Name' },
        { type: 'date', label: 'Read on' },
        { type: 'date', label: 'Sent on' },
      ],
    },
  ]) as Json;
const BOOKS = { kind: 'declareNoBillYet', label: 'Monthly bills' };
const REPORT = {
  kind: 'declareNoBillYet',
  label: 'Kiln reports',
  entity: KILN,
  day: kiln('read_on'),
};
const outcome = (...patches: readonly Json[]) =>
  applyCustomizationPatches(
    base() as never,
    patches.map((patch) => CustomizationPatchSchema.parse(patch)),
  );
const refused = (...patches: readonly Json[]): string => {
  const done = outcome(...patches);
  assert.equal(done.status, 'refused');
  assert.equal(
    (done as { code: string }).code,
    'CUSTOMIZE_NO_BILL_YET_INVALID',
  );
  return (done as { message: string }).message;
};
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never) as never;
const offersList = (source: Json) => {
  const found = engineCatalogue(normal(source));
  assert.deepEqual(found.problems, []);
  return found.sources.get(NO_BILL_YET_SOURCE);
};

void test('a rule is added, changed and taken off by its name, and leaves no trace', () => {
  const before = base();
  const on = applied(before as never, [BOOKS, REPORT]) as Json;
  assert.deepEqual(
    (on.noBillYetRules as Json[]).map(({ label, months, least, stopAfter }) => [
      label,
      months,
      least,
      stopAfter,
    ]),
    [
      ['Monthly bills', 6, 5, 2],
      ['Kiln reports', 6, 5, 2],
    ],
  );
  const changed = applied(on as never, [
    { ...REPORT, months: '3', least: '3' },
  ]);
  const [, report] = changed.noBillYetRules as Json[];
  assert.deepEqual([report!.months, report!.least], [3, 3]);
  const off = applied(changed, [
    { ...BOOKS, remove: 'yes' },
    { kind: 'declareNoBillYet', label: 'Kiln reports', remove: 'yes' },
  ]);
  assert.deepEqual(off, before);
  assert.deepEqual(on.permissions, before.permissions);
  assert.deepEqual(on.operations, before.operations);
  assert.ok(
    !postingOperationReaderFloors(normal(before)).includes(
      NO_BILL_YET_OPERATION_READER,
    ),
  );
  assert.ok(
    postingOperationReaderFloors(normal(on)).includes(
      NO_BILL_YET_OPERATION_READER,
    ),
  );
});

void test('without a rule no list is offered; with one it rests on everything it is worked out from', () => {
  assert.equal(offersList(base()), undefined);
  const source = offersList(applied(base() as never, [BOOKS, REPORT]) as Json)!;
  assert.deepEqual(
    source.parts.map(({ label }) => label),
    ['Kiln reports', 'Monthly bills'],
  );
  for (const { rests } of source.parts)
    assert.deepEqual(rests.wholeQueryIds, rests.queryIds);
  const [report, books] = source.parts;
  // Each row says what was drafted for it: the journal and its lines.
  assert.deepEqual(report!.rests.queryIds, [
    `${NS}:query.bookkeeping_draft_line_list`,
    `${NS}:query.bookkeeping_draft_list`,
    `${NS}:query.custom_kiln_report_list`,
  ]);
  for (const local of [
    'custom_fee_note_list',
    'custom_credit_note_list',
    'custom_account_list',
    'bookkeeping_draft_list',
  ])
    assert.ok(books!.rests.queryIds.includes(`${NS}:query.${local}`), local);
  // Where only reports are missed nothing can be drafted.
  const [alone] = offersList(
    applied(base() as never, [REPORT]) as Json,
  )!.ready!;
  assert.deepEqual(
    alone!.buttons!.map(({ does }) => does),
    ['answerNoBillYet', 'sayNoBillYet'],
  );
});

const WORK = `${NS}:entity.custom_glaze_job`;
const glaze = (local: string) => `${NS}:field.custom_glaze_job_${local}`;
/** Work that is done outside, and a bill whose lines name it. */
const withWork = (): Json =>
  applied(base() as never, [
    {
      kind: 'addRecordType',
      label: 'Glaze job',
      companyOwnership: 'entityOwned',
      fields: [
        { type: 'text', label: 'Name' },
        { type: 'date', label: 'Finished on' },
        { type: 'decimal', label: 'Hours', scale: 2 },
        {
          type: 'money',
          label: 'Rate',
          currency: { kind: 'fixed', code: 'CAD' },
        },
      ],
    },
    {
      kind: 'addLink',
      entity: WORK,
      label: 'Done by',
      target: `${NS}:entity.custom_account`,
    },
    {
      kind: 'addLink',
      entity: `${NS}:entity.custom_fee_note_lines`,
      label: 'Glaze job',
      target: WORK,
    },
    {
      kind: 'addField',
      entity: `${NS}:entity.custom_fee_note`,
      field: { type: 'date', label: 'From day' },
    },
    {
      kind: 'addField',
      entity: `${NS}:entity.custom_fee_note`,
      field: { type: 'date', label: 'To day' },
    },
  ]) as Json;
const OUTSIDE = {
  kind: 'declareNoBillYet',
  label: 'Outside work',
  entity: WORK,
  day: glaze('finished_on'),
  party: `${NS}:relation.custom_glaze_job_done_by`,
  quantity: glaze('hours'),
  price: glaze('rate'),
  billed: `${NS}:relation.custom_fee_note_lines_glaze_job`,
};
const PERIOD = {
  kind: 'declareNoBillYet',
  label: 'Bills by their days',
  entity: `${NS}:entity.custom_fee_note`,
  firstDay: `${NS}:field.custom_fee_note_from_day`,
  lastDay: `${NS}:field.custom_fee_note_to_day`,
};

void test('finished work and a paper that says its days stand under the same kind', () => {
  const offer = noBillYetOffers(withWork()).find(
    ({ entityId }) => entityId === WORK,
  )!;
  assert.deepEqual(
    offer.bills.map(({ value }) => value),
    [OUTSIDE.billed],
  );
  assert.ok(offer.quantities.some(({ value }) => value === OUTSIDE.quantity));
  const on = applied(withWork() as never, [OUTSIDE, PERIOD]) as Json;
  const source = offersList(on)!;
  assert.equal(source.parts.length, 2);
  const work = source.parts.find(({ label }) => label === 'Outside work')!;
  for (const local of [
    'custom_glaze_job_list',
    'custom_fee_note_list',
    'custom_account_list',
  ])
    assert.ok(work.rests.queryIds.includes(`${NS}:query.${local}`), local);
  assert.ok(work.rests.fieldIds.includes(glaze('rate')));
  // The bill may be of another currency, and stand in the books or not.
  assert.ok(
    work.rests.fieldIds.includes(`${NS}:field.custom_fee_note_currency`),
  );
  assert.ok(
    work.rests.links!.some(({ relationId }) => relationId === OUTSIDE.party),
  );
  const [first, second] = noBillYetSentences(withWork(), on);
  assert.match(
    `${first!} ${second!}`,
    /which finished work has no bill yet.*goods count when they are received.*by its days from “From day” to “To day”/su,
  );
  const wrong = (patch: Json) => {
    const done = applyCustomizationPatches(withWork() as never, [
      CustomizationPatchSchema.parse(patch),
    ]);
    assert.equal(done.status, 'refused');
    return (done as { message: string }).message;
  };
  assert.match(wrong({ ...OUTSIDE, party: undefined }), /supplier who did it/u);
  assert.match(
    wrong({ ...OUTSIDE, billed: undefined }),
    /link by which a bill/u,
  );
  assert.match(
    wrong({ ...PERIOD, lastDay: undefined }),
    /first and the last day/u,
  );
  assert.match(
    wrong({ ...OUTSIDE, price: undefined, amountField: undefined }),
    /quantity and the price of one/u,
  );
});

void test('work that is a line of an order rests on the link to the order and on that of the order to its supplier', () => {
  const ORDER = `${NS}:entity.custom_kiln_order`;
  const LINES = `${ORDER}_lines`;
  const line = (local: string) =>
    `${NS}:field.custom_kiln_order_lines_${local}`;
  const ordered = applied(base() as never, [
    {
      kind: 'addRecordType',
      label: 'Kiln order',
      companyOwnership: 'entityOwned',
      fields: [{ type: 'text', label: 'Name' }],
    },
    {
      kind: 'addLineTable',
      entity: ORDER,
      label: 'Lines',
      fields: [
        { type: 'text', label: 'What' },
        { type: 'date', label: 'Finished on' },
        {
          type: 'money',
          label: 'Price',
          currency: { kind: 'fixed', code: 'CAD' },
        },
      ],
    },
    {
      kind: 'addLink',
      entity: ORDER,
      label: 'Done by',
      target: `${NS}:entity.custom_account`,
    },
    {
      kind: 'addLink',
      entity: `${NS}:entity.custom_fee_note_lines`,
      label: 'Order line',
      target: LINES,
    },
    {
      kind: 'declareNoBillYet',
      label: 'Ordered work',
      entity: LINES,
      day: line('finished_on'),
      party: `${NS}:relation.custom_kiln_order_done_by`,
      amountField: line('price'),
      billed: `${NS}:relation.custom_fee_note_lines_order_line`,
    },
  ]) as Json;
  const [{ rests } = assert.fail()] = offersList(ordered)!.parts;
  assert.deepEqual(rests.links, [
    {
      queryId: `${NS}:query.custom_kiln_order_lines_list`,
      relationId: `${NS}:relation.custom_kiln_order_lines_parent`,
    },
    {
      queryId: `${NS}:query.custom_kiln_order_list`,
      relationId: `${NS}:relation.custom_kiln_order_done_by`,
    },
    {
      queryId: `${NS}:query.custom_fee_note_lines_list`,
      relationId: `${NS}:relation.custom_fee_note_lines_order_line`,
    },
    // A bill that names no work is known by its supplier (ACCRUE-2).
    {
      queryId: `${NS}:query.custom_fee_note_list`,
      relationId: `${NS}:relation.custom_fee_note_account`,
    },
  ]);
});

void test('what does not hold together is refused in words', () => {
  assert.match(
    refused({ ...BOOKS, months: '3', least: '5' }),
    /more months than are looked at/u,
  );
  assert.match(
    refused(BOOKS, { ...BOOKS, label: 'Again' }),
    /“Monthly bills” looks at the books already/u,
  );
  assert.match(
    refused({ ...REPORT, day: undefined }),
    /Choose the date that says when one came/u,
  );
  assert.match(
    refused({ ...REPORT, day: kiln('name') }),
    /Choose the date of/u,
  );
  assert.match(
    refused({ ...BOOKS, day: kiln('read_on') }),
    /goes with a record type/u,
  );
  assert.match(
    refused({ kind: 'declareNoBillYet', label: 'Gone', remove: 'yes' }),
    /Nothing expected is called “Gone”/u,
  );
  // A name keeps what it looks at: words and drafts hang on it.
  assert.match(
    refused(REPORT, { ...BOOKS, label: 'Kiln reports' }),
    /looks at something else/u,
  );
  // The compiler asks the same of a design written by hand.
  const forged = {
    ...(applied(base() as never, [REPORT]) as Json),
  };
  (forged.noBillYetRules as { records: Json }[])[0]!.records.dayFieldId =
    kiln('name');
  assert.match(noBillYetProblem(forged)!.message, /Choose the date of/u);
});

void test('the approver reads what is looked at, that nothing posts by itself, and what stays', () => {
  const [from, to] = [
    base(),
    applied(base() as never, [BOOKS, REPORT]) as Json,
  ];
  const [books, report] = noBillYetSentences(from, to);
  assert.match(books!, /at least 5 of the last 6 months/u);
  assert.match(books!, /a person posts it/u);
  assert.match(report!, /a “Kiln report” by “Read on”/u);
  assert.match(report!, /Nothing is drafted for it/u);
  for (const one of [books!, report!])
    assert.match(
      one,
      /Nothing is posted by itself, and no permission is added/u,
    );
  assert.match(noBillYetSentences(to, from)[0]!, /no longer expected/u);
  assert.deepEqual(noBillYetSentences(to, to), []);
});

void test('the form and the assistant give the same member, and the kind waits for its review', () => {
  const offers = noBillYetOffers(base());
  assert.match(offers[0]!.label, /^What stands in the books/u);
  const report = offers.find(({ entityId }) => entityId === KILN)!;
  assert.deepEqual(
    report.days.map(({ label }) => label),
    ['Read on', 'Sent on'],
  );
  const typed = {
    ...noBillYetKind.builder!.offerInput!(report as never),
    label: 'Kiln reports',
    day: report.days[0]!.value,
  };
  assert.deepEqual(
    noBillYetKind.drafter!.input!.parse({ kind: 'declareNoBillYet', ...typed }),
    CustomizationPatchSchema.parse(REPORT),
  );
  assert.ok(STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareNoBillYet'));
});

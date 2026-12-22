/**
 * BILL-TAKEN-1: declaring "bill what was taken" (design BILL-SHIPPED-1, slice
 * 1): what Customize offers and applies, what the binder refuses, that a
 * saved design replays exactly, and the exact arithmetic the press uses.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billDeclarationDigest,
  documentGenerationProblem,
  documentGenerationsOf,
  normalizeApplicationPackage,
  type DocumentGenerationDeclaration,
} from '../../packages/canonical-model/src/index.js';
import {
  DOCGEN_BILL_SURFACE_READER,
  DOCGEN_TAKEN_SURFACE_READER,
} from '../../packages/canonical-model/src/document-generation.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  deriveLineStockIds,
  draftDocumentGenerationFromInput,
  lineBillingKey,
  lineBillingTargets,
  matchesLinkedDocument,
  pinCompiledPostings,
  preparePatchForRecording,
  renderReleaseDiff,
  takenBillingTargets,
} from '../../packages/customization/src/index.js';
import {
  compareDecimal,
  subtractDecimal,
  takenCents,
  takenDescription,
  type TakenUnit,
} from '../../packages/postgres-provider/src/docgen-taken.js';
import { linePositionWords } from '../../apps/web/src/line-position.js';
import { PRICED_LINES_NOT_SUPPLIED } from '../../packages/canonical-model/src/line-pricing.js';
import {
  handTypedSentences,
  notFromStockSentence,
  typedTotalSentence,
} from '../../packages/canonical-model/src/taken-billing-words.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  BILL,
  draftTakenOrder,
  NS,
  ORDER,
  takenInvoice,
  takenOrderChange,
} from '../helpers/taken-billing-fixture.js';

const field = (name: string) => `${NS}field.${ORDER}_lines_${name}`;

function applied(change: unknown, base: unknown = firstPartyAuthored) {
  const result = applyCustomizationPatches(
    base as never,
    [change as never],
    undefined,
    true,
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return result.authored;
}

const change = takenOrderChange();
const authored = applied(change);
const model = normalizeApplicationPackage(authored);
const [declaration] = documentGenerationsOf(model);
assert.ok(
  declaration?.target.kind === 'bill' &&
    declaration.target.lines.kind === 'taken',
);
const target = declaration.target;
const lines = declaration.target.lines;
/** The same button with other line choices, asked of the shared binder. */
const problem = (
  over: Partial<typeof lines>,
  bill: Partial<typeof target> = {},
  def = model,
) =>
  documentGenerationProblem(def, {
    ...declaration,
    target: { ...target, ...bill, lines: { ...lines, ...over } },
  } as DocumentGenerationDeclaration);

test('an order priced per unit gets one button that bills what was taken', () => {
  assert.equal(declaration.label, 'Bill what was taken');
  assert.deepEqual(lines, {
    kind: 'taken',
    takeOperationId: deriveLineStockIds(`${NS}entity.${ORDER}_lines`)
      .takeOperationId,
    relationId: `${NS}relation.${ORDER}_lines_parent`,
    priceFieldId: field('quote'),
    totalFieldId: field('charge'),
    describeFieldId: `${NS}field.${BILL}_lines_item`,
  });
  assert.deepEqual(target.earned, { kind: 'taken' });
  assert.equal(problem({}), null);
  assert.equal(documentGenerationsOf(model).length, 1);
});

test('the saved design replays exactly, and a changed price does not', () => {
  const saved = pinCompiledPostings(change, model);
  assert.ok(saved?.kind === 'changeSet');
  assert.ok(matchesLinkedDocument(firstPartyAuthored, saved));
  const swapped = {
    ...saved,
    patches: saved.patches.map((member) =>
      member.kind === 'declareDocumentGeneration' &&
      member.target.kind === 'bill' &&
      member.target.lines.kind === 'taken'
        ? {
            ...member,
            target: {
              ...member.target,
              lines: { ...member.target.lines, price: field('batch_size') },
            },
          }
        : member,
    ),
  };
  assert.equal(
    matchesLinkedDocument(firstPartyAuthored, swapped as never),
    false,
    'another price field was accepted',
  );
  for (const invalid of [
    { priceLabel: 'Charge' },
    { priceLabel: 'Batch size' },
    { priceLabel: 'Missing' },
    { priceLabel: '' },
  ])
    assert.equal(draftTakenOrder({ ...takenInvoice, ...invalid }), null);
});

test('the binder refuses what could bill a wrong amount', () => {
  assert.match(
    problem({ takeOperationId: `${NS}operation.item_create` }) ?? '',
    /does not take from stock/u,
  );
  assert.match(
    problem({ priceFieldId: field('requested') }) ?? '',
    /Choose a price of .*: a stored amount in a currency\./u,
    'a plain number has no currency to bill in',
  );
  assert.match(problem({ totalFieldId: field('quote') }) ?? '', /two fields/u);
  assert.match(
    problem({}, { currency: { code: 'CAD' } }) ?? '',
    /keeps its currency in another field/u,
  );
  assert.match(
    problem({}, { earned: { kind: 'pressDay' } }) ?? '',
    /earned on the day it was taken/u,
  );
  assert.match(
    problem({ describeFieldId: `${NS}field.${BILL}_lines_amount` }) ?? '',
    /Choose a text field/u,
  );
  // Lines that can be entered in another unit: the price may be per box.
  const entered = {
    ...model,
    quantityEntries: [
      { entityId: `${NS}entity.${ORDER}_lines`, fieldId: field('requested') },
    ],
  } as unknown as typeof model;
  assert.match(
    problem({}, {}, entered) ?? '',
    /can be entered in another unit/u,
  );
});

test('a line table is billed one way, whichever button came first', () => {
  const relation: DocumentGenerationDeclaration = {
    ...declaration,
    operationId: `${NS}operation.custom_other_generate`,
    label: 'Bill lines',
    target: {
      ...target,
      lines: {
        kind: 'relation',
        relationId: lines.relationId,
        amountFieldId: field('charge'),
      },
      earned: { kind: 'pressDay' },
    },
  };
  assert.match(
    documentGenerationProblem(model, relation) ?? '',
    /is billed by Bill what was taken already; bill it one way\./u,
  );
  const older = {
    ...model,
    documentGenerations: [relation],
  } as unknown as typeof model;
  assert.match(
    documentGenerationProblem(older, declaration) ?? '',
    /is billed by Bill lines already; bill it one way\./u,
  );
});

test('Customize and the AI drafter offer the same choice for a stock order', () => {
  // The same order without a button yet.
  const plain = {
    ...change,
    patches: change.patches.filter(
      (m) => m.kind !== 'declareDocumentGeneration',
    ),
  };
  const base = applied(plain);
  const def = normalizeApplicationPackage(base);
  const offered = takenBillingTargets(def);
  assert.deepEqual(
    offered.map((t) => t.amount),
    [field('quote'), field('charge')],
  );
  assert.ok(offered.every((t) => t.description.includes('what was taken × ')));
  assert.ok(lineBillingTargets(def).every((t) => t.taken === undefined));
  const targets = customizationTargets(def as never);
  const key = lineBillingKey(offered[0]!);
  assert.ok(targets.lineBilling?.some((t) => lineBillingKey(t) === key));
  const member = draftDocumentGenerationFromInput(targets, {
    kind: 'declareDocumentGeneration',
    label: 'Bill what left',
    billMapping: key,
  });
  assert.ok(
    member.target.kind === 'bill' && member.target.lines.kind === 'taken',
  );
  const made = documentGenerationsOf(
    normalizeApplicationPackage(
      applied(preparePatchForRecording(member), base),
    ),
  );
  assert.equal(made.length, 1);
  assert.ok(
    made[0]!.target.kind === 'bill' && made[0]!.target.lines.kind === 'taken',
  );
  assert.equal(made[0]!.target.lines.priceFieldId, field('quote'));
  assert.equal(made[0]!.target.lines.totalFieldId, undefined);
});

test('a changed price field is another declaration; its reader has its own rung', () => {
  const digest = billDeclarationDigest(target);
  assert.notEqual(
    digest,
    billDeclarationDigest({
      ...target,
      lines: { ...lines, priceFieldId: field('charge') },
    }),
  );
  assert.ok(DOCGEN_TAKEN_SURFACE_READER > DOCGEN_BILL_SURFACE_READER);
  assert.equal(
    SURFACE_READER_RUNGS.DOCGEN_TAKEN_SURFACE_READER,
    DOCGEN_TAKEN_SURFACE_READER,
  );
});

test('quantity times price is exact, rounded once half to even', () => {
  const unit = (out: string): TakenUnit => ({
    id: 'a',
    revision: '1',
    lineId: 'b',
    slipName: 'Order 1/1',
    unit: 'EA',
    out,
    earnedPeriodEnd: '2026-01-01T00:00:00.000001Z',
    itemId: null,
  });
  assert.equal(takenCents(unit('7'), '5.00'), 3500n);
  assert.equal(takenCents(unit('0.5'), '0.05'), 2n, '2.5 cents to even');
  assert.equal(takenCents(unit('0.7'), '0.05'), 4n, '3.5 cents to even');
  assert.equal(takenCents(unit('1'), null), 'noPrice');
  assert.equal(takenCents(unit('1'), 'x'), 'invalid');
  assert.equal(compareDecimal('7.000000000000000000', '7'), 0);
  assert.equal(compareDecimal('6.999999999', '7'), -1);
  assert.equal(subtractDecimal('7.000', '2.5'), '4.500');
  assert.equal(subtractDecimal('7', '7'), '0');
  assert.equal(takenDescription(unit('7.500'), 80), '7.5 EA · Order 1/1');
  assert.equal(takenDescription(unit('7'), 6), '7 EA ·');
});

test('a document that prices its own lines is refused, whatever is copied', () => {
  const amount = `${NS}field.${BILL}_lines_amount`;
  const item = `${NS}field.${BILL}_lines_item`;
  const priced = {
    ...model,
    derivedDecimals: [
      {
        entityId: `${NS}entity.${BILL}_lines`,
        fieldId: amount,
        expression: { terms: [[{ fieldId: item }]] },
        pricing: { percentOffFieldId: item },
      },
    ],
  } as unknown as typeof model;
  for (const copy of [[], [{ from: field('description'), to: item }]])
    assert.ok(
      (
        problem({ copy, describeFieldId: undefined } as never, {}, priced) ?? ''
      ).endsWith(PRICED_LINES_NOT_SUPPLIED),
      'what was taken was put onto a document that prices its lines',
    );
});

test('the approver reads that a line without stock is not billed', () => {
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(firstPartyAuthored) as never,
    to: model as never,
    storage: [],
  });
  assert.match(text, /Bill what was taken/u);
  assert.match(
    text,
    /A line whose item is not kept in stock is not billed by this button; each press names it, with its amount\./u,
    'the approved text hides the lines this button leaves out',
  );
});

test('the words of a press name both amounts, and only when they differ', () => {
  const line = { name: 'A', ordered: '10.000', price: '5.00', total: '45' };
  assert.equal(
    typedTotalSentence(line),
    'A: 10 at 5 is 50.00, not the 45.00 typed on the line; the price per unit is what is billed.',
  );
  assert.equal(typedTotalSentence({ ...line, total: '50.000' }), null);
  assert.equal(typedTotalSentence({ ...line, total: null }), null);
  assert.equal(
    notFromStockSentence({ ...line, total: '' }),
    'A, 50.00, does not come from stock and is not billed by this button.',
  );
  assert.equal(
    notFromStockSentence({ ...line, total: null, price: null }),
    'A does not come from stock and is not billed by this button.',
  );
});

test('the table of owed stock says when more is billed than is out', () => {
  const words = (billed: string | null) =>
    linePositionWords({
      takeOperationId: 'take',
      noun: 'goods',
      status: 'ready',
      waiting: null,
      strays: false,
      lines: [
        {
          lineId: 'a',
          lineNumber: 1,
          item: 'Kit',
          unit: 'EA',
          ordered: '10',
          taken: '10',
          putBack: '7',
          owed: '7',
          next: '7',
          limit: null,
          billed,
        },
      ],
    })!.notes;
  assert.deepEqual(words('10'), [
    'Line 1 · Kit: 10 EA billed by button, but only 3 EA still out, because goods came back. A draft bill is corrected by pressing the billing button again; an issued one must be voided.',
  ]);
  assert.deepEqual(words('3'), []);
  assert.deepEqual(words(null), []);
});

test('bills typed by hand are named, a long list is counted, an unread rest is said', () => {
  const bill = (number: string | null, linked = false) => ({
    number,
    linked,
    cents: 5000n,
  });
  assert.deepEqual(
    handTypedSentences('Order 1', { bills: [], complete: true }),
    [],
  );
  const [linked, others, rest] = handTypedSentences('Order 1', {
    bills: [
      bill('CB-9'),
      bill('CB-8', true),
      ...['CB-7', 'CB-6', 'CB-5'].map((n) => bill(n)),
    ],
    complete: false,
  });
  assert.match(linked!, /^Check CB-8 \(50\.00 typed by hand\) for Order 1 /u);
  assert.match(
    others!,
    /CB-9 .*CB-7 .*CB-6 .* and 1 more of the same customer/u,
  );
  assert.match(rest!, /older ones were not checked/u);
});

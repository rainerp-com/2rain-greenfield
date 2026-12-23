/**
 * BILL-TAKEN-1: declaring "bill what was taken" (design BILL-SHIPPED-1, slice
 * 1): what Customize offers and applies, what the binder refuses, that a
 * saved design replays exactly, and the exact arithmetic the press uses.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billDeclarationDigest,
  deriveLogicalFieldBindings,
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
  CustomizationPatchSchema,
  customizationTargets,
  deriveLineStockIds,
  draftDocumentGenerationFromInput,
  draftLineBilling,
  draftLinkedDocument,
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
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { escapeHtml } from '../../apps/web/src/html.js';
import { linePositionWords } from '../../apps/web/src/line-position.js';
import { PRICED_LINES_NOT_SUPPLIED } from '../../packages/canonical-model/src/line-pricing.js';
import {
  handTypedSentences,
  notFromStockSentence,
  changedLineSentence,
  comparedAmounts,
  lineTotalSentences,
  billAdvice,
  billedMoreThanOutSentence,
} from '../../packages/canonical-model/src/taken-billing-words.js';
import { openCredits } from '../../packages/postgres-provider/src/docgen-open-drafts.js';
import { decimalUnits } from '../../packages/canonical-model/src/line-stock.js';
import { creditFreesSentence } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  agreedField,
  BILL,
  chargeField,
  chargeLessPercent,
  draftTakenOrder,
  NS,
  ORDER,
  percentField,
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
  // The only other amount of the line is its total, chosen by itself.
  assert.equal(
    member.target.lines.total,
    field('charge'),
    'the assistant’s button compares with no line total',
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
  assert.equal(made[0]!.target.lines.totalFieldId, field('charge'));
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
  const at = (amount: string | null) => ({
    name: 'A',
    ordered: '10.000',
    price: '5.00',
    totals: [{ label: 'Charge', amount }],
  });
  assert.deepEqual(lineTotalSentences(at('45')), [
    "A: 10 at 5 is 50.00, not the line's Charge of 45.00; the price per unit is what is billed.",
  ]);
  assert.deepEqual(lineTotalSentences(at('50.000')), []);
  assert.deepEqual(lineTotalSentences(at(null)), []);
  assert.equal(
    notFromStockSentence(at('')),
    'A, 50.00, does not come from stock and is not billed by this button.',
  );
  assert.equal(
    notFromStockSentence({ ...at(null), price: null }),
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
    'Line 1 · Kit: 10 EA billed by button, but only 3 EA still out, because goods came back. A draft bill is corrected by pressing the billing button again, or by removing the line on it when it is another kind of bill; an issued one must be voided.',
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
    handTypedSentences('Order 1', { bills: [], complete: true }, true),
    [],
  );
  const found = {
    bills: [
      bill('CB-9'),
      bill('CB-8', true),
      ...['CB-7', 'CB-6', 'CB-5'].map((n) => bill(n)),
    ],
    complete: false,
  };
  const [linked, others, rest] = handTypedSentences('Order 1', found, true);
  assert.match(linked!, /^Check CB-8 \(50\.00 typed by hand\) for Order 1 /u);
  assert.match(
    others!,
    /CB-9 .*CB-7 .*CB-6 .* and 1 more of the same customer/u,
  );
  assert.match(rest!, /older ones were not checked/u);
  const plain = handTypedSentences('Order 1', found, false).join(' ');
  assert.match(plain, /^Check CB-8 \(lines typed by hand\) for Order 1 /u);
  assert.doesNotMatch(plain, /50\.00/u, 'an amount of unread lines was told');
});

/** The order form's order without its button, with more columns or rules. */
function unbilled(
  columns: readonly { label: string; format: string }[] = [],
  rules: readonly unknown[] = [],
  charge = true,
) {
  const drafted = draftLinkedDocument(
    firstPartyAuthored,
    `${NS}entity.location`,
    'Dispatch orders',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      stock: 'demandAndTake',
      reference: { label: 'Product', target: `${NS}entity.item` },
      headerReference: { label: 'Customer', target: `${NS}entity.party` },
      columns: [
        { label: 'Quote', format: 'money' },
        ...(charge ? [{ label: 'Charge', format: 'money' }] : []),
        ...columns,
      ] as never,
    },
  );
  const invoice = {
    ...change,
    patches: change.patches.slice(
      change.patches.findIndex(
        (m) => m.kind === 'addRecordType' && m.label === 'Customer bill',
      ),
      change.patches.findIndex((m) => m.kind === 'declareDocumentGeneration'),
    ),
  };
  const patches = [
    preparePatchForRecording(CustomizationPatchSchema.parse(drafted)),
    invoice,
    ...rules.map((rule) =>
      preparePatchForRecording(CustomizationPatchSchema.parse(rule)),
    ),
  ];
  const result = applyCustomizationPatches(
    firstPartyAuthored,
    patches,
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 900));
  return result.authored;
}
const draftOnto = (base: unknown, member: unknown, asDraft: boolean) =>
  applyCustomizationPatches(
    base as never,
    [preparePatchForRecording(CustomizationPatchSchema.parse(member))],
    undefined,
    asDraft,
  );

test('with several other amounts the line total is asked for, on every route', () => {
  const base = unbilled([{ label: 'Cost', format: 'money' }]);
  const targets = customizationTargets(
    normalizeApplicationPackage(base) as never,
  );
  const target = targets.lineBilling!.find(
    (t) => t.taken && t.amount === field('quote'),
  )!;
  const key = lineBillingKey(target);
  assert.throws(
    () => draftLineBilling([target], key, 'Bill'),
    /Choose which amount of the line is its total: Charge, Cost\./u,
    'a line total was guessed or left out',
  );
  const assistant = (billTotal?: string) =>
    draftDocumentGenerationFromInput(targets, {
      kind: 'declareDocumentGeneration',
      label: 'Bill',
      billMapping: key,
      ...(billTotal && { billTotal }),
    });
  assert.throws(() => assistant(), /Choose which amount of the line/u);
  assert.throws(
    () => assistant(field('requested')),
    /Choose which amount of the line/u,
  );
  const { member } = draftLineBilling(
    [target],
    key,
    'Bill',
    {},
    field('charge'),
  );
  assert.deepEqual(assistant(field('charge')), member);
  assert.equal(draftOnto(base, member, true).status, 'applied');
  // Any other way to hand the same change over is refused in words.
  const lines = { ...(member.target as { lines: object }).lines };
  delete (lines as { total?: string }).total;
  const silent = { ...member, target: { ...member.target, lines } };
  for (const [change, name] of [
    [silent, 'alone'],
    [
      {
        kind: 'changeSet',
        patches: [
          silent,
          {
            kind: 'addField',
            entity: `${NS}entity.${ORDER}`,
            field: { label: 'Remark', type: 'text' },
          },
        ],
      },
      'in a set',
    ],
  ] as const) {
    const refused = draftOnto(base, change, true);
    assert.ok(
      refused.status === 'refused',
      `a button without a line total was drafted ${name}`,
    );
    assert.equal(
      refused.message,
      'Bill bills a quantity times a price, but its lines also keep Charge and Cost. Choose which of them is the line total, so that a line agreed at another amount is named before it is billed.',
    );
  }
  // One that is already published is replayed as it is, and says so.
  const old = draftOnto(base, silent, false);
  assert.ok(old.status === 'applied', 'a published button no longer replays');
  assert.match(
    approved(old.authored),
    /No line total was named to compare with/u,
  );
});

test('a recorded button without a line total stands in nobody’s way, also where it is the last recorded change', () => {
  // As the service applies what was saved before, in front of another change:
  // with the checks of a last change, and the word that all of it is recorded.
  const base = unbilled([{ label: 'Cost', format: 'money' }]);
  const target = customizationTargets(
    normalizeApplicationPackage(base) as never,
  ).lineBilling!.find((t) => t.taken && t.amount === field('quote'))!;
  const { member } = draftLineBilling(
    [target],
    lineBillingKey(target),
    'Bill',
    {},
    field('charge'),
  );
  const lines = { ...(member.target as { lines: object }).lines };
  delete (lines as { total?: string }).total;
  const saved = [
    preparePatchForRecording(
      CustomizationPatchSchema.parse({
        ...member,
        target: { ...member.target, lines },
      }),
    ),
  ];
  const again = (recorded: boolean) =>
    applyCustomizationPatches(
      base as never,
      saved,
      undefined,
      true,
      undefined,
      undefined,
      undefined,
      recorded,
    ).status;
  assert.equal(again(false), 'refused');
  assert.equal(
    again(true),
    'applied',
    'a company can save no other change any more',
  );
});

const approved = (authored: unknown) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(firstPartyAuthored) as never,
    to: normalizeApplicationPackage(authored as never) as never,
    storage: [],
  }).text;

test('“Bill lines on an invoice” asks which amount is the line total', async () => {
  const targets = customizationTargets(
    normalizeApplicationPackage(
      unbilled([{ label: 'Cost', format: 'money' }]),
    ) as never,
  );
  const target = targets.lineBilling!.find(
    (t) => t.taken && t.amount === field('quote'),
  )!;
  const drafted: unknown[] = [];
  const service = {
    targets: () => Promise.resolve(targets),
    status: () =>
      Promise.resolve({
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
        rollbackAvailable: false,
      }),
    draft: (input: unknown) => {
      drafted.push(input);
      return Promise.resolve({
        status: 'drafted',
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
      });
    },
  } as unknown as CustomizeScreenService;
  const submit = (more: Record<string, string> = {}) =>
    renderCustomizeScreen(service, 'http://local/?customize', {
      action: 'draft',
      kind: 'declareDocumentGeneration',
      billMapping: lineBillingKey(target),
      label: 'Bill',
      ...more,
    });
  const asked = await submit();
  assert.equal(drafted.length, 0, 'the form drafted without a line total');
  assert.match(asked.html, /name="billTotal" required/u);
  for (const { id, label } of target.taken!.totals)
    assert.ok(
      asked.html.includes(`value="${escapeHtml(id)}"`) &&
        asked.html.includes(label),
    );
  const page = await submit({ billTotal: field('charge') });
  assert.equal(page.statusCode, 200, page.html.slice(-300));
  assert.ok(
    page.html.includes(
      'The page and the press say when a line’s Charge is not its quantity times its price per unit.',
    ),
  );
  const [member] = drafted as { target: { lines: { total?: string } } }[];
  assert.equal(member!.target.lines.total, field('charge'));
});

test('the owner and the approver read the other amount and the discount', () => {
  const base = unbilled(
    [],
    [percentField(ORDER), chargeField(ORDER), chargeLessPercent(ORDER)],
    false,
  );
  const offered = takenBillingTargets(base);
  assert.deepEqual(
    offered.map((t) => t.amount),
    [field('quote')],
    'an amount for the whole line was offered as the price of one unit',
  );
  const words =
    'The quantity taken times Quote is the amount that is billed. Charge on the same line is another amount and can differ; it is not billed. Percent off is not taken off by this button.';
  assert.ok(offered[0]!.description.endsWith(words), offered[0]!.description);
  const { member } = draftLineBilling(
    offered,
    lineBillingKey(offered[0]!),
    'B',
  );
  const made = draftOnto(base, member, true);
  assert.ok(made.status === 'applied');
  const quoted = words.replace(/Quote|Charge|Percent off/gu, '“$&”');
  assert.ok(
    approved(made.authored).includes(quoted),
    'the approved text hides the discount',
  );
  const model = normalizeApplicationPackage(made.authored);
  const [button] = documentGenerationsOf(model);
  assert.ok(button?.target.kind === 'bill');
  assert.match(
    documentGenerationProblem(model, {
      ...button,
      target: {
        ...button.target,
        lines: {
          ...button.target.lines,
          priceFieldId: field('charge'),
          totalFieldId: field('quote'),
        },
      },
    } as DocumentGenerationDeclaration) ?? '',
    /Charge is worked out from the line's quantity; choose the price of one unit\./u,
    'ten would be billed at the amount of all ten, ten times',
  );
});

test('a total that is always in one currency is listed, named and compared like any other', () => {
  const base = unbilled([], [agreedField(ORDER)], false);
  const [offered, ...rest] = takenBillingTargets(base);
  assert.equal(rest.length, 0);
  assert.deepEqual(
    offered!.taken!.totals,
    [{ id: field('agreed_total'), label: 'Agreed total', code: 'CAD' }],
    'an amount that is always in CAD was left out in silence',
  );
  const { member, total } = draftLineBilling(
    [offered!],
    lineBillingKey(offered!),
    'Bill',
  );
  assert.match(total!, /Agreed total is always in CAD/u);
  const made = draftOnto(base, member, true);
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 500));
  assert.match(approved(made.authored), /“Agreed total” is always in CAD/u);
  // Handed over without it, on any other way, it is refused.
  const lines = { ...(member.target as { lines: object }).lines };
  delete (lines as { total?: string }).total;
  const silent = { ...member, target: { ...member.target, lines } };
  const refused = draftOnto(base, silent, true);
  assert.ok(refused.status === 'refused', 'a silent button was drafted');
  assert.match(refused.message, /its lines also keep Agreed total\./u);
  // An older button without it compares it all the same, and says so.
  const button = { priceFieldId: field('quote') };
  const surface = {
    logicalFieldBindings: deriveLogicalFieldBindings(
      normalizeApplicationPackage(base) as never,
    ),
  };
  assert.ok(surface.logicalFieldBindings.status === 'bound');
  const found = comparedAmounts(
    { logicalFieldBindings: surface.logicalFieldBindings.bindings },
    'Bill',
    button,
  );
  assert.deepEqual(found.amounts, [
    {
      fieldId: field('agreed_total'),
      label: 'Agreed total',
      currency: { code: 'CAD' },
    },
  ]);
  assert.match(found.unnamed!, /Agreed total on the same line is not billed/u);
  // Named as the total it is compared under the same rule.
  assert.deepEqual(
    comparedAmounts(
      { logicalFieldBindings: surface.logicalFieldBindings.bindings },
      'Bill',
      { ...button, totalFieldId: field('agreed_total') },
    ),
    { amounts: found.amounts, unnamed: null },
  );
  const at = (currency: string | null, amount: string | null = '45') => ({
    name: 'A',
    ordered: '10',
    price: '5',
    currency: 'CAD',
    totals: [{ label: 'Agreed total', amount, currency }],
  });
  assert.deepEqual(lineTotalSentences(at('CAD')), [
    "A: 10 at 5 is 50.00, not the line's Agreed total of 45.00; the price per unit is what is billed.",
  ]);
  assert.deepEqual(lineTotalSentences(at('CAD', '50')), []);
  assert.deepEqual(lineTotalSentences(at('USD')), [
    "A: the line's Agreed total of 45.00 is in USD and this record is in CAD, so it was not compared; the price per unit is what is billed.",
  ]);
  assert.deepEqual(lineTotalSentences(at('USD', null)), []);
  assert.match(lineTotalSentences(at(null))[0]!, /has no currency/u);
  // An amount in another currency is never said as the amount of the line.
  assert.match(notFromStockSentence(at('USD')), /^A, 50\.00, does not come/u);
});

test('the approver of a later amount reads that a published button does not compare it', () => {
  const later = applied(agreedField(ORDER), authored);
  const text = (from: unknown, to: unknown) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(from as never) as never,
      to: normalizeApplicationPackage(to as never) as never,
      storage: [],
    }).text;
  assert.ok(
    text(authored, later).includes(
      '“Bill what was taken” compares what it bills with “Charge” only. “Agreed total” on the same line is not compared and not billed: a total agreed there is not found by that button.',
    ),
  );
  assert.doesNotMatch(text(later, later), /is not compared and not billed/u);
});

test('an edited line counts drafts; a bill with a credit is voided after it', () => {
  const line = {
    name: 'Kit on Order 1',
    billed: { cents: 3500n, bills: ['CB-1'] },
    drafts: [],
    ordered: '12.000',
    left: '5.000',
    unit: 'EA',
    price: '5.00',
    takenLeft: '0',
  };
  assert.equal(
    changedLineSentence(line),
    'Kit on Order 1 changed after it was billed. 35.00 stays billed on CB-1; 5 EA of 12 EA is still to bill, at 5 each, once it is taken.',
  );
  for (const [takenLeft, words] of [
    ['5.000', '5 EA of 12 EA is still to bill, at 5 each.'],
    // Only a part of what is left is taken: the rest waits.
    [
      '3',
      '5 EA of 12 EA is still to bill, at 5 each: 3 EA is taken already, the rest once it is taken.',
    ],
    // The order was lowered below what was taken: the next press bills it.
    ['7', '7 EA already taken is still to bill, at 5 each.'],
  ] as const)
    assert.ok(
      changedLineSentence({ ...line, takenLeft }).endsWith(`CB-1; ${words}`),
      changedLineSentence({ ...line, takenLeft }),
    );
  assert.match(
    changedLineSentence({ ...line, left: '-3', takenLeft: '3' }),
    /3 EA already taken is still to bill/u,
    'what the next press bills is said not to be billed',
  );
  for (const left of ['0', '0.000', '-2'])
    assert.equal(
      changedLineSentence({
        ...line,
        left,
        drafts: [
          { cents: 2500n, name: 'the draft customer bill of CAD 25.00' },
        ],
      }),
      'Kit on Order 1 changed after it was billed. 35.00 stays billed on CB-1; 25.00 is on the draft customer bill of CAD 25.00; nothing more of it is to bill.',
    );
  // As they are stored: 18 places, which no press may stumble over.
  assert.ok(
    changedLineSentence({
      ...line,
      left: '2.000000000000000000',
      takenLeft: '0.000000000000000000',
    }).endsWith('2 EA of 12 EA is still to bill, at 5 each, once it is taken.'),
  );
  const none = {
    credited: false,
    amounts: [],
    creditable: true,
    offered: false,
  };
  assert.equal(billAdvice('CB-1', '2', none), 'Void CB-1.');
  assert.equal(
    billAdvice('CB-1', '2', { ...none, credited: true }),
    'Void the credit first, then the bill.',
  );
  assert.equal(
    billAdvice('CB-1', '2', { ...none, offered: true }),
    'Credit 2 of it by quantity, or void CB-1.',
  );
  assert.equal(
    billAdvice('CB-1', '1', { ...none, offered: true, credited: true }),
    'Credit 1 more of it by quantity, or void the credit first, then the bill.',
  );
});

test('a credit without a quantity is settled first; nobody is asked for more', () => {
  const one = {
    credited: true,
    amounts: [{ number: 'CN-1', cents: 1000n }],
    creditable: true,
    offered: true,
  };
  const said =
    'CN-1 took back 10.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, credit the 2 by quantity.';
  assert.equal(
    billAdvice('CB-1', '2', one),
    said,
    'more credit is asked for beside one without a quantity',
  );
  const page = { ...one, standing: [], back: '2', stillOut: '0' };
  assert.ok(
    billedMoreThanOutSentence('Line 1', '7', '5', 'EA', page).endsWith(
      `an issued one is corrected like this: ${said}`,
    ),
  );
  // Nothing of the line is left to credit: the second way is not offered.
  assert.equal(
    billAdvice('CB-1', '2', {
      ...one,
      amounts: [{ number: 'CN-1', cents: 3500n }],
      creditable: false,
    }),
    'CN-1 took back 35.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2. If it was only a price reduction, do the same: nothing else of that line is left to credit.',
  );
  // Without the right to read credit notes: no number, no amount, no hint.
  assert.equal(
    billAdvice('CB-1', '2', {
      ...one,
      amounts: [{ number: null, cents: null }],
      creditable: false,
    }),
    said.replace('CN-1 took back 10.00', 'A credit note took back an amount'),
  );
  assert.equal(
    billAdvice('CB-1', '2', {
      ...one,
      amounts: [...one.amounts, { number: 'CN-2', cents: 50n }],
    }),
    'CN-1 took back 10.00 and CN-2 took back 0.50 without saying how many. If they were for these goods, void them and give them again with the quantity 2. If they were only a price reduction, credit the 2 by quantity.',
  );
  // Part of it lowered a credit already: the next one is lower by the rest.
  const partly = { ...one, amounts: [] };
  assert.equal(
    billAdvice('CB-1', '1', {
      ...partly,
      partly: [{ number: 'CN-1', cents: 400n }],
    }),
    'Credit 1 more of it by quantity, less the 4.00 that CN-1 still gave back before, or void the credit first, then the bill.',
    'more credit is asked for beside an amount that is not used up',
  );
  assert.equal(
    billAdvice('CB-1', '1', {
      ...partly,
      partly: [{ number: null, cents: null }],
    }),
    'Credit 1 more of it by quantity, less what another credit note gave back before, or void the credit first, then the bill.',
  );
  // The bill has nothing left, or an open amount covers what came back: a
  // credit by quantity would be refused, so the credits to void are named.
  assert.equal(
    billAdvice('CB-2', '1', {
      ...partly,
      creditable: false,
      voids: ['CN-2', 'CN-1'],
    }),
    'Nothing is left there to credit for the 1 that came back. Void CN-2 first, then CN-1, and then credit all that came back again by quantity.',
    'a credit is advised that is then refused',
  );
  assert.ok(
    billedMoreThanOutSentence('Line 1', '1', '0', 'EA', {
      ...page,
      amounts: [],
      back: '1',
      voids: ['CN-2'],
    }).endsWith(
      'an issued one is corrected like this: Nothing is left there to credit for the 1 that came back. Void CN-2 first, and then credit all that came back again by quantity.',
    ),
  );
  assert.equal(
    billAdvice('CB-2', '1', { ...partly, voids: ['CN-2', null] }),
    'Nothing is left there to credit for the 1 that came back. Ask someone who may read credit notes which of them to void first, and then credit all that came back again by quantity.',
  );
  // An open amount on another bill of the line may be for these goods.
  assert.equal(
    billAdvice('CB-2', '3', {
      ...partly,
      credited: false,
      elsewhere: [{ number: 'CN-1', cents: 1000n }],
    }),
    'Credit 3 of it by quantity, or void CB-2. CN-1 took back 10.00 on another bill of this line without saying how many: if that was for these goods, void it first.',
  );
  // No credit note here can name a quantity: only the void is left.
  assert.equal(
    billAdvice('CB-1', '2', { ...one, offered: false }),
    'CN-1 took back 10.00 without saying how many. Void the credit first, then the bill.',
  );
});

test('a credit by quantity is advised only where the bill can still give one', () => {
  const row = (
    line_id: string,
    quantity: string,
    amount_minor: string,
    ...credits: readonly (readonly [string, string | null, string])[]
  ) => ({
    line_id,
    quantity,
    amount_minor,
    credits: credits.map(([credit, q, amountMinor]) => ({
      credit,
      quantity: q,
      amountMinor,
      at: credit,
    })),
  });
  const asked = (back: string, ...rows: readonly ReturnType<typeof row>[]) => {
    const found = openCredits(rows[0]!, rows, decimalUnits(back));
    return [
      found.voids.map((c) => c.credit),
      found.elsewhere.map((c) => c.credit),
    ];
  };
  // The review's case: 5.00 on CB-2 lowered 2 of CB-1; 1 of CB-2 is back.
  const first = row('CB-1', '7', '3500', ['2', '2', '500'], ['3', null, '500']);
  const second = row('CB-2', '1', '500', ['1', null, '500']);
  assert.deepEqual(
    asked('1', second, first),
    [['2', '1'], ['3']],
    'a credit is advised that is then refused',
  );
  // 20.00 of 30.00 is still open: more than the 2 at 5.00 were billed at.
  const open = (amount: string) =>
    row('CB-1', '9', '4500', ['1', null, amount], ['2', '2', '0']);
  assert.deepEqual(asked('2', open('3000')), [['2', '1'], []]);
  // 5.00 is still open: 2 more are 5.00, less nothing that is not there.
  assert.deepEqual(asked('2', open('1500')), [[], []]);
  // Nobody lowered anything: the credits of the line took all of it.
  assert.deepEqual(asked('1', row('CB-1', '2', '1000', ['1', '1', '1000'])), [
    ['1'],
    [],
  ]);
  assert.deepEqual(asked('1', row('CB-1', '2', '1000', ['1', '1', '500'])), [
    [],
    [],
  ]);
});

test('the review of a credit asks how many came back, and counts the last cent', () => {
  const third = {
    line: 'a',
    taken: '1',
    amount: '3.33',
    claimed: '3',
    claimedMinor: '1000',
    earlier: '0',
    earlierMinor: '0',
  };
  const ask = 'How many came back? Leave it empty only for a price reduction.';
  assert.ok(creditFreesSentence('CAD', [third]).startsWith(`${ask} This`));
  assert.doesNotMatch(creditFreesSentence('CAD', [third]), /gives back/u);
  const last = { ...third, earlier: '2', earlierMinor: '666' };
  assert.match(
    creditFreesSentence('CAD', [last]),
    /1 of 3 is the last of it, with CAD 3\.34 left to credit, and this credit gives back CAD 3\.33\./u,
  );
  assert.doesNotMatch(
    creditFreesSentence('CAD', [{ ...last, amount: '3.34' }]),
    /gives back/u,
  );
  // 7 billed 35.00, 10.00 given back before as a price reduction: what is
  // left is not what they were billed at.
  const seven = { ...third, claimed: '7', claimedMinor: '3500', taken: '7' };
  assert.match(
    creditFreesSentence('CAD', [
      { ...seven, amount: '20', earlierMinor: '1000' },
    ]),
    /7 of 7 is the last of it, with CAD 25\.00 left to credit, and this credit gives back CAD 20\.00\./u,
    'the review states a figure the goods were never billed at',
  );
  assert.match(
    creditFreesSentence('CAD', [{ ...seven, amount: '20' }]),
    /7 of 7 was billed at CAD 35\.00, and this credit gives back CAD 20\.00\./u,
  );
  // Two lines of one credit on one bill line are one part.
  assert.doesNotMatch(
    creditFreesSentence('CAD', [
      { ...third, earlier: '1', earlierMinor: '333' },
      { ...third, earlier: '1', earlierMinor: '333', amount: '3.34' },
    ]),
    /gives back/u,
  );
  assert.ok(
    creditFreesSentence('CAD', [{ ...third, taken: null }]).startsWith(
      `${ask} This credit names no quantity. The credited lines stay billed`,
    ),
  );
  assert.match(
    creditFreesSentence('CAD', [third, { ...third, line: 'b', taken: null }]),
    /1 of the lines names no quantity\./u,
  );
  assert.match(creditFreesSentence('CAD', []), /^The credited lines stay/u);
});

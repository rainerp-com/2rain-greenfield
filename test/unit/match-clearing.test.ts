import assert from 'node:assert/strict';
import test from 'node:test';
import {
  receiptIssueLines,
  verifyDraftSplits,
} from '../../packages/postgres-provider/src/receipt-issue-review.js';
import { receiptComparisonDigest } from '../../packages/postgres-provider/src/stored-charge-preview.js';
import { visibleChargeAmount } from '../../packages/postgres-provider/src/staff-charge-sources.js';
import { chargeBaseDistribution } from '../../packages/postgres-provider/src/charge-base-distribution.js';

import {
  matchClearingVariance,
  type MatchClearingSource,
  type MatchInput,
  type MatchLineInput,
} from '../../packages/canonical-model/src/index.js';

const source: MatchClearingSource = {
  deliveryLineId: 'delivery-1',
  orderLineId: 'order-1',
  movementId: 'movement-1',
  currency: 'CAD',
  unit: 'each',
  entitlement: { quantity: '3', amountMinor: 10000n },
  settlements: [],
};

const order = {
  lineId: 'order-1',
  currency: 'CAD',
  unit: 'each',
  unitPrice: '36',
};
const delivery = { lineId: 'delivery-1', currency: 'CAD', unitCost: '33.333' };

function line(lineId: string): MatchLineInput {
  return {
    lineId,
    unit: 'each',
    quantity: '1',
    unitPrice: '33.333',
    amountMinor: 3333n,
    order,
    delivery,
  };
}

const input: MatchInput = {
  matchId: 'northstar.app:match.custom_document',
  version: 1,
  currency: 'CAD',
  moneyScale: 2,
  priceBasis: 'deliveryCostElseOrder',
  deliveryDeclared: true,
  twoWayClasses: [],
  tolerance: {
    revision: 1,
    pricePercent: '0',
    lineAbsoluteMinor: 0n,
    documentAbsoluteMinor: 0n,
    absoluteCurrency: 'CAD',
    holdFavourable: true,
  },
  lines: [line('a')],
};

function evaluate(lines = input.lines, movement = source) {
  const result = matchClearingVariance({ ...input, lines }, [movement]);
  assert.ok(result.ok, result.ok ? '' : result.message);
  return result;
}

function refuse(sources: readonly MatchClearingSource[], lines = input.lines) {
  const result = matchClearingVariance({ ...input, lines }, sources);
  assert.ok(!result.ok);
  return result.code;
}

test('clearing: five units at CAD 4 match one posted movement', () => {
  const result = evaluate(
    [
      {
        ...line('a'),
        quantity: '5',
        unitPrice: '4',
        amountMinor: 2000n,
        delivery: { ...delivery, unitCost: '4' },
      },
    ],
    { ...source, entitlement: { quantity: '5', amountMinor: 2000n } },
  );
  assert.equal(result.outcome, 'within');
  assert.equal(result.lines[0]!.clearingMovementId, 'movement-1');
  assert.equal(result.expectedTotalMinor, 2000n);
  assert.equal(result.totalVarianceMinor, 0n);
});

test('clearing: remaining cents follow line IDs regardless of input order', () => {
  const result = evaluate([line('b'), line('c'), line('a')]);
  assert.deepEqual(
    result.lines.map((l) => [l.lineId, l.expectedMinor]),
    [
      ['a', 3333n],
      ['b', 3334n],
      ['c', 3333n],
    ],
  );
  assert.equal(result.expectedTotalMinor, 10000n);
  assert.equal(result.totalVarianceMinor, -1n);
  assert.deepEqual(evaluate([line('a'), line('b'), line('c')]), result);
});

test('clearing: absolute limits use relief while percentage uses frozen cost', () => {
  const result = evaluate([line('a'), line('b')]);
  assert.equal(result.outcome, 'held');
  assert.deepEqual(result.lines[1]!.held, ['lineAbsolute']);
  assert.deepEqual(result.documentHeld, ['documentAbsolute']);
  // A price change below one cent leaves the rounded amount unchanged.
  const repriced = evaluate([{ ...line('a'), unitPrice: '33.334' }]);
  assert.equal(repriced.totalVarianceMinor, 0n);
  assert.deepEqual(repriced.lines[0]!.held, ['pricePercent']);
});

test('clearing: a void restores the stored share', () => {
  const first = { quantity: '1', clearingMinor: 3333n, live: true };
  const second = { quantity: '1', clearingMinor: 3334n, live: true };
  const remaining = (live: boolean) =>
    evaluate(input.lines, {
      ...source,
      settlements: [first, { ...second, live }],
    });
  assert.equal(remaining(true).expectedTotalMinor, 3333n);
  assert.equal(remaining(false).expectedTotalMinor, 3334n);
});

test('clearing: the digest binds each source identity', () => {
  const original = evaluate().varianceDigest;
  assert.notEqual(
    evaluate(input.lines, { ...source, movementId: 'movement-2' })
      .varianceDigest,
    original,
  );
  assert.notEqual(
    evaluate(
      [{ ...line('a'), delivery: { ...delivery, lineId: 'delivery-2' } }],
      { ...source, deliveryLineId: 'delivery-2' },
    ).varianceDigest,
    original,
  );
  assert.notEqual(
    evaluate([{ ...line('a'), order: { ...order, lineId: 'order-2' } }], {
      ...source,
      orderLineId: 'order-2',
    }).varianceDigest,
    original,
  );
});

test('clearing: delivery and order must identify the same source', () => {
  assert.equal(refuse([]), 'MATCH_SOURCE_REQUIRED');
  assert.equal(
    refuse([{ ...source, deliveryLineId: 'delivery-2' }]),
    'MATCH_SOURCE_REQUIRED',
  );
  assert.equal(
    refuse([{ ...source, orderLineId: 'order-2' }]),
    'MATCH_SOURCE_REQUIRED',
  );
});

test('clearing: unit and currency must match the movement', () => {
  assert.equal(refuse([{ ...source, unit: 'case' }]), 'MATCH_UNIT_MISMATCH');
  assert.equal(
    refuse([{ ...source, currency: 'USD' }]),
    'MATCH_CURRENCY_MISMATCH',
  );
});

test('clearing: combined quantities cannot overdraw an open movement', () => {
  const partial = {
    ...source,
    settlements: [{ quantity: '2', clearingMinor: 6667n, live: true }],
  };
  assert.equal(
    refuse([partial], [line('a'), line('b')]),
    'MATCH_QUANTITY_OVER_CAP',
  );
  assert.equal(
    refuse([partial], [{ ...line('a'), quantity: '2', amountMinor: 6667n }]),
    'MATCH_QUANTITY_OVER_CAP',
  );
});

test('clearing: reject ambiguous movement and delivery identities', () => {
  assert.equal(
    refuse([source, { ...source, deliveryLineId: 'other' }]),
    'MATCH_INPUT_INVALID',
  );
  assert.equal(
    refuse([source, { ...source, movementId: 'other' }]),
    'MATCH_INPUT_INVALID',
  );
  for (const field of ['orderLineId', 'deliveryLineId', 'movementId'])
    assert.equal(refuse([{ ...source, [field]: '' }]), 'MATCH_INPUT_INVALID');
});

test('clearing: reject invalid balances and zero quantities before splitting', () => {
  assert.equal(
    refuse([
      {
        ...source,
        settlements: [{ quantity: '3', clearingMinor: 1n, live: true }],
      },
    ]),
    'MATCH_INPUT_INVALID',
  );
  assert.equal(
    refuse([source], [{ ...line('a'), quantity: '0', amountMinor: 0n }]),
    'MATCH_INPUT_INVALID',
  );
  assert.equal(
    refuse([source], [{ ...line('a'), remainingQuantity: '0' }]),
    'MATCH_QUANTITY_OVER_CAP',
  );
});

test('clearing: a revision of zero permits only the unedited company setting', () => {
  const defaults = {
    ...input.tolerance,
    revision: 0,
    lineAbsoluteMinor: null,
    documentAbsoluteMinor: null,
    absoluteCurrency: null,
  };
  const check = (tolerance: MatchInput['tolerance']) =>
    matchClearingVariance({ ...input, tolerance }, [source]);
  const result = check(defaults);
  assert.ok(result.ok);
  const edited = check({ ...defaults, revision: 1 });
  assert.ok(edited.ok);
  assert.notEqual(result.varianceDigest, edited.varianceDigest);
  for (const change of [
    { pricePercent: null },
    { holdFavourable: false },
    { lineAbsoluteMinor: 1n },
    { documentAbsoluteMinor: 1n },
    { absoluteCurrency: 'CAD' },
    { revision: -1 },
  ]) {
    const invalid = check({ ...defaults, ...change });
    assert.ok(!invalid.ok);
    assert.equal(invalid.code, 'MATCH_INPUT_INVALID');
  }
});

test('clearing: order-only charges stay separate from posted deliveries', () => {
  const service = {
    ...line('s'),
    lineClass: 'service',
    delivery: null,
    unitPrice: '36',
    amountMinor: 3600n,
  };
  const mixed = {
    ...input,
    twoWayClasses: ['service'],
    lines: [service, line('a')],
  };
  const result = matchClearingVariance(mixed, [source]);
  assert.ok(result.ok);
  assert.equal(result.lines[1]!.clearingMovementId, undefined);
  assert.equal(result.expectedTotalMinor, 6933n);
  assert.equal(
    matchClearingVariance({ ...mixed, lines: [{ ...service, delivery }] }, [
      source,
    ]).ok,
    false,
  );
  assert.equal(
    matchClearingVariance({ ...input, deliveryDeclared: false }, [source]).ok,
    false,
  );
});

test('clearing: the last fraction may draw zero money and close the quantity', () => {
  const open = {
    ...source,
    entitlement: { quantity: '10', amountMinor: 500n },
    settlements: [{ quantity: '9.99', clearingMinor: 500n, live: true }],
  };
  const result = evaluate(
    [
      {
        ...line('a'),
        quantity: '0.01',
        unitPrice: '0.5',
        amountMinor: 1n,
        delivery: { ...delivery, unitCost: '0.5' },
      },
    ],
    open,
  );
  assert.equal(result.expectedTotalMinor, 0n);
  assert.equal(result.totalVarianceMinor, 1n);
  assert.deepEqual(result.lines[0]!.held, ['lineAbsolute']);
});

test('clearing: the running balance is separate for each movement', () => {
  const second = {
    ...source,
    movementId: 'm2',
    deliveryLineId: 'd2',
    entitlement: { quantity: '1', amountMinor: 3332n },
  };
  const result = matchClearingVariance(
    {
      ...input,
      lines: [
        line('a'),
        { ...line('b'), delivery: { ...delivery, lineId: 'd2' } },
        line('c'),
      ],
    },
    [second, source],
  );
  assert.ok(result.ok);
  assert.deepEqual(
    result.lines.map((l) => [l.expectedMinor, l.clearingMovementId]),
    [
      [3333n, 'movement-1'],
      [3332n, 'm2'],
      [3334n, 'movement-1'],
    ],
  );
  assert.deepEqual(result.documentHeld, ['documentAbsolute']);
});

test('base distribution follows original receipt credits and nets only the price difference', () => {
  const first = {
    movementId: source.movementId,
    clearingAccountId: 'original',
    entryId: 'first',
    lineNumber: 2,
  };
  const second = {
    ...first,
    movementId: 'm2',
    entryId: 'next',
    lineNumber: 4,
    clearingAccountId: 'another',
  };
  const other = {
    ...source,
    movementId: second.movementId,
    deliveryLineId: 'd2',
    entitlement: { quantity: '1', amountMinor: 3332n },
  };
  const match = matchClearingVariance(
    {
      ...input,
      lines: [
        line('c'),
        { ...line('b'), delivery: { ...delivery, lineId: 'd2' } },
        line('a'),
      ],
    },
    [other, source],
  );
  assert.ok(match.ok);
  assert.equal(match.outcome, 'held');
  const result = chargeBaseDistribution(match, [second, first]);
  assert.deepEqual(
    result.shares,
    [
      { ...first, lineId: 'a', clearingMinor: 3333n, priceVarianceMinor: 0n },
      { ...second, lineId: 'b', clearingMinor: 3332n, priceVarianceMinor: 1n },
      { ...first, lineId: 'c', clearingMinor: 3334n, priceVarianceMinor: -1n },
    ],
    'base shares lost original credits or residual cents',
  );
  assert.deepEqual(
    result.clearingDebits,
    [
      { accountId: 'original', amountMinor: 6667n },
      { accountId: 'another', amountMinor: 3332n },
    ],
    'clearing debits mixed accounts or dropped a share',
  );
  assert.equal(
    result.priceVariance,
    null,
    'zero net difference kept a variance leg',
  );
  assert.equal(result.baseMinor, 9999n);
  const same = chargeBaseDistribution(match, [
    first,
    { ...second, clearingAccountId: 'original' },
  ]);
  assert.deepEqual(
    same.clearingDebits,
    [{ accountId: 'original', amountMinor: 9999n }],
    'different movements on one account stayed separate',
  );
  assert.throws(
    () => chargeBaseDistribution(match, [first]),
    /MATCH_DELIVERY_UNAVAILABLE/u,
    'missing original credit silently dropped a line',
  );
  const lower = chargeBaseDistribution(
    evaluate([line('a'), line('b'), line('c')]),
    [first],
  );
  assert.deepEqual(
    lower.priceVariance,
    { side: 'C', amountMinor: 1n },
    'favourable variance lost the credit or its magnitude',
  );
  assert.equal(lower.baseMinor, 9999n, 'base replaced by receipt cost');
  const higher = chargeBaseDistribution(
    evaluate([line('a')], {
      ...source,
      entitlement: { quantity: '3', amountMinor: 1n },
    }),
    [first],
  );
  assert.deepEqual(
    higher.clearingDebits,
    [],
    'zero relief created a clearing debit',
  );
  assert.deepEqual(
    higher.priceVariance,
    { side: 'D', amountMinor: 3333n },
    'positive difference failed to debit variance',
  );
  assert.equal(higher.baseMinor, 3333n);
});

test('charge amount warnings use only the amount visible in both reads', () => {
  const shown = { values: { amount: '25' } };
  const withheld = { ...shown, withheldFieldIds: ['amount'] };
  assert.deepEqual(visibleChargeAmount('amount', shown, shown), {
    amount: '25',
  });
  assert.deepEqual(
    visibleChargeAmount('amount', shown, withheld),
    {},
    'used a withheld selection amount',
  );
  assert.deepEqual(
    visibleChargeAmount('amount', withheld, shown),
    {},
    'used a withheld record amount',
  );
  assert.deepEqual(
    visibleChargeAmount('amount', shown, { values: { amount: '20' } }),
    {},
    'used inconsistent amounts',
  );
  assert.deepEqual(
    visibleChargeAmount('amount', shown, { values: {} }),
    {},
    'used an absent selection amount',
  );
});

test('a locked receipt comparison identifies the draft, release, source records and original credits', () => {
  const row = {
    recordId: 'bill',
    entityId: 'entity',
    revision: 1,
    values: { supplier: 'party' },
  };
  const credit = {
    movement_id: 'm1',
    clearing_account_id: 'clearing',
    units: '5',
    cents: '2000',
  };
  const share = {
    lineId: 'line',
    movementId: 'm1',
    entryId: 'journal',
    lineNumber: 2,
    clearingAccountId: 'clearing',
    clearingMinor: 500n,
    priceVarianceMinor: -1n,
  };
  const base: Parameters<typeof receiptComparisonDigest>[0] = {
    tenant: 'tenant',
    environment: 'test',
    companyId: 'company',
    releaseId: 'release',
    pointerId: 'pointer',
    fence: 1,
    charge: row,
    lines: [{ ...row, recordId: 'line' }],
    orders: [{ ...row, recordId: 'order' }],
    orderLines: [{ ...row, recordId: 'origin' }],
    receipts: [{ ...row, recordId: 'delivered' }],
    varianceDigest: 'variance',
    outcome: 'held',
    currency: 'CAD',
    minorScale: 2,
    credits: [credit, { ...credit, movement_id: 'm2' }],
    shares: [share, { ...share, lineId: 'next', movementId: 'm2' }],
  };
  const digest = receiptComparisonDigest(base);
  const changed = (delta: Partial<typeof base>) =>
    receiptComparisonDigest({ ...base, ...delta });
  assert.match(digest, /^[0-9a-f]{64}$/u);
  assert.equal(
    digest,
    changed({ credits: [...base.credits].reverse() }),
    'lock order changed the comparison',
  );
  for (const key of [
    'tenant',
    'environment',
    'companyId',
    'releaseId',
    'pointerId',
    'varianceDigest',
    'currency',
  ] as const)
    assert.notEqual(digest, changed({ [key]: 'other' }), 'ignored ' + key);
  for (const key of ['fence', 'minorScale'] as const)
    assert.notEqual(digest, changed({ [key]: 3 }), 'ignored ' + key);
  assert.notEqual(digest, changed({ outcome: 'within' }), 'ignored a hold');
  assert.notEqual(
    digest,
    changed({ charge: { ...row, values: { supplier: 'else' } } }),
    'ignored the supplier',
  );
  for (const key of ['lines', 'orders', 'orderLines', 'receipts'] as const)
    assert.notEqual(
      digest,
      changed({ [key]: [{ ...base[key][0], revision: 2 }] }),
      'ignored ' + key,
    );
  for (const key of [
    'movement_id',
    'clearing_account_id',
    'units',
    'cents',
  ] as const)
    assert.notEqual(
      digest,
      changed({ credits: [{ ...credit, [key]: 'other' }, base.credits[1]!] }),
      'ignored balance ' + key,
    );
  for (const [key, value] of Object.entries({
    lineId: 'b',
    movementId: 'm3',
    entryId: 'other',
    lineNumber: 4,
    clearingAccountId: 'different',
    clearingMinor: 501n,
    priceVarianceMinor: 0n,
  }))
    assert.notEqual(
      digest,
      changed({ shares: [{ ...share, [key]: value }, base.shares[1]!] }),
      'ignored share ' + key,
    );
});

test('receipt issue reviews require exact unheld lines and matching book facts', () => {
  const row = {
    ...line('a'),
    unitPrice: '4',
    amountMinor: 400n,
    delivery: { ...delivery, unitCost: '4' },
  };
  const result = evaluate([row, { ...row, lineId: 'b' }], {
    ...source,
    entitlement: { quantity: '2', amountMinor: 800n },
  });
  assert.equal(result.outcome, 'within');
  const checked = {
    ...result,
    comparisonDigest: 'comparison',
    issueOperationId: 'issue',
    supplierId: 'supplier',
    baseDistribution: {
      ...chargeBaseDistribution(result, [
        {
          movementId: source.movementId,
          entryId: 'entry',
          lineNumber: 2,
          clearingAccountId: 'original',
        },
      ]),
      currency: 'CAD',
      minorScale: 2,
    },
    sourceLines: ['a', 'b'].map((lineId) => ({
      lineId,
      revision: 1,
      productId: lineId,
      orderLineId: 'order',
      receiptLineId: 'receipt',
    })),
  };
  const first = { id: 'a', item: 'a', receipt: 'receipt', amount: '400' };
  const second = { ...first, id: 'b', item: 'b' };
  const facts = [second, first];
  assert.deepEqual(
    receiptIssueLines(checked, facts).map((x) => [
      x.lineId,
      x.originalEntryId,
      x.amountMinor,
    ]),
    [
      ['a', 'entry', '400'],
      ['b', 'entry', '400'],
    ],
  );
  for (const delta of [
    { outcome: 'held' as const },
    { documentHeld: ['documentAbsolute' as const] },
  ])
    assert.throws(
      () => receiptIssueLines({ ...checked, ...delta }, facts),
      /RECEIPT_ISSUE_HELD/u,
      'accepted a held comparison',
    );
  for (const rows of [
    [second],
    [...facts, first],
    [first, first],
    [second, { ...first, item: 'other' }],
    [second, { ...first, receipt: 'other' }],
    [second, { ...first, amount: '401' }],
  ])
    assert.throws(
      () => receiptIssueLines(checked, rows),
      /RECEIPT_ISSUE_LINES_CHANGED/u,
      'accepted inconsistent posting facts',
    );
  const swapped = checked.baseDistribution.shares.map((s) => ({
    ...s,
    movementId: 'other',
  }));
  assert.throws(
    () =>
      receiptIssueLines(
        {
          ...checked,
          baseDistribution: { ...checked.baseDistribution, shares: swapped },
        },
        facts,
      ),
    /RECEIPT_ISSUE_LINES_CHANGED/u,
    'accepted a different movement',
  );
  const offsets = result.lines.map((l, i) => ({
    ...l,
    varianceMinor: i ? 1n : -1n,
    chargedMinor: i ? 401n : 399n,
  }));
  assert.throws(
    () =>
      receiptIssueLines({ ...checked, lines: offsets }, [
        { ...first, amount: '399' },
        { ...second, amount: '401' },
      ]),
    /RECEIPT_ISSUE_EXACT_REQUIRED/u,
    'netted opposing price differences',
  );
  assert.throws(
    () => receiptIssueLines({ ...checked, expectedTotalMinor: 799n }, facts),
    /RECEIPT_ISSUE_UNBALANCED/u,
    'accepted an unbalanced review',
  );
});

test('SQL and comparison must identify every cleared bill line exactly once', () => {
  const a = {
    lineId: 'a',
    movementId: 'm',
    quantity: '2',
    amountMinor: '800',
    clearingAccountId: 'original',
    originalEntryId: 'receipt',
    originalLine: 2,
  };
  const b = { ...a, lineId: 'b', quantity: '3', amountMinor: '1200' };
  const lines = [a, b];
  verifyDraftSplits(lines, [b, a]);
  for (const bad of [
    [],
    [a],
    [b, b],
    [a, a, b],
    [a, b, { ...b, lineId: 'c' }],
  ]) {
    assert.throws(
      () => verifyDraftSplits(lines, bad),
      /RECEIPT_ISSUE_SPLITS_CHANGED/u,
      'accepted a different line set',
    );
  }
  for (const bad of [[], [a, a]]) {
    assert.throws(
      () => verifyDraftSplits(bad, bad.slice(0, 1)),
      /RECEIPT_ISSUE_SPLITS_CHANGED/u,
      'accepted an invalid comparison',
    );
  }
  for (const [key, value] of Object.entries({
    movementId: 'other',
    quantity: '1',
    amountMinor: '801',
    clearingAccountId: 'other',
    originalEntryId: 'other',
    originalLine: 4,
  }))
    assert.throws(
      () => verifyDraftSplits(lines, [{ ...a, [key]: value }, b]),
      /RECEIPT_ISSUE_SPLITS_CHANGED/u,
      'accepted changed split ' + key,
    );
  assert.throws(
    () =>
      verifyDraftSplits(lines, [
        { ...b, lineId: 'a' },
        { ...a, lineId: 'b' },
      ]),
    /RECEIPT_ISSUE_SPLITS_CHANGED/u,
    'accepted swapped allocations',
  );
});

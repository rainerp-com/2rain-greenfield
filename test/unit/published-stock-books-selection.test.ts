/**
 * BUILDER-STOCK-SELECTION-1: a review of an owner's explicit account
 * selections for a published stock operation, judged against the real
 * `previewStockBooksChoices` (run here over a fake client that answers its
 * three reads). Only a review: nothing is defaulted, assigned or written.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { STOCK_BOOKS_FACTS_SQL } from '../../packages/postgres-provider/src/published-stock-books-facts.js';
import {
  STOCK_BOOKS_CANDIDATES_SQL,
  STOCK_BOOKS_CATALOG_SQL,
} from '../../packages/postgres-provider/src/published-stock-books-choices.js';
import { reviewStockBooksSelection } from '../../packages/postgres-provider/src/published-stock-books-selection.js';

const COMPANY = '00000000-0000-4000-8000-0000000000c1';
const RELEASE = '00000000-0000-4000-8000-0000000000a1';
const ASSET = '00000000-0000-4000-8000-000000000001';
const CLEARING = '00000000-0000-4000-8000-000000000002';
const SPENT = '00000000-0000-4000-8000-000000000004';
const role = (name: string) => 'northstar.ledger:role.' + name;
const RECEIPT = 'northstar.app:operation.custom_arrivals_action_receive_stock';

const receipt = {
  operationId: RECEIPT,
  lifecycle: 'active',
  documentPosting: {
    bindingVersion: 'documentStock/v5',
    engine: 'northstar.inventory:capability.posting',
    header: { entity: 'northstar.app:entity.custom_arrivals' },
    lines: { relation: 'northstar.app:relation.custom_arrivals_lines_parent' },
    state: {
      field: 'northstar.app:field.custom_arrivals_state',
      from: 'northstar.app:state.custom_arrivals_ready',
      to: 'northstar.app:state.custom_arrivals_received',
    },
    roles: {
      effectiveAt: 'northstar.app:field.custom_arrivals_received_at',
      quantity: 'northstar.app:field.custom_arrivals_lines_arrived',
      unit: 'northstar.app:field.custom_arrivals_lines_unit',
      item: 'northstar.app:relation.custom_arrivals_lines_product',
      location: 'northstar.app:relation.custom_arrivals_location',
      costObject: 'northstar.app:relation.custom_arrivals_source',
      unitCost: 'northstar.app:field.custom_arrivals_lines_unit_cost',
      currency: 'northstar.app:field.custom_arrivals_currency',
    },
    options: {},
    effect: 'receive',
    costing: 'actual',
  },
};

const candidate = (id: string, kind: string, over = {}) => ({
  accountId: id,
  companyId: COMPANY,
  roleId: role(kind),
  accountCode: kind === 'inventory_asset' ? '1200' : '2100',
  label: kind,
  origin: false,
  unbalanced: false,
  live: false,
  ...over,
});

/** The company's stored mapping (unenrolled unless `enrolled`) and its
 * active candidate rows, served to the real preview's own SQL. */
function database(
  enrolled: boolean,
  candidates: unknown[],
  assetActive = true,
) {
  const asked: { sql: string; values: unknown[] }[] = [];
  const facts = {
    scoped: true,
    enrolment: enrolled
      ? { assetAccountId: ASSET, clearingAccountId: CLEARING }
      : null,
    cost_account: null,
    routes: [],
    accounts: enrolled
      ? [
          {
            companyId: COMPANY,
            accountId: ASSET,
            kindRoleId: role('inventory_asset'),
            active: assetActive,
          },
          {
            companyId: COMPANY,
            accountId: CLEARING,
            kindRoleId: role('accrued_liability'),
            active: true,
          },
        ]
      : [],
    currencies: ['CAD'],
  };
  const client = {
    query: (sql: string, values: unknown[]) => {
      asked.push({ sql, values });
      if (sql === STOCK_BOOKS_FACTS_SQL)
        return Promise.resolve({ rows: [facts] });
      if (sql === STOCK_BOOKS_CATALOG_SQL)
        return Promise.resolve({ rows: [{ operations: [receipt] }] });
      if (sql === STOCK_BOOKS_CANDIDATES_SQL)
        return Promise.resolve({ rows: candidates });
      return Promise.reject(new Error('unexpected query'));
    },
  } as unknown as PoolClient;
  return { asked, client };
}

const ask = (selections: { slot: string; accountId: string }[]) => ({
  companyId: COMPANY,
  releaseId: RELEASE,
  operationId: RECEIPT,
  selections,
});

const OPEN = [
  candidate(ASSET, 'inventory_asset'),
  candidate(CLEARING, 'accrued_liability'),
];

test('explicit eligible selections are valid, and the review only reads', async () => {
  const db = database(false, OPEN);
  const review = await reviewStockBooksSelection(
    db.client,
    ask([
      { slot: 'inventoryAsset', accountId: ASSET },
      { slot: 'receiptClearing', accountId: CLEARING },
    ]),
  );
  assert.ok(review.kind === 'selectionReview', JSON.stringify(review));
  assert.deepEqual(
    [review.reviewOnly, review.selectionsValid, review.problems],
    [true, true, []],
  );
  assert.deepEqual(
    review.slots.map((s) => [
      s.slot,
      s.state,
      s.accountId,
      s.selected,
      s.verdict,
    ]),
    [
      ['inventoryAsset', 'choose', null, ASSET, 'selected'],
      ['receiptClearing', 'choose', null, CLEARING, 'selected'],
    ],
    'the review changed a slot or its mapping',
  );
  // The preview's own reads only; a selected ID never reaches the database.
  assert.deepEqual(
    db.asked.map((a) => a.sql),
    [
      STOCK_BOOKS_FACTS_SQL,
      STOCK_BOOKS_CATALOG_SQL,
      STOCK_BOOKS_CANDIDATES_SQL,
    ],
  );
  assert.ok(
    db.asked.every((a) => a.values.every((v) => v !== ASSET && v !== CLEARING)),
    'a selection was sent to the database',
  );
  assert.ok(
    review.slots.every((s) => s.notChecked.length > 0),
    'the enrolment preconditions were dropped',
  );
});

test('an only candidate is never chosen for the owner', async () => {
  const review = await reviewStockBooksSelection(
    database(false, OPEN).client,
    ask([]),
  );
  assert.ok(review.kind === 'selectionReview');
  assert.equal(review.selectionsValid, false);
  assert.deepEqual(review.problems, [
    { kind: 'missingSelection', slot: 'inventoryAsset' },
    { kind: 'missingSelection', slot: 'receiptClearing' },
  ]);
  assert.ok(
    review.slots.every((s) => s.selected === null && s.accountId === null),
  );
});

test('unknown, repeated, wrong-role and conflicting selections are refused', async () => {
  const review = await reviewStockBooksSelection(
    database(false, OPEN).client,
    ask([
      { slot: 'costOfSales', accountId: ASSET },
      { slot: 'bank', accountId: ASSET },
      { slot: 'inventoryAsset', accountId: CLEARING },
      { slot: 'inventoryAsset', accountId: ASSET },
      { slot: 'receiptClearing', accountId: CLEARING },
    ]),
  );
  assert.ok(review.kind === 'selectionReview');
  assert.equal(review.selectionsValid, false);
  assert.deepEqual(review.problems, [
    // The receipt needs no cost of sales: that slot is unknown here.
    { kind: 'unknownSlot', slot: 'costOfSales' },
    { kind: 'unknownSlot', slot: 'bank' },
    { kind: 'slotSelectedTwice', slot: 'inventoryAsset' },
    {
      kind: 'accountSelectedTwice',
      accountId: CLEARING,
      slots: ['inventoryAsset', 'receiptClearing'],
    },
    // A clearing account is not an inventory asset candidate.
    { kind: 'notCandidate', slot: 'inventoryAsset', accountId: CLEARING },
  ]);
  assert.deepEqual(
    review.slots.map((s) => s.verdict),
    ['refused', 'refused'],
  );
});

test('a blocked or absent account is refused with its reason', async () => {
  const review = await reviewStockBooksSelection(
    database(false, [
      candidate(ASSET, 'inventory_asset', { origin: true }),
      candidate(CLEARING, 'accrued_liability'),
    ]).client,
    ask([
      { slot: 'inventoryAsset', accountId: ASSET },
      { slot: 'receiptClearing', accountId: SPENT },
    ]),
  );
  assert.ok(review.kind === 'selectionReview');
  assert.deepEqual(review.problems, [
    {
      kind: 'blockedCandidate',
      slot: 'inventoryAsset',
      accountId: ASSET,
      reasons: ['originAccount'],
    },
    { kind: 'notCandidate', slot: 'receiptClearing', accountId: SPENT },
  ]);
});

test('an assigned slot is immutable, and with no selection stays fixed', async () => {
  const fixed = await reviewStockBooksSelection(
    database(true, []).client,
    ask([]),
  );
  assert.ok(fixed.kind === 'selectionReview');
  assert.deepEqual(
    [
      fixed.selectionsValid,
      fixed.slots.map((s) => [s.state, s.accountId, s.verdict]),
    ],
    [
      true,
      [
        ['fixed', ASSET, 'fixed'],
        ['fixed', CLEARING, 'fixed'],
      ],
    ],
  );
  const replaced = await reviewStockBooksSelection(
    database(true, []).client,
    ask([{ slot: 'inventoryAsset', accountId: SPENT }]),
  );
  assert.ok(replaced.kind === 'selectionReview');
  assert.deepEqual(replaced.problems, [
    { kind: 'slotNotOpen', slot: 'inventoryAsset', state: 'fixed' },
  ]);
  assert.deepEqual(
    replaced.slots.map((s) => s.accountId),
    [ASSET, CLEARING],
    'a selection replaced an assignment',
  );
});

test('an unsupported operation is passed through, never reviewed', async () => {
  const review = await reviewStockBooksSelection(database(false, OPEN).client, {
    ...ask([{ slot: 'inventoryAsset', accountId: ASSET }]),
    operationId: 'northstar.app:operation.not_published',
  });
  assert.notEqual(review.kind, 'selectionReview');
});

test('two selections of an open slot must not endorse the first account', async () => {
  const review = await reviewStockBooksSelection(
    database(false, [...OPEN, candidate(SPENT, 'inventory_asset')]).client,
    ask([
      { slot: 'inventoryAsset', accountId: ASSET },
      { slot: 'inventoryAsset', accountId: SPENT },
      { slot: 'receiptClearing', accountId: CLEARING },
    ]),
  );
  assert.ok(review.kind === 'selectionReview');
  assert.deepEqual(review.problems, [
    { kind: 'slotSelectedTwice', slot: 'inventoryAsset' },
  ]);
  assert.equal(review.selectionsValid, false);
  assert.equal(
    review.slots.find((s) => s.slot === 'inventoryAsset')?.verdict,
    'refused',
  );
});

test('an inactive fixed account prevents a valid selection review', async () => {
  const review = await reviewStockBooksSelection(
    database(true, [], false).client,
    ask([]),
  );
  assert.ok(review.kind === 'selectionReview');
  const slot = review.slots.find((s) => s.slot === 'inventoryAsset');
  assert.ok(slot);
  assert.deepEqual(slot.problems, ['inactive']);
  assert.equal(slot.state, 'fixedIncompatible');
  assert.equal(review.selectionsValid, false);
  assert.equal(slot.verdict, 'refused');
});

test('a conflicting account on a repeated slot refuses both slots in either order', async () => {
  for (const ids of [
    [ASSET, CLEARING],
    [CLEARING, ASSET],
  ]) {
    const review = await reviewStockBooksSelection(
      database(false, OPEN).client,
      ask([
        ...ids.map((accountId) => ({ slot: 'inventoryAsset', accountId })),
        { slot: 'receiptClearing', accountId: CLEARING },
      ]),
    );
    assert.ok(review.kind === 'selectionReview');
    assert.equal(review.selectionsValid, false);
    assert.deepEqual(
      review.slots.map((s) => s.verdict),
      ['refused', 'refused'],
    );
    assert.equal(review.slots[0]!.selected, null);
    assert.deepEqual(review.problems, [
      { kind: 'slotSelectedTwice', slot: 'inventoryAsset' },
      {
        kind: 'accountSelectedTwice',
        accountId: CLEARING,
        slots: ['inventoryAsset', 'receiptClearing'],
      },
      { kind: 'notCandidate', slot: 'inventoryAsset', accountId: CLEARING },
    ]);
  }
});

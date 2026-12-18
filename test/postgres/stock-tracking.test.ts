// postgres-suite: postgres-inventory
/**
 * LOT-SERIAL-1 (ADR-0016 v2, Proposed): the tracking number is the fourth
 * member of stock identity, and the posting kernel refuses it in-transaction:
 * a number on an untracked item, a missing number on a tracked one, a lot that
 * is not at the place, a serial received twice or shipped twice, and a serial
 * line that moves more than one. Existing untracked stock posts and reads as
 * before (v1, "Not tracked").
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  fulfillmentColumn,
  fulfillmentTable,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const OTHER_PLACE = '71000000-0000-4000-8000-000000000023';

type Fixture = Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0];
/** [from, to, quantity, tracking number] -- From and To by the sign. */
type Line = readonly [
  from: string | null,
  to: string | null,
  quantity: string,
  tracking?: string,
];

const refusal = (code: string) => (error: unknown) => {
  assert.ok(
    error instanceof InventoryPostingError,
    `expected ${code}, got ${String(error)}`,
  );
  assert.equal(error.code, code);
  return true;
};

function canonical(value: unknown): string {
  const text = String(value);
  return /^-?\d+\.\d+$/u.test(text)
    ? text.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1')
    : text;
}

async function world(fixture: Fixture) {
  const target = await governedStorageTarget();
  const entity = (local: string) =>
    target.entities.find(
      (value) => value.entityId === `${ns}:entity.${local}`,
    )!;
  const movement = entity('inventory_movement');
  const column = (name: string) =>
    fulfillmentColumn(movement, `inventory_movement_${name}`);
  const scope = [
    fixture.app.runtime.identity.tenantId,
    fixture.app.runtime.identity.environmentId,
    fixture.scope,
  ];

  /** Read from PostgreSQL directly: the ledger is the only truth. */
  const balance = async (
    item: string,
    place: string,
    tracking: string | null,
  ) =>
    canonical(
      (
        await fixture.pool.query<{ quantity: string }>(
          `SELECT coalesce(sum(${column('quantity_delta')}), 0)::text AS quantity
             FROM ${fulfillmentTable(movement)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${movement.legalEntity!.column} = $3
              AND ${column('item_id')} = $4 AND ${column('location_id')} = $5
              AND ${column('tracking_number')} IS NOT DISTINCT FROM $6`,
          [...scope, item, place, tracking],
        )
      ).rows[0]!.quantity,
    );
  const stamps = async (document: string) =>
    (
      await fixture.pool.query<{ tracking: string | null; version: string }>(
        `SELECT ${column('tracking_number')} AS tracking,
                ${column('stock_dimension_set_version')} AS version
           FROM ${fulfillmentTable(movement)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${movement.legalEntity!.column} = $3
            AND ${column('source_id')} = $4
          ORDER BY ${column('quantity_delta')}`,
        [...scope, document],
      )
    ).rows.map((row) => ({
      tracking: row.tracking,
      version: row.version.split(':option.stock_dimension_set_version_')[1],
    }));
  const movementCount = async () =>
    Number(
      (
        await fixture.pool.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM ${fulfillmentTable(movement)}
            WHERE tenant_id = $1 AND environment_id = $2`,
          scope.slice(0, 2),
        )
      ).rows[0]!.count,
    );

  const newItem = async (tracking: 'none' | 'batch' | 'unit', sku: string) =>
    (
      await fixture.create(
        'item',
        {
          sku,
          name: `Tracked specimen ${sku}`,
          base_unit: 'EA',
          tracking: `${ns}:option.item_tracking_${tracking}`,
        },
        {},
        false,
      )
    ).recordId;

  /** A stock document as the editor saves one, each line with its number. */
  const document = async (
    type: 'adjustment' | 'transfer',
    item: string,
    lines: readonly Line[],
  ) => {
    const recordId = randomUUID();
    const header = await fixture.create(
      'inventory_transaction',
      {
        actor_id: 'stock-tracking-test',
        effective_at: new Date().toISOString(),
        recorded_at: new Date().toISOString(),
        reason_code: 'COUNTED',
        reason_narrative: 'LOT-SERIAL-1 specimen',
        source_type: 'inventoryTransaction',
        source_id: recordId,
        state: `${ns}:option.inventory_transaction_state_draft`,
        type: `${ns}:option.inventory_transaction_type_${type}`,
      },
      {},
      true,
      recordId,
    );
    for (const [index, [from, to, quantity, tracking]] of lines.entries())
      await fixture.create(
        'inventory_transaction_line',
        {
          from_location_id: from,
          to_location_id: to,
          item_id: item,
          line_number: String(index + 1),
          quantity,
          unit_id: 'EA',
          ...(tracking === undefined ? {} : { tracking_number: tracking }),
        },
        { transaction: recordId },
      );
    return { recordId, revision: header.revision };
  };
  const post = async (
    type: 'adjustment' | 'transfer',
    item: string,
    lines: readonly Line[],
  ) => {
    const draft = await document(type, item, lines);
    return {
      draft,
      run: () =>
        fixture.invoke(
          'inventory_transaction_post',
          { recordId: draft.recordId, expectedRevision: draft.revision },
          randomUUID(),
        ),
    };
  };
  const posted = async (
    type: 'adjustment' | 'transfer',
    item: string,
    lines: readonly Line[],
  ) => {
    const { draft, run } = await post(type, item, lines);
    const result = await run();
    assert.equal(result.outcome, 'succeeded');
    return draft.recordId;
  };
  /** A refused Post writes no movement anywhere. */
  const refused = async (
    code: string,
    type: 'adjustment' | 'transfer',
    item: string,
    lines: readonly Line[],
  ) => {
    const before = await movementCount();
    const { run } = await post(type, item, lines);
    await assert.rejects(run(), refusal(code));
    assert.equal(await movementCount(), before, `${code} wrote nothing`);
  };
  return { balance, newItem, post, posted, refused, stamps, movementCount };
}

test(
  'LOT-SERIAL-1: the kernel keeps stock per tracking number and refuses a missing, wrong or duplicated one',
  { timeout: 600_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const w = await world(fixture);
      const main = fixture.location;

      // Existing untracked stock posts as before: v1, no number ("Not tracked").
      const before = await w.balance(fixture.item, main, null);
      const plain = await w.posted('adjustment', fixture.item, [
        [main, null, '-1'],
      ]);
      assert.deepEqual(await w.stamps(plain), [
        { tracking: null, version: 'v1' },
      ]);
      assert.equal(
        await w.balance(fixture.item, main, null),
        canonical(String(Number(before) - 1)),
      );
      // An untracked item refuses a number, even on stock coming in.
      await w.refused(
        'INVENTORY_TRACKING_NUMBER_NOT_TRACKED',
        'adjustment',
        fixture.item,
        [[null, main, '1', 'L-1']],
      );

      // A batch-tracked item: every movement names its lot.
      const batch = await w.newItem('batch', 'LOT-A');
      const received = await w.posted('adjustment', batch, [
        [null, main, '10', 'L-17'],
        [null, main, '5', 'L-18'],
      ]);
      assert.deepEqual(await w.stamps(received), [
        { tracking: 'L-18', version: 'v2' },
        { tracking: 'L-17', version: 'v2' },
      ]);
      await w.refused(
        'INVENTORY_TRACKING_NUMBER_REQUIRED',
        'adjustment',
        batch,
        [[null, main, '1']],
      );
      // A lot that is not at the place refuses, even with 15 on hand in all.
      await w.refused('INVENTORY_STOCK_NEGATIVE', 'adjustment', batch, [
        [main, null, '-1', 'L-99'],
      ]);
      // More than the lot holds refuses, though the item has enough in total.
      await w.refused('INVENTORY_STOCK_NEGATIVE', 'adjustment', batch, [
        [main, null, '-6', 'L-18'],
      ]);
      await w.posted('adjustment', batch, [[main, null, '-3', 'L-17']]);
      // A transfer moves the lot it names, out and in.
      await w.posted('transfer', batch, [[main, OTHER_PLACE, '2', 'L-17']]);
      assert.equal(await w.balance(batch, main, 'L-17'), '5');
      assert.equal(await w.balance(batch, OTHER_PLACE, 'L-17'), '2');
      assert.equal(await w.balance(batch, main, 'L-18'), '5');
      await w.refused('INVENTORY_STOCK_NEGATIVE', 'transfer', batch, [
        [OTHER_PLACE, main, '3', 'L-17'],
      ]);
      await w.refused(
        'INVENTORY_TRACKING_NUMBER_INVALID',
        'adjustment',
        batch,
        [[null, main, '1', ' L-17']],
      );

      // A unit-tracked item: one per number, on hand at most once.
      const unit = await w.newItem('unit', 'SER-A');
      await w.posted('adjustment', unit, [[null, main, '1', 'S-001']]);
      await w.refused('INVENTORY_TRACKING_UNIT_QUANTITY', 'adjustment', unit, [
        [null, main, '2', 'S-002'],
      ]);
      // Received twice, at the same place or at another one.
      await w.refused('INVENTORY_TRACKING_UNIT_DUPLICATE', 'adjustment', unit, [
        [null, main, '1', 'S-001'],
      ]);
      await w.refused('INVENTORY_TRACKING_UNIT_DUPLICATE', 'adjustment', unit, [
        [null, OTHER_PLACE, '1', 'S-001'],
      ]);
      // Shipped twice.
      await w.posted('adjustment', unit, [[main, null, '-1', 'S-001']]);
      await w.refused('INVENTORY_STOCK_NEGATIVE', 'adjustment', unit, [
        [main, null, '-1', 'S-001'],
      ]);
      // Gone, it may come back once.
      await w.posted('adjustment', unit, [[null, OTHER_PLACE, '1', 'S-001']]);
      assert.equal(await w.balance(unit, OTHER_PLACE, 'S-001'), '1');
      assert.equal(await w.balance(unit, main, 'S-001'), '0');
    });
  },
);

test(
  'LOT-SERIAL-1: two sessions shipping the same serial, or receiving it at two places, commit exactly one',
  { timeout: 600_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const w = await world(fixture);
      const main = fixture.location;
      const unit = await w.newItem('unit', 'SER-RACE');
      await w.posted('adjustment', unit, [[null, main, '1', 'S-RACE']]);

      for (const round of [1, 2, 3]) {
        const first = await w.post('adjustment', unit, [
          [main, null, '-1', 'S-RACE'],
        ]);
        const second = await w.post('adjustment', unit, [
          [main, null, '-1', 'S-RACE'],
        ]);
        const outcomes = await Promise.allSettled([first.run(), second.run()]);
        assert.equal(
          outcomes.filter((outcome) => outcome.status === 'fulfilled').length,
          1,
          `ship round ${String(round)}: exactly one commits`,
        );
        const loser = outcomes.find(
          (outcome) => outcome.status === 'rejected',
        ) as PromiseRejectedResult;
        refusal('INVENTORY_STOCK_NEGATIVE')(loser.reason);
        assert.equal(await w.balance(unit, main, 'S-RACE'), '0');

        // Received at two places at once: the item row lock serializes them.
        const here = await w.post('adjustment', unit, [
          [null, main, '1', 'S-RACE'],
        ]);
        const there = await w.post('adjustment', unit, [
          [null, OTHER_PLACE, '1', 'S-RACE'],
        ]);
        const received = await Promise.allSettled([here.run(), there.run()]);
        assert.equal(
          received.filter((outcome) => outcome.status === 'fulfilled').length,
          1,
          `receive round ${String(round)}: exactly one commits`,
        );
        refusal('INVENTORY_TRACKING_UNIT_DUPLICATE')(
          (
            received.find(
              (outcome) => outcome.status === 'rejected',
            ) as PromiseRejectedResult
          ).reason,
        );
        const total =
          Number(await w.balance(unit, main, 'S-RACE')) +
          Number(await w.balance(unit, OTHER_PLACE, 'S-RACE'));
        assert.equal(total, 1, 'the serial is on hand exactly once');
        if ((await w.balance(unit, OTHER_PLACE, 'S-RACE')) === '1')
          await w.posted('transfer', unit, [
            [OTHER_PLACE, main, '1', 'S-RACE'],
          ]);
      }
    });
  },
);

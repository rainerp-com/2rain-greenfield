/**
 * GREEN-TAG-1, DELIVER-UNIT-1: a unit that is stock, out with a customer of the
 * returned-unit company, and where its item stands.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { requiresIssueReview } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { NS } from '../agent/agent-world.js';
import { op } from './booking-edges-world.js';
import { manager } from './booking-slot-ui-world.js';
import type { returnedUnitWorld } from './returned-unit-world.js';

type World = Awaited<ReturnType<typeof returnedUnitWorld>>;

/** FIXTURE: one more on hand where the units of `make` are kept, posted a day
 * ago. */
export async function oneOnHand(
  { world }: World,
  make: Awaited<ReturnType<World['setting']>>,
) {
  const opening = randomUUID();
  const at = new Date(Date.now() - 86_400_000).toISOString();
  await world.create(
    'inventory_transaction',
    {
      actor_id: 'fixture',
      effective_at: at,
      recorded_at: at,
      reason_code: 'SETUP',
      reason_narrative: 'One unit on hand',
      source_id: opening,
      source_type: 'inventoryTransaction',
      state: `${NS}:option.inventory_transaction_state_draft`,
      type: `${NS}:option.inventory_transaction_type_adjustment`,
    },
    {},
    opening,
  );
  await world.create(
    'inventory_transaction_line',
    {
      item_id: make.item,
      to_location_id: make.place,
      line_number: '1',
      quantity: '1',
      unit_id: 'EA',
    },
    { transaction: opening },
  );
  const post = op('inventory_transaction_post');
  assert.equal(
    await world.runtime.entry.run(manager, (view) =>
      Promise.resolve(requiresIssueReview(view, post)),
    ),
    false,
  );
  await world.invoke('inventory_transaction_post', {
    recordId: opening,
    expectedRevision: 1,
  });
}

/** A stocked unit of a kind with two questions, out with a customer. */
export async function stockedRental(
  w: World,
  code: string,
  from = 10,
  /** How many the place holds before the hand-over. */
  onHand = 1,
) {
  const { world } = w;
  const make = await w.setting(code);
  const kind = await w.kind(`Kind ${code}`, [
    ['Brakes hold', true],
    ['No oil leaks', true],
  ]);
  const unit = (await make.unit(`Loader ${code}`, { kind })).recordId;
  for (let one = 0; one < onHand; one += 1) await oneOnHand(w, make);
  const name = `Rental ${code}`;
  /** Where the item stands, by place; places with none are left out. */
  const stock = async () => {
    const cell = (row: { values: Record<string, unknown> }, id: string) =>
      row.values[`${NS}:field.posted_stock_balance_${id}`];
    const rows = (await world.list(
      `${NS}:query.posted_stock_balance_list`,
    )) as unknown as { values: Record<string, unknown> }[];
    return Object.fromEntries(
      rows
        .filter(
          (row) =>
            cell(row, 'item_id') === make.item &&
            Number(cell(row, 'posted_quantity')) !== 0,
        )
        .map((row) => [
          String(cell(row, 'location_id')),
          Number(cell(row, 'posted_quantity')),
        ]),
    );
  };
  assert.deepEqual(await stock(), { [make.place]: onHand });
  // The hire begins in ten minutes, after the opening stock was recorded.
  const rented = await w.rentOut(make, unit, name, from);
  /** The Return, and the assistant's, twenty minutes into the hire. */
  const later = <T>(run: () => Promise<T>) => w.atClock(30, run);
  const away = await stock();
  const { [make.place]: left, ...elsewhere } = away;
  assert.deepEqual(Object.values(elsewhere), [1]);
  assert.equal(left ?? 0, onHand - 1, 'the hand-over moved nothing in stock');
  return { w, make, unit, name, stock, away, later, ...rented };
}

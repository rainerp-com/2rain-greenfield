/**
 * PAIRS-FIX-1: two parts of Customize go together whichever an owner adds
 * first. Each case is an order that was refused while the other one worked.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  differences,
  normalized,
  orderOf,
  partOf,
  tryParts,
} from '../helpers/part-pairs-run.js';
import { pairSays } from '../helpers/part-pairs-sets.js';

const made = (first: string, second: string) => {
  const order = orderOf(partOf(first), partOf(second));
  assert.ok(typeof order !== 'string');
  const { authored, said } = tryParts(order);
  assert.ok(authored, said);
  return authored;
};
type Row = Record<string, unknown>;
const operations = (first: string, second: string) =>
  normalized(made(first, second)).operations as unknown as Row[];

test('lines take stock first, stages afterwards: the same design as the other way round', () => {
  assert.equal(pairSays('stock.lines', 'stage.plain'), null);
  assert.deepEqual(
    differences(
      normalized(made('stock.lines', 'stage.plain')),
      normalized(made('stage.plain', 'stock.lines')),
    ),
    [],
  );
  // The way back to the first stage waits for a slip that is not issued.
  const [take] = operations('stock.lines', 'stage.plain').filter(
    (o) => o.lineStock,
  );
  assert.deepEqual(((take!.lineStock as Row).host as Row).reopenMoves, [
    'northstar.app:operation.custom_orders_action_reopen',
  ]);
});

test('edits need approval first, a button afterwards: the same design as the other way round', () => {
  assert.equal(pairSays('approval.edits', 'raise.bill'), null);
  assert.deepEqual(
    differences(
      normalized(made('approval.edits', 'raise.bill')),
      normalized(made('raise.bill', 'approval.edits')),
    ),
    [],
  );
});

test('edits need approval first, a price afterwards: Edit alone keeps it, and prices keep the stages Edit has', () => {
  assert.equal(pairSays('approval.edits', 'price.day'), null);
  const all = operations('approval.edits', 'price.day');
  const edit = 'northstar.app:operation.custom_orders_update';
  assert.deepEqual(
    all.filter((o) => o.changeApproval).map((o) => o.operationId),
    [edit],
  );
  const { precondition } = all.find((o) => o.operationId === edit)!;
  const priced = all.filter(
    (o) =>
      (((o.effect as Row).capability as Row | undefined)?.targetId ?? '') ===
      'northstar.billing:capability.terms',
  );
  assert.equal(priced.length, 3);
  for (const action of priced)
    assert.deepEqual(action.precondition, precondition);
});

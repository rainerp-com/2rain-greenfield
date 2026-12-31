/**
 * FINISH-COST-1 states the functions of who sees a cost, and of what a stock
 * movement must prove, again. The lines that no longer stand are exactly these;
 * every other clause of the last live body is still there.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { linesGone } from '../helpers/live-bodies.js';

test('FINISH-COST-1: nothing else is lost in the functions it states again', () => {
  const gone = linesGone('_finish_cost.sql');
  assert.deepEqual(
    Object.keys(gone).sort(),
    [
      'inventory_valued_route',
      'inventory_value_costs_movements',
      'stock_cost_right',
      'stock_difference_costs_read',
      'stock_finish_difference',
      'stock_finish_legacy',
      'stock_movement_complete',
    ].sort(),
  );
  const COLUMNS = ["cols:=ent#>'{factStorage,fieldColumns}';"];
  // Read whole in the packet: the reads of the query have a function of their own.
  const { stock_cost_right: rewritten, ...rest } = gone;
  assert.ok(rewritten!.length > 0);
  assert.deepEqual(rest, {
    inventory_valued_route: [
      'AND north_star_internal.stock_cost_source_gone(c,known) THEN RETURN NULL; END IF;',
    ],
    inventory_value_costs_movements: [
      'enrolled boolean; every_action boolean; readable text[]; damaged boolean; facts jsonb; withheld jsonb; BEGIN',
      "every_action:=NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v",
    ],
    stock_difference_costs_read: [
      'WITH queries AS MATERIALIZED (SELECT q FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,',
    ],
    stock_finish_difference: COLUMNS,
    stock_finish_legacy: COLUMNS,
    stock_movement_complete: [
      "(to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,",
      "(to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,",
      "AND (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric=0)",
    ],
  });
});

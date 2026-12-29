/**
 * FIRST-STOCK-1 states five functions again. The lines that no longer stand are
 * exactly these; every other clause of the last live body is still there.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { linesGone } from '../helpers/live-bodies.js';

test('FIRST-STOCK-1: nothing else is lost in the functions it states again', () => {
  assert.deepEqual(linesGone('_first_stock.sql'), {
    inventory_valued_route: [
      'AND EXISTS (SELECT FROM north_star_internal.stock_cost_gone_needs(c,known) need',
    ],
    ledger_apply_stock_setup: [],
    ledger_stock_setup_read: [],
    stock_cost_right: [
      'FROM north_star_internal.stock_cost_gone_needs(c,ARRAY(SELECT resource FROM live WHERE resource IS NOT NULL)) gone',
    ],
    stock_enrol_company: [],
  });
});

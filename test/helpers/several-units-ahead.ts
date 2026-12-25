/**
 * SEVERAL-UNITS-1 on PostgreSQL: time billed ahead on a line. The button on the
 * line gives back what was not used, of that unit alone.
 */
import assert from 'node:assert/strict';

import { AHEAD_PLAN, AHEAD_RATES } from './credit-ahead-plan.js';
import { later } from './proof-hire-price.js';
import { at, when, type Json, type ProofWorld } from './proof-world.js';
import {
  DEPOSIT,
  INVOICE,
  ORDER,
  UNIT,
  severalUnits,
} from './several-units.js';

export async function unitAhead(w: ProofWorld): Promise<void> {
  const s = await severalUnits(w);
  const start = '2027-06-01T09:00';
  await w.clock('2027-05-31T09:00');
  const one = await s.order(await w.party('Alder'));
  await w.edit(ORDER, one.id, {
    from: when(start),
    until: when(later(start, 60)),
  });
  const units = [
    await one.unit(start, later(start, 60)),
    await one.unit(start, later(start, 60)),
  ] as const;
  for (const [k, unit] of units.entries()) {
    await unit.hold(s.pumps[k]!);
    await unit.confirm();
  }
  await w.publish(ORDER, one.id, DEPOSIT, { price: '50' });
  await w.publish(UNIT, units[0].line, AHEAD_PLAN, AHEAD_RATES);
  await w.clock(start);
  for (const unit of units) await unit.out();
  assert.equal(await w.generate(ORDER, one.id), 'succeeded');
  const charged = async (line: string) =>
    (await w.charges(line, INVOICE)).map((c) => c.cents).sort();
  assert.deepEqual(await charged(one.id), ['5000']);
  for (const { line } of units)
    assert.deepEqual(await charged(line), ['100000', '12000']);
  // Issued once its days are over; then the first turns out to be back
  // since the tenth day.
  await w.clock(later(start, 28));
  const [{ invoice } = { invoice: '' }] = await w.charges(
    units[0].line,
    INVOICE,
  );
  assert.equal(
    await w.issue(INVOICE, invoice, later(start, 28).slice(0, 10)),
    'succeeded',
  );
  await units[0].back(new Date(at(later(start, 10))).toISOString());
  const button = (w.authored().documentGenerations as Json[]).find(
    (g) => (g.target as Json).kind === 'unusedTime',
  )!;
  const local = String(button.operationId).split(':operation.')[1]!;
  const pressed = await w.tried(local, await w.onRecord(UNIT, units[0].line));
  assert.equal(pressed, 'succeeded');
  // Ten days cost a week and three days: 700.00 and 84.00 with the waiver.
  const { rows } = await w.pool.query<{ record: string; lines: number }>(
    `SELECT supply_key::jsonb->>2 AS record, count(*)::int AS lines FROM platform.open_item_supplied_lines
          WHERE supply_key LIKE '["$unused",%' AND released_at IS NULL GROUP BY 1`,
  );
  assert.deepEqual(
    rows.map((row) => row.record),
    [units[0].line],
  );
  const credits = await w.world.list(
    'northstar.app:query.custom_order_credit_list',
  );
  const lines = (
    await Promise.all(
      credits.map((c) => w.linesOf('custom_order_credit', c.recordId)),
    )
  ).flat();
  assert.equal(
    lines.reduce(
      (sum, { values }) =>
        sum +
        Number(values['northstar.app:field.custom_order_credit_lines_amount']),
      0,
    ),
    336,
    '1,120.00 less 784.00',
  );
}

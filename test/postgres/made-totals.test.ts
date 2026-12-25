// postgres-suite: postgres-343 (estimate 195 s)
/**
 * MADE-PLAN-1, part 3, on PostgreSQL: an order of 1,000.00 is billed 600.00 by
 * its button, then the rest. The totals read the records that this very order's
 * buttons made: not those of another order, not a draft, not a voided one.
 */
import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import {
  BILLED,
  LEFT,
  madeTotalsDesign,
  WHOLE_AMOUNT,
  RAISED,
} from '../helpers/made-totals-fixture.js';
import {
  sharedManyMakers,
  type ManyMakersWorld,
} from '../helpers/many-makers-world.js';

const shared = sharedManyMakers('made-totals', madeTotalsDesign());
let w: ManyMakersWorld;
before(async () => {
  w = await shared.open();
});
after(() => shared.close());

const read = async (id: string) => {
  const { values } = await w.world.read('custom_work_order', id);
  return [WHOLE_AMOUNT, BILLED, LEFT].map((f) => Number(values[f]).toFixed(2));
};
const raised = async (id: string) =>
  String((await w.world.read('custom_work_order', id)).values[RAISED]);

test('billed so far and left, through drafts, issues and a void', async () => {
  const order = await w.order('A', [['6', '100']], []);
  const other = await w.order('B', [['3', '50']], []);
  await w.pressed('hours', other.id);
  await w.issue((await w.invoices('B'))[0]!.id, '150.00');
  assert.deepEqual(await read(order.id), ['600.00', '0.00', '600.00']);
  await w.pressed('hours', order.id);
  assert.deepEqual(
    await read(order.id),
    ['600.00', '0.00', '600.00'],
    'a draft invoice counts as billed',
  );
  const [first] = await w.invoices('A');
  await w.issue(first!.id, '600.00');
  // The rest of the order: 4 x 100.00.
  await w.world.create(
    'custom_work_order_hours',
    { line_number: '2', work: 'A work 2', worked: '4', rate: '100' },
    { parent: order.id },
  );
  assert.deepEqual(await read(order.id), ['1000.00', '600.00', '400.00']);
  await w.pressed('hours', order.id);
  assert.deepEqual(await read(order.id), ['1000.00', '600.00', '400.00']);
  const second = (await w.invoices('A')).find((i) => i.id !== first!.id)!;
  await w.issue(second.id, '400.00');
  assert.deepEqual(await read(order.id), ['1000.00', '1000.00', '0.00']);
  await w.voidInvoice(second.id);
  assert.deepEqual(
    await read(order.id),
    ['1000.00', '600.00', '400.00'],
    'a voided invoice still counts as billed',
  );
  assert.deepEqual(await read(other.id), ['150.00', '150.00', '0.00']);
});

test('the records a button raised are counted, those of this record alone', async () => {
  const order = await w.order('C', [['1', '10']], []);
  const other = await w.order('D', [['1', '10']], []);
  await w.pressed('requestHours', other.id);
  assert.equal(await raised(order.id), '0');
  await w.pressed('requestHours', order.id);
  assert.equal(await raised(order.id), '1');
  // One typed by hand that names the order was not made by its button.
  await w.world.create(
    'custom_supply_request',
    { name: 'By hand' },
    { work_order: order.id },
  );
  assert.equal(await raised(order.id), '1');
  const [mine] = (await w.requests(order.id)).filter((r) => r.lines.length);
  await w.dropRequest(mine!.id);
  assert.equal(await raised(order.id), '0', 'a removed record is counted');
});

test('who may not read the invoices is told so, never a smaller figure', async () => {
  const order = await w.order('E', [['1', '10']], []);
  await w.pressed('hours', order.id);
  await w.issue((await w.invoices('E'))[0]!.id, '10.00');
  for (const type of ['invoice', 'invoice_lines'])
    await w.without(
      `northstar.app:permission.custom_${type}_read`,
      async () => {
        const record = await w.world.read('custom_work_order', order.id);
        for (const id of [BILLED, LEFT]) {
          assert.ok(
            record.withheldFieldIds?.includes(id),
            `${id} is told without the right to read ${type}`,
          );
          assert.equal(record.values[id] ?? null, null);
        }
        assert.equal(Number(record.values[WHOLE_AMOUNT]), 10);
      },
    );
  assert.deepEqual(await read(order.id), ['10.00', '10.00', '0.00']);
});

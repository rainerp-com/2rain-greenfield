import { writeFileSync } from 'node:fs';
import { draftPriceRule } from '../packages/customization/src/index.js';
import { later } from './helpers/proof-hire-price.js';
import { withProofWorld } from './helpers/proof-world.js';
import {
  INVOICE,
  openOrders,
  OPEN_STEPS,
  ORDER,
  priceOf,
  RULE,
  SLOT,
  UNIT,
} from './helpers/several-units.js';
const STEPS: any = [
  ...OPEN_STEPS.filter(
    ({ name }) =>
      !/move the pump in stock|The price rule of a unit/u.test(name),
  ),
  {
    name: 'A price of a line, every 28 days',
    draft: (a: any) =>
      draftPriceRule(
        a,
        priceOf({
          schedule: 'days28',
          eachPeriod: true,
          prepared: true,
          pricedBy: { item: { slotId: SLOT } },
        }),
      ),
  },
];
const START = '2027-06-01T09:00';
void withProofWorld('speed-scratch', STEPS, async (w) => {
  const s = await openOrders(w);
  await w.clock('2027-05-31T09:00');
  const span = [START, later(START, 60)] as const;
  const orders: any[] = [];
  for (let k = 0; k < 20; k++) orders.push(await s.ordered(span, span, span));
  await w.publish(UNIT, orders[0].units[0].line, RULE, {
    day: '500',
    week: '900',
    fourWeek: '900',
  });
  await w.clock(START);
  for (const [k, o] of orders.entries())
    for (const [j, u] of o.units.entries())
      if (!(k % 5 === 4 && j === 2)) await u.out();
  await w.clock('2027-06-29T10:00');
  for (const k of [0, 1, 2, 3, 4, 5]) await s.generate(orders[k].id);
  for (const k of [0, 1, 2]) {
    const c = await w.charges(orders[k].units[0].line, INVOICE);
    console.log(await w.issue(INVOICE, c[0]!.invoice, '2027-06-29'));
  }
  await w.clock('2027-07-01T22:00');
  for (const k of [1, 6, 7]) for (const u of orders[k].units) await u.back();
  await w.publish(
    UNIT,
    orders[1].units[0].line,
    RULE,
    { day: '500', week: '800', fourWeek: '800' },
    { own: true, from: '2027-06-29T15:00:00.000Z' },
  );
  writeFileSync(
    process.env.OUT!,
    JSON.stringify({
      url: process.env.PGURL ?? '',
      orders: orders.map((o) => ({
        id: o.id,
        lines: o.units.map((u: any) => u.line),
      })),
    }),
  );
  const { rows } = await w.pool.query(
    'select inet_server_port() p, current_database() d, current_user u',
  );
  console.log('DB', JSON.stringify(rows[0]));
  await new Promise((r) => setTimeout(r, 6 * 3600_000));
});

// postgres-suite: postgres-878 (estimate 60 s)
/**
 * OUTSIDE-1-B2: what the time of a LINE comes to, whose customer stands on the
 * record it belongs to: what the question says is not in it, the bill of the
 * same line beside the answer, and rules that no one question can answer.
 * Orders, pumps and hoses are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineQuestions } from '../../packages/canonical-model/src/engine-sources.js';
import { TIME_WHYS } from '../../packages/canonical-model/src/time-price-question.js';
import {
  GOODS,
  goods,
  hoseOf,
  priceBeside,
} from '../helpers/price-of-time-orders.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  OPEN_STEPS,
  openOrders,
  ORDER,
  UNIT,
} from '../helpers/several-units.js';
import {
  amountText,
  askerOf,
  linesOf,
  pagesThatAsk,
  questionOf,
  saidOf,
  SAYS,
} from '../helpers/try-price-world.js';

const NINE = '2027-06-01T09:00';
const FOURTH = '2027-06-04T09:00';
const type = (local: string) => ({ local });
const TRANSPORT = 'Transport';
const PACKING = 'Packing';

test(
  'OUTSIDE-1-B2: what the time of a line comes to',
  { timeout: 900_000 },
  (t) =>
    withProofWorld(
      'try-price-lines',
      [],
      async (w) => {
        const s = await openOrders(w);
        const ask = askerOf(w as never);
        const about = (local: string) =>
          engineQuestions(w.authored()).get(questionOf(type(local)))!;
        await w.clock('2027-05-31T09:00');
        const first = await s.order(s.alder, 'An order', {
          fee_currency: 'USD',
        });
        const unit = await first.unit(NINE, FOURTH);
        await s.goesOut(unit, 'M-1');
        await s.prices(unit.line);

        await t.test(
          'it says what of its order and of its lines is not in it',
          () => {
            assert.match(
              about(UNIT).about,
              /for the record it belongs to is not in it/u,
            );
            assert.doesNotMatch(about(UNIT).about, /for its lines/u);
            assert.match(
              about(ORDER).about,
              /charged for its lines is not in it/u,
            );
          },
        );
        await t.test('three days, asked and then billed', async () => {
          const shown = await ask(type(UNIT), [
            [NINE, FOURTH],
            [NINE, '2027-06-12T09:00'],
          ]);
          assert.deepEqual(linesOf(shown), [
            amountText(27000),
            amountText(99000),
          ]);
          assert.equal(saidOf(shown).total, `Total: ${amountText(126000)}`);
          await w.clock(NINE);
          await unit.out();
          await w.clock(FOURTH);
          await unit.back();
          await w.clock('2027-06-05T09:00');
          assert.equal(await s.generate(first.id), 'succeeded');
          assert.deepEqual(await s.cents(unit.line), ['27000']);
        });
        await t.test('a day of 25 hours is one day', async () => {
          // Two nights over the end of summer time, 49 hours: 2 days of 90.00.
          assert.deepEqual(
            linesOf(
              await ask(type(UNIT), [['2027-11-06T09:00', '2027-11-08T09:00']]),
            ),
            [amountText(18000)],
          );
        });
        await t.test(
          'rules in two currencies: the reason, and no sum',
          async () => {
            const hose = await hoseOf(w, first.id);
            await w.publish(
              GOODS,
              hose,
              TRANSPORT,
              { price: '40' },
              { currency: 'USD' },
            );
            await w.publish(GOODS, hose, PACKING, { price: '7' });
            assert.deepEqual(
              linesOf(await ask(type(GOODS), [[NINE, FOURTH]])),
              [`${SAYS.unsure} | ${TIME_WHYS.currencies}`],
            );
          },
        );
      },
      [
        ...OPEN_STEPS,
        goods,
        priceBeside(ORDER, 'Order fee', 'CAD'),
        priceBeside(GOODS, TRANSPORT, 'USD'),
        priceBeside(GOODS, PACKING, 'CAD', 'packing'),
        ...pagesThatAsk([type(UNIT), type(ORDER), type(GOODS)]).map(
          (draft) => ({ name: 'A page that asks', draft }) as never,
        ),
      ],
    ),
);

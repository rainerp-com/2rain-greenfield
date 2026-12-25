// postgres-suite: postgres-597 (estimate 150 s)
/**
 * CREDIT-FREES-1 on PostgreSQL, for deliveries: 7 taken at 5.00 were billed at
 * 35.00 and credited whole because of a wrong price. "Bill it again" bills what
 * is still out, once; goods that are all back are not asked about.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { answering } from '../helpers/credit-frees-world.js';
import { BILL } from '../helpers/taken-billing-fixture.js';
import {
  CREDIT,
  issueCredit,
  withCreditedBills,
} from '../helpers/taken-credit-world.js';

test(
  'deliveries billed again after a whole credit',
  { timeout: 900_000 },
  (t) =>
    withCreditedBills('credit-frees-taken', async (company) => {
      const {
        runtime,
        scope,
        confirm,
        partBack,
        press,
        refusal,
        shown,
        issue,
        net,
        credit,
        voided,
        billedSeven,
        take,
      } = company;
      const { review, issued } = answering(
        runtime as never,
        CREDIT,
        scope[2] as never,
      );
      const amounts = async (sold: { id: string }) => {
        const { documentId } = await press(sold.id);
        return {
          bill: documentId!,
          lines: (await shown(documentId!)).map(([, amount]) => amount).sort(),
        };
      };

      await t.test('the whole amount: 35.00 again, once', async () => {
        const sold = await billedSeven('Order 1');
        const before = await net();
        await issued(await credit(sold.bill, sold.billLine, '35'), 'bill');
        const again = await amounts(sold);
        assert.deepEqual(again.lines, ['35.00'], 'the delivery was not free');
        await issue(again.bill, '35');
        assert.equal(await net(), before);
        assert.match(await refusal(press(sold.id)), /Nothing new to bill/u);
      });

      await t.test(
        'all 7 credited by quantity while they are out: billed again too',
        async () => {
          const sold = await billedSeven('Order 2');
          await issued(
            await credit(sold.bill, sold.billLine, '35', '7'),
            'bill',
          );
          assert.deepEqual((await amounts(sold)).lines, ['35.00']);
        },
      );

      await t.test(
        '2 came back, all is credited: the 5 still out are due',
        async () => {
          const sold = await billedSeven('Order 3');
          await partBack(sold.id, sold.slip, '2');
          const all = await credit(sold.bill, sold.billLine, '35');
          await issued(all, 'bill');
          await take(sold, '3');
          const again = await amounts(sold);
          assert.deepEqual(again.lines, ['15.00', '25.00']);
          // The credit cannot go while the 7 are billed again.
          assert.match(
            await refusal(voided(CREDIT, all)),
            /creditVoidBilledAgain|billed twice/u,
          );
          await issue(again.bill, '40');
          await voided(BILL, again.bill);
          assert.equal(await refusal(voided(CREDIT, all)), 'accepted');
        },
      );

      await t.test(
        'goods that are all back: nothing is asked, and nothing is due',
        async () => {
          const sold = await billedSeven('Order 4');
          await partBack(sold.id, sold.slip, '7');
          const back = await credit(sold.bill, sold.billLine, '35', '7');
          await review(back, 'ask');
          await confirm(issueCredit, back);
          assert.match(await refusal(press(sold.id)), /Nothing/u);
          // Sent again they are billed, and the credit cannot be voided any more.
          await take(sold, '3');
          assert.deepEqual((await amounts(sold)).lines, ['15.00']);
          assert.notEqual(await refusal(voided(CREDIT, back)), 'accepted');
        },
      );
    }),
);

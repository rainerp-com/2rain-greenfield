// postgres-suite: postgres-192 (estimate 430 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: goods and shares after "do not bill it again".
 * Such a line is billed for whatever would bill it, and 0.00 for whatever
 * gives back. By hand, at 20.00 each: 10 are 200.00, the 5 more 100.00, and
 * the 7 still out 140.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { shares, types } from '../helpers/billed-shares-fixture.js';
import { sharesWorld } from '../helpers/billed-shares-world.js';
import { startOn } from '../helpers/let-go-shares.js';
import {
  billAgain,
  voided,
  letGo,
  NOTHING_TO_CREDIT,
} from '../helpers/let-go.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { BILL } from '../helpers/taken-billing-fixture.js';
import { withCreditedBills } from '../helpers/taken-credit-world.js';

const TWENTY = { quantity: '15', price: '20', total: '300', perSlip: '10' };

test(
  'goods that came back after "do not bill it again"',
  { timeout: 900_000 },
  () =>
    withCreditedBills('money-asks-let-go-parts', async (w) => {
      const amounts = async (bill: string) =>
        (await w.billLines(bill)).map((line) => line.amount).sort();
      const tenBilled = async (name: string) => {
        const sold = await w.order(name, [TWENTY]);
        const slip = await w.ship(sold.id);
        const bill = (await w.press(sold.id)).documentId!;
        assert.deepEqual(await amounts(bill), ['200.00']);
        await w.issue(bill, '200');
        return { ...sold, slip, bill };
      };

      // The same without the void waits for a credit, as ever.
      const stands = await tenBilled('Stands');
      await w.partBack(stands.id, stands.slip, '3');
      await w.take(stands, '5');
      assert.match(
        await w.refusal(w.press(stands.id)),
        /so no more of this line is billed yet/u,
      );

      const sold = await tenBilled('Let go');
      await letGo(w.world, BILL, sold.bill);
      assert.match(await w.refusal(w.press(sold.id)), /Nothing new to bill/u);
      await w.partBack(sold.id, sold.slip, '3');
      await w.take(sold, '5');
      const notes = (await w.pageNotes(sold.id)).join(' ');
      assert.doesNotMatch(notes, /credit/iu, 'the page asks for a credit');
      const more = await w.press(sold.id);
      assert.deepEqual(await amounts(more.documentId!), ['100.00']);
      assert.match(more.notes.join(' '), NOTHING_TO_CREDIT);
      assert.doesNotMatch(more.notes.join(' '), /charges? for them|Void/u);
      await w.issue(more.documentId!, '100');
      assert.match(await w.refusal(w.press(sold.id)), /Nothing new to bill/u);

      // Taken back: the 7 that are out, once; 240.00 in all.
      await billAgain(w.world, BILL, sold.bill);
      const after = await w.press(sold.id);
      assert.deepEqual(await amounts(after.documentId!), ['140.00']);
      await w.issue(after.documentId!, '140');
      assert.match(await w.refusal(w.press(sold.id)), /Nothing new to bill/u);
    }),
);

test(
  'a share and its deposit after "do not bill it again"',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'money-asks-let-go-shares',
      async ({ connection, pool }) => {
        const runtime = await startOn(connection, 'money-asks-let-go-shares', [
          types(),
          shares(),
        ]);
        try {
          const w = await sharesWorld(
            runtime,
            pool,
            String(connection.database),
          );
          const job = await w.project('Hall', [['Frame', '1000', '300']]);
          const first = (await w.press(job, ['40'])).documentId!;
          assert.deepEqual(
            (await w.billed(first)).map((l) => l[1]),
            ['400.00'],
          );
          assert.equal(await w.issue(first, '400'), 'succeeded');
          assert.match(
            await w.page(job.id),
            /deposit to take off this bill CAD 120\.00/u,
          );
          await letGo(w.world, 'custom_invoice', first);

          const page = await w.page(job.id);
          assert.doesNotMatch(
            page,
            /to take off this bill|Show open balances/u,
          );
          assert.match(page, NOTHING_TO_CREDIT);
          assert.match(
            page,
            /CAD 120\.00 of the deposit is free, to be used on another bill or given back/u,
          );
          // The rest is 600.00 with the other 180.00; nothing is billed twice.
          const rest = (await w.press(job, ['100'])).documentId!;
          assert.deepEqual(
            (await w.billed(rest)).map((l) => l[1]),
            ['600.00'],
          );
          assert.equal(await w.issue(rest, '600'), 'succeeded');
          assert.match(
            await w.page(job.id),
            /deposit to take off this bill CAD 180\.00/u,
          );
          assert.notEqual(await w.said(w.press(job, ['100'])), 'done');

          // BATCH-273: the 40 % is a share before the one that stands, so it is
          // freed after it, as a void of it would be.
          assert.match(
            await billAgain(w.world, 'custom_invoice', first).then(
              () => 'done',
              (error: { sentence?: string }) => error.sentence ?? String(error),
            ),
            /^A later part of the agreed price of Hall is billed on .+\. Parts are taken back last first: void that one before this is billed again/u,
            '“Bill it again” freed a share while a later share of the same price stands',
          );
          assert.notEqual(await w.said(w.press(job, ['100'])), 'done');
          await voided(w.world, 'custom_invoice', rest);
          await billAgain(w.world, 'custom_invoice', first);
          const again = (await w.press(job, ['100'])).documentId!;
          assert.deepEqual(
            (await w.billed(again)).map((l) => l[1]),
            ['1000.00'],
          );
          assert.match(
            await w.page(job.id),
            /At most 0 % more|Nothing is left to bill/u,
          );
        } finally {
          await runtime.close();
        }
      },
    ),
);

// postgres-suite: postgres-308 (estimate 240 s)
/**
 * CREDIT-AHEAD-1 on PostgreSQL, code review round 1: the same time is never
 * given back twice, once by the button and once by hand, whichever comes
 * first. Every hire is billed 1,000.00 and 120.00 ahead and came back after 10
 * days, so 336.00 is due in all.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AHEAD, withAheadHires } from '../helpers/credit-ahead-world.js';
import { words } from '../helpers/rate-hires.js';

const INVOICE = 'custom_hire_invoice';
const DAY = '2026-06-20';

test(
  'time not used is given back once, by the button and by hand together',
  { timeout: 1_500_000 },
  async (t) => {
    await withAheadHires(
      'credit-ahead-by-hand',
      AHEAD,
      async (w) => {
        const { books } = w;
        type Hire = Awaited<ReturnType<typeof w.late>>;
        const byHand = (on: Hire, amount: string) =>
          books.credit(on.customerId, on.time, amount, DAY);
        /** What was given back of the time in all, in cents. */
        const givenBack = async (on: Hire) =>
          112_000 - Math.round((await w.balance(INVOICE, on.invoice)) * 100);

        await t.test(
          'a credit by hand after the draft: the draft is refused, until that credit is voided',
          async () => {
            const on = await w.late(AHEAD, 10);
            await (await w.review(on)).confirm();
            const hand = await byHand(on, '300');
            await hand.issue();
            await assert.rejects(
              w.issueCredit(on),
              /at most CAD 36\.00 is still due/u,
              'the same time was given back twice',
            );
            await w.voidUnused(hand.id);
            await w.issueCredit(on);
            assert.equal(await givenBack(on), 33_600);
          },
        );

        await t.test(
          'a credit note without lines used on the invoice after the draft: refused',
          async () => {
            const on = await w.late(AHEAD, 10);
            await (await w.review(on)).confirm();
            await w.use('custom_goodwill', on.customerId, on.invoice, '336');
            await assert.rejects(
              w.issueCredit(on),
              /used on invoice \S+ already, and it names no line.* credit by hand what is still due/su,
              'it was given back beside a credit already used',
            );
            assert.equal(await givenBack(on), 33_600);
          },
        );

        await t.test(
          'more by hand on one line than that line had too much: it counts whole, and is named whole',
          async () => {
            for (const [amount, named] of [
              ['336', '336\\.00'],
              ['400', '400\\.00'],
            ] as const) {
              const on = await w.late(AHEAD, 10);
              await (await byHand(on, amount)).issue();
              const { shown, preparedId } = await w.seen(on);
              assert.equal(
                preparedId,
                undefined,
                `36.00 more was offered: ${shown.slice(-900)}`,
              );
              const page = words(await on.get());
              assert.match(
                page,
                new RegExp(`CAD ${named} was credited on these`, 'u'),
              );
              assert.doesNotMatch(page, /Billed [\d.,]+ ahead for/u);
              assert.deepEqual(await w.amounts(on), []);
            }
            // 310.00 on the rent line leaves 26.00 of the 336.00.
            const on = await w.late(AHEAD, 10);
            await (await byHand(on, '310')).issue();
            await (await w.review(on)).confirm();
            assert.deepEqual(await w.amounts(on), [2_600]);
          },
        );

        await t.test(
          'a credit note without lines on another invoice of the record stops only the draft of that one',
          async () => {
            const on = await w.late(AHEAD, 10, undefined, { periods: 2 });
            await (await w.review(on)).confirm();
            const [first, second] = on.invoices;
            await w.use('custom_goodwill', on.customerId, first!, '20');
            await w.issueFor(on, second!);
            assert.equal(await w.balance(INVOICE, second!), 0);
            await assert.rejects(
              w.issueFor(on, first!),
              /credit by hand what is still due/u,
              'a credit already used on this invoice was passed over',
            );
          },
        );

        // Last: the rights are taken away and stay away.
        await t.test(
          'what a person may not read is not told, and never taken for nothing due',
          async () => {
            const credited = await w.late(AHEAD, 10);
            await (await w.review(credited)).confirm();
            await w.use(
              'custom_goodwill',
              credited.customerId,
              credited.invoice,
              '20',
            );
            const right = await w.late(AHEAD, 10);
            await (await w.review(right)).confirm();
            const told = async (on: Hire) => {
              const error = await w.issueOnly(on).then(
                () => 'issued',
                (reason: unknown) => String(reason),
              );
              return error;
            };
            await w.withdrawRight('custom_goodwill_read');
            const plain = await told(credited);
            assert.match(plain, /cannot be issued.*may not read/su);
            assert.doesNotMatch(plain, /20\.00/u);
            await w.withdrawRight('custom_hires_billing_quote');
            const unread = await told(right);
            assert.match(
              unread,
              /could not be worked out for you.*ask someone who may read those charges to issue it/su,
            );
            assert.doesNotMatch(unread, /nothing is due|Remove this draft/u);
          },
        );
      },
      { payments: true },
    );
  },
);

// By itself: which of the two is first is up to the database.
test(
  'the draft and a credit by hand issued at the same moment: never the draft after it',
  { timeout: 900_000 },
  async () => {
    await withAheadHires('credit-ahead-at-once', AHEAD, async (w) => {
      const on = await w.late(AHEAD, 10);
      await (await w.review(on)).confirm();
      const hand = await w.books.credit(on.customerId, on.time, '300', DAY);
      const done = await Promise.allSettled([w.issueOnly(on), hand.issue()]);
      const said = JSON.stringify(
        done.map((one) =>
          one.status === 'rejected' ? String(one.reason) : 'issued',
        ),
      );
      // By hand is a person's own word and always stands; the draft
      // stands only when it was first.
      assert.equal(done[1].status, 'fulfilled', said);
      if (done[0].status === 'rejected')
        assert.match(said, /at most CAD 36\.00 is still due|previewChanged/u);
      else {
        const number = async (credit: string) =>
          String(
            (await w.hires.world.read('custom_hire_credit', credit)).values[
              'northstar.app:field.custom_hire_credit_number'
            ],
          );
        assert.ok(
          (await number(done[0].value.credit)) < (await number(hand.id)),
          'the draft was issued after the credit by hand',
        );
      }
    });
  },
);

// postgres-suite: postgres-312 (estimate 220 s)
/**
 * CREDIT-AHEAD-1 on PostgreSQL: the button for time not used pressed twice, by
 * two people at once and with one connection; a draft whose time changed since;
 * undo; a minimum; and an invoice of another company. Every hire is billed
 * 1,000.00 and 120.00 ahead and came back after 10 days: 300.00 and 36.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AHEAD, withAheadHires } from '../helpers/credit-ahead-world.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import { words } from '../helpers/rate-hires.js';

const DUE = [30_000, 3_600];
const INVOICE = 'custom_hire_invoice';

test(
  'a credit for time not used is drafted once, whoever presses and whatever changes',
  { timeout: 1_500_000 },
  async (t) => {
    await withAheadHires('credit-ahead-press', AHEAD, async (w) => {
      const { books, hires } = w;
      await t.test('the same confirmation twice makes one draft', async () => {
        const on = await w.late(AHEAD, 10);
        const { confirm } = await w.review(on);
        await confirm();
        await confirm();
        assert.deepEqual(await w.amounts(on), DUE);
        // And a retry that arrives after the credit was issued.
        await w.issueCredit(on);
        const late = await confirm();
        assert.doesNotMatch(
          late,
          /could not|went wrong|unavailable/iu,
          late.slice(-1500),
        );
        assert.deepEqual(await w.amounts(on), DUE);
      });

      await t.test(
        'two people who saw the same review: one draft',
        async () => {
          const on = await w.late(AHEAD, 10);
          const both = [await w.review(on), await w.review(on)];
          const said = await Promise.all(both.map(({ confirm }) => confirm()));
          assert.deepEqual(
            await w.amounts(on),
            DUE,
            said.join('\n').slice(-3000),
          );
        },
      );

      await t.test('one connection is enough for one press', async () => {
        const on = await w.late(AHEAD, 10);
        const { confirm } = await w.review(on);
        await onPoolOfOne('credit for time not used', confirm);
        assert.deepEqual(await w.amounts(on), DUE);
      });

      await t.test(
        'an open draft is named, never doubled; one that was removed is drafted anew',
        async () => {
          const on = await w.late(AHEAD, 10);
          await (await w.review(on)).confirm();
          assert.match(
            words(await on.get()),
            /open draft credit “Time not used on Hire” takes these invoice lines back already/u,
          );
          assert.equal(
            (await w.seen(on)).preparedId,
            undefined,
            'a second draft was offered',
          );
          await w.removeDraft(on);
          await (await w.review(on)).confirm();
          assert.deepEqual(
            await w.amounts(on),
            DUE,
            'the removed draft still stands',
          );
          await w.issueCredit(on);
          assert.equal(await w.balance(INVOICE, on.invoice), 784);
        },
      );

      await t.test(
        'a draft whose return was corrected since cannot be issued',
        async () => {
          const on = await w.late(AHEAD, 10);
          await (await w.review(on)).confirm();
          // The tenth day still counts, so the amount is the same: only the
          // dates it was worked out from tell that it is stale.
          await on.correct(9.5);
          await assert.rejects(
            w.issueCredit(on),
            /changed|source/iu,
            'a draft of other dates was issued',
          );
          await on.correct(12);
          await assert.rejects(w.issueCredit(on), /changed|source|again/iu);
          assert.equal(
            await w.balance(INVOICE, on.invoice),
            1120,
            'the stale credit was issued',
          );
          await w.removeDraft(on);
          await (await w.review(on)).confirm();
          assert.deepEqual(await w.amounts(on), [20_000, 2_400]);
        },
      );

      await t.test(
        'undo: a voided credit is due again, and its invoice waits for it',
        async () => {
          const on = await w.late(AHEAD, 10);
          await (await w.review(on)).confirm();
          const credit = await w.issueCredit(on);
          await assert.rejects(books.voidInvoice(on.invoice));
          await w.voidCredit(credit);
          assert.equal(await w.balance(INVOICE, on.invoice), 1120);
          await (await w.review(on)).confirm();
          assert.deepEqual(await w.amounts(on), DUE);
        },
      );

      await t.test(
        'an invoice of another company is never credited from here',
        async () => {
          const on = await w.late(AHEAD, 10);
          const { confirm } = await w.review(on);
          await w.toOtherCompany(on.invoice);
          assert.match(
            await confirm(),
            /There is nothing left to credit/u,
            'an invoice of another company was planned',
          );
          assert.deepEqual(await w.amounts(on), []);
          assert.equal(
            (await w.seen(on)).preparedId,
            undefined,
            'an invoice of another company was offered',
          );
        },
      );

      await t.test(
        'while it is out, also past its agreed end, nothing is given back',
        async () => {
          const on = await hires.hire(AHEAD, '2026-05-04T10:00', 10);
          await on.out(null, 60);
          await on.elapsed(29 * 86_400_000);
          await on.generate();
          assert.doesNotMatch(
            words(await on.get()),
            /not used|is still a draft/u,
          );
          assert.equal((await w.seen(on)).preparedId, undefined);
        },
      );
    });
  },
);

test('a minimum of 14 days stays charged', { timeout: 900_000 }, async () => {
  const type = { ...AHEAD, ahead: { minimumDays: 14 } };
  await withAheadHires('credit-ahead-minimum', type, async (w) => {
    const on = await w.late(type, 10);
    await (await w.review(on)).confirm();
    // 14 days cost 800.00 and 96.00.
    assert.deepEqual(await w.amounts(on), [20_000, 2_400]);
    await w.issueCredit(on);
    assert.equal(await w.balance(INVOICE, on.invoice), 896);
  });
});

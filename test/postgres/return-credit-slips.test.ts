// postgres-suite: postgres-271 (estimate 170 s)
/**
 * RETURN-CREDIT-1 with BILL-TAKEN-1: an order of 10 at 5.00 each that is billed
 * by what each slip took. What came back belongs to the bill of ITS slip.
 *
 * | slip 1 on CB-1 | slip 2      | came back      | the draft says     |
 * |----------------|-------------|----------------|--------------------|
 * | 7 for 35.00    | 3 for 15.00 | 2 of slip 1    | 2 for 10.00 on CB-1 |
 * | 7 for 35.00    | 3, no bill  | 2 of slip 1    | 2 for 10.00 on CB-1 |
 * | 7 for 35.00    | the 2 again | 2 of slip 1    | 2 for 10.00 on CB-1 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  returnCreditBench,
  returnCreditInitial,
} from '../helpers/return-credit-world.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

const initial = () =>
  returnCreditInitial({
    columns: [
      { label: 'Charge', format: 'money' },
      { label: 'Unit price', format: 'money' },
    ],
    invoice: {
      label: 'Customer bill',
      amountLabel: 'Charge',
      priceLabel: 'Unit price',
      prefix: 'CB',
    },
  });

test('what came back is credited on the bill of its own slip', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      const kit = await w.item('KIT-7', '500');
      /** 10 ordered at 5.00; 7 left on the first slip and were billed. */
      const sold = async (name: string) => {
        const order = await w.order(name, [
          kit,
          '10',
          { charge: '50', unit_price: '5' },
        ]);
        const line = order.lines[0]!;
        const take = (quantity: string) =>
          w.ship(order.id, { quantities: [{ lineId: line, quantity }] });
        const slip = await take('7');
        return { ...order, line, take, slip, bill: await w.billed(order.id) };
      };
      const only = async (invoice: string) => {
        const drafts = (await w.credits()).filter((c) => c.state === 'draft');
        assert.deepEqual(
          drafts.map((c) => c.invoice),
          [invoice],
          'the credit is on the bill of another slip',
        );
        return drafts[0]!;
      };
      const says = async (invoice: string) =>
        (await only(invoice)).lines.map((l) => [l.quantity, l.amount, l.words]);
      const two = [['2', '10', '2 EA of Item KIT-7 came back']];
      const summary = async (order: string) => {
        const shown = await w.preview(order);
        assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
        return (shown as { summary: string }).summary;
      };
      const owed = async (invoice: string) =>
        (await b.header(BILL, invoice)).balance;

      await t.test('two bills: the one whose goods came back', async () => {
        const s = await sold('Two slips');
        await s.take('3');
        const second = await w.billed(s.id);
        assert.deepEqual(
          [await owed(s.bill.id), await owed(second.id)],
          ['35', '15'],
        );
        await w.back(s.id, s.slip, [[s.line, '2']]);
        await w.done(w.draftCredit(s.id));
        assert.deepEqual(await says(s.bill.id), two);
        const draft = await only(s.bill.id);
        assert.match(
          (await w.review(draft.id)).review.summary,
          /takes back 2 of 7 billed/u,
        );
        await b.issue(CREDIT, draft.id);
        assert.deepEqual(
          [await owed(s.bill.id), await owed(second.id)],
          ['25', '15'],
        );
        assert.doesNotMatch(
          (await w.pageNotes(s.id)).join(' '),
          /[Nn]othing (?:was|is) credited/u,
          'the page says that nothing was credited beside a credit',
        );
        await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
      });

      await t.test('more is out than was billed', async () => {
        const s = await sold('One bill');
        await s.take('3');
        await w.back(s.id, s.slip, [[s.line, '2']]);
        const said = await summary(s.id);
        assert.doesNotMatch(said, /on the same bill/u, said);
        await w.done(w.draftCredit(s.id));
        assert.deepEqual(await says(s.bill.id), two);
        await b.issue(CREDIT, (await only(s.bill.id)).id);
        // Only now the other 3 are billed.
        assert.equal(await owed((await w.billed(s.id)).id), '15');
      });

      await t.test(
        'goods sent again are billed by their own slip',
        async () => {
          const s = await sold('Again');
          await w.back(s.id, s.slip, [[s.line, '2']], true);
          await s.take('2');
          const said = await summary(s.id);
          assert.match(
            said,
            /They leave on a new slip, and that slip is billed for them by the billing button\./u,
          );
          assert.doesNotMatch(said, /bills nothing by itself/u);
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(
            await says(s.bill.id),
            two,
            'goods that left again on another slip were not credited',
          );
          await b.issue(CREDIT, (await only(s.bill.id)).id);
          // 7 with the customer: 25.00 left of the first bill, 10.00 new.
          assert.equal(await owed((await w.billed(s.id)).id), '10');
          assert.equal(await owed(s.bill.id), '25');
        },
      );

      await t.test(
        'an amount that was used is not asked for again',
        async () => {
          const s = await sold('Used up');
          const { number } = await b.issue(
            CREDIT,
            await w.credit(s.bill, [[s.bill.lines[0]!, '4']]),
          );
          await w.back(s.id, s.slip, [[s.line, '2']]);
          const way = `${number!} took back 4.00 without saying how many. If it was for these goods`;
          assert.ok((await w.pageNotes(s.id)).join(' ').includes(way));
          assert.ok((await summary(s.id)).includes(way));
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(
            (await only(s.bill.id)).lines.map((l) => [l.quantity, l.amount]),
            [['2', '6']],
          );
          await b.issue(CREDIT, (await only(s.bill.id)).id);
          await w.back(s.id, s.slip, [[s.line, '1']]);
          await assert.rejects(w.billed(s.id, false), (error: Error) => {
            assert.ok(!error.message.includes(way), error.message);
            assert.match(error.message, /Credit 1 more of it by quantity/u);
            return true;
          });
          const page = (await w.pageNotes(s.id)).join(' ');
          assert.ok(
            !page.includes(way),
            `the page sends a person to a credit that was used already: ${page}`,
          );
          await w.done(w.draftCredit(s.id));
          assert.deepEqual(
            (await only(s.bill.id)).lines.map((l) => [l.quantity, l.amount]),
            [['1', '5']],
          );
          await b.issue(CREDIT, (await only(s.bill.id)).id);
          // 35.00 - 4.00 - 6.00 - 5.00: 4 with the customer at 5.00.
          assert.equal(await owed(s.bill.id), '20');
        },
      );

      await t.test(
        'goods the customer keeps are credited by hand',
        async () => {
          const s = await sold('Kept');
          await s.take('3');
          const typed = await w.credit(s.bill, [[s.bill.lines[0]!, '10']]);
          await w.changeCredit(typed, { quantity: '2', amount: '10' });
          assert.match(
            (await w.review(typed)).review.summary,
            /takes back 2 of a line, and 2 of them are still with the customer/u,
          );
          await b.issue(CREDIT, typed);
          await w.back(s.id, s.slip, [[s.line, '2']]);
          await w.refusedCredit(
            s.id,
            /nothing left to credit/u,
            'credited twice',
          );
        },
      );

      await t.test(
        'a draft put back is asked by its slip at Issue',
        async () => {
          const s = await sold('Slip drafts');
          await s.take('3');
          await w.back(s.id, s.slip, [[s.line, '2']]);
          await w.done(w.draftCredit(s.id));
          const first = await only(s.bill.id);
          await w.discard(first);
          await w.done(w.draftCredit(s.id));
          const second = await only(s.bill.id);
          await w.restore(first);
          await b.issue(CREDIT, first.id);
          await w.refusedAs(
            second.id,
            /This draft says that 2 of a line came back, and only 0 came back/u,
            'the same goods were credited by two drafts',
          );
        },
      );
    },
    { drafts: true, initial: initial() },
  );
});

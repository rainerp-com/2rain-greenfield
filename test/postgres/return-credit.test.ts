// postgres-suite: postgres-292 (estimate 130 s)
/**
 * RETURN-CREDIT-1 on PostgreSQL: 7 are shipped and billed at 40.00 less 10%,
 * so 36.00 each and 252.00 for the line. 36.00 is credited by hand without saying how
 * many, 2 come back, then 1 more. Worked out here, not read from the code:
 *
 * | after                    | back | credited before | the draft says |
 * |--------------------------|------|-----------------|----------------|
 * | 2 back, 36.00 by hand    |    2 | 36.00, no count | 2 for 36.00    |
 * | 1 more back              |    3 | and 2 for 36.00 | 1 for 36.00    |
 * | nothing more             |    3 | 3, 108.00 in all | nothing       |
 *
 * The customer then owes 252.00 - 108.00 = 144.00, for the 4 they keep.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  returnCreditBench,
  returnCreditInitial,
} from '../helpers/return-credit-world.js';
import { BILL, CREDIT } from '../helpers/staff-held-money.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

test('billed goods that came back are credited once, for what they were billed at', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      const kit = await w.item('KIT-1', '100');
      const order = await w.order('Order 1', [kit, '7', '252']);
      const [line] = order.lines as [string];
      const slip = await w.ship(order.id);

      await w.refusedCredit(
        order.id,
        /nothing to credit/u,
        'a credit was offered before anything came back',
      );
      const invoice = await w.billed(order.id);
      const books = await b.net();
      await b.issue(
        CREDIT,
        await w.credit(invoice, [[invoice.lines[0]!, '36']]),
      );
      await w.back(order.id, slip, [[line, '2']]);

      // Read first: what Confirm makes, and what was credited before.
      const shown = await w.preview(order.id);
      assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
      if (shown?.kind !== 'preview') return;
      assert.match(shown.summary, /makes one draft credit note, for CB-0*1\./u);
      assert.match(shown.summary, /Nothing is issued, refunded or used\./u);
      assert.match(
        shown.summary,
        /CN-0*1 took back 36\.00 without saying how many\. If it was for these goods, void it and give it again with the quantity 2\. If it was only a price reduction, credit the 2 by quantity\./u,
      );
      assert.deepEqual(
        shown.rows.map((row) => row.slice(1)),
        [['2 EA of Item KIT-1 came back', '2', 'CAD 36.00']],
      );

      await t.test('two people press at once: one draft', async () => {
        const answers = await Promise.allSettled([
          w.draftCredit(order.id),
          w.draftCredit(order.id),
        ]);
        assert.deepEqual(
          answers.map((a) => a.status).sort(),
          ['fulfilled', 'rejected'],
          'two presses at once did not make one draft',
        );
        const drafts = (await w.credits()).filter((c) => c.state === 'draft');
        assert.equal(drafts.length, 1, 'the same goods are on two drafts');
        assert.deepEqual(drafts[0]!.lines, [
          {
            line: invoice.lines[0],
            amount: '36',
            quantity: '2',
            words: '2 EA of Item KIT-1 came back',
          },
        ]);
        assert.equal(drafts[0]!.invoice, invoice.id);
        assert.deepEqual(await b.net(), {
          receivable: books.receivable! - 3600,
          revenue: books.revenue! + 3600,
        });
      });
      await w.refusedCredit(
        order.id,
        /CB-0*1 has an open draft credit already: “Goods back on Order 1”\. Issue or remove it first; no second one is made\./u,
        'the open draft was not named',
      );
      const [draft] = (await w.credits()).filter((c) => c.state === 'draft');
      await b.issue(CREDIT, draft!.id);

      // One more comes back; a retry of the same press makes no second draft.
      await w.back(order.id, slip, [[line, '1']]);
      const key = randomUUID();
      // The page, the review and the press each hold one connection at a time.
      const page = {
        entityId: 'northstar.app:entity.custom_dispatch_orders',
        recordId: order.id,
      };
      const [offer] = await onPoolOfOne('the page', () => w.offers(page));
      assert.equal(offer?.offered, true);
      await onPoolOfOne('the review', () => w.preview(order.id));
      const made = await onPoolOfOne('drafting a credit', () =>
        w.done(w.draftCredit(order.id, key)),
      );
      assert.match(
        w.notesOf(made),
        /Made a draft credit note for CB-0*1 \(CAD 36\.00\)\./u,
      );
      await w.done(w.draftCredit(order.id, key));
      const again = (await w.credits()).filter((c) => c.state === 'draft');
      assert.equal(again.length, 1, 'a retry made a second draft');
      assert.deepEqual(
        again[0]!.lines.map((l) => [l.quantity, l.amount]),
        [['1', '36']],
      );
      await b.issue(CREDIT, again[0]!.id);
      await w.refusedCredit(
        order.id,
        /There is nothing left to credit\./u,
        'goods were credited a second time',
      );

      // To a person without the button's own words.
      const unassisted = (await w.pageNotes(order.id)).join(' ');
      assert.match(
        unassisted,
        /Line 1 is on a bill, and goods of it came back\. A credit note takes back something of that bill already: read it before you credit more\./u,
        'the page says that nothing was credited beside a live credit',
      );

      // 252.00 billed, 108.00 credited: 4 stay with the customer at 36.00.
      assert.equal((await b.header(BILL, invoice.id)).balance, '144');
      assert.deepEqual(await b.net(), { receivable: 14400, revenue: -14400 });
    },
    { drafts: true, initial: returnCreditInitial() },
  );
});

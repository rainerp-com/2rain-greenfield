// postgres-suite: postgres-256 (estimate 190 s)
/**
 * RETURN-CREDIT-1, review round 3, on orders of 10 at 5.00 billed by slip.
 *
 * Two drafts: 5.00 is given on CB-2, 2 of slip 1 come back and are drafted as
 * 2 for 5.00 on CB-1, then the 3 of slip 2 come back. A second draft, issued
 * first, would leave 20.00 for goods of 25.00 and "nothing left to credit".
 *
 * And the billing button advises a credit only where one can be given:
 *
 * | CB-1 7 for 35.00, CB-2 1 for 5.00    | on CB-1 | on CB-2 | goods |
 * |--------------------------------------|---------|---------|-------|
 * | CN-1, 5.00 without a quantity        |         |  5.00   |       |
 * | 2 of slip 1 back: CN-2               | 2 for 5.00 |      | 10.00 |
 * | the 1 of slip 2 back: CN-3, as told  |  5.00   |         | 15.00 |
 * | billing 2 more is refused: void CN-2, then CN-1, credit again       |
 * | 2 and 1, less CN-3                   | 2 for 5.00 | 1 for 5.00 | 15.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { returnCreditBench } from '../helpers/return-credit-world.js';
import { slipCreditInitial, slipCredits } from '../helpers/slip-credits.js';
import { BILL, ORDER } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

test('one lowered draft at a time, and no advice that is then refused', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { issued, voided, given, sold, page, credited, draftsOf, press } =
        await slipCredits(w, 'KIT-7');

      // Review round 3: the second draft would hide why the first is low.
      for (const removed of [false, true])
        await t.test(
          removed
            ? 'a lowered draft that is removed frees the line'
            : 'a lowered draft is issued before the next one is made',
          async () => {
            const s = await sold(`Drafts ${String(removed)}`);
            const one = await given(s.second, '5');
            await s.back(0, '2');
            await w.done(w.draftCredit(s.id));
            const [draft] = await draftsOf(s);
            assert.deepEqual(
              [draft!.invoice, draft!.lines.map((l) => [l.quantity, l.amount])],
              [s.first.id, [['2', '5']]],
            );
            await s.back(1, '3');
            const waits = `${s.first.number} has an open draft credit already: “Goods back on Drafts ${String(removed)}”. Issue or remove it first; no second one is made.`;
            const said = await w.refusedCredit(
              s.id,
              /Nothing is drafted/u,
              'a second draft beside one that was lowered',
            );
            assert.ok(said.includes(waits), said);
            assert.ok((await page(s)).includes(waits));
            if (removed) {
              await w.discard(draft!);
              await w.done(w.draftCredit(s.id));
              const both = await draftsOf(s);
              assert.deepEqual(
                both
                  .map((c) => [
                    c.invoice === s.first.id,
                    ...c.lines.map((l) => [l.quantity, l.amount]),
                  ])
                  .sort(),
                [
                  [false, ['3', '10']],
                  [true, ['2', '10']],
                ],
              );
              for (const c of both) await issued(c.id);
            } else {
              await issued(draft!.id);
              await credited(
                s,
                s.second,
                '3',
                '10',
                `CAD 5.00 of these goods cannot be credited on ${s.second.number}, because ${one.number} took 5.00 there that was taken off for goods of ${s.first.number}. Credit CAD 5.00 on ${s.first.number} without a quantity as well.`,
              );
              await given(s.first, '5');
            }
            // 25.00 for goods of 25.00, whichever way.
            assert.deepEqual(await s.owed(), ['25', '0']);
            await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
          },
        );

      // Review round 4: CB-1 is 2 for 10.00 and CB-2 is 3 for 15.00; an amount
      // on CB-1, then 2 of CB-2 come back. CB-2 has its 15.00 left, whatever
      // the amount used up on CB-1: a price reduction is not to be voided.
      for (const [amount, name] of [
        ['10', 'a price reduction that filled its own bill stays'],
        ['9', 'a price reduction smaller than its own bill stays'],
      ] as const)
        await t.test(name, async () => {
          const s = await sold(`Reduced ${amount}`, '3', '2');
          const one = await given(s.first, amount);
          await s.back(1, '2');
          const html = await w.b.page(ORDER, s.id);
          const way = `${one.number} took back ${amount}.00 without saying how many. If it was for these goods, void it and give it again with the quantity 2 on ${s.second.number}. If it was only a price reduction, credit the 2 on ${s.second.number} by quantity.`;
          for (const [where, said] of [
            ['page', html],
            ['review', await page(s)],
          ] as const) {
            assert.ok(
              said.includes(way),
              `the ${where} advises to void a true price reduction: ${/took back.{0,300}/su.exec(said)?.[0] ?? said}`,
            );
            assert.doesNotMatch(said, /nothing else of that line is left/u);
          }
          // That way, to its end: the reduction and the goods, both.
          await given(s.second, '10', '2');
          assert.deepEqual(await s.owed(), [amount === '10' ? '0' : '1', '5']);
          await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
        });

      // Review round 5: goods of both bills come back together, and the amount
      // is taken off both. Each bill with money left is named.
      for (const one of [
        // 15.00 and 2 of CB-2: 25.00. CB-1 gave all it had.
        {
          name: 'a reduction of a whole bill, and goods of both bills back',
          bills: ['3', '2'],
          reduced: '15',
          back: ['1', '2'],
          again: [true, true],
          credit: [null, '10'],
          owed: ['0', '0'],
        },
        // 9.00, the last 1.00 of CB-1 and 2 of CB-2: 20.00.
        {
          name: 'a reduction that leaves its bill something, and both back',
          bills: ['2', '3'],
          reduced: '9',
          back: ['1', '2'],
          again: [true, true],
          credit: ['1', '10'],
          owed: ['0', '5'],
        },
        // 7.00, the last 8.00 of CB-1 and 2 of CB-2: 25.00. The 7.00 are taken
        // off CB-1 alone now, and off CB-2 as soon as CB-1 has given the 8.00.
        {
          name: 'a reduction that its own bill still covers, and both back',
          bills: ['3', '2'],
          reduced: '7',
          back: ['2', '2'],
          again: [true, false],
          credit: ['8', '10'],
          owed: ['0', '0'],
        },
      ] as const)
        await t.test(one.name, async () => {
          const s = await sold(
            `Both ${one.reduced}`,
            one.bills[1],
            one.bills[0],
          );
          const bills = [s.first, s.second];
          const cut = await given(s.first, one.reduced);
          await s.back(0, one.back[0]);
          await s.back(1, one.back[1]);
          const named = (which: readonly unknown[], word: string) =>
            bills
              .flatMap((bill, i) =>
                which[i]
                  ? [`the ${word}${one.back[i]!} on ${bill.number}`]
                  : [],
              )
              .join(' and ');
          const way = `${cut.number} took back ${one.reduced}.00 without saying how many. If it was for these goods, void it and give it again with ${named(one.again, 'quantity ')}. If it was only a price reduction, credit ${named(one.credit, '')} by quantity.`;
          for (const [where, said] of [
            ['page', await w.b.page(ORDER, s.id)],
            ['review', await page(s)],
          ] as const)
            assert.ok(
              said.includes(way),
              `the ${where} advises to void a true price reduction: ${/took back.{0,300}/su.exec(said)?.[0] ?? said}`,
            );
          // That way, to its end: the reduction and the goods, both.
          for (const [i, amount] of one.credit.entries())
            if (amount) await given(bills[i]!, amount, one.back[i]);
          assert.deepEqual(await s.owed(), one.owed);
          await w.refusedCredit(
            s.id,
            /nothing left to credit|Nothing is drafted/u,
            'again',
          );
        });

      // BATCH-261: goods of the other bill come back LATER, when a credit was
      // given as told and the reduction counts as used. CB-1 is 3 for 15.00
      // and CB-2 is 2 for 10.00: 12.00, the last 3.00 of CB-1 and the 2 of CB-2
      // are 25.00. The same with 4.00 reduced on CB-2 as well.
      for (const [name, also, credit] of [
        ['a reduction, and goods of the other bill later', null, '10'],
        ['a reduction on each bill, and the other goods later', '4', '6'],
      ] as const)
        await t.test(name, async () => {
          const s = await sold(`Later ${credit}`, '2', '3');
          const cut = await given(s.first, '12');
          if (also) await given(s.second, also);
          await s.back(0, '1');
          await given(s.first, '3', '1');
          await s.back(1, '2');
          const way = `If ${cut.number} was only a price reduction, credit the 2 on ${s.second.number} by quantity.`;
          for (const [where, said] of [
            ['page', await w.b.page(ORDER, s.id)],
            ['review', await page(s)],
          ] as const) {
            assert.ok(
              said.includes(`CAD 10.00 of ${cut.number} is taken off`),
              said,
            );
            assert.ok(
              said.includes(way),
              `the ${where} gives goods that came back later no way out: ${/.{0,200}is taken off.{0,200}/su.exec(said)?.[0] ?? said}`,
            );
          }
          await given(s.second, credit, '2');
          assert.deepEqual(await s.owed(), ['0', '0']);
          await w.refusedCredit(
            s.id,
            /nothing left to credit|Nothing is drafted/u,
            'again',
          );
        });

      await t.test('a bill with nothing left names what to void', async () => {
        const s = await sold('Advice', '1');
        const one = await given(s.second, '5');
        await s.back(0, '2');
        const two = await credited(s, s.first, '2', '5');
        await s.back(1, '1');
        // The button has nothing to draft there: the page names the 5.00.
        await w.refusedCredit(s.id, /Nothing is drafted/u, 'nothing is left');
        await given(s.first, '5');
        assert.deepEqual(await s.owed(), ['25', '0']);
        await s.take('2');
        const way = `Void ${two.number} first, then ${one.number}, and then credit all that came back again by quantity.`;
        for (const [where, said] of [
          ['press', await press(s)],
          ['page', (await w.pageNotes(s.id)).join(' ')],
        ] as const) {
          assert.ok(
            said.includes(
              `Nothing is left there to credit for the 1 that came back. ${way}`,
            ),
            `the billing ${where} does not name what works: ${said}`,
          );
          assert.doesNotMatch(
            said,
            /Credit 1 more/u,
            `the billing ${where} advises a credit that is then refused`,
          );
        }
        // That way, to its end.
        await voided(two);
        await voided(one);
        await w.done(w.draftCredit(s.id));
        const both = await draftsOf(s);
        assert.deepEqual(
          both
            .map((c) => [
              c.invoice === s.first.id,
              ...c.lines.map((l) => [l.quantity, l.amount]),
            ])
            .sort(),
          [
            [false, ['1', '5']],
            [true, ['2', '5']],
          ],
        );
        for (const c of both) await issued(c.id);
        assert.deepEqual(await s.owed(), ['25', '0']);
        const next = await w.billed(s.id);
        assert.equal((await w.b.header(BILL, next.id)).balance, '10');
      });
    },
    { drafts: true, initial: slipCreditInitial() },
  );
});

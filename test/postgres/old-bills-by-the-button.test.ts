// postgres-suite: postgres-897 (estimate 55 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-4:
 * the act of slice 2 on the papers of slice 4. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { oldBills, TAKES_OLD_BILLS } from '../helpers/old-bills.js';
import { withOlderPapersAct } from '../helpers/older-papers-act.js';
import {
  BILL,
  firstOf,
  INVOICE,
  PAYMENT,
  saidBy,
  START,
  type Paper,
} from '../helpers/older-papers-world.js';

test(
  'ADOPT-JOIN-1, old bills with the act of slice 2',
  { timeout: 560_000 },
  (t) =>
    withOlderPapersAct(
      'read-adopt-4-joined',
      async (w) => {
        const { bringOld, firstDay, notes } = oldBills(w as never);
        const party = await w.supplier('Party One');
        for (const toCome of [false, true])
          await t.test(
            toCome ? 'a first day that was to come' : 'without a first day',
            async () => {
              const at = await w.company(toCome ? 'JTWO' : 'JONE');
              if (toCome) await w.begin(at, firstOf(2));
              const a = await bringOld(at, INVOICE, party, 'J-1', '120.10');
              const b = await bringOld(at, INVOICE, party, 'J-2', '33.33');
              const wrong = await bringOld(at, INVOICE, party, 'J-3', '80');
              await bringOld(at, BILL, party, 'J-4', '210.05');
              const pay: Paper = [
                PAYMENT,
                await w.paper(at, PAYMENT, party, '100'),
              ];
              await w.use(pay, [a[1], '70.05']);
              await w.voidIt(wrong);
              if (toCome) {
                const early = await w.look(at);
                t.diagnostic(
                  `pressed before the day: ${JSON.stringify(early).slice(0, 700)}`,
                );
                assert.notEqual(
                  early.kind,
                  'review',
                  'it can be agreed to before the day',
                );
                t.diagnostic(
                  `list before the day: ${JSON.stringify((await w.list(at)).rows[0])}`,
                );
                await firstDay(at, START);
              } else await w.begin(at);
              const { review, done } = await w.bringAll(at);
              t.diagnostic(JSON.stringify(review).slice(0, 900));
              assert.equal(done.kind, 'done', JSON.stringify(done));
              // 50.05 + 33.33 - 29.95
              await w.stands(at, 5343, 'customers');
              await w.stands(at, -21005, 'suppliers', '2000');
              assert.equal((await w.list(at)).rows.length, 0);
              await w.voidIt(b);
              await w.stands(at, 2010, 'one void after');
              assert.deepEqual(await notes(b), [
                'openItem.carryIn entry',
                'openItem.issue booksNotStarted',
                'openItem.void entry',
              ]);
              assert.equal(
                await saidBy(bringOld(at, INVOICE, party, 'J-2', '33')),
                'ok',
              );
              await w.stands(at, 5310, 'typed again');
            },
          );
      },
      TAKES_OLD_BILLS,
    ),
);

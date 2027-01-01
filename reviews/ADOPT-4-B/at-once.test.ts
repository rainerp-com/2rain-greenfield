/** READ-ADOPT-4-B: locks and time of old bills, without books, with books, and as they begin. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { oldBills, TAKES_OLD_BILLS } from '../../test/helpers/old-bills.js';
import {
  INVOICE,
  PAYMENT,
  saidBy,
  START,
  withOlderPapers,
  type Paper,
} from '../../test/helpers/older-papers-world.js';

test('old bills at once', { timeout: 600_000 }, async (t) => {
  await withOlderPapers(
    'read-adopt-4-b-once',
    async (w) => {
      const { bringOld, notes, firstDay } = oldBills(w);
      const parties = await Promise.all(
        [1, 2, 3, 4].map((n) => w.supplier(`Party ${String(n)}`)),
      );
      const tally = (said: readonly string[]) =>
        JSON.stringify(
          said.reduce<Record<string, number>>((sum, one) => {
            const key =
              /deadlock|[a-zA-Z]+\.[a-zA-Z]+(?=\W|$)/u.exec(one)?.[0] ?? one;
            return { ...sum, [key]: (sum[key] ?? 0) + 1 };
          }, {}),
        );

      for (const books of [false, true])
        await t.test(
          `eight people bring in bills in the same moment, ${books ? 'with' : 'without'} books`,
          async () => {
            const at = await w.company(books ? 'MANYB' : 'MANYA');
            if (books) await w.begin(at);
            const said: string[] = [];
            for (let round = 0; round < 4; round += 1)
              said.push(
                ...(await Promise.all(
                  Array.from({ length: 8 }, (_, n) =>
                    saidBy(
                      bringOld(
                        at,
                        INVOICE,
                        parties[n % 4]!,
                        `M-${String(round * 8 + n)}`,
                        '1',
                      ),
                    ),
                  ),
                )),
              );
            t.diagnostic(`distinct, books ${String(books)}: ${tally(said)}`);
            const same = await Promise.all(
              Array.from({ length: 8 }, (_, n) =>
                saidBy(bringOld(at, INVOICE, parties[n % 4]!, 'SAME', '1')),
              ),
            );
            t.diagnostic(`one number, books ${String(books)}: ${tally(same)}`);
            assert.equal(same.filter((one) => one === 'ok').length, 1);
            if (books) {
              const { papers, account } = await w.tie(at);
              assert.equal(papers, account);
            } else assert.equal(await w.entriesOf(at), 0);
          },
        );

      await t.test(
        'a list runs while the books begin and money comes in',
        async () => {
          const at = await w.company('LIST');
          await w.begin(at);
          await firstDay(at, null);
          const first = await bringOld(at, INVOICE, parties[0]!, 'L-0', '5');
          const pays: Paper = [
            PAYMENT,
            await w.paper(at, PAYMENT, parties[0]!, '3'),
          ];
          const times: number[] = [];
          const bills: Paper[] = [first];
          let next = 1;
          const worker = async () => {
            while (next <= 300) {
              const n = next++;
              const began = performance.now();
              bills.push(
                await bringOld(
                  at,
                  INVOICE,
                  parties[n % 4]!,
                  `L-${String(n)}`,
                  '1',
                ),
              );
              times.push(performance.now() - began);
            }
          };
          const other = async () => {
            while (times.length < 100)
              await new Promise((r) => setTimeout(r, 20));
            const off = await w.use(pays, [first[1], '3']);
            await off();
            const began = performance.now();
            await firstDay(at, START);
            return performance.now() - began;
          };
          const [waited] = await Promise.all([
            other(),
            worker(),
            worker(),
            worker(),
          ]);
          const mean = (part: readonly number[]) =>
            Math.round(part.reduce((a, b) => a + b, 0) / part.length);
          t.diagnostic(
            `300 bills; ms each: 1-50 ${String(mean(times.slice(0, 50)))}, 51-100 ${String(mean(times.slice(50, 100)))}, last 50 ${String(mean(times.slice(-50)))}; the first day waited ${String(Math.round(waited))} ms`,
          );
          const all = await Promise.all(bills.map(notes));
          const out = bills.filter((_, n) =>
            all[n]![0]?.endsWith('booksNotStarted'),
          );
          t.diagnostic(
            `outside ${String(out.length)}, booked ${String(bills.length - out.length)}`,
          );
          assert.ok(out.length > 0 && out.length < bills.length);
          const before = await w.tie(at);
          assert.equal(before.papers, before.account);
          const yes = await w.agree(at, [
            ...out.slice(0, 40).map((one) => [one]),
            [pays],
          ]);
          for (let group = 1; group <= Math.min(41, out.length + 1); group += 1)
            await w.enter(at, yes, group);
          const after = await w.tie(at);
          assert.equal(after.papers, after.account);
        },
      );
    },
    TAKES_OLD_BILLS,
  );
});

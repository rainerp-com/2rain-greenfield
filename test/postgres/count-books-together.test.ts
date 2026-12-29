// postgres-suite: postgres-454 (estimate 120 s)
/**
 * COUNT-BOOKS-1: a counted difference beside other people's work: sales at
 * another place, two presses at once, a reversal while somebody takes what was
 * found, and a month that is closed.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { countBooks } from '../helpers/count-books-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';

const fulfilled = (results: readonly PromiseSettledResult<unknown>[]) =>
  results.filter((r) => r.status === 'fulfilled').length;
const reasons = (results: readonly PromiseSettledResult<unknown>[]) =>
  results.flatMap((r) => (r.status === 'rejected' ? [String(r.reason)] : []));

test(
  'a counted difference beside other work: one wins, the other reads why',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const c = await countBooks(w, p);
        await c.account();
        const south = await c.place('SOUTH');
        const item = await p.newItem();
        await p.receive(item, [['20', '2']]);
        // Ten more stand in the south yard, found there by a count.
        await c.post(
          await c.reviewed([{ item, physical: '10' }], { location: south }),
        );

        await t.test(
          'a sale elsewhere stops no count, a movement here does',
          async () => {
            const north = await c.reviewed([{ item, physical: '19' }]);
            const at = await c.reviewed([{ item, physical: '9' }], {
              location: south,
            });
            // Somebody takes one here, in the north.
            await p.take(item, '1');
            await assert.rejects(
              c.confirm(north, null),
              /moved at this place after it was counted.*press Return to counting/su,
            );
            // The count in the south did not see that, and posts.
            await c.post(at);
            await p.agrees('after the count at the other place');
            // One out and one in again leaves the same number: still a movement.
            const again = await c.reviewed([{ item, physical: '18' }]);
            const slip = await p.take(item, '1');
            await p.putBack(slip);
            await assert.rejects(
              c.confirm(again, null),
              /press Return to counting/u,
            );
          },
        );

        await t.test(
          'stock that moved before the review: count again',
          async () => {
            const part = await p.newItem();
            await p.receive(part, [['7', '3']]);
            // One of the seven is missing; then one is taken, and the shelf
            // and the books would both say six.
            const count = await c.counting([{ item: part, physical: '6' }]);
            await p.take(part, '1');
            await assert.rejects(
              c.review(count),
              (error: unknown) => {
                assert.match(
                  String(
                    (error as { details?: { sentence?: string } }).details
                      ?.sentence,
                  ),
                  /^Stock moved here after it was counted: line 1\. Line 1, .*: taken from stock, 1 EA[ .].*.*Count again: /u,
                );
                return true;
              },
              'a review let a loss disappear behind a movement',
            );
            await c.enterAgain(count.lines[0]!, '5');
            const shown = await c.post(await c.review(count));
            assert.equal(shown.rows[0]![2], '-1 EA');
            await p.agrees('after the second look');
          },
        );

        await t.test(
          'a cost that changed is shown again, and asked again',
          async () => {
            const count = await c.reviewed([{ item, physical: '8' }], {
              location: south,
            });
            const shown = c.said(await c.preview(count));
            await p.receive(item, [['1', '100']]);
            await assert.rejects(
              c.confirm(count, shown),
              /changed since you read it/u,
            );
            const now = c.said(await c.preview(count));
            assert.notEqual(now.summary, shown.summary);
            assert.equal((await c.confirm(count, now)).outcome, 'succeeded');
            await p.agrees('after the second yes');
            // The same for a person who reads no amounts.
            const theirs = await c.reviewed([{ item, physical: '7' }], {
              location: south,
            });
            const as = (work: () => Promise<void>) =>
              c.without('goods_receipt_line_read', work);
            let hidden: Awaited<ReturnType<typeof c.preview>> = null;
            await as(async () => {
              hidden = c.said(await c.preview(theirs));
            });
            await p.receive(item, [['1', '50']]);
            await as(() =>
              assert.rejects(
                c.confirm(theirs, hidden),
                /changed since you read it/u,
              ),
            );
            await c.post(theirs);
            await p.agrees('after a yes without amounts');
          },
        );

        await t.test(
          'one count posted by three at once: one entry',
          async () => {
            const count = await c.reviewed([{ item, physical: '6' }], {
              location: south,
            });
            const shown = await c.preview(count);
            const pressed = await Promise.allSettled([
              c.confirm(count, shown),
              c.confirm(count, shown),
              c.confirm(count, shown),
            ]);
            assert.equal(fulfilled(pressed), 1, reasons(pressed).join('\n'));
            for (const reason of reasons(pressed))
              assert.match(
                reason,
                /already posted, by you or by somebody else/u,
              );
            assert.equal((await c.entry(count.recordId)).length, 2);
            // The same request, asked again, is answered and books nothing.
            await p.agrees('after three presses');
          },
        );

        await t.test('two counts of one shelf at once: one wins', async () => {
          const counts = [
            await c.reviewed([{ item, physical: '5' }], { location: south }),
            await c.reviewed([{ item, physical: '5' }], { location: south }),
          ];
          const shown = [
            await c.preview(counts[0]!),
            await c.preview(counts[1]!),
          ];
          const pressed = await Promise.allSettled(
            counts.map((count, i) => c.confirm(count, shown[i]!)),
          );
          assert.equal(fulfilled(pressed), 1, reasons(pressed).join('\n'));
          // Chance says who is first. After the first count the later one has to
          // count again; after the later one the first is put away (COUNT-ORDER-1).
          assert.match(
            reasons(pressed)[0]!,
            pressed[0]!.status === 'fulfilled'
              ? /press Return to counting/iu
              : /counted again later[\s\S]*Nothing was posted/u,
          );
          await p.agrees('after two counts at once');
        });

        await t.test(
          'reversed while somebody takes what was found',
          async () => {
            const found = await p.newItem();
            const count = await c.reviewed([{ item: found, physical: '1' }]);
            const asked = await c.preview(count);
            assert.ok(asked?.kind === 'refused');
            await c.post(count, { [asked.asks![0]!.id]: '40' });
            const back = await c.reversal(count.recordId);
            const both = await Promise.allSettled([
              c.confirm(back, null),
              p.take(found, '1'),
            ]);
            assert.equal(fulfilled(both), 1, reasons(both).join('\n'));
            const [on] = await c.value(found);
            assert.equal(on, '0');
            await p.agrees('after a reversal and a take at once');
          },
        );

        await t.test(
          'a closed month: a count from it is booked today',
          async () => {
            // Found ten days ago, in a month that is closed since.
            const old = await c.reviewed([
              { item: await p.newItem(), physical: '1' },
            ]);
            await c.countedDaysAgo(old, 10);
            const close = (days: number) =>
              setClosedThroughAsOwner(
                w.pool,
                `UPDATE platform.ledger_companies SET closed_through=north_star_internal.ledger_civil_date($2) WHERE company_id=$1`,
                [
                  COMPANY,
                  new Date(Date.now() + days * 86_400_000)
                    .toISOString()
                    .slice(0, 10),
                ],
              );
            await close(-5);
            const asked = await c.preview(old);
            assert.ok(asked?.kind === 'refused');
            await c.post(old, { [asked.asks![0]!.id]: '3' });
            const said = (await c.booked(old)).join(' ');
            const days = said.match(/\d{4}-\d{2}-\d{2}/gu)!;
            assert.equal(
              Date.parse(days[0]!) - Date.parse(days[1]!),
              10 * 86_400_000,
              said,
            );
            const fresh = await c.reviewed([{ item, physical: '4' }], {
              location: south,
            });
            await c.post(fresh);
            const posted = await c.reviewed([{ item, physical: '3' }], {
              location: south,
            });
            await close(1);
            const before = await c.balances();
            await c.refused(posted, /the books are closed through/u);
            const back = await c.reversal(fresh.recordId, south);
            await assert.rejects(c.confirm(back, null), /closed through/u);
            assert.deepEqual(await c.balances(), before);
            await close(-5);
            await c.post(posted);
            await p.agrees('after the month was opened again');
          },
        );
      },
      true,
      'enrol',
    ),
);

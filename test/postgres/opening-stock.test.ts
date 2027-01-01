// postgres-suite: postgres-206 (estimate 130 s)
/**
 * MOVE-IN-1: stock a business already had when its books start, on real
 * PostgreSQL through the released operations. The expected cents are this
 * file's own arithmetic, never the code under test.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import {
  countBooks,
  openStockDifferences,
  type Counted,
  type Step,
} from '../helpers/count-books-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partReturns } from '../helpers/part-return-world.js';

test(
  'opening stock comes in at its cost, against opening balance equity',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const c = await countBooks(w, p);
        const equity = randomUUID();
        const account = (active = true, id = equity, code = '3900') =>
          p.scoped((db) => p.account(db, id, code, 'opening_balance', active));
        /** What one of each line costs, in the order of the lines. */
        const opening = async (
          lines: readonly (Counted & { cost: string })[],
          location?: string,
        ) => {
          const count = await c.counting(lines, location ? { location } : {});
          const step = await c.review(count);
          const answers = Object.fromEntries(
            count.lines.map((id, index) => [id, lines[index]!.cost]),
          );
          return { step, answers };
        };
        const net = async () =>
          (
            await w.pool.query<{ code: string; net: string }>(
              `SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                WHERE l.company_id=$1 AND a.account_code IN ('1200','3900','5200') GROUP BY 1 ORDER BY 1`,
              [COMPANY],
            )
          ).rows.map((r) => `${r.code} ${r.net}`);
        const dated = async (step: Step) =>
          (
            await w.pool.query<{ on: string }>(
              `SELECT DISTINCT x.entry_kind||' '||x.accounting_date||' '||m.business_day AS on
                 FROM platform.ledger_entries x JOIN platform.inventory_movement_facts m ON m.transaction_id=x.record_id
                WHERE m.source_record_id=$1`,
              [step.recordId],
            )
          ).rows.map((r) => r.on);
        const refused = async (
          step: Step,
          words: RegExp,
          answers?: Readonly<Record<string, string>>,
        ) => {
          const shown = await c.preview(step, answers);
          assert.ok(shown?.kind === 'refused', JSON.stringify(shown));
          assert.match(shown.message, words);
        };
        const pump = await p.newItem();

        await t.test('closed until opened by its own word', async () => {
          const { step } = await opening([
            { item: pump, physical: '10', cost: '12.50' },
          ]);
          // As before this packet: a found difference, and no account for it.
          await refused(step, /has no account for stock differences yet/u);
          await assert.rejects(
            p.scoped((db) =>
              db.query(
                "SELECT north_star_internal.stock_check_fresh($1,'opening',$2)",
                [COMPANY, randomUUID()],
              ),
            ),
            /stockOpening\.notOpen/u,
          );
          assert.deepEqual(await net(), []);
        });
        await openStockDifferences(w.pool, true, 'openingStock');

        await t.test(
          'without the account nothing posts, in words',
          async () => {
            const { step } = await opening([
              { item: pump, physical: '10', cost: '12.50' },
            ]);
            await refused(step, /no account for opening balances yet/u);
            assert.deepEqual(await net(), []);
          },
        );
        await account();

        const first = await opening([
          { item: pump, physical: '10', cost: 'CAD 12.50' },
        ]);
        await t.test('no cost, no opening stock', async () => {
          await refused(first.step, /Line 1, Part 1.*needs what one costs/u);
          const asked = await c.preview(first.step);
          assert.ok(asked?.kind === 'refused' && asked.asks?.length === 1);
          await assert.rejects(c.guess(first.step), /needs what one costs/u);
          assert.deepEqual(await net(), []);
        });

        await t.test('10 at 12.50: 125.00 against 3900', async () => {
          const shown = await c.post(first.step, first.answers);
          assert.equal(
            shown.summary,
            'CAD 125.00 comes into Inventory against 3900 3900. Booked on 2019-12-31, the day before your books start. Sales, purchases and tax are not touched.',
          );
          assert.deepEqual(shown.rows, [
            ['1', 'Part 1', '+10 EA', 'CAD 125.00'],
          ]);
          assert.deepEqual(await c.entry(first.step.recordId), [
            'stock.opening D inventory_asset 12500',
            'stock.opening C opening_balance 12500',
          ]);
          assert.deepEqual(await dated(first.step), [
            'opening 2019-12-31 2019-12-31',
          ]);
          assert.deepEqual(await net(), ['1200 12500', '3900 -12500']);
          assert.deepEqual(await c.value(pump), ['10', 'CAD 125.00', '0']);
          await p.agrees('after opening stock');
          await assert.rejects(c.confirm(first.step, shown), /already posted/u);
          assert.deepEqual(await net(), ['1200 12500', '3900 -12500']);
          assert.deepEqual(await c.booked(first.step), [
            'This opening stock was booked on 2019-12-31 as journal entry 1.',
            'Line 1, Part 1: +10, CAD 125.00. The cost of CAD 12.50 each was stated by the person who posted it.',
          ]);
        });

        const yard = await c.place('MOVED');
        const second = await opening(
          [{ item: pump, physical: '2', cost: '14' }],
          yard,
        );
        await t.test(
          'the same item at a second place, its own cost',
          async () => {
            await c.post(second.step, second.answers);
            assert.deepEqual(await c.value(pump), ['12', 'CAD 153.00', '0']);
            await p.agrees('after a second place');
          },
        );

        await t.test(
          'undone while nothing followed, and entered again',
          async () => {
            const back = await c.reversal(second.step.recordId, yard);
            const shown = await c.post(back);
            assert.match(shown.summary, /takes back the opening entry/u);
            assert.deepEqual(await c.entry(back.recordId), [
              'stock.openingMirror C inventory_asset 2800',
              'stock.openingMirror D opening_balance 2800',
            ]);
            assert.deepEqual(await dated(back), [
              'opening 2019-12-31 2019-12-31',
            ]);
            assert.deepEqual(await net(), ['1200 12500', '3900 -12500']);
            await p.agrees('after the undo');
            const again = await opening(
              [{ item: pump, physical: '2', cost: '12.50' }],
              yard,
            );
            await c.post(again.step, again.answers);
            assert.deepEqual(await c.value(pump), ['12', 'CAD 150.00', '0']);
            await c.post(await c.reversal(again.step.recordId, yard));
            assert.deepEqual(await net(), ['1200 12500', '3900 -12500']);
          },
        );

        await t.test('two people at one moment, at two places', async () => {
          const other = await c.place('BESIDE');
          // Who is first is chance, so they press together more than once.
          for (let round = 1; round <= 4; round += 1) {
            const nut = await p.newItem();
            const [here, there] = [
              await opening([{ item: nut, physical: '10', cost: '12.50' }]),
              await opening(
                [{ item: nut, physical: '4', cost: '12.00' }],
                other,
              ),
            ];
            const before = await net();
            await Promise.all([
              c.post(here.step, here.answers),
              c.post(there.step, there.answers),
            ]);
            // 125.00 and 48.00 on fourteen.
            assert.deepEqual(await c.value(nut), ['14', 'CAD 173.00', '0']);
            await p.agrees('after two at once');
            // Taking one back leaves the other.
            await c.post(await c.reversal(here.step.recordId));
            assert.deepEqual(await c.value(nut), ['4', 'CAD 48.00', '0']);
            await c.post(await c.reversal(there.step.recordId, other));
            assert.deepEqual(await net(), before);
            await p.agrees('after both were taken back');
          }
        });

        await t.test(
          'a sale at the moment of an opening: never both ways',
          async () => {
            // Goods bought and an opening of the same item, confirmed together:
            // whichever comes second is judged with the first one there.
            const cap = await p.newItem();
            const late = await opening([
              { item: cap, physical: '5', cost: '2' },
            ]);
            const shown = c.said(await c.preview(late.step, late.answers));
            const done = await Promise.allSettled([
              p.receive(cap, [['5', '3']]),
              c.confirm(late.step, shown),
            ]);
            assert.equal(done[0].status, 'fulfilled');
            const [onHand] = await c.value(cap);
            if (done[1].status === 'fulfilled') assert.equal(onHand, '10');
            else {
              assert.match(String(done[1].reason), /has moved already/u);
              assert.equal(onHand, '5');
            }
            await p.agrees('after both pressed at once');
          },
        );

        await t.test('the average starts from it', async () => {
          // 10 at 12.50 and 10 bought at 13.50: 260.00 on 20, so 4 leave at 52.00.
          await p.receive(pump, [['10', '13.5']]);
          await p.take(pump, '4');
          assert.deepEqual(await c.value(pump), ['16', 'CAD 208.00', '0']);
          await p.agrees('after buying and taking');
        });

        await t.test(
          'once something moved: no undo and no opening',
          async () => {
            const before = await net();
            const back = await c.reversal(first.step.recordId);
            await c.refused(back, /Part 1 moved after this opening stock/u);
            const late = await opening(
              [{ item: pump, physical: '3', cost: '12.50' }],
              await c.place('LATE'),
            );
            await refused(late.step, /Part 1 has moved already/u, late.answers);
            await assert.rejects(
              c.guess(late.step),
              /Part 1 has moved already/u,
            );
            assert.deepEqual(await net(), before);
            await p.agrees('after the refusals');
          },
        );

        await t.test('two currencies, two accounts, a closed day', async () => {
          const [a, b] = [await p.newItem(), await p.newItem()];
          const mixed = await opening([
            { item: a, physical: '1', cost: 'CAD 5' },
            { item: b, physical: '1', cost: 'USD 5' },
          ]);
          await refused(
            mixed.step,
            /one entry has one currency/u,
            mixed.answers,
          );
          const one = await opening([{ item: a, physical: '1', cost: '5' }]);
          const other = randomUUID();
          await account(true, other, '3901');
          await refused(one.step, /more than one active account for opening/u);
          await account(false, other, '3901');
          const before = await net();
          const close = (day: string | null) =>
            setClosedThroughAsOwner(
              w.pool,
              'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
              [COMPANY, day],
            );
          await close('2019-12-31');
          await refused(one.step, /closed through 2019-12-31/u, one.answers);
          await close(null);
          await c.without('goods_receipt_line_read', () =>
            refused(one.step, /Only a person who may see what items cost/u),
          );
          assert.deepEqual(await net(), before);
        });

        await t.test('an adjustment points to the count', async () => {
          const step = await c.adjustment(
            [{ item: await p.newItem(), quantity: '1' }],
            'OPENING',
          );
          await refused(step, /stock count of the type “Opening inventory”/u);
        });
      },
      true,
      'enrol',
    ),
);

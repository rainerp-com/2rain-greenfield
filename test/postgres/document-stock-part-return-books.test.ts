// postgres-suite: postgres-510 (estimate 260 s)
/**
 * RETURN-PART-1: putting back part of a slip, in a company whose stock is in
 * the books: what is refused, retried, raced, held and released, and what the
 * job, the receipt under the parts and the stock check see afterwards.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { NO_CALENDAR } from '../../packages/canonical-model/src/calendar-words.js';
import { saidOf } from '../helpers/page-says.js';
import { partReturns } from '../helpers/part-return-world.js';
import { withoutCalendar } from '../helpers/without-calendar.js';

const quantityRefusal = (sentence: string) => (error: unknown) => {
  assert.equal(
    (error as { code?: string }).code,
    'INVENTORY_DOCUMENT_RETURN_QUANTITY',
    String(error),
  );
  assert.ok(String(error).endsWith(sentence), String(error));
  return true;
};

test(
  'a part return is judged on what is out now, waits alone and leaves the rest counted',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const { pool, scope, cost: job } = w;

        await t.test('what cannot come back is refused in words', async () => {
          const slip = await p.slipOf('7', [['7', '5']]);
          const other = await p.slipOf('1', [['1', '5']]);
          const { line } = slip;
          await assert.rejects(
            p.reviewBack(slip, [{ line, quantity: '0' }]),
            quantityRefusal(
              'Enter a quantity above zero for each line to put back.',
            ),
          );
          await assert.rejects(
            p.reviewBack(slip, [{ line: other.line, quantity: '1' }]),
            quantityRefusal('A line to put back is not a line of this slip.'),
            'a line of another slip was accepted',
          );
          await assert.rejects(
            p.reviewBack(slip, [
              { line, quantity: '1' },
              { line, quantity: '1' },
            ]),
            quantityRefusal('Each line can be put back once on one slip.'),
          );
          await p.putBack(slip, '3');
          await assert.rejects(
            p.reviewBack(slip, [{ line, quantity: '5' }]),
            quantityRefusal('Only 4 is still out, not 5.'),
          );
          await p.putBack(slip);
          assert.deepEqual(
            (await p.returns(slip)).map((r) => [r.quantity, r.minor]),
            [
              ['3', '1500'],
              ['4', '2000'],
            ],
            'nothing typed is everything still out',
          );
          await assert.rejects(
            p.reviewBack(slip, []),
            quantityRefusal('Everything taken with this slip is already back.'),
          );
        });

        await t.test(
          'a retry answers with its own return, also after a later one',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            const key = randomUUID();
            const all = await p.reviewBack(slip, []);
            const first = await p.reviewBack(slip, [
              { line: slip.line, quantity: '2' },
            ]);
            const posted = await p.confirm(first, key);
            await assert.rejects(
              p.confirm(all),
              { code: 'INVENTORY_DOCUMENT_REVIEW_CHANGED' },
              'a review of 7 put back 5',
            );
            await p.putBack(slip, '4');
            for (const again of [key, randomUUID()])
              assert.deepEqual(
                (await p.confirm(first, again)).trust,
                posted.trust,
                'the retry was judged on what is left',
              );
            assert.deepEqual(
              (await p.returns(slip)).map((r) => r.quantity),
              ['2', '4'],
            );
          },
        );

        await t.test(
          'two people putting back 4 of 7 at once: one posts, one reviews again',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            const lines = [{ line: slip.line, quantity: '4' }];
            const reviews = [
              await p.reviewBack(slip, lines),
              await p.reviewBack(slip, lines),
            ];
            const race = await Promise.allSettled(
              reviews.map((r) => p.confirm(r)),
            );
            assert.deepEqual(race.map((r) => r.status).sort(), [
              'fulfilled',
              'rejected',
            ]);
            assert.deepEqual(
              (await p.returns(slip)).map((r) => [r.quantity, r.minor]),
              [['4', '2000']],
            );
          },
        );

        await t.test(
          'the receipt under parts still out stays; all back frees it',
          async () => {
            const item = await p.newItem();
            const { receipt } = await p.receive(item, [['7', '5']]);
            const slip = await p.take(item, '7');
            const returnable = () =>
              p.scoped((db) =>
                db.query(
                  `SELECT north_star_internal.stock_require_receipt_returnable($1,$2,$3,m.transaction_id)
                     FROM platform.inventory_movement_facts m WHERE m.source_record_id=$4`,
                  [scope.t, scope.e, COMPANY, receipt],
                ),
              );
            await p.putBack(slip, '2');
            await assert.rejects(
              returnable(),
              /stockAccounting\.receiptInUse/u,
              'the receipt under 5 parts still out could be reversed',
            );
            await p.putBack(slip);
            await returnable();
          },
        );

        await t.test(
          'a held part releases its own cents; the other parts do not wait',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            const costAccount = (active: boolean) =>
              p.scoped((db) =>
                p.account(db, p.accounts.cost, '5000', 'cost_of_sales', active),
              );
            await costAccount(false);
            let held: Awaited<ReturnType<typeof p.putBack>>;
            let release: () => Promise<unknown>;
            try {
              held = await p.putBack(slip, '2');
              assert.deepEqual(await p.journal(held.id), []);
              assert.equal(
                (await p.agrees('with a part held')).held_minor,
                '1000',
              );
              const { tx } = (await p.returns(slip))[0]!;
              release = () =>
                p.scoped((db) =>
                  db.query(
                    'SELECT north_star_internal.stock_release_hold($1,$2,clock_timestamp())',
                    [COMPANY, tx],
                  ),
                );
              await assert.rejects(release(), /ledger\.accountInactive/u);
            } finally {
              // The next cases post too, whatever this one found.
              await costAccount(true);
            }
            const free = await p.putBack(slip, '1');
            assert.equal((await p.journal(free.id))[0]!.amount, '500');
            await release();
            assert.deepEqual(
              (await p.journal(held.id)).map((l) => [
                l.reason,
                l.account,
                l.side,
                l.amount,
                l.named,
              ]),
              [
                ['stock.release', 'cost', 'C', '1000', job],
                ['stock.release', 'asset', 'D', '1000', null],
              ],
              'the release posted another amount than the held part',
            );
            assert.equal((await p.agrees('after the release')).held_minor, '0');
          },
        );

        await t.test('a closed ledger holds the part', async () => {
          const slip = await p.slipOf('2', [['2', '5']]);
          const closed = (value: string) =>
            setClosedThroughAsOwner(
              pool,
              `UPDATE platform.ledger_companies SET closed_through=${value} WHERE company_id=$1`,
              [COMPANY],
            );
          await closed('current_date+1');
          try {
            await p.putBack(slip, '1');
          } finally {
            await closed('NULL');
          }
          assert.equal((await p.returns(slip))[0]!.outcome, 'held');
        });

        await t.test(
          'WORDS-PLAIN: goods that leave while something of them waits are told what waits, and what helps',
          async () => {
            const slip = await p.slipOf('5', [['9', '5']]);
            const closed = (value: string) =>
              setClosedThroughAsOwner(
                pool,
                `UPDATE platform.ledger_companies SET closed_through=${value} WHERE company_id=$1`,
                [COMPANY],
              );
            await closed('current_date+1');
            try {
              await p.putBack(slip, '1');
            } finally {
              await closed('NULL');
            }
            const refused = await saidOf(p.take(slip.item, '1'));
            t.diagnostic(refused);
            assert.match(
              refused,
              /^Part \d+ \(PART-\d+\): .+ still waits for the books, so what these goods cost is not booked yet and they cannot leave\. Nothing was changed\. Ask whoever looks after the application to release it into the books, then do this again\. Typing a cost here does not help\.$/u,
            );
            assert.doesNotMatch(refused, /INVENTORY_|Enter the actual/u);
            const other = await p.slipOf('1', [['2', '5']]);
            assert.ok(other.id, 'goods of another item were kept as well');
          },
        );

        await t.test(
          'WORDS-PLAIN: without a time zone nothing is taken, and the reason is read',
          async () => {
            const item = await p.newItem();
            await p.receive(item, [['2', '5']]);
            const refused = await withoutCalendar(pool, () =>
              saidOf(p.take(item, '1')),
            );
            t.diagnostic(refused);
            assert.equal(refused, NO_CALENDAR);
            await p.take(item, '1');
          },
        );

        await t.test(
          'part comes back from an archived job, at the same cents and on that job',
          async () => {
            // JOB-MARK-1: 4 of 10 parts at 40.00, 160.00 of 400.00. The mark is
            // copied from the entry the goods went out with, as a whole return's
            // always was, so an archive in between does not decide.
            const own = await w.createHeader();
            const item = await p.newItem();
            await p.receive(item, [['10', '40']]);
            const drafted = await w.draft('10', undefined, false, item, own);
            await w.post(await w.review(drafted.id));
            const slip = { id: drafted.id, line: drafted.line, item };
            const archive = (id: string, value: string) =>
              pool.query(
                `UPDATE ${w.table(w.f.block.header.entity)} SET archived_at=${value} WHERE record_id=$1`,
                [id],
              );
            const cost = async () =>
              (
                await pool.query<{ net: string }>(
                  `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS net
                     FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s USING (tenant_id,environment_id,company_id)
                    WHERE s.set_id=l.dimension_set_id AND s.members->0->>'recordId'=$1`,
                  [own],
                )
              ).rows[0]!.net;
            assert.equal(await cost(), '40000');
            await archive(own, 'clock_timestamp()');
            const back = await p.putBack(slip, '4').then(
              () => 'admitted',
              (error: unknown) => String(error),
            );
            assert.equal(
              back,
              'admitted',
              `part of the goods cannot come back from an archived job: ${back}`,
            );
            assert.equal(
              await cost(),
              '24000',
              'the job does not hold 400.00 less 160.00',
            );
            await p.putBack(slip, '6');
            assert.equal(await cost(), '0');
            assert.equal((await p.returns(slip)).length, 2);

            // A job chosen by a person is refused as before.
            const fresh = await w.createHeader();
            const next = await p.newItem();
            await p.receive(next, [['1', '5']]);
            const taken = await w.draft('1', undefined, false, next, fresh);
            const reviewed = await w.review(taken.id);
            await archive(fresh, 'clock_timestamp()');
            await assert.rejects(
              w.post(reviewed),
              // The slip of an archived job is not even read; the ledger's own
              // question is proved by `job-chosen-is-still-asked`.
              { message: 'Unavailable' },
              'new goods were booked on an archived job',
            );
          },
        );

        await t.test(
          'the job keeps the cost of what is still out',
          async () => {
            const own = await w.createHeader();
            const item = await p.newItem();
            await p.receive(item, [
              ['1', '3.34'],
              ['2', '3.33'],
            ]);
            const drafted = await w.draft('3', undefined, false, item, own);
            await w.post(await w.review(drafted.id));
            const slip = { id: drafted.id, line: drafted.line, item };
            const cost = async () => {
              const pl = (await w.world.read(w.f.name, own))
                .costObjectProfitAndLoss;
              assert.ok(pl?.status === 'available');
              return [pl.totals?.[0]?.cost, pl.partsNotIncluded];
            };
            const seen = [await cost()];
            for (let i = 0; i < 3; i += 1) {
              await p.putBack(slip, '1');
              seen.push(await cost());
            }
            assert.deepEqual(seen, [
              ['10.00', 0],
              ['6.67', 0],
              ['3.33', 0],
              ['0.00', 0],
            ]);
          },
        );

        await t.test(
          'the stock check names a part whose cents are not its share',
          async () => {
            const slip = await p.slipOf('7', [['7', '5']]);
            await p.putBack(slip, '2');
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [scope.t, scope.e],
              );
              await db.query("SET LOCAL session_replication_role='replica'");
              // The cent is wrong in the fact, the decision and the journal alike.
              await db.query(
                `WITH m AS (SELECT * FROM platform.inventory_movement_facts WHERE effect='return' AND source_line_id=$1),
                   k AS (UPDATE platform.inventory_cost_components k SET minor_delta=1001 FROM m WHERE k.movement_id=m.movement_id),
                   l AS (UPDATE platform.ledger_lines l SET amount=1001 FROM platform.stock_accounting_outcomes o,m
                     WHERE o.transaction_id=m.transaction_id AND l.entry_id=o.entry_id)
                 UPDATE platform.stock_accounting_outcomes o SET known_minor=1001 FROM m WHERE o.transaction_id=m.transaction_id`,
                [slip.line],
              );
              const { rows } = await db.query<{ first_movement: string }>(
                'SELECT first_movement FROM north_star_internal.stock_books_reconcile($1)',
                [COMPANY],
              );
              assert.ok(rows[0]?.first_movement, 'a wrong cent went unnoticed');
            } finally {
              await db.query('ROLLBACK');
              db.release();
            }
          },
        );
      },
      true,
      'enrol',
    ),
);

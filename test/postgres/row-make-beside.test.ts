// postgres-suite: postgres-867 (estimate 90 s)
/**
 * BANK-RULES-1: what stands beside a row when something is made of it. A rule that is
 * for one line in a month names the other one, whatever that was booked by and on which
 * account; a part worked out from a balance names the earlier line that waits, and is
 * asked again when nobody else can book; and a record that books nothing holds its line
 * and stands beside the booking.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  firstOf,
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  ASK_PAPER,
  BY_HAND,
  engineButton,
  LINES,
  LOAN,
  LOG,
  LOG_COSTS,
  MADE,
  PAPER,
  RENT,
  rowRuleChain,
} from '../helpers/row-rule-designs.js';

test(
  'what stands beside a row when something is made of it',
  { timeout: 900_000 },
  async (t) => {
    const chain = rowRuleChain([RENT, LOAN, BY_HAND, ASK_PAPER], [LOG_COSTS]);
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const wanted = engineButton(
      chain,
      LINES,
      'makeFromRow',
      { rule: 'Paper is missing' },
      'Ask for a paper',
    );
    await withMonthlyBooks(
      'row-make-beside',
      [...chain, ...([book, undo, wanted] as unknown as Json[])],
      async (w) => {
        const f = await ledgerFileWorld(w);
        const p = await rowMakePages(w, { book, undo });
        const { line, lines, made, review, yes, bookAs, entries, ruleId } = p;
        const [april, may] = [second(-2), second(-1)];
        // A button of the company with the rule fixed: nobody is asked which one.
        const paper = async (row: string) => {
          const seen = await p
            .http()
            .review(lines, wanted.actionId, { day: may }, row);
          return { ...seen, text: p.text(seen.html) };
        };
        const makes = (row: string) =>
          w.asOwner<{ id: string; type: string; record: string }>(
            `SELECT make_id AS id, record_type_id AS type, record_id AS record FROM platform.row_makes WHERE row_key=$1 AND live`,
            [row],
          );

        await t.test(
          'once in a month: the other line is named, whatever it was booked by',
          async () => {
            const first = await line(may, -85_000, 'RENT UNIT 4');
            const other = await line(may, -85_000, 'RENT AGAIN');
            const open = await review(first, {
              rule: ruleId('rent'),
              day: may,
            });
            assert.match(
              open.text,
              /for one line in a month, and it fits another one too: [\d-]+, 850\.00 CAD/u,
              open.text.slice(-1500),
            );
            // A person books the other one by hand, by no rule for rent.
            await bookAs(other, 'something_else', may, {
              'parts.0.to': '6100',
              'parts.0.how': 'rest',
            });
            await entries();
            // What was read is not so any more.
            assert.match(await yes(lines, open.html), /changed since/u);
            assert.deepEqual(await entries(), []);
            const now = await review(first, { rule: ruleId('rent'), day: may });
            assert.match(
              now.text,
              /for one line in a month, and one is done already: [\d-]+, 850\.00 CAD/u,
              now.text.slice(-1500),
            );
            // One of another month says nothing.
            const alone = await line(april, -85_000, 'RENT UNIT 4');
            const quiet = await review(alone, {
              rule: ruleId('rent'),
              day: april,
            });
            assert.match(quiet.html, /data-step-review/u);
            assert.doesNotMatch(quiet.text, /for one line in a month/u);
            // This company set no days, so an entry is never later than its line.
            const later = await review(alone, {
              rule: ruleId('rent'),
              day: may,
            });
            assert.match(
              later.text,
              /later than your company allows after the day of the line/u,
              later.text.slice(-1500),
            );
          },
        );

        await t.test(
          'a part of a balance: the earlier line is named, and the figure is asked again behind the lock',
          async () => {
            // More was paid than was owed: that is no interest either.
            await f.write(COMPANY, firstOf(-5), [
              ['2500', 'D', 10_000],
              ['1010', 'C', 10_000],
            ]);
            const early = await line(april, -100_000, 'LOAN PAYMENT');
            const none = await review(early, {
              rule: ruleId('loan'),
              day: april,
            });
            assert.match(none.text, /Part 1 comes to 0\.00/u);
            await f.write(COMPANY, firstOf(-4), [
              ['1010', 'D', 2_410_000],
              ['2500', 'C', 2_410_000],
            ]);
            await entries();
            const late = await line(may, -100_000, 'LOAN PAYMENT');
            const asked = await review(late, {
              rule: ruleId('loan'),
              day: may,
            });
            assert.match(
              asked.text,
              /an earlier line that “Loan” fits is not done: [\d-]+, 1,000\.00 CAD/u,
              asked.text.slice(-1500),
            );
            assert.match(asked.text, /worked out from 24,000\.00 on 2500/u);
            const before = await review(early, {
              rule: ruleId('loan'),
              day: april,
            });
            assert.doesNotMatch(before.text, /is not done/u);
            // Both say yes at once; the key of the rule is held until both wait for it.
            const [{ key }] = (await w.asOwner<{ key: string }>(
              `SELECT 'row.rule:' || tenant_id || ':' || environment_id || ':' || $1 || ':' || $2 AS key FROM platform.active_release_pointers WHERE release_id=$3`,
              [COMPANY, ruleId('loan'), w.releaseId],
            )) as [{ key: string }];
            const holder = await w.pool.connect();
            let said: string[] = [];
            try {
              await holder.query(
                'SELECT pg_advisory_lock(hashtextextended($1,0))',
                [key],
              );
              const first = yes(lines, before.html);
              const waiting = async (many: number) => {
                for (let n = 0; n < 200; n += 1) {
                  const { rows } = await holder.query<{ n: number }>(
                    "SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory' AND NOT granted",
                  );
                  if (rows[0]!.n >= many) return;
                  await new Promise((go) => setTimeout(go, 50));
                }
                throw new Error('nobody waits for the key of the rule');
              };
              await waiting(1);
              const next = yes(lines, asked.html);
              await waiting(2);
              await holder.query(
                'SELECT pg_advisory_unlock(hashtextextended($1,0))',
                [key],
              );
              said = await Promise.all([first, next]);
            } finally {
              holder.release();
            }
            assert.match(
              said[0]!,
              /It is made and booked/u,
              said[0]!.slice(-1500),
            );
            assert.match(said[1]!, /changed since/u, said[1]!.slice(-1500));
            assert.deepEqual(await entries(), [
              `${april} manual 1010C100000 6100D12000 2500D88000`,
            ]);
            await bookAs(late, 'loan', may);
            assert.deepEqual(await entries(), [
              `${may} manual 1010C100000 6100D11560 2500D88440`,
            ]);
          },
        );

        await t.test(
          'a record that books nothing holds its line and stands beside the booking',
          async () => {
            await entries();
            const row = await line(may, -3_300, 'SHOP 12');
            const asked = await paper(row);
            assert.match(asked.text, /SHOP 12/u);
            assert.match(asked.text, /stays open until/u);
            assert.match(await yes(lines, asked.html), /It is made\./u);
            assert.deepEqual(await entries(), []);
            assert.equal(await p.matched(row), 'No');
            // A second one of the same type is refused; the line does not go.
            const again = await paper(row);
            assert.doesNotMatch(again.html, /data-step-review/u);
            assert.match(again.text, /Somebody did this just now/u);
            await assert.rejects(
              w.asOwner(
                `UPDATE platform.bank_lines SET live=false, gone_reason='discarded', gone_principal_id=gen_random_uuid(),
                   gone_invocation_id=gen_random_uuid(), gone_at=clock_timestamp() WHERE line_id=$1`,
                [row],
              ),
              /bank\.lineBooked/u,
            );
            const [bound] = await w.asOwner<{ bound: boolean; told: boolean }>(
              'SELECT north_star_internal.bank_line_bound($1) AS bound, north_star_internal.bank_line_told($1) AS told',
              [row],
            );
            assert.deepEqual(bound, { bound: true, told: false });
            // It is booked all the same, once, and both stand.
            await bookAs(row, 'something_else', may, {
              'parts.0.to': '6100',
              'parts.0.how': 'rest',
            });
            assert.equal((await entries()).length, 1);
            assert.equal((await makes(row)).length, 2);
          },
        );

        await t.test(
          'a record answer that could not have been offered is refused',
          async () => {
            const row = await line(may, -5_500, 'SHOP 14');
            const other = await f.company('ROWS3', 'Third company');
            const log = async (company: string, place: string) => {
              const recordId = randomUUID();
              const done = await w.world.invoke(`${LOG}_create`, {
                recordId,
                legalEntityId: company,
                relations: {},
                values: { [`${NS}:field.${LOG}_place`]: place },
              } as never);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              return recordId;
            };
            const mine = await log(COMPANY, 'South pier 1');
            const theirs = await log(other, 'South pier 2');
            const beside = (record: string) => ({
              'parts.0.to': '6100',
              'parts.0.how': 'rest',
              'parts.0.beside': record,
            });
            for (const record of [theirs, randomUUID()]) {
              const forged = await review(row, {
                rule: ruleId('something_else'),
                day: may,
                ...beside(record),
              });
              assert.doesNotMatch(forged.html, /data-step-review/u);
              assert.match(
                forged.text,
                /Choose what a part is for from the list/u,
                forged.text.slice(-1500),
              );
            }
            const { seen } = await bookAs(
              row,
              'something_else',
              may,
              beside(mine),
            );
            assert.match(seen.text, /South pier 1/u);
            const legs = () =>
              w.asOwner<{ side: string; amount: string }>(
                `SELECT l.side, l.amount::text FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets d ON d.set_id=l.dimension_set_id
                  WHERE d.members::text LIKE '%'||$1||'%' ORDER BY l.side DESC`,
                [mine],
              );
            assert.deepEqual(await legs(), [{ side: 'D', amount: '5500' }]);
            // Its undo takes that cost back as well.
            const [make] = await makes(row);
            const back = await p.undoOf({ rowId: make!.id });
            assert.match(
              await yes(made, back.html),
              /The booking is undone/u,
              back.text.slice(-1500),
            );
            assert.deepEqual(await legs(), [
              { side: 'D', amount: '5500' },
              { side: 'C', amount: '5500' },
            ]);
            assert.equal(await p.matched(row), 'No');
            await entries();
          },
        );

        await t.test(
          'the paper of a line that is booked is asked for too, and its undo frees the line also when the record is gone',
          async () => {
            const row = await line(may, -4_400, 'SHOP 13');
            await bookAs(row, 'something_else', may, {
              'parts.0.to': '6100',
              'parts.0.how': 'rest',
            });
            await entries();
            const asked = await paper(row);
            assert.match(await yes(lines, asked.html), /It is made\./u);
            const mine = (await makes(row)).find(({ type }) =>
              type.endsWith(PAPER),
            )!;
            // Somebody removes the record on its own page.
            const gone = await w.world.invoke(`${PAPER}_archive`, {
              recordId: mine.record,
              expectedRevision: 1,
            } as never);
            assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            const back = await p.undoOf({ rowId: mine.id });
            assert.match(
              back.text,
              /The record was removed before/u,
              back.text.slice(-1500),
            );
            assert.match(await yes(made, back.html), /The booking is undone/u);
            assert.deepEqual(await entries(), []);
            assert.equal(await p.matched(row), 'Yes');
            assert.equal((await makes(row)).length, 1);
          },
        );
      },
    );
  },
);

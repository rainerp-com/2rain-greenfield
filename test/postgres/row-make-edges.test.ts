// postgres-suite: postgres-870 (estimate 110 s)
/**
 * BANK-RULES-1: one row at its edges: the same press sent twice, a failure after the post,
 * another currency, another account of the same rule, two people who do different things
 * with one line at once, a later file, and a person who only prepares the month.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  ALWAYS_CAD,
  ASK_PAPER,
  BY_HAND,
  engineButton,
  FEE,
  LINES,
  MADE,
  RENT,
  rowRuleChain,
} from '../helpers/row-rule-designs.js';

const REST = { 'parts.0.to': '6100', 'parts.0.how': 'rest' };

test('one row at its edges', { timeout: 900_000 }, async (t) => {
  const chain = rowRuleChain([RENT, BY_HAND, FEE, ALWAYS_CAD, ASK_PAPER]);
  const book = engineButton(chain, LINES, 'makeFromRow');
  const undo = engineButton(chain, MADE, 'undoMake');
  await withMonthlyBooks(
    'row-make-edges',
    [...chain, ...([book, undo] as unknown as Json[])],
    async (w) => {
      const g = booksGaps(w);
      const f = await ledgerFileWorld(w);
      const p = await rowMakePages(w, { book, undo });
      const { line, lines, review, yes, bookAs, entries, ruleId } = p;
      const [april, may] = [second(-2), second(-1)];
      /** Live makes, live matches and journals of a line, by its words. */
      const left = async (row: string, words: string) => {
        const [found] = await w.asOwner<{ makes: string; matches: string }>(
          `SELECT (SELECT count(*) FROM platform.row_makes WHERE row_key=$1::text AND live)::text AS makes,
                  (SELECT count(*) FROM platform.bank_reconciliation_matches WHERE line_id=$1::uuid AND live)::text AS matches`,
          [row],
        );
        return {
          makes: Number(found!.makes),
          matches: Number(found!.matches),
          journals: (await w.drafts(words)).length,
        };
      };
      const invoke = (local: string, args: Json) =>
        w.world
          .invoke(local, {
            recordId: COMPANY,
            expectedRevision: 1,
            arguments: args,
          } as never)
          .then(
            ({ outcome }) => outcome === 'succeeded',
            () => false,
          );

      await t.test('the very same press sent twice books once', async () => {
        const row = await line(may, -1_500, 'SHOP 41');
        const seen = await review(row, {
          rule: ruleId('something_else'),
          day: may,
          ...REST,
        });
        const key = randomUUID();
        await Promise.all([
          yes(lines, seen.html, key),
          yes(lines, seen.html, key),
        ]);
        assert.match(
          await yes(lines, seen.html, key),
          /done already by this very form/u,
        );
        assert.deepEqual(await entries(), [
          `${may} manual 1010C1500 6100D1500`,
        ]);
        assert.deepEqual(await left(row, 'SHOP 41'), {
          makes: 1,
          matches: 1,
          journals: 1,
        });
      });

      await t.test(
        'two people at two different lines at once: both are booked',
        async () => {
          await g.holds('buyer', null);
          const pressed = [];
          for (const actor of ['manager', 'buyer']) {
            const row = await line(may, -1_000, `TWO ${actor}`);
            const seen = await review(
              row,
              { rule: ruleId('something_else'), day: may, ...REST },
              lines,
              actor,
            );
            assert.match(seen.html, /data-step-review/u, seen.text.slice(-900));
            pressed.push({ actor, html: seen.html });
          }
          // Somebody else has the company until both have come as far as it.
          const third = await w.pool.connect();
          const said = await (async () => {
            try {
              await third.query('BEGIN');
              await third.query(
                `SELECT FROM ${w.table(`${NS}:entity.legal_entity`).name} WHERE record_id=$1 FOR SHARE`,
                [COMPANY],
              );
              const both = pressed.map(({ actor, html }) =>
                yes(lines, html, undefined, actor),
              );
              for (;;) {
                const { rows } = await w.pool.query<{ waiting: number }>(
                  'SELECT count(DISTINCT pid)::int AS waiting FROM pg_locks WHERE NOT granted',
                );
                if (rows[0]!.waiting >= 2) break;
                await new Promise((next) => setTimeout(next, 50));
              }
              await third.query('COMMIT');
              return await Promise.all(both);
            } finally {
              third.release();
            }
          })();
          const written = await entries();
          for (const one of said)
            assert.match(one, /It is made and booked/u, one.slice(-1500));
          assert.equal(written.length, 2);
        },
      );

      await t.test('a failure after the post leaves nothing', async () => {
        const row = await line(may, -1_600, 'SHOP 42');
        const seen = await review(row, {
          rule: ruleId('something_else'),
          day: may,
          ...REST,
        });
        assert.match(seen.html, /data-step-review/u);
        // The match, which comes last, is refused.
        await w.asOwner(`CREATE FUNCTION platform.test_no_match() RETURNS trigger LANGUAGE plpgsql AS
          $f$ BEGIN RAISE EXCEPTION 'bank.entryAfterPeriod'; END $f$`);
        await w.asOwner(`CREATE TRIGGER test_no_match BEFORE INSERT ON platform.bank_reconciliation_matches
          FOR EACH ROW EXECUTE FUNCTION platform.test_no_match()`);
        const said = await yes(lines, seen.html);
        await w.asOwner(
          'DROP TRIGGER test_no_match ON platform.bank_reconciliation_matches',
        );
        assert.match(
          said,
          /later than your company allows after the day of the line/u,
          said.slice(-1500),
        );
        assert.deepEqual(await entries(), []);
        assert.deepEqual(await left(row, 'SHOP 42'), {
          makes: 0,
          matches: 0,
          journals: 0,
        });
        await bookAs(row, 'something_else', may, REST);
        assert.equal((await entries()).length, 1);
      });

      await t.test('a line in another currency', async () => {
        // CURRENCY-1: money in dollars stands on a bank account in dollars.
        const dollars = randomUUID();
        await useOtherCurrencies(
          w.pool,
          COMPANY,
          { USD: [[may, '1.35']] },
          { accounts: { '1020': [dollars, 'USD'] } },
        );
        w.accounts.set(`${COMPANY} 1020`, dollars);
        const usd = (amount: number, words: string) =>
          line(may, amount, words, COMPANY, '1020', { currency: 'USD' });
        const rent = await usd(-85_000, 'RENT UNIT 9');
        const open = p.text(
          (await p.http().open(lines, book.actionId, rent)).html,
        );
        assert.match(open, /“Rent” almost fits: the rule is for CAD/u);
        const goods = await usd(-9_000, 'GOODS 1');
        assert.match(
          p.text((await p.http().open(lines, book.actionId, goods)).html),
          /“Fee and goods” almost fits: the rule has a part in CAD/u,
        );
        const taken = await review(goods, {
          rule: ruleId('fee_and_goods'),
          day: may,
        });
        assert.match(
          taken.text,
          /Part 1 is 30\.00 CAD, and this row is in USD/u,
          taken.text.slice(-1500),
        );
        // An entry in dollars of here is none of this line: its account takes none.
        const wrong = await review(goods, {
          rule: ruleId('always_in_dollars'),
          day: may,
          ...REST,
        });
        assert.match(
          wrong.text,
          /Account 1020 Bank in USD is in USD and takes no CAD/u,
          wrong.text.slice(-1500),
        );
        assert.deepEqual(await entries(), []);
        await bookAs(goods, 'something_else', may, REST);
        const written = await w.asOwner<{ currency: string }>(
          `SELECT DISTINCT l.currency_code AS currency FROM platform.ledger_lines l JOIN platform.bank_reconciliation_matches m USING (tenant_id, environment_id, entry_id)
            WHERE m.line_id=$1 AND m.live`,
          [goods],
        );
        assert.deepEqual(written, [{ currency: 'USD' }]);
        await entries();
        const here = await line(may, -9_000, 'GOODS 2');
        await bookAs(here, 'fee_and_goods', may);
        assert.deepEqual(await entries(), [
          `${may} manual 1010C9000 6100D3000 6000D6000`,
        ]);
      });

      await t.test('once in a month goes over all accounts', async () => {
        const mine = await line(april, -85_000, 'RENT UNIT 4');
        const theirs = await line(
          april,
          -85_000,
          'RENT UNIT 4',
          COMPANY,
          '1000',
        );
        for (const [row, says] of [
          [mine, /it fits another one too: [\d-]+, 850\.00 CAD/u],
          [theirs, /one is done already: [\d-]+, 850\.00 CAD/u],
        ] as const) {
          const seen = await review(row, { rule: ruleId('rent'), day: april });
          assert.match(seen.text, says, seen.text.slice(-1500));
          if (row === mine) await yes(lines, seen.html);
        }
        assert.equal((await entries()).length, 1);
      });

      await t.test(
        'booked and matched by hand at once: one of the two',
        async () => {
          for (const [at, cents] of [2_100, 2_200, 2_300].entries()) {
            const words = `SHOP 5${String(at)}`;
            const row = await line(may, -cents, words);
            const [entry] = await w.asOwner<{ id: string }>(
              "SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL) AS id",
              [
                w.releaseId,
                COMPANY,
                JSON.stringify({ civil: may }),
                JSON.stringify([
                  {
                    accountId: w.accounts.get(`${COMPANY} 1010`),
                    side: 'C',
                    amount: cents,
                  },
                  {
                    accountId: w.accounts.get(`${COMPANY} 6100`),
                    side: 'D',
                    amount: cents,
                  },
                ]),
                { operationReceiptId: randomUUID(), entryOrdinal: 1 },
              ],
            );
            const seen = await review(row, {
              rule: ruleId('something_else'),
              day: may,
              ...REST,
            });
            const [said, matched] = await Promise.all([
              yes(lines, seen.html),
              invoke('bookkeeping_bank_match', {
                act: 'match',
                parts: [
                  {
                    lineId: row,
                    entryId: entry!.id,
                    lineNumber: 1,
                    amount: -cents,
                  },
                ],
              }),
            ]);
            const booked = /It is made and booked/u.test(said);
            assert.notEqual(booked, matched, said.slice(-1500));
            assert.deepEqual(await left(row, words), {
              makes: booked ? 1 : 0,
              matches: 1,
              journals: booked ? 1 : 0,
            });
          }
          await entries();
        },
      );

      await t.test(
        'booked and taken back with its file at once: one of the two',
        async () => {
          for (const at of [0, 1, 2]) {
            const words = `SHOP 6${String(at)}`;
            const row = await line(may, -3_100 - at, words);
            const [file] = await w.asOwner<{ id: string }>(
              'SELECT import_id AS id FROM platform.bank_lines WHERE line_id=$1',
              [row],
            );
            const seen = await review(row, {
              rule: ruleId('something_else'),
              day: may,
              ...REST,
            });
            const [said, gone] = await Promise.all([
              yes(lines, seen.html),
              invoke('bookkeeping_bank_statement', {
                act: 'takeBack',
                importId: file!.id,
                reason: 'Wrong file',
              }),
            ]);
            const booked = /It is made and booked/u.test(said);
            assert.notEqual(booked, gone, said.slice(-1500));
            const one = booked ? 1 : 0;
            assert.deepEqual(await left(row, words), {
              makes: one,
              matches: one,
              journals: one,
            });
          }
          await entries();
        },
      );

      await t.test(
        'a later file is told that a line with a paper on it stays',
        async () => {
          const day = second(-4);
          const free = await line(day, -5_100, 'FREE', COMPANY, '1010', {
            number: 'N1',
          });
          const held = await line(day, -5_200, 'HELD', COMPANY, '1010', {
            number: 'N2',
          });
          const asked = await review(held, {
            rule: ruleId('paper_is_missing'),
            day,
          });
          assert.match(await yes(lines, asked.html), /It is made\./u);
          const plan = (coming: readonly Json[]) =>
            w.asOwner<{ verdict: string; line: string }>(
              `SELECT verdict, line_id AS line FROM north_star_internal.bank_lines_plan($1,$2,'CAD',$3,$4,$4,true,$5,NULL)`,
              [
                COMPANY,
                w.accounts.get(`${COMPANY} 1010`),
                JSON.stringify(coming),
                day,
                JSON.stringify({ changed: 'changed' }),
              ],
            );
          // Neither is in the new file: only the free one is asked about.
          assert.deepEqual(
            (await plan([])).map(({ verdict, line: one }) => [verdict, one]),
            [['askMissing', free]],
          );
          const changed = await plan(
            [
              ['N1', -6_100],
              ['N2', -6_200],
            ].map(([number, amount]) => ({
              date: day,
              amount,
              description: 'Other',
              number,
            })),
          );
          assert.deepEqual(
            changed.map(({ verdict, line: one }) => [verdict, one]),
            [
              ['changed', free],
              ['bound', held],
            ],
          );
        },
      );

      await t.test(
        'who only prepares the month books nothing by the tick',
        async () => {
          await f.company('ROWS5', 'Fifth company');
          await g.holds(
            'buyer',
            COMPANY,
            ['northstar.ledger:permission.bank_reconcile'],
            ['prepares_month'],
          );
          const row = await line(may, -7_100, 'SHOP 71');
          const asked = await review(
            row,
            { rule: ruleId('something_else'), day: may, ...REST },
            lines,
            'buyer',
          );
          assert.doesNotMatch(asked.html, /data-step-review/u);
          assert.deepEqual(await left(row, 'SHOP 71'), {
            makes: 0,
            matches: 0,
            journals: 0,
          });
        },
      );
    },
  );
});

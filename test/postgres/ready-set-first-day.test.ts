// postgres-suite: postgres-757 (estimate 60 s)
/**
 * BOOKS-START-1 on PostgreSQL: the first day of the books and the accounts go
 * back together. A company that issued without books starts them, takes the start
 * back and issues again as before; with an entry of its own all of it stays; and
 * the database moves or takes off a first day only while nothing stands but
 * openings that came to nothing on every single day.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { berthType, YARD, YARD_ID } from '../helpers/ready-set-design.js';
import { NEW_YARD, readySetWorld } from '../helpers/ready-set-world.js';

test(
  'a start is taken back whole, or it stays whole',
  { timeout: 300_000 },
  async (t) => {
    await withMonthlyBooks(
      'ready-set-first-day',
      [
        berthType,
        supplierTypes(),
        { kind: 'declareReadySet', show: true, set: YARD },
      ] as never,
      async (w) => {
        const s = await readySetWorld(w);
        const yard = s.at(YARD_ID);
        const supplier = await w.supplier('Rope and Tar');
        const bill = (name: string) =>
          w.bill(supplier, name, '40', undefined, NEW_YARD);
        const start = async (day: string) => {
          const review = await yard.save(
            await yard.open(),
            {
              day,
              'accounts.0.code': '1010',
              'accounts.0.name': 'Bank',
              'accounts.1.code': '1020',
              'accounts.1.name': 'Savings',
              'accounts.2.code': '1030',
              'accounts.2.name': 'Chest',
            },
            'review',
          );
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const done = await yard.yes(review);
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 700),
          );
          return done;
        };

        await t.test(
          'a company that issued without books issues again',
          async () => {
            await bill('Rope');
            const done = await start('2026-01-01');
            // Now every paper wants its accounts, and there are none for it.
            await assert.rejects(bill('Tar'));
            const review = await yard.press(done.form('reviewBack'));
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(
              review.text,
              /First day \(To do\).*No first day: this company keeps no books.*1020.*1010/su,
            );
            const heal = await s.cutAt('1030', 'back');
            await yard.yesBack(review);
            await heal();
            // Halfway the company can issue already: the day went first.
            assert.equal(await s.firstDay(), null);
            assert.deepEqual(await s.accounts(), [
              '1010 Bank',
              '1020 Savings',
              '1030 Chest',
            ]);
            await bill('Tar again');
            const over = await yard.press((await yard.open()).form('goOn'));
            assert.match(over.text, /It was taken back/u);
            assert.deepEqual(await s.accounts(), [
              '1010 Bank off',
              '1020 Savings off',
              '1030 Chest off',
            ]);
            await bill('Oakum');
            assert.equal(
              (await s.today()).text.includes('no berths yet'),
              true,
            );
          },
        );

        await t.test(
          'another first day; an entry before the step keeps all of it',
          async () => {
            const done = await start('2026-02-01');
            assert.equal(await s.firstDay(), '2026-02-01');
            const heal = await s.cutAt('first day', 'back');
            await yard.yesBack(await yard.press(done.form('reviewBack')));
            await heal();
            await s.entry('1010', '1020');
            const stopped = await yard.press((await yard.open()).form('goOn'));
            assert.match(stopped.text, /It stopped here/u);
            assert.match(stopped.text, /already hold an entry/u);
            assert.deepEqual(await s.accounts(), [
              '1010 Bank',
              '1020 Savings',
              '1030 Chest',
            ]);
            const back = await yard.press(stopped.form('reviewBack'));
            assert.equal(back.text.match(/\(Stays\)/gu)?.length, 4);
            // Also the one that nothing uses.
            assert.equal(
              back.text.match(/because “First day” stays and needs it/gu)
                ?.length,
              3,
              'an account goes without its day',
            );
            assert.equal(await s.firstDay(), '2026-02-01');
          },
        );
      },
    );
  },
);

test(
  'the first day of the books moves only while nothing stands on it',
  { timeout: 300_000 },
  async (t) => {
    await withMonthlyBooks('books-first-day', [], async (w) => {
      const s = await readySetWorld(w);
      await w.openBooks(NEW_YARD, '2026-02-01');
      const to = (day: string | null) =>
        w.asOwner('SELECT north_star_internal.ledger_set_books_start($1,$2)', [
          NEW_YARD,
          day,
        ]);
      /** A row of this table for the company, with something in every column
       * that has to have something; no key is asked. */
      const row = async (table: string, has: Record<string, unknown> = {}) => {
        const client = await w.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role=replica');
          // What such a row says is of no matter here, only that it is there.
          await client.query(
            `DO $$ DECLARE one record; BEGIN FOR one IN SELECT conname FROM pg_constraint
              WHERE contype='c' AND conrelid='platform.${table}'::regclass LOOP
              EXECUTE format('ALTER TABLE platform.${table} DROP CONSTRAINT %I',one.conname); END LOOP; END $$`,
          );
          const { rows } = await client.query<{ name: string; type: string }>(
            `SELECT attname AS name,format_type(atttypid,atttypmod) AS type FROM pg_attribute
              WHERE attrelid=('platform.'||$1)::regclass AND attnum>0 AND NOT attisdropped AND attnotnull AND NOT atthasdef`,
            [table],
          );
          const all = new Map(
            rows.map(({ name, type }) => [
              name,
              has[name] ??
                {
                  tenant_id: w.tenantId,
                  environment_id: w.environmentId,
                  company_id: NEW_YARD,
                }[name] ??
                (type === 'uuid'
                  ? NEW_YARD.replace(/.$/u, String(rows.length % 10))
                  : /date|time/u.test(type)
                    ? '2026-02-01'
                    : /int|numeric/u.test(type)
                      ? 1
                      : type === 'jsonb'
                        ? '{}'
                        : 'x'),
            ]),
          );
          await client.query(
            `INSERT INTO platform.${table}(${[...all.keys()].join()}) VALUES(${[...all].map((_, at) => `$${String(at + 1)}`).join()})`,
            [...all.values()],
          );
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
        return async () => {
          const again = await w.pool.connect();
          try {
            await again.query('BEGIN');
            await again.query('SET LOCAL session_replication_role=replica');
            await again.query(
              `DELETE FROM platform.${table} WHERE company_id=$1`,
              [NEW_YARD],
            );
            await again.query('COMMIT');
          } finally {
            again.release();
          }
        };
      };

      await t.test('an opening and its opposite, day by day', async () => {
        const [before, other] = ['2026-01-31', '2026-01-30'];
        await s.entry('1010', '3000', before, 'opening');
        await assert.rejects(to('2026-03-01'), /ledger\.booksStartLocked/u);
        // Nothing in all, and something on each of the two days. An opening
        // stands on the day before the start, so the test moves that by hand.
        const start = (day: string) =>
          w.asOwner(
            'UPDATE platform.ledger_companies SET books_start=$2 WHERE company_id=$1',
            [NEW_YARD, day],
          );
        await start('2026-01-31');
        await s.entry('3000', '1010', other, 'opening');
        await assert.rejects(to('2026-03-01'), /ledger\.booksStartLocked/u);
        await assert.rejects(to(null), /ledger\.booksStartLocked/u);
        await s.entry('1010', '3000', other, 'opening');
        await start('2026-02-01');
        await s.entry('3000', '1010', before, 'opening');
        await to('2026-03-01');
        assert.equal(await s.firstDay(), '2026-03-01');
      });
      await t.test('nothing closed, no statement, no stock', async () => {
        await w.closeThrough('2026-03-31', NEW_YARD);
        await assert.rejects(to(null), /ledger\.booksStartUsed/u);
        await assert.rejects(to('2026-04-01'), /ledger\.booksStartUsed/u);
        await w.closeThrough(null, NEW_YARD);
        const statement = await row('bank_reconciliations', { state: 'open' });
        await assert.rejects(to(null), /ledger\.booksStartUsed/u);
        await statement();
        const stock = await row('stock_accounting_companies', {
          clearing_account: '10000000-0000-4000-8000-0000000000ab',
        });
        await assert.rejects(to(null), /ledger\.booksStartStock/u);
        await to('2026-04-01');
        const moved = await row('inventory_movement_facts');
        await assert.rejects(to('2026-05-01'), /ledger\.booksStartStock/u);
        // The day it has already is no move.
        await to('2026-04-01');
        await moved();
        await stock();
        await to(null);
        assert.equal(await s.firstDay(), null);
        await to('2026-02-01');
      });
      await t.test('an entry of the company itself, for good', async () => {
        await s.entry('1010', '3000');
        await s.entry('3000', '1010');
        await assert.rejects(to(null), /ledger\.booksStartLocked/u);
        assert.equal(await s.firstDay(), '2026-02-01');
      });
    });
  },
);

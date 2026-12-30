// postgres-suite: postgres-817 (estimate 45 s)
/**
 * BOOKS-START-1 on PostgreSQL: taking back what a ready-made set did, when it
 * stops halfway, when the answer to its last step is lost, and when the books
 * use by now what the set made. The set is made up, and so is the yard.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { berthType, MORE, MORE_ID } from '../helpers/ready-set-design.js';
import {
  NEW_YARD,
  readySetWorld,
  type SetPage,
} from '../helpers/ready-set-world.js';

test(
  'a taking back is finished, whatever stops it',
  { timeout: 300_000 },
  async (t) => {
    await withMonthlyBooks(
      'ready-set-back',
      [berthType, { kind: 'declareReadySet', show: true, set: MORE }],
      async (w) => {
        const s = await readySetWorld(w);
        await w.openBooks(NEW_YARD, '2026-01-01');
        const more = s.at(MORE_ID);
        /** The set is filled in with these accounts, agreed to and done. */
        const doneWith = async (codes: readonly string[]) => {
          const review = await more.save(
            await more.open(),
            Object.fromEntries(
              codes.flatMap((code, at) => [
                [`accounts.${String(at)}.code`, code],
                [`accounts.${String(at)}.name`, `Mooring ${code}`],
              ]),
            ),
            'review',
          );
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const done = await more.yes(review);
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 700),
          );
          return done;
        };
        const made = async () =>
          (await s.accounts()).filter((one) => /Mooring|Pier/u.test(one));
        const rename = (code: string) =>
          w.asOwner(
            `UPDATE platform.ledger_accounts SET label='Pier ${code}' WHERE company_id=$1 AND account_code=$2`,
            [NEW_YARD, code],
          );
        const back = async (page: SetPage, by = more) =>
          by.press(page.form('reviewBack'));

        await t.test(
          'stopped halfway, what is left is read again and goes',
          async () => {
            const done = await doneWith(['1210', '1220', '1230']);
            const heal = await s.cutAt('1220', 'back');
            assert.match(
              (await more.yesBack(await back(done))).text,
              /not known yet/u,
            );
            await heal();
            await rename('1220');
            const stopped = await more.press((await more.open()).form('goOn'));
            assert.match(stopped.text, /It stopped here/u);
            const review = await back(stopped);
            assert.equal(review.status, 200, review.text.slice(0, 900));
            // Last made, first gone, as the first time.
            assert.match(
              review.text,
              /Account \(Stays\).*1220.*Account \(To do\).*1210/su,
            );
            const over = await more.yesBack(review);
            assert.match(
              over.text,
              /It was taken back/u,
              over.text.slice(0, 700),
            );
            assert.deepEqual(await made(), [
              '1210 Mooring 1210 off',
              '1220 Pier 1220',
              '1230 Mooring 1230 off',
            ]);
          },
        );

        await t.test(
          'a second person finishes the taking back of the first',
          async () => {
            await s.holds('buyer', null);
            const done = await doneWith(['1240', '1250', '1260', '1270']);
            const heal = await s.cutAt('1260', 'back');
            await more.yesBack(await back(done));
            await heal();
            const theirs = s.at(MORE_ID, NEW_YARD, 'buyer');
            const review = await back(await theirs.open(), theirs);
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(review.text, /1260.*1250.*1240/su);
            const over = await theirs.yesBack(review);
            assert.match(
              over.text,
              /It was taken back/u,
              over.text.slice(0, 700),
            );
            assert.deepEqual(
              (await made()).slice(3),
              ['1240', '1250', '1260', '1270'].map(
                (code) => `${code} Mooring ${code} off`,
              ),
            );
          },
        );

        await t.test(
          'the answer to the last step is lost, and the set can begin again',
          async () => {
            const review = await back(await doneWith(['1310', '1320']));
            const lost = await s.lostAfter('1310', () => more.yesBack(review));
            assert.match(lost.text, /not known yet/u, lost.text.slice(0, 700));
            assert.deepEqual((await made()).slice(7), [
              '1310 Mooring 1310 off',
              '1320 Mooring 1320 off',
            ]);
            // "Go on" finds out, and the page is of a set nobody has begun.
            const over = await more.press({
              setStage: 'goOn',
              setRevision: '3',
            });
            assert.match(
              over.text,
              /It was taken back/u,
              over.text.slice(0, 700),
            );
            assert.doesNotMatch((await more.open()).text, /began this/u);
            assert.match((await s.today()).text, /no berths yet/u);
            await doneWith(['1330']);
            assert.ok((await made()).includes('1330 Mooring 1330'));
            await more.yesBack(await back(await more.open()));
          },
        );

        await t.test(
          'what the books use by now stays, with the reason',
          async () => {
            await doneWith(['1410', '1420', '1430']);
            await s.entry('1410', '1000');
            await s.chosen('1420');
            const review = await back(await more.open());
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(
              review.text,
              /Account \(Stays\) Account 1420 is in use by now: the settings of the books name it/u,
            );
            assert.match(
              review.text,
              /Account \(Stays\) Account 1410 is in use by now: an entry stands on it/u,
            );
            const over = await more.yesBack(review);
            assert.match(
              over.text,
              /It was taken back/u,
              over.text.slice(0, 700),
            );
            assert.deepEqual((await made()).slice(10), [
              '1410 Mooring 1410',
              '1420 Mooring 1420',
              '1430 Mooring 1430 off',
            ]);
          },
        );

        await t.test(
          'used between the yes and the step, it stays too, and that ends it',
          async () => {
            const done = await doneWith(['1510', '1520']);
            const heal = await s.cutAt('1510', 'back');
            await more.yesBack(await back(done));
            await heal();
            await s.entry('1510', '1000');
            const stopped = await more.press((await more.open()).form('goOn'));
            assert.match(stopped.text, /It stopped here/u);
            assert.match(stopped.text, /an entry stands on it/u);
            assert.deepEqual((await made()).slice(13), [
              '1510 Mooring 1510',
              '1520 Mooring 1520 off',
            ]);
            // Nothing is left that goes: a yes to that is the end of it.
            const review = await back(stopped);
            assert.match(review.text, /leave these as they are/u);
            const over = await more.yesBack(review);
            assert.match(over.text, /What stays is said below/u);
            assert.doesNotMatch((await more.open()).text, /began this/u);
          },
        );

        await t.test(
          'only who may set up the accounts learns that one is used',
          async () => {
            const asked = async (actor: string, company: string) => {
              const principal = await s.principalOf(actor);
              const client = await w.pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                          set_config('north_star.principal_id',$3,true)`,
                  [w.tenantId, w.environmentId, principal],
                );
                await client.query('SET LOCAL ROLE north_star_runtime');
                return (
                  await client.query<{ used: string | null }>(
                    "SELECT platform.ledger_account_used($1,'1410') AS used",
                    [company],
                  )
                ).rows[0]!.used;
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            };
            assert.equal(await asked('manager', NEW_YARD), 'entry');
            await s.holds('buyer', null, [
              'northstar.ledger:permission.books_configure',
            ]);
            await assert.rejects(
              asked('buyer', NEW_YARD),
              /ledger\.unavailable/u,
            );
            // Every column that names an account is asked: by its foreign key.
            const { rows } = await w.pool.query<{ said: string }>(
              `SELECT c.table_name||'.'||c.column_name AS said FROM information_schema.columns c
                WHERE c.table_schema='platform' AND c.data_type='uuid' AND c.column_name ~ 'account'
                  AND EXISTS (SELECT FROM information_schema.columns x WHERE (x.table_schema,x.table_name,x.column_name)=(c.table_schema,c.table_name,'company_id'))
                  AND c.table_name LIKE ANY(ARRAY['ledger%','stock%','bank%','fixed%','cost%','own%','open_item%'])
                  AND NOT EXISTS (SELECT FROM pg_constraint f JOIN pg_attribute a ON a.attrelid=f.conrelid AND a.attnum=ANY(f.conkey)
                    WHERE f.contype='f' AND f.conrelid=format('platform.%I',c.table_name)::regclass AND a.attname=c.column_name
                      AND f.confrelid IN ('platform.ledger_accounts'::regclass,'platform.ledger_origin_accounts'::regclass)) ORDER BY 1`,
            );
            // These are written from lines that stand on the account already,
            // or say what the account map was before.
            assert.deepEqual(
              rows.map(({ said }) => said),
              [
                'ledger_account_map_receipts.account_id',
                'ledger_account_map_receipts.prior_account_id',
                'ledger_accounts.account_id',
                'stock_finish_sources.origin_account_id',
                'stock_return_credits_due.clearing_account_id',
              ],
            );
          },
        );
      },
    );
  },
);

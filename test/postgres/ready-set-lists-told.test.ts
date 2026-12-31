// postgres-suite: postgres-889 (estimate 200 s)
/**
 * BOOKS-START-1, slice 3: what a list rests on, and what becomes of it, is read
 * before the yes and held to after it. The day the balances are booked on is part
 * of what was agreed to; what is made of old months is said beforehand; a list
 * that came in only in part goes on saying so; no new yes comes over one that is
 * still under way; and its way back is found however much was done since.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  cutJobs,
  slowJobs,
  withLists,
} from '../helpers/ready-set-lists-world.js';

const DAY = '2026-05-01';
const typed = {
  day: DAY,
  ...Object.fromEntries(
    [
      ['1010', 'Bank', 'cash'],
      ['3000', 'Owner', 'owner_equity'],
      ['3900', 'Opening balance equity', 'opening_balance'],
      ['4000', 'Sales', 'revenue'],
    ].flatMap(([code, name, kind], at) => [
      [`accounts.${String(at)}.code`, code!],
      [`accounts.${String(at)}.name`, name!],
      [`accounts.${String(at)}.kind`, kind!],
    ]),
  ),
};
const month = (day: string, bank: string, sales: string) => [
  [day, '1010', bank, ''],
  [day, '3000', '', '1,000.00'],
  [day, '4000', '', sales],
];
const months = (last = '5,000.00') => [
  ['Month', 'Account', 'Debit', 'Credit'],
  ...month('2026-02', '1,900.00', '900.00'),
  ...month('2026-03', '2,500.00', '1,500.00'),
  ...month('2026-04', last, '4,000.00'),
];
const BALANCES = [
  ['Account', 'Debit', 'Credit'],
  ['1010', '5,000.00', ''],
  ['3000', '', '1,000.00'],
  ['4000', '', '4,000.00'],
];
const OPENED = { '1010': 500000, '3000': -100000, '4000': -400000 };

test(
  'what a list rests on is told before the yes and held to after it',
  { timeout: 900_000 },
  async (t) =>
    withLists('ready-set-lists-told', async (w) => {
      const at = w.set();
      const move = (day: string) =>
        w.pool.query(
          'UPDATE platform.ledger_companies SET books_start=$2 WHERE company_id=$1',
          [COMPANY, day],
        );
      const booked = async () =>
        (
          await w.pool.query<{ day: string }>(
            "SELECT DISTINCT accounting_date::text AS day FROM platform.ledger_entries WHERE company_id=$1 AND reason_code='opening.balances'",
            [COMPANY],
          )
        ).rows.map(({ day }) => day);

      await t.test('old months are held against the balances', async () => {
        await w.give(
          at,
          await at.save(await at.open(), typed),
          'balances',
          BALANCES,
        );
        await w.give(
          at,
          await at.open(),
          'months',
          months('4,999.00').map((row) =>
            row[0] === '2026-04' && row[1] === '4000'
              ? ['2026-04', '4000', '', '3,999.00']
              : row,
          ),
          {
            way: 'stood',
          },
        );
        const wrong = await at.save(await at.open(), {}, 'review');
        assert.equal(wrong.status, 422, wrong.text.slice(0, 2500));
        assert.match(
          wrong.text,
          /1010 is 4,999\.00 CAD in the list and 5,000\.00 here/u,
          wrong.text.slice(0, 2500),
        );
        assert.deepEqual(await w.net(), {});
      });

      let review = await at.open();
      await t.test('the day and the notes stand before the yes', async () => {
        await w.give(at, await at.open(), 'months', months(), { way: 'stood' });
        review = await at.save(await at.open(), {}, 'review');
        assert.equal(review.status, 200, review.text.slice(0, 2500));
        assert.match(
          review.text,
          /Booked on:? ?30 April 2026/u,
          review.text.slice(0, 3000),
        );
        assert.match(
          review.text,
          /The list begins with February 2026: all that stood at its end goes into that month/u,
        );
        assert.match(review.text, /April 2026 is not booked/u);
      });

      await t.test('the first day moved since the yes', async () => {
        const heal = await cutJobs(w.pool);
        const cut = await w.toEnd(at, await at.yes(review));
        await heal();
        assert.match(cut.text, /not known yet/u, cut.text.slice(0, 1500));
        assert.equal(await w.firstDay(), DAY);
        await move('2026-06-01');
        const stops = await w.toEnd(
          at,
          await at.press((await at.open()).form('goOn')),
        );
        assert.match(
          stops.text,
          /The books start on another day than was agreed\. Read what is left again/u,
          stops.text.slice(0, 1500),
        );
        assert.deepEqual(await w.net(), {});
        await move(DAY);
      });

      await t.test('no new yes while a list is under way', async () => {
        // It is begun, takes longer than one press has, and then waits.
        const heal = await slowJobs(w.pool);
        const going = await at.press((await at.open()).form('goOn'));
        assert.match(going.html, /data-step-go-on/u, going.text.slice(0, 900));
        const turn = (from: string, to: string) =>
          w.pool.query(
            `UPDATE platform.bulk_jobs SET state=$2,why=CASE $2 WHEN 'paused' THEN 'left' END WHERE state=$1`,
            [from, to],
          );
        assert.equal((await turn('running', 'paused')).rowCount, 1);
        await heal();
        const edit = await at.press(going.form('edit'));
        const asked = await at.press({
          ...edit.form('review'),
          setThen: 'review',
        });
        assert.match(
          asked.text,
          /A list of this is still coming in, or going back/u,
          asked.text.slice(0, 1500),
        );
        // And the database lets none through, whoever asks.
        await assert.rejects(
          w.pool
            .query(`INSERT INTO platform.ready_set_versions(tenant_id,environment_id,run_id,revision,state,answers,needs,plan,digest,principal_id)
            SELECT tenant_id,environment_id,run_id,revision+1,'agreed',answers,needs,plan,digest,principal_id
              FROM platform.ready_set_versions ORDER BY kept_at DESC LIMIT 1`),
          /readySet\.listUnderWay/u,
        );
      });

      await t.test('what stayed out is told for as long', async () => {
        // Of two old months the second is refused as it is booked.
        await w.pool
          .query(`CREATE FUNCTION public.months_no() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
          IF NEW.reason_code='opening.history' AND NEW.accounting_date='2026-03-31' THEN RAISE EXCEPTION 'ledger.periodClosed'; END IF; RETURN NEW; END $$`);
        await w.pool.query(
          'CREATE TRIGGER months_no BEFORE INSERT ON platform.ledger_entries FOR EACH ROW EXECUTE FUNCTION public.months_no()',
        );
        const some = await w.toEnd(
          at,
          await at.press((await at.open()).form('goOn')),
        );
        await w.pool.query('DROP FUNCTION public.months_no() CASCADE');
        const says = /“[^”]*” is done, but not whole: /u;
        assert.match(some.text, says, some.text.slice(0, 1500));
        assert.deepEqual(await booked(), ['2026-04-30']);
        assert.deepEqual(await w.net(), OPENED);
        // The page loaded again says the same, beside that all is done.
        const again = await at.open();
        assert.match(again.text, /All of it is done/u);
        assert.match(again.text, says, again.text.slice(0, 1500));
      });

      await t.test('its way back is found by its own key', async () => {
        const asked = await at.press((await at.open()).form('reviewBack'));
        assert.equal(asked.status, 200, asked.text.slice(0, 1500));
        const heal = await slowJobs(w.pool);
        const going = await at.press(asked.form('yesBack'));
        assert.match(going.html, /data-step-go-on/u, going.text.slice(0, 900));
        await heal();
        // This person begins a hundred and one jobs more before it goes on.
        await w.pool
          .query(`INSERT INTO platform.bulk_jobs(tenant_id,environment_id,job_id,company_id,owner_principal_id,description,contract,together,state,start_key,began_at,ended_at)
          SELECT b.tenant_id,b.environment_id,gen_random_uuid(),b.company_id,b.owner_principal_id,b.description,b.contract,b.together,'stopped',gen_random_uuid(),clock_timestamp()+interval '1 minute',clock_timestamp()+interval '1 minute'
            FROM (SELECT * FROM platform.bulk_jobs WHERE start_key IS NOT NULL LIMIT 1) b, generate_series(1,101)`);
        const gone = await w.toEnd(at, going);
        assert.match(gone.text, /taken back/iu, gone.text.slice(0, 2500));
        assert.deepEqual(await w.net(), {});
        assert.equal(await w.firstDay(), null);
      });
    }),
);

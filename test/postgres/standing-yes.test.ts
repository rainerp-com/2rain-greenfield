// postgres-suite: postgres-872 (estimate 290 s)
/**
 * STANDING-YES-1, slice 2, on PostgreSQL: what a company's own program prepared is
 * done under a yes that an owner signed beforehand, up to a limit, and history says so.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  AGREE,
  CHANGE,
  FEE,
  J,
  LATE_FEES,
  RAISE,
  REFUSE,
  standingYesWorld,
} from '../helpers/standing-yes-world.js';
import { field } from '../helpers/workflow-flow-world.js';

test(
  'a program acts by itself where an owner signed for it, and nowhere else',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'standing-yes',
      async ({ connection, pool }) => {
        const w = await standingYesWorld(connection, pool, 'standing-yes');
        try {
          await t.test('without a signature a person is asked', async () => {
            const at = await w.nudge('agree', await w.zarf('85'));
            assert.equal(await w.pass(), 0);
            const written = await w.prepare(AGREE, {
              ...LATE_FEES,
              waiting: 'too',
            });
            const looked = await w.pass();
            await w.asOwner('SELECT platform.standing_authority_end($1)', [
              written,
            ]);
            assert.equal(looked, 0, 'an unsigned preparation took a proposal');
            assert.equal(await w.status(at), 'open');
          });

          await t.test('85.00 is done, 340.00 waits and says why', async () => {
            await w.signed(AGREE, LATE_FEES);
            const small = await w.nudge('agree', await w.zarf('85'));
            const large = await w.nudge('agree', await w.zarf('340'));
            await w.pass();
            assert.deepEqual(w.faults, []);
            assert.deepEqual(
              await w.ask(small),
              { state: 'done', why: null, figure: '8500', n: 1, sum: '8500' },
              J(await w.ask(small)),
            );
            assert.equal(await w.status(small), 'done');
            const waits = await w.ask(large);
            assert.equal(waits?.state, 'waits', J(waits));
            assert.match(
              waits.why!,
              /^CAD 340\.00 is above 200\.00, the most for one\.$/u,
            );
            assert.equal(await w.status(large), 'open');
          });

          const done = async (at: string) => {
            await w.pass();
            assert.deepEqual(w.faults, []);
            return w.ask(at);
          };
          const waits = async (at: string, why: RegExp) => {
            const seen = await done(at);
            assert.equal(seen?.state, 'waits', J(seen));
            assert.match(seen.why!, why);
            // Nobody is stuck: it stands on the list of people as before.
            assert.equal(await w.status(at), 'open');
          };
          const agreed = async (fee: string | null, more = {}) =>
            w.nudge('agree', await w.zarf(fee, more));

          await t.test('at the limit, and one hundredth above it', async () => {
            const at = await done(await agreed('200'));
            assert.deepEqual([at?.state, at?.figure], ['done', '20000']);
            await waits(await agreed('200.01'), /200\.01 is above 200\.00/u);
          });

          await t.test(
            'the figure is the record’s: changed since it was prepared, a person reads it',
            async () => {
              const zarf = await w.zarf('10');
              const at = await w.nudge('agree', zarf);
              await w.change(zarf, { [FEE]: '199' });
              await waits(at, /changed since the program prepared it/u);
            },
          );

          await t.test('the sum of the day, and its number', async () => {
            // Signed anew the same day: the day goes on, it does not start again.
            await w.signed(AGREE, {
              ...LATE_FEES,
              most_day: 28_500 + 1_000,
            });
            const last = await done(await agreed('10'));
            assert.deepEqual([last?.state, last?.sum], ['done', '29500']);
            await waits(
              await agreed('0.01'),
              /^CAD 295\.01 that day would be above 295\.00, the most for a day\.$/u,
            );
            await w.signed(AGREE, { ...LATE_FEES, most_count: 3 });
            await waits(
              await agreed('1'),
              /It would be number 4 of the day, and 3 are allowed/u,
            );
          });

          await t.test(
            'in another currency it is counted apart, and the number goes on',
            async () => {
              await w.signed(AGREE, { ...LATE_FEES, currency: 'EUR' });
              const at = await done(await agreed('7', { currency: 'EUR' }));
              assert.deepEqual([at?.state, at?.n, at?.sum], ['done', 4, '700']);
            },
          );

          await t.test('two at once never pass the day together', async () => {
            await w.signed(AGREE, { ...LATE_FEES, most_day: 29_600 + 1_000 });
            // The first one after a signing compares the act with what was signed, and
            // the next waits for that; these two shall meet at the counter.
            assert.equal((await done(await agreed('1')))?.sum, '29600');
            const both = [await agreed('10'), await agreed('10')];
            const leases = [await w.lease(), await w.lease()];
            assert.ok(leases[0] && leases[1]);
            // The counter is held until both have come to it, so that neither reads what
            // the other one has counted.
            const held = await pool.connect();
            await held.query('BEGIN');
            await held.query(
              'SELECT 1 FROM platform.standing_yes_days FOR UPDATE',
            );
            const answers = Promise.all(leases.map((one) => w.answer(one!)));
            let waiting = 0;
            for (let tries = 0; tries < 200; tries += 1) {
              const { rows } = await pool.query<{ n: number }>(
                "SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%standing_yes_count%'",
              );
              waiting = rows[0]!.n;
              if (waiting === 2) break;
              await new Promise((wake) => setTimeout(wake, 25));
            }
            await held.query('COMMIT');
            held.release();
            const ends = await answers;
            assert.equal(waiting, 2, 'they did not meet at the counter');
            assert.deepEqual(
              ends.map(({ kind }) => kind).sort(),
              ['done', 'waits'],
              J(ends),
            );
            assert.deepEqual(
              (await Promise.all(both.map((at) => w.status(at)))).sort(),
              ['done', 'open'],
            );
            for (const [k, end] of ends.entries())
              if (end.kind === 'waits')
                await w.say(leases[k]!, end.why, end.dayFull);
          });

          await t.test(
            'the same lease again, and a lease that ran out, do nothing twice',
            async () => {
              await w.signed(AGREE, LATE_FEES);
              const at = await agreed('3');
              const lease = (await w.lease())!;
              assert.equal((await w.answer(lease)).kind, 'done');
              const again = await w.answer(lease);
              assert.notEqual(again.kind, 'done', J(again));
              const next = await agreed('4');
              // Leased, and the process went away before the act: three times.
              for (let time = 1; time <= 3; time += 1) {
                assert.equal((await w.lease())?.proposalId, next);
                await w.runOut(next);
              }
              assert.equal(await w.lease(), null);
              assert.match(
                (await w.ask(next))!.why!,
                /begun three times and never ended/u,
              );
              assert.equal(await w.done(at), 1);
              assert.equal(await w.done(next), 0);
            },
          );

          // Probe refusals after the fixed totals and the race. A wrongly counted
          // proposal must be caught here, without changing their starting amount.
          const counted = async () =>
            (
              await pool.query(`
              SELECT d.day, d.n, s.counted_in, s.sum
                FROM platform.standing_yes_days d
                LEFT JOIN platform.standing_yes_sums s
                  USING (tenant_id, environment_id, company_id, asker, act, record_type, day)
                ORDER BY d.day, d.asker, d.act, d.record_type, s.counted_in`)
            ).rows;
          const before = await counted();
          assert.ok(before.length > 0);
          await t.test(
            'no amount, one below nothing and another currency are a person’s',
            async () => {
              await waits(await agreed(null), /no amount that can be counted/u);
              await waits(await agreed('-5'), /below nothing/u);
              const at = await agreed('5', { currency: 'EUR' });
              const seen = await done(at);
              assert.equal(
                seen?.state,
                'waits',
                'a CAD signature took a EUR amount',
              );
              assert.match(seen.why!, /another currency/u);
              assert.equal(await w.status(at), 'open');
            },
          );
          await t.test(
            'refused amounts leave the daily count and sums alone',
            async () => {
              assert.deepEqual(
                await counted(),
                before,
                'a refused amount changed the daily counters',
              );
            },
          );

          await t.test(
            'a person may take it at any moment, also while it is leased',
            async () => {
              const zarf = await w.zarf('5');
              const at = await w.nudge('agree', zarf);
              const lease = (await w.lease())!;
              await w.byPerson(at);
              const end = await w.answer(lease);
              assert.equal(end.kind, 'waits', J(end));
              assert.equal(await w.done(at), 1);
            },
          );

          await t.test(
            'a field by its name is filled in, and any other one waits',
            async () => {
              const NOTE = field('zarf_note');
              await w.signed(CHANGE, {
                most_count: 5,
                measure: 'none',
                fields: [NOTE],
              });
              const zarf = await w.zarf('5');
              const at = await done(await w.nudge('note', zarf, 'late'));
              assert.equal(at?.state, 'done', J(at));
              assert.equal((await w.read(zarf))[NOTE], 'late');
              await waits(
                await w.nudge('fee', zarf, '9'),
                /fills in something that the standing yes does not name/u,
              );
              // An amount only where it is what is counted.
              await assert.rejects(
                w.prepare(CHANGE, {
                  most_count: 5,
                  measure: 'none',
                  fields: [FEE],
                }),
                /standingYes\.never/u,
              );
              await assert.rejects(
                w.prepare(CHANGE, { most_count: 5, measure: 'none' }),
                /standingYes\.never/u,
              );
              // Nor by one that another yes counts by.
              await assert.rejects(
                w.prepare(CHANGE, { ...LATE_FEES, fields: [FEE] }),
                /standingYes\.crosses/u,
              );
            },
          );

          await t.test(
            'an amount that is lowered counts by what it was',
            async () => {
              await w.end(AGREE);
              await w.signed(CHANGE, { ...LATE_FEES, fields: [FEE] });
              const less = await done(
                await w.nudge('fee', await w.zarf('150'), '1'),
              );
              assert.deepEqual(
                [less?.state, less?.figure],
                ['done', '15000'],
                J(less),
              );
              await waits(
                await w.nudge('fee', await w.zarf('5000'), '1'),
                /^CAD 5000\.00 is above 200\.00, the most for one\.$/u,
              );
              const more = await done(
                await w.nudge('fee', await w.zarf(null), '7'),
              );
              assert.deepEqual([more?.state, more?.figure], ['done', '700']);
              await w.end(CHANGE);
              await w.signed(AGREE, LATE_FEES);
            },
          );

          await t.test(
            'the reason that a move asks for is the one that was signed',
            async () => {
              const REASON = field('zarf_reason');
              await assert.rejects(
                w.prepare(REFUSE, { most_count: 5, measure: 'none' }),
                /standingYes\.never/u,
              );
              await w.signed(REFUSE, {
                most_count: 5,
                measure: 'none',
                fixed: { [REASON]: 'It came too late.' },
              });
              const zarf = await w.zarf('5');
              const at = await done(await w.nudge('refuse', zarf));
              assert.equal(at?.state, 'done', J(at));
              assert.equal((await w.read(zarf))[REASON], 'It came too late.');
            },
          );

          await t.test(
            'what a button makes, once, from its record',
            async () => {
              await w.signed(RAISE, { most_count: 5, measure: 'none' });
              const outing = await w.outing();
              const at = await done(await w.nudge('levy', outing));
              assert.equal(at?.state, 'done', J(at));
              assert.equal(await w.levies(outing), 1);
            },
          );

          await t.test('a record that says “leave alone” is left', async () => {
            await w.signed(AGREE, {
              ...LATE_FEES,
              untouched_field: field('zarf_leave_alone'),
            });
            await waits(
              await agreed('2', { leave_alone: true }),
              /only a person may touch it/u,
            );
            assert.equal((await done(await agreed('2')))?.state, 'done');
          });

          await t.test(
            'a full day may go on the next day, if the owner chose so',
            async () => {
              const n = (await done(await agreed('1')))!.n!;
              await w.signed(AGREE, {
                ...LATE_FEES,
                most_count: n,
                full_day: 'nextDay',
              });
              const at = await agreed('1');
              assert.equal((await done(at))?.state, 'full');
              await w.pass();
              assert.equal((await w.ask(at))?.state, 'full');
              await w.nextDay();
              assert.equal((await done(at))?.state, 'done');
            },
          );

          await t.test(
            'what waited before the signature stays a person’s, unless it goes too',
            async () => {
              await w.end(AGREE);
              const at = await agreed('1');
              await w.signed(AGREE, LATE_FEES);
              assert.equal((await done(at))?.state, undefined);
              await w.signed(AGREE, { ...LATE_FEES, waiting: 'too' });
              assert.equal((await done(at))?.state, 'done');
            },
          );

          await t.test(
            'one press stops everything, and only a signature lets it go on',
            async () => {
              const at = await agreed('1');
              const lease = (await w.lease())!;
              await w.asOwner('SELECT platform.standing_yes_stop_all($1)', [
                COMPANY,
              ]);
              const end = await w.answer(lease);
              assert.equal(end.kind, 'waits', J(end));
              assert.equal(await w.lease(), null);
              assert.equal(await w.status(at), 'open');
              await w.runOut(at);
              await w.going.sign(w.owner, COMPANY, COMPANY);
              assert.equal((await done(at))?.state, 'done');
              // The same through the loop itself: stopped in the moment after it was leased.
              const next = await agreed('1');
              await pool.query(`
                CREATE FUNCTION public.stop_now() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                  UPDATE platform.standing_stops SET stopped_at=clock_timestamp(),stopped_by='${w.owner.principalId}' WHERE stopped_at IS NULL; RETURN NULL; END $$;
                CREATE TRIGGER stop_now AFTER INSERT ON platform.standing_yes_asks FOR EACH ROW EXECUTE FUNCTION public.stop_now();`);
              const held = await done(next);
              await pool.query(
                'DROP TRIGGER stop_now ON platform.standing_yes_asks; DROP FUNCTION public.stop_now();',
              );
              assert.deepEqual([held?.state, held?.why], ['again', null]);
              assert.equal(await w.pass(), 0);
              const { terms } = await w.going.review(w.owner, COMPANY, COMPANY);
              assert.match(J(terms), /\d\d:\d\d:\d\d\.\d{3} \(UTC\)/u);
              await w.going.sign(w.owner, COMPANY, COMPANY);
              assert.equal((await done(next))?.state, 'done');
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// postgres-suite: postgres-723 (estimate 170 s)
/**
 * MADE-COST-1, what happens beside a cost that waits: another currency, two
 * corrections that cancel, somebody else in the same moment. By hand:
 *
 * | case                                      | then                            | waits  |
 * | F1: 12 hours, overhead 15.00 USD an hour  | refused, on a job in CAD        |   0.00 |
 * | B1: 4.50 h at 15.25 USD, then 2 h in CAD  | 653.17 + 30.50; 4.50 h are named | 683.67 |
 * | F2: 500.00 waits, a bill of 80.00 USD     | the 500.00 goes back            |   0.00 |
 * | 20.00 setup and 30.00 overhead wait       | 30.00 and 20.00: back, put again |  50.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  companyDay,
  LINES,
  madeCostWorld,
} from '../helpers/made-cost-world.js';
import { SETUP } from '../helpers/made-cost-designs.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import { entity, JOB, ns } from '../helpers/part-for-record-designs.js';
import { COMPANY } from '../agent/agent-world.js';
import { joinedOnce, thrownAway } from '../helpers/engine-joined.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'MADE-COST-1: a cost in another currency is never left out unsaid, and what waits always goes back',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'made-cost-beside',
      async ({ connection, pool }) => {
        const w = await madeCostWorld('made-cost-beside', connection, pool);
        try {
          let n = 0;
          let stood = 0;
          const cents = async (code: string) =>
            Math.round(Number((await w.books(code))[0]) * 100);
          const waits = async () =>
            (((await cents('1410')) - stood) / 100).toFixed(2);
          const job = async (count: string) => {
            stood = await cents('1410');
            const item = await w.item(`BESIDE${String(++n)}`);
            const { recordId } = await w.making(
              `Beside ${String(n)}`,
              item,
              count,
              [],
            );
            return { id: recordId, item };
          };
          /** A line for each currency there is, and no cent apart in any. */
          const nothingApart = async () => {
            const rows = await w.reconciled();
            assert.ok(rows.length);
            assert.deepEqual(
              rows.filter(({ difference }) => difference !== '0'),
              [],
            );
          };
          const overhead = (currency: string, value = '15.00') => ({
            line: LINES.overhead,
            account: '6190',
            value,
            currency,
            waits: true,
          });
          const PARTS = { line: 'parts', waits: true };
          const waitText = async (
            act: 'costsWait' | 'costsBack',
            id: string,
            more: Record<string, string> = {},
          ) => (await w.read(act, id, { day: companyDay(), ...more })).text;
          /** An amount of the job itself, as a person types it. */
          const setup = async (id: string, amount: string) => {
            const table = w.table(entity(JOB));
            await pool.query(
              `UPDATE ${table.name} SET ${table.column(SETUP)}=$2 WHERE record_id=$1`,
              [id, amount],
            );
          };

          await t.test(
            'F1: overhead of 15.00 USD an hour on a job in CAD is refused in words, never counted as nothing',
            async () => {
              const { id, item } = await job('1');
              await w.outside(id, '653');
              await w.choose(id, [PARTS, overhead('USD')]);
              await w.rate('38', { work: 'welding' });
              await w.clocked(id, 720, { work: 'welding' });
              assert.match(
                await waitText('costsWait', id),
                /more than one currency \(CAD, USD\)/u,
                'an amount an hour in USD is left out unsaid',
              );
              await assert.rejects(
                w.finish(id, item, '1'),
                /more than one currency \(CAD, USD\)/u,
                'the goods go into stock 180.00 too low',
              );
              await w.choose(id, [PARTS, overhead('CAD')]);
              await w.put(id);
              assert.equal(await waits(), '833.00');
              await w.finish(id, item, '1');
              assert.deepEqual(await w.held(item), ['1', '833.00']);
              await nothingApart();
            },
          );

          await t.test(
            'F1: a job without hours is not stopped by it',
            async () => {
              const { id, item } = await job('1');
              await w.outside(id, '40');
              await w.choose(id, [PARTS, overhead('USD')]);
              await w.finish(id, item, '1');
              assert.deepEqual(await w.held(item), ['1', '40.00']);
              await w.choose(id, [
                PARTS,
                overhead('CAD'),
                {
                  line: LINES.setup,
                  account: '6190',
                  currency: 'CAD',
                  waits: true,
                },
              ]);
            },
          );

          await t.test(
            'F2: a bill of 80.00 USD names the job: what waits goes back, whole or a part',
            async () => {
              const { id, item } = await job('1');
              await w.outside(id, '500');
              await w.put(id);
              assert.equal(await waits(), '500.00');
              await useOtherCurrencies(pool, w.scope[2] as string, {
                USD: [[companyDay(-1), '1.35']],
              });
              await w.outsideBill(id, '80', 'USD');
              assert.match(
                await waitText('costsWait', id),
                /more than one currency/u,
              );
              await assert.rejects(
                w.finish(id, item, '1'),
                /more than one currency/u,
              );
              const cost = await cents('6000');
              await w.back(id, '200');
              assert.equal(await waits(), '300.00');
              const text = await waitText('costsBack', id);
              assert.match(text, /CAD 300\.00/u);
              await w.back(id);
              assert.equal(await waits(), '0.00', 'what waits has no way back');
              assert.equal((await cents('6000')) - cost, 50000);
              await w.scoped((db) =>
                db.query(
                  'SELECT north_star_internal.require_record_archivable($1,$2)',
                  [entity(JOB), id],
                ),
              );
              await nothingApart();
            },
          );

          await t.test(
            'F2: an amount of the job below zero holds nothing back either',
            async () => {
              const { id } = await job('1');
              await w.outside(id, '60');
              await w.put(id);
              await setup(id, '-5');
              assert.match(
                await waitText('costsWait', id),
                /below zero on this record/u,
              );
              await w.back(id);
              assert.equal(await waits(), '0.00');
            },
          );

          await t.test(
            'two corrections that cancel: the way out is said, and it works',
            async () => {
              const { id, item } = await job('1');
              const hours = await w.clocked(id, 120, { work: 'welding' });
              await setup(id, '20');
              await w.put(id);
              assert.equal(await waits(), '50.00');
              // One hour less of overhead, 15.00; as much more of setup.
              await setup(id, '35');
              await w.corrected(hours, 60);
              await assert.rejects(
                w.finish(id, item, '1'),
                /15\.00 more waits/u,
              );
              assert.match(
                await waitText('costsWait', id),
                /cancel each other.*Take waiting cost back/u,
              );
              await w.back(id);
              await w.put(id);
              assert.equal(await waits(), '50.00');
              await w.finish(id, item, '1');
              assert.deepEqual(await w.held(item), ['1', '50.00']);
              await nothingApart();
            },
          );

          await t.test(
            'a part taken back is not told apart by bill, and that is said',
            async () => {
              const { id } = await job('1');
              await w.outside(id, '70');
              // STANDING-YES-1: each is whole in one transaction, gone with it.
              const undone = (kind: 'costsWait' | 'costsBack') =>
                thrownAway(
                  {
                    runtime: w.runtime,
                    kind,
                    thing: {
                      entityId: `${ns}entity.${JOB}`,
                      recordId: id,
                      company: COMPANY,
                    },
                    answers: { day: companyDay() },
                  },
                  waits,
                );
              await undone('costsWait');
              await w.put(id);
              await undone('costsBack');
              assert.match(
                await waitText('costsBack', id, { much: '20' }),
                /not from one bill/u,
              );
              assert.doesNotMatch(
                await waitText('costsBack', id),
                /not from one bill/u,
              );
              await w.back(id);
            },
          );

          await t.test(
            'a bill and “Put the cost so far on its account” at once: each cent waits once, or not yet',
            async () => {
              const { id, item } = await job('1');
              await w.outside(id, '100');
              const seen = await w.read('costsWait', id, { day: companyDay() });
              const [, answer] = await Promise.all([
                w.outside(id, '30'),
                seen.done(),
              ]);
              // Whoever was first: the press books what it read, or nothing.
              assert.ok(answer);
              assert.equal(
                await waits(),
                answer.kind === 'done' ? '100.00' : '0.00',
                JSON.stringify(answer).slice(0, 500),
              );
              await w.put(id);
              assert.equal(await waits(), '130.00');
              await w.finish(id, item, '1');
              assert.deepEqual(await w.held(item), ['1', '130.00']);
              await nothingApart();
            },
          );

          await t.test(
            'a finish and “Put the cost so far on its account” at once: the goods take each cent once',
            async () => {
              const { id, item } = await job('1');
              await w.outside(id, '90');
              const seen = await w.read('costsWait', id, { day: companyDay() });
              const finish = await w.finished(id, item, '1');
              const [put, taken] = await Promise.allSettled([
                seen.done(),
                w.putIn(finish),
              ]);
              const waited =
                put.status === 'fulfilled' && put.value?.kind === 'done';
              const finished = taken.status === 'fulfilled';
              assert.ok(waited || finished, 'both were refused');
              if (!finished) {
                assert.equal(await waits(), '90.00');
                await w.putIn(finish);
              }
              assert.deepEqual(await w.held(item), ['1', '90.00']);
              assert.equal(
                await waits(),
                '0.00',
                'a cent waits and is in goods',
              );
              await nothingApart();
            },
          );
          // Last: it chooses from later days than the cases above.
          await t.test(
            'B1: the amount an hour is put right from today: older hours in USD are left out and named, and the job is finished',
            async () => {
              const { id, item } = await job('1');
              const older = companyDay(-5);
              const left = new RegExp(
                `“Overhead” leaves out 4\\.50 hours of ${older}: an older amount in USD counts for that day`,
                'u',
              );
              await w.choose(
                id,
                [PARTS, overhead('USD', '15.25')],
                companyDay(-14),
              );
              await w.outside(id, '653.17');
              await w.clocked(id, 270, { work: 'welding', day: older });
              assert.match(
                await waitText('costsWait', id),
                /more than one currency \(CAD, USD\)/u,
                'an amount an hour in USD is left out unsaid',
              );
              await assert.rejects(
                w.finish(id, item, '1'),
                /more than one currency \(CAD, USD\)/u,
              );
              // Taken out from today on: the older hours are named all the same.
              await w.choose(id, [PARTS], companyDay());
              assert.match(
                await waitText('costsWait', id),
                left,
                'older hours are left out unsaid',
              );
              await w.choose(
                id,
                [PARTS, overhead('CAD', '15.25')],
                companyDay(),
              );
              await w.clocked(id, 120, { work: 'welding' });
              const before = [await cents('6000'), await cents('6190')];
              const text = await waitText('costsWait', id);
              assert.match(text, /CAD 683\.67/u);
              assert.match(text, left, 'older hours are left out unsaid');
              await w.put(id);
              assert.equal(await waits(), '683.67');
              const { id: finish, summary } = await w.finish(id, item, '1');
              assert.match(summary, /at CAD 683\.67/u);
              assert.match(summary, left);
              assert.deepEqual(await w.held(item), ['1', '683.67']);
              assert.equal(await waits(), '0.00');
              await nothingApart();
              await w.takeOut(await w.undone(finish, '1'));
              assert.deepEqual(await w.held(item), ['0', '0.00']);
              assert.equal(await waits(), '683.67');
              await w.back(id);
              assert.equal(await waits(), '0.00');
              assert.deepEqual(
                [await cents('6000'), await cents('6190')],
                before,
                'what waited is not back where it came from',
              );
              await nothingApart();
            },
          );

          await t.test(
            'STANDING-YES-1: each is done once inside one transaction, and stock and books agree',
            async () => {
              const { id } = await job('1');
              await w.outside(id, '70');
              const booked = async () =>
                (
                  await pool.query<{ n: number }>(
                    'SELECT count(*)::int AS n FROM platform.ledger_entries',
                  )
                ).rows[0]!.n;
              const was = await waits();
              for (const kind of ['costsWait', 'costsBack'] as const)
                await joinedOnce(
                  w.runtime,
                  kind,
                  {
                    entityId: `${ns}entity.${JOB}`,
                    recordId: id,
                    company: COMPANY,
                  },
                  { day: companyDay() },
                  booked,
                );
              assert.equal(await waits(), was);
              await nothingApart();
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

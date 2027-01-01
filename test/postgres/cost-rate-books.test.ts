// postgres-suite: postgres-593 (estimate 325 s)
/**
 * COST-RATE-1, in the books: what is made takes its hours at the very rates
 * the job shows, by a field of a record one link away, and an hour that is in
 * the books keeps the rate it was put there with. The types are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  clockedJobs,
  COST_LINES,
  WORK,
  withButtons,
} from '../helpers/made-cost-designs.js';
import {
  companyDay,
  LINES,
  madeCostWorld,
  WORK_OF,
} from '../helpers/made-cost-world.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  relation,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const GRADE = `${relation(`${JOB}_makes`)}/${field('custom_item_grade')}`;
const graded = (name: string) => `${ns}option.custom_item_grade_${name}`;

function design() {
  const jobs = changed(clockedJobs(), {
    kind: 'addField',
    entity: entity('item'),
    field: { label: 'Grade', type: 'choice', options: ['Hard', 'Soft'] },
  });
  return withButtons(
    changed(jobs, {
      kind: 'declareLabourCost',
      entity: entity(JOB),
      worker: entity('party'),
      forWork: 'yes',
      by: [WORK, GRADE],
    }),
    COST_LINES,
  );
}

test(
  'COST-RATE-1: goods take the rates of the job, and what is in the books stays there',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'cost-rate-books',
      async ({ connection, pool }) => {
        const w = await madeCostWorld('made-cost', connection, pool, design());
        try {
          const [tenant, environment, company] = w.scope;
          const rate = async (
            amount: string,
            matches: Record<string, string>,
            { from = companyDay(-300), currency = 'CAD' } = {},
          ) => {
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query("SET LOCAL session_replication_role='replica'");
              await db.query(
                `INSERT INTO platform.labour_rate_lines(tenant_id,environment_id,line_id,block_id,entity_id,company_id,worker_entity_id,effective_from,rate,currency,
                     recorded_at,recorded_by,release_id,request_key,invocation_id,matches,names_person)
                   VALUES($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,$8,$11,clock_timestamp(),gen_random_uuid(),gen_random_uuid(),$9,gen_random_uuid(),$10,false)`,
                [
                  tenant,
                  environment,
                  `${ns}time.${JOB}`,
                  entity(JOB),
                  company,
                  entity('party'),
                  from,
                  amount,
                  randomUUID(),
                  JSON.stringify(matches),
                  currency,
                ],
              );
              await db.query('COMMIT');
            } finally {
              db.release();
            }
          };
          const grade = async (item: string, name: string) => {
            const of = w.table(entity('item'));
            const { rowCount } = await pool.query(
              `UPDATE ${of.name} SET ${of.column(field('custom_item_grade'))}=$2 WHERE record_id=$1`,
              [item, graded(name)],
            );
            assert.equal(rowCount, 1);
          };
          let n = 0;
          const job = async (count: string) => {
            const item = await w.item(`GRADED${String(++n)}`);
            await grade(item, 'hard');
            const { recordId } = await w.making(
              `Graded ${String(n)}`,
              item,
              count,
              [],
            );
            return { id: recordId, item };
          };
          const totals = async (id: string) => (await w.labour(id)).totals;
          await rate('40', { [GRADE]: graded('hard') });
          await rate('25', {
            [GRADE]: graded('hard'),
            [WORK]: WORK_OF('helping'),
          });

          await t.test(
            '2 hours at 40.00 and 1 at 25.00 are 105.00 on the job, and 105.00 in the goods',
            async () => {
              const { id, item } = await job('1');
              await w.choose(id, [
                { line: LINES.hours, account: '6100', waits: true },
              ]);
              await w.clocked(id, 120, { work: 'welding' });
              await w.clocked(id, 60, { work: 'helping' });
              assert.deepEqual(await totals(id), [
                { currency: 'CAD', amount: '105.00', entries: 2 },
              ]);
              await w.finish(id, item, '1');
              assert.deepEqual(
                await w.held(item),
                ['1', '105.00'],
                'goods take their hours at another rate than the job shows',
              );
              await w.nothingApart();
            },
          );

          await t.test(
            'one of two pieces is finished and the rate corrected: the job shows for the rest what the next finish takes',
            async () => {
              const { id, item } = await job('2');
              await w.clocked(id, 120, { work: 'welding' });
              await w.clocked(id, 60, { work: 'helping' });
              await w.finish(id, item, '1');
              assert.deepEqual(await w.held(item), ['1', '52.50']);
              const rest = [{ currency: 'CAD', amount: '52.50', entries: 2 }];
              assert.deepEqual(await totals(id), rest);
              for (const [amount, currency] of [
                ['45', 'CAD'],
                ['30', 'USD'],
              ] as const) {
                await rate(amount, { [GRADE]: graded('hard') }, { currency });
                assert.deepEqual(
                  await totals(id),
                  rest,
                  'the job shows its booked hours at another rate than the books',
                );
              }
              // Who may see the cost is told hours and amounts, never a rate.
              const { text } = await w.read('costsWait', id, {
                day: companyDay(),
              });
              assert.doesNotMatch(
                text,
                /"entries"|"rates?"|\b(?:30|40|45)\.0/u,
              );
              await w.finish(id, item, '1');
              assert.deepEqual(await w.held(item), ['2', '105.00']);
              await w.nothingApart();
              await rate('40', { [GRADE]: graded('hard') });
            },
          );

          await t.test(
            'an hour that waits keeps its rate whatever is changed after it; a new hour takes the new one',
            async () => {
              const { id, item } = await job('1');
              await w.clocked(id, 120, { work: 'welding' });
              await w.put(id);
              const wages = await w.books('6100');
              // A rate dated back, and the item is another grade from now on.
              await rate('70', { [GRADE]: graded('hard') });
              const { text } = await w.read('costsWait', id, {
                day: companyDay(),
              });
              assert.match(
                text,
                /[Nn]othing/u,
                'an hour in the books is worth another amount at the next press',
              );
              await rate('90', { [GRADE]: graded('soft') });
              await grade(item, 'soft');
              // One hour more: 80.00 as it was, and 90.00.
              await w.clocked(id, 60, { work: 'welding' });
              await w.put(id);
              assert.equal(
                Math.round(
                  (Number(wages[0]) - Number((await w.books('6100'))[0])) * 100,
                ),
                9000,
                'the hours of before were put in the books anew',
              );
              await w.finish(id, item, '1');
              assert.deepEqual(await w.held(item), ['1', '170.00']);
              await w.nothingApart();
            },
          );

          await t.test(
            'taken back whole, the hours are asked again: the way to put a wrong rate right',
            async () => {
              const { id, item } = await job('1');
              // Hard is 70.00 by now.
              await w.clocked(id, 60, { work: 'welding' });
              await w.put(id);
              await rate('65', { [GRADE]: graded('hard') });
              // A part taken back leaves the rest there, at its rate.
              await w.back(id, '20');
              await w.put(id);
              assert.deepEqual(await totals(id), []);
              await w.back(id);
              assert.deepEqual(await totals(id), [
                { currency: 'CAD', amount: '65.00', entries: 1 },
              ]);
              await w.put(id);
              await w.finish(id, item, '1');
              assert.deepEqual(await w.held(item), ['1', '65.00']);
              await w.nothingApart();
            },
          );

          await t.test(
            'an hour nobody gave a rate for is named, never booked at zero',
            async () => {
              const { id, item } = await job('1');
              const of = w.table(entity('item'));
              await pool.query(
                `UPDATE ${of.name} SET ${of.column(field('custom_item_grade'))}=NULL WHERE record_id=$1`,
                [item],
              );
              await w.clocked(id, 60, { work: 'welding' });
              const { text } = await w.read('costsWait', id, {
                day: companyDay(),
              });
              assert.match(text, /1\.00 hours have no cost rate/u);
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

test(
  'COST-RATE-1: before a rollback takes away what a rate may name, the owner reads what becomes of the hours',
  { timeout: 900_000 },
  async () => {
    const tone = `${relation(`${JOB}_makes`)}/${field('custom_item_tone')}`;
    await withEphemeralPostgres(
      'cost-rate-rollback',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          design(),
          {
            kind: 'changeSet',
            patches: [
              {
                kind: 'addField',
                entity: entity('item'),
                field: { label: 'Tone', type: 'text' },
              },
              {
                kind: 'declareLabourCost',
                entity: entity(JOB),
                worker: entity('party'),
                forWork: 'yes',
                by: [WORK, GRADE, tone],
              },
            ],
          },
          'cost-rate-rollback',
          connection,
          pool,
        );
        try {
          assert.match(
            String((await w.service.status()).rollbackHides),
            /^Pay rates of Jobs may name “Makes: Tone”, which goes away\. .+ go to the next closest rate/u,
          );
          const rolled = await w.service.rollback();
          assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
          assert.equal((await w.service.status()).rollbackHides, undefined);
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// postgres-suite: postgres-595 (estimate 120 s)
/**
 * START-UNDO-1: which press it is, who may take it back and what they are told.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { op } from '../helpers/start-undo-fixture.js';
import { startUndoWorld } from '../helpers/start-undo-world.js';

const TWO = [
  ['North', '2400.00'],
  ['South', '1500.00'],
] as const;
const ELSEWHERE =
  /made by another action, which pressed .* Nothing was undone\./u;
const HELD =
  'Undo this start: something has happened with what this press made, so none of it is taken back.';
const UNSEEN =
  'Something stands on these records that this page may not tell you. Open them, or ask somebody who may see all of it.';

test('the press a person made, by a person who may', (t) =>
  startUndoWorld(async (w) => {
    const { UNDO } = w;
    const started = async (name: string) => {
      const q = await w.quote(name, TWO);
      await w.startJobs(q.recordId);
      const [north, south] = await w.jobs(q.phases);
      return { ...q, north: north!, south: south! };
    };
    const pressOf = async (recordId: string) =>
      (
        await w.admin.query<{ xid: string }>(
          `SELECT writer_xid::text AS xid FROM platform.record_creation_occurrences
            WHERE record_id=$1 AND kind='created'`,
          [recordId],
        )
      ).rows[0]!.xid;

    await t.test(
      'a button that ran as a step, or followed: not this press',
      async () => {
        const hire = await w.add('hire', { name: 'H1' });
        await w.pressSteps('hire', hire.recordId, 'start_hire');
        assert.match(
          await w.undo('hire', hire.recordId, UNDO.delivery),
          ELSEWHERE,
          'the undo of a button took a larger press apart',
        );
        const [delivery] = await w.standing('delivery', hire.recordId);
        assert.match(
          await w.undo('delivery', delivery!.recordId, UNDO.check),
          ELSEWHERE,
        );
        // Pressed by itself on a hire that did not start, it is.
        const other = await w.add('hire', { name: 'H2' });
        await w.button('hire', other.recordId, op('hire_delivery_generate'));
        assert.equal(
          await w.undo('hire', other.recordId, UNDO.delivery),
          'Undone: 2 records are called off.',
        );
      },
    );
    await t.test(
      'a phase that went to another quote takes no press with it',
      async () => {
        const q = await started('Q1');
        const other = await w.quote('Q2', []);
        const { rows } = await w.admin.query<{ name: string }>(
          `SELECT attname AS name FROM pg_attribute a, north_star_module."${w.tableOf('phase')}" p
            WHERE a.attrelid='north_star_module."${w.tableOf('phase')}"'::regclass AND a.attnum>0
              AND p.record_id=$1 AND to_jsonb(p)->>a.attname=$2`,
          [q.phases[0], q.recordId],
        );
        await w.admin.query(
          `UPDATE north_star_module."${w.tableOf('phase')}" SET "${rows[0]!.name}"=$2 WHERE record_id=$1`,
          [q.phases[0], other.recordId],
        );
        for (const id of [q.recordId, other.recordId])
          assert.match(
            await w.undo('quote', id, UNDO.jobs),
            /this press did more than make records/u,
            'a press was undone from a record it was not made on',
          );
        assert.deepEqual(await w.stages(q.phases), [
          'Q1 North new',
          'Q1 South new',
        ]);
      },
    );
    await t.test(
      'what else the press wrote is read from what is stored',
      async () => {
        const q = await started('Q3');
        const bystander = await w.add('purchase', { name: 'P-9' });
        const session = await w.admin.connect();
        try {
          await session.query('SET session_replication_role = replica');
          const { rowCount } = await session.query(
            `UPDATE platform.trust_business_change_documents SET writer_xid=$2::text::xid8 WHERE record_id=$1`,
            [bystander.recordId, await pressOf(q.north.recordId)],
          );
          assert.equal(rowCount, 1);
        } finally {
          await session.query('RESET session_replication_role');
          session.release();
        }
        assert.match(
          await w.undo('quote', q.recordId, UNDO.jobs),
          /this press did more than make records/u,
        );
      },
    );
    await t.test(
      'another company: neither its press nor what stands there',
      async () => {
        const q = await started('Q4');
        const ask = async (company: string) => {
          const session = await w.admin.connect();
          try {
            await session.query('BEGIN');
            await session.query(
              `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`,
              [w.time.tenant, w.time.environment],
            );
            return (
              await session.query<{ act: string }>(
                'SELECT act FROM platform.press_made($1,$2,$3,$4::uuid[])',
                [company, q.recordId, op('quote_job_generate'), q.phases],
              )
            ).rows.map(({ act }) => act);
          } finally {
            await session.query('ROLLBACK');
            session.release();
          }
        };
        const { rows } = await w.admin.query<{ company: string }>(
          `SELECT DISTINCT company_id::text AS company FROM platform.record_creation_occurrences WHERE record_id=$1`,
          [q.north.recordId],
        );
        assert.ok((await ask(rows[0]!.company)).includes('made'));
        assert.deepEqual(
          await ask(w.time.companyB),
          [],
          'another company was told of this press',
        );
      },
    );
    await t.test('the history of the quote says why', async () => {
      const q = await started('Q5');
      await w.undo('quote', q.recordId, UNDO.jobs, {
        reason: 'wrong customer',
      });
      const { rows } = await w.admin.query<{ kept: string }>(
        `SELECT c->'newState'->>'value' AS kept FROM platform.trust_business_change_documents d,
            jsonb_array_elements(d.changes) c
          WHERE d.record_id=$1 AND c->>'fieldId'='pressUndone'`,
        [q.recordId],
      );
      const kept = JSON.parse(rows[0]!.kept) as {
        reason: string;
        records: string[];
      };
      assert.equal(kept.reason, 'wrong customer');
      assert.deepEqual(
        kept.records.toSorted(),
        [q.north.recordId, q.south.recordId].sort(),
      );
    });
    await t.test(
      'a clock that starts while the yes waits is seen',
      async () => {
        const q = await started('Q11');
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        assert.ok(shown?.kind === 'preview');
        const gate = await w.admin.connect();
        const waiting = async (count: number) => {
          for (let tries = 0; tries < 200; tries++) {
            const { rows } = await w.admin.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM pg_stat_activity
              WHERE datname=current_database() AND wait_event_type='Lock'`,
            );
            if (rows[0]!.n >= count) return;
            await new Promise((next) => setTimeout(next, 50));
          }
          assert.fail(`${String(count)} requests do not wait`);
        };
        let clocked: Promise<unknown>;
        let undone: Promise<string>;
        try {
          // The clock holds the job and waits for the time of day.
          await gate.query('SELECT pg_advisory_lock(4242)');
          await w.admin.query('UPDATE public.time_test_clock SET gate=true');
          clocked = w.time.clockIn(w.time.ana, 'custom_job', q.north.recordId);
          await waiting(1);
          undone = w.confirm('quote', q.recordId, UNDO.jobs, {
            read: String(shown.carries?.read),
          });
          await waiting(2);
        } finally {
          await w.admin.query('UPDATE public.time_test_clock SET gate=false');
          await gate.query('SELECT pg_advisory_unlock(4242)');
          gate.release();
        }
        try {
          await clocked;
          assert.match(
            await undone,
            /Job “Q11 North” has 0\.00 h clocked\./u,
            'a job was called off under a clock that runs on it',
          );
          assert.deepEqual(await w.stages(q.phases), [
            'Q11 North new',
            'Q11 South new',
          ]);
        } finally {
          await w.time.settle();
        }
      },
    );
    await t.test(
      'the right is asked in the company of the record, before a word is said',
      async () => {
        const q = await started('Q12');
        const { revision } = await w.stored('quote', q.recordId);
        const shown = await w.as('manager', (view) =>
          w.app.runtime.operationGateway.previewTaskStep(view, UNDO.jobs, {
            recordId: q.recordId,
            expectedRevision: revision,
            company: w.time.companyB,
          }),
        );
        assert.equal(shown?.kind, 'refused');
        assert.doesNotMatch(
          JSON.stringify(shown),
          /Q12/u,
          'a press was told in a company it does not belong to',
        );
      },
    );
    // From here on the buyer loses one right after the other.
    await t.test(
      'without the right to see clocked time no figure is told',
      async () => {
        const q = await started('Q6');
        await w.clock(q.north.recordId, 1800);
        assert.equal(
          await w.undo('quote', q.recordId, UNDO.jobs),
          `${HELD} Job “Q6 North” has 0.50 h clocked.`,
        );
        await w.take('job_time_entries');
        assert.equal(
          await w.undo('quote', q.recordId, UNDO.jobs, { actor: 'buyer' }),
          `${HELD} ${UNSEEN}`,
          'clocked time was told to somebody who may not read it',
        );
      },
    );
    await t.test(
      'without the right to cancel a job nothing is undone',
      async () => {
        const q = await started('Q7');
        await w.take('job_action_cancel');
        const words = await w.undo('quote', q.recordId, UNDO.jobs, {
          actor: 'buyer',
        });
        assert.match(words, /You may not press “Cancel”/u);
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        assert.ok(shown?.kind === 'preview');
        const forced = await w.confirm('quote', q.recordId, UNDO.jobs, {
          actor: 'buyer',
          key: randomUUID(),
          read: String(shown.carries?.read),
        });
        assert.match(
          forced,
          /You may not press “Cancel”/u,
          'jobs were cancelled for somebody who may not cancel one',
        );
        assert.deepEqual(await w.stages(q.phases), [
          'Q7 North new',
          'Q7 South new',
        ]);
      },
    );
    await t.test(
      'jobs they may not see: one sentence, whatever stands there',
      async () => {
        const [a, b, c] = [
          await started('Q8'),
          await started('Q9'),
          await started('Q10'),
        ];
        await w.clock(b.north.recordId, 1800);
        await w.undo('quote', c.recordId, UNDO.jobs);
        await w.take('job_read');
        const said = [];
        for (const q of [a, b, c])
          said.push(
            await w.undo('quote', q.recordId, UNDO.jobs, { actor: 'buyer' }),
          );
        assert.deepEqual(
          [...new Set(said)],
          [
            'This press made something you may not see, so you cannot undo it. Nothing was undone. Ask somebody who may see all of it.',
          ],
          'what stands on hidden jobs could be told apart',
        );
      },
    );
    await t.test(
      'without the right to press it the undo says nothing at all',
      async () => {
        const q = await started('Q13');
        await w.take('quote_job_generate');
        const words = await w.confirm('quote', q.recordId, UNDO.jobs, {
          actor: 'buyer',
          read: 'x',
        });
        assert.doesNotMatch(words, /Undo this start|Q13|may not see/u, words);
        assert.deepEqual(await w.stages(q.phases), [
          'Q13 North new',
          'Q13 South new',
        ]);
      },
    );
  }, 'start-undo-people'));

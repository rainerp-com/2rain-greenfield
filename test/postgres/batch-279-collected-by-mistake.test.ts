// postgres-suite: postgres-743 (estimate 118 s)
/**
 * BATCH-279: RENT-STOPS-1 where it meets LOST-SAYS-1, and the two cures its
 * review left to the join. 30.00 a day; day n is n days after the hand-over on
 * 4 May 2026, 09:00.
 *
 * A driver's Start records the collection, by mistake on day 9; the thing is
 * home on day 14. The undo of Start never leaves that collection behind without
 * a word: 420.00 is owed, not 270.00. And however often a booking was put
 * right, one planned stop at most comes back, and none from before the thing
 * went out.
 *
 * Hires, machines and jobs are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import {
  controls,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';
import {
  act,
  date,
  id,
  life,
  link,
  type,
} from '../helpers/record-follows-fixture.js';
import { parsed } from '../helpers/stop-jobs.js';

const TYPE = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Pumps',
  schedule: 'days7',
  rule: 'Daily',
  units: ['day'],
  prices: ['30'],
  downTime: true,
  chargeStop: true,
  moments: true,
  corrections: true,
} as const satisfies HireRule;
const START = '2026-05-04T09:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * DAY).toISOString();
const STOP = 'operatorRequested';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** A driver's job, whose Start says that it was collected; “Not started” takes
 * that press back. */
const FETCH = parsed([
  type('Fetch', [date('Day')]),
  life(
    'fetch',
    [{ label: 'Planned' }, { label: 'Under way' }],
    [
      { label: 'Start', from: 'Planned', to: 'Under way' },
      { label: 'Not started', from: 'Under way', to: 'Planned' },
    ],
  ),
  link('fetch', 'Hire', 'hires'),
  {
    kind: 'addLinkedStep',
    entity: id('entity', 'fetch'),
    action: 'Start',
    link: id('relation', 'fetch_hire'),
    operation: id('operation', 'hires_pumps_collected'),
  },
  {
    kind: 'addLinkedStep',
    entity: id('entity', 'fetch'),
    action: 'Not started',
    operation: act('fetch', 'start'),
    undoes: id('transition', 'fetch_start'),
  },
  // BATCH-281, with STEP-REQUIRED-1: the same step over a link that must be
  // filled. The check before go-live answers it on a hire it made itself.
  {
    kind: 'changeSet',
    patches: [
      type('Haul', [date('Day')]),
      { ...link('haul', 'Hire', 'hires'), required: true },
    ],
  },
  life(
    'haul',
    [{ label: 'Planned' }, { label: 'Under way' }],
    [{ label: 'Start', from: 'Planned', to: 'Under way' }],
  ),
  {
    kind: 'addLinkedStep',
    entity: id('entity', 'haul'),
    action: 'Start',
    link: id('relation', 'haul_hire'),
    operation: id('operation', 'hires_pumps_collected'),
  },
]);

test(
  'BATCH-279: a collection recorded by mistake, and stops that came off',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'batch-279-collected',
      [TYPE],
      false,
      async ({ app, pool, world, hire, review }) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        const { step, stop, collect, correctMoment, moment, notBack } =
          pauseSteps({ pool, world }, TYPE);
        const priced = await hire(TYPE, START, 5);
        const done = await priced.post(
          controls(
            (await review(priced, TYPE.prices)).html,
            'confirmationGrant',
          ),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });
        const ready = readyPages({ app, pool }, TYPE.local);
        const out = async () => {
          const on = await hire(TYPE, START, 60);
          await on.out(null);
          return on;
        };
        const back = async (on: Hire, day: number) => {
          await on.elapsed(day * DAY);
          await step(on, 'return');
          await on.elapsed(day * DAY + HOUR);
        };
        const generated = async (on: Hire) => {
          for (let k = 0; k < 6; k++)
            if (/Nothing new to charge\./u.test(await on.generate())) break;
          return (
            (await ready.standing(on)).reduce((sum, l) => sum + +l.cents, 0) /
            100
          );
        };
        const job = async (on: Hire) => {
          const made = await world.invoke('custom_fetch_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: { [id('field', 'fetch_name')]: 'Fetch' },
            relations: { [id('relation', 'fetch_hire')]: on.recordId },
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return made.readBack!.recordId;
        };
        const reviewed = (action: string, recordId: string) =>
          app.runtime.entry.run(manager, (view) =>
            app.runtime.operationGateway.prepareMoveReview(
              view,
              app.runtime.operationMediation.issueInvocation(view, 'UI'),
              act('fetch', action),
              recordId,
              COMPANY,
            ),
          );
        const press = async (action: string, recordId: string) => {
          const read = await reviewed(action, recordId);
          assert.ok(read.grant, JSON.stringify(read));
          const result = await app.runtime.entry.run(manager, (view) =>
            app.runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: act('fetch', action),
                input: read.input ?? null,
                idempotencyKey: randomUUID(),
                confirmationGrant: read.grant ?? null,
              },
              app.runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        const stage = async (recordId: string) =>
          JSON.stringify((await world.read('custom_fetch', recordId)).values);
        const refused = async (recordId: string) => {
          const read = await reviewed('not_started', recordId);
          assert.equal(
            read.grant,
            undefined,
            'the undo leaves the collection behind',
          );
          const [line] = read.review.actionLines ?? [];
          assert.match(
            String((line?.refusal as Error | undefined)?.message),
            /no time is charged from then on\. That is not taken back with it, so nothing was undone\. If it was not collected, take that back on .{1,80} first \(“[^”]+”\), then press this again\./u,
          );
          assert.match(await stage(recordId), /under_way/u);
        };

        const useOf = async (on: Hire) => {
          const {
            rows: [use],
          } = await pool.query<{ id: string; revision: number }>(
            `SELECT u.evidence_id AS id, u.revision FROM platform.booking_use_revisions u
               JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
              WHERE o.record_id=$1 AND u.evidence_kind='use' ORDER BY u.recorded_at DESC, u.revision DESC LIMIT 1`,
            [on.recordId],
          );
          return { evidenceId: use!.id, evidenceRevision: use!.revision };
        };

        await t.test(
          'the undo of the driver’s press is refused in words while the collection stands: 420.00, not 270.00',
          async () => {
            const on = await out();
            const driver = await job(on);
            await on.elapsed(9 * DAY);
            await press('start', driver);
            assert.equal(
              (await moment(on, 'collected'))!.start.toISOString(),
              at(9),
            );
            await refused(driver);
            assert.ok(await moment(on, 'collected'), 'nothing was undone');
            // Home on day 14, and still nobody took it back.
            await back(on, 14);
            await refused(driver);
            await correctMoment(on, 'collected');
            await press('not_started', driver);
            assert.match(await stage(driver), /planned/u);
            assert.equal(await generated(on), 420);
          },
        );
        await t.test(
          'where the office had recorded it, the driver’s press left nothing: its undo goes through, the collection stays',
          async () => {
            const on = await out();
            const driver = await job(on);
            await on.elapsed(9 * DAY);
            await collect(on);
            await on.elapsed(10 * DAY);
            await press('start', driver);
            await press('not_started', driver);
            assert.equal(
              (await moment(on, 'collected'))!.start.toISOString(),
              at(9),
            );
            await back(on, 14);
            assert.equal(await generated(on), 270);
          },
        );
        await t.test(
          'after the hand-over itself was taken back, no stop of the first time comes back',
          async () => {
            // Out on day 0, a stop planned for day 11, collected on day 8: all
            // of it by mistake.
            const on = await out();
            await on.elapsed(7 * DAY);
            await stop(on, at(11));
            await on.elapsed(8 * DAY);
            await collect(on);
            await on.elapsed(12 * DAY);
            await step(on, 'correct', {
              ...(await useOf(on)),
              takeBack: true,
            });
            // Really out on day 12, planned to stop on day 20, collected on
            // day 15 by mistake, home on day 22.
            await on.move('start');
            await on.elapsed(13 * DAY);
            await stop(on, at(20));
            await on.elapsed(15 * DAY);
            await collect(on);
            await on.elapsed(16 * DAY);
            await correctMoment(on, 'collected');
            assert.equal((await moment(on, STOP))!.start.toISOString(), at(20));
            await back(on, 22);
            // Taken back, it is out again, and the same stop counts.
            await notBack(on);
            await back(on, 22);
            assert.equal(await generated(on), 240, '8 days of 30.00');
          },
        );
      },
      { onTestClock: true, more: FETCH },
    );
  },
);

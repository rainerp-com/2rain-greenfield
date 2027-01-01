// postgres-suite: postgres-281 (estimate 172 s)
/**
 * STANDING-YES-1A on PostgreSQL. A workflow prepares an act that asks whoever
 * does it for a reason, a day, a cause, a yes or no and a number. Whoever says
 * yes is asked for them on the act's own review, through the button any company
 * places; what they fill in is what is stored, and no code fills it in for them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { StepAnswer } from '../../packages/postgres-provider/src/step-engines.js';
import { COMPANY } from '../agent/agent-world.js';
import { engineGateway } from '../helpers/engine-press.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  FLORBLES,
  STOP,
  stopFlorbles,
  STOPPED,
} from '../helpers/workflow-asked-world.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { flowPage, pageOf } from '../helpers/workflow-flow-pages.js';
import { field } from '../helpers/workflow-flow-world.js';

const J = JSON.stringify;

test(
  'whoever says yes fills in what the act asks, on its own review, and exactly that is stored',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-asked-values',
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          connection,
          pool,
          'asked',
          ['florble'],
          FLORBLES,
        );
        try {
          await desk.automate(stopFlorbles);
          const changes = flowPage(
            {
              kind: 'saveWorkflow',
              workflow: {
                schemaVersion: 'v6',
                workflowId: stopFlorbles.workflowId,
                trigger: stopFlorbles.trigger,
                bodyDigest: 'a'.repeat(64),
                grants: stopFlorbles.grants,
              },
            },
            'florble',
            ['open'],
            { sayYes: 'Do it' },
            FLORBLES,
          );
          for (const change of changes) await desk.publish(change);
          const { actionId } = changes.at(-1) as { actionId: string };
          const buttons = engineGateway(desk.runtime);
          const as = <T>(
            act: (view: Parameters<typeof buttons.read>[0]) => Promise<T>,
          ) => desk.as('manager', (_, view) => act(view));
          const florble = async (name: string) => {
            const { recordId } = await desk.world.create('custom_florble', {
              name,
              reason: 'New',
            });
            await desk.work();
            const [open] = (
              await desk.as('manager', (answers, view) =>
                answers.open(view, { record: recordId }),
              )
            ).rows;
            assert.equal(open?.act, STOP);
            return {
              recordId,
              press: {
                surfaceId: pageOf('florble'),
                actionId,
                company: COMPANY,
                recordId,
                rowId: open.proposalId,
              },
              now: async () =>
                (await desk.world.read('custom_florble', recordId)).values,
            };
          };
          const asked = (answer: StepAnswer | null) => {
            assert.equal(answer?.kind, 'ask', J(answer));
            return answer as Extract<StepAnswer, { kind: 'ask' }>;
          };
          const idOf = (
            form: Extract<StepAnswer, { kind: 'ask' }>,
            label: string,
          ) => {
            const one = form.asks.find((ask) => ask.label === label);
            assert.ok(one, `${label} is asked: ${J(form.asks)}`);
            return one.id;
          };

          await t.test('it asks, and does what was filled in', async () => {
            const { press, now } = await florble('First');
            const form = asked(
              await as((view) => buttons.read(view, press, null)),
            );
            assert.deepEqual(
              form.asks.map((ask) => [
                ask.label,
                ask.type,
                ask.type !== 'lines' && ask.required,
              ]),
              [
                // As the company put them on the move.
                ['Reason', 'text', true],
                ['Stopped on', 'day', false],
                ['Cause', 'choice', false],
                ['Safe', 'yesNo', false],
                ['Loss', 'text', false],
              ],
            );
            const cause = form.asks.find(({ label }) => label === 'Cause');
            assert.ok(cause?.type === 'choice');
            assert.deepEqual(
              cause.choices?.map(({ label }) => label),
              ['Worn', 'Dropped'],
            );
            const values = {
              [idOf(form, 'Reason')]: 'It rattled badly.',
              [idOf(form, 'Stopped on')]: '2026-12-30',
              [idOf(form, 'Cause')]: cause.choices![1]!.id,
              [idOf(form, 'Safe')]: 'no',
              [idOf(form, 'Loss')]: '12.5',
            };
            // Nothing is filled in by anybody but the person.
            const empty = asked(
              await as((view) => buttons.read(view, press, {})),
            );
            assert.match(String(empty.problem), /Fill in “Reason”/u);
            const review = await as((view) =>
              buttons.read(view, press, values),
            );
            assert.equal(review?.kind, 'review', J(review));
            assert.ok(review?.kind === 'review');
            assert.match(J(review.parts), /It rattled badly\./u);
            // Other values than those that were read are another yes.
            const other = await as((view) =>
              buttons.agree(
                view,
                press,
                { ...values, [idOf(form, 'Reason')]: 'Another reason.' },
                review,
              ),
            );
            assert.equal(other?.kind, 'refused', J(other));
            assert.equal((await now())[field('florble_reason')], 'New');
            const done = await as((view) =>
              buttons.agree(view, press, values, review),
            );
            assert.equal(done?.kind, 'done', J(done));
            const stored = await now();
            assert.equal(stored[field('florble_reason')], 'It rattled badly.');
            assert.equal(stored[field('florble_stopped_on')], '2026-12-30');
            assert.equal(stored[field('florble_cause')], cause.choices![1]!.id);
            assert.equal(stored[field('florble_safe')], false);
            assert.equal(stored[field('florble_loss')], '12.50');
            assert.ok(J(stored).includes(STOPPED), J(stored));
          });

          await t.test(
            'what the code wrote for them is nobody’s answer',
            async () => {
              const { press } = await florble('Second');
              // As a worker that was taken over would write it.
              await pool.query(
                'ALTER TABLE platform.workflow_proposals DISABLE TRIGGER USER',
              );
              await pool.query(
                `UPDATE platform.workflow_proposals p SET plan=x.body, plan_digest=encode(sha256(x.body),'hex')
                 FROM (SELECT proposal_id, convert_to(jsonb_set(convert_from(plan,'UTF8')::jsonb,'{input,arguments}',$2::jsonb)::text,'UTF8') AS body
                         FROM platform.workflow_proposals WHERE proposal_id=$1) x
                WHERE p.proposal_id=x.proposal_id`,
                [
                  press.rowId,
                  J({ [field('florble_reason')]: 'The code says so.' }),
                ],
              );
              await pool.query(
                'ALTER TABLE platform.workflow_proposals ENABLE TRIGGER USER',
              );
              const form = asked(
                await as((view) => buttons.read(view, press, null)),
              );
              assert.doesNotMatch(J(form), /The code says so/u);
              // Without the person there is no reason, whatever the code wrote.
              const alone = await desk.as('manager', (answers, view) =>
                answers.read(view, press.rowId),
              );
              assert.equal(alone?.status, 'refused', J(alone));
              const values = { [idOf(form, 'Reason')]: 'Mine.' };
              const review = await as((view) =>
                buttons.read(view, press, values),
              );
              assert.ok(review?.kind === 'review', J(review));
              assert.doesNotMatch(J(review), /The code says so/u);
            },
          );
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

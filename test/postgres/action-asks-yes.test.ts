// postgres-suite: postgres-104 (estimate 220 s)
/**
 * CHANGE-ACT: a workflow of the company, which is its own code, prepares an
 * action; a go-live makes that action ask for one more thing. Whoever says yes is
 * asked for it on the review, also to what was prepared before, which stands until
 * the worker's next round; nothing is done without it, and the code never fills it in. An app that asks a person goes the
 * same way (`act-asks.ts`). On a record type that no code names.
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
} from '../helpers/workflow-asked-world.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { flowPage, pageOf } from '../helpers/workflow-flow-pages.js';
import { entity, field } from '../helpers/workflow-flow-world.js';

const J = JSON.stringify;
const ASKED = ['reason', 'stopped_on', 'cause', 'safe', 'loss'].map((one) =>
  field(`florble_${one}`),
);
const SEEN = field('florble_seen_by');

test(
  'whoever says yes to a prepared action is asked for what it asks for since',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'action-asks-yes',
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          connection,
          pool,
          'asks-yes',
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
            return recordId;
          };
          const pressOf = async (recordId: string) => {
            const [open] = (
              await desk.as('manager', (answers, view) =>
                answers.open(view, { record: recordId }),
              )
            ).rows;
            return open
              ? {
                  surfaceId: pageOf('florble'),
                  actionId,
                  company: COMPANY,
                  recordId,
                  rowId: open.proposalId,
                }
              : null;
          };
          const before = await florble('Before');
          assert.ok(await pressOf(before));
          await desk.publish({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addField',
                entity: entity('florble'),
                field: { label: 'Seen by', type: 'text' },
              },
              {
                kind: 'extendLifecycle',
                entity: entity('florble'),
                states: [],
                transitions: [],
                asking: [
                  { action: 'Stop', asks: [...ASKED, SEEN], mustFill: [SEEN] },
                ],
              },
            ],
          });
          const valuesOf = async (recordId: string) =>
            (await desk.world.read('custom_florble', recordId)).values;
          const asked = (answer: StepAnswer | null) => {
            assert.equal(answer?.kind, 'ask', J(answer));
            return answer as Extract<StepAnswer, { kind: 'ask' }>;
          };
          // What was prepared of the action as it was stands until the worker comes
          // by, and saying yes to it does nothing without what is asked for now.
          const older = await pressOf(before);
          assert.ok(older);
          const olderForm = asked(
            await as((view) => buttons.read(view, older, null)),
          );
          const without = asked(
            await as((view) =>
              buttons.read(view, older, {
                [olderForm.asks.find((ask) => ask.label === 'Reason')!.id]:
                  'It rattled.',
              }),
            ),
          );
          assert.match(String(without.problem), /Fill in “Seen by”/u);
          assert.ok(!J(await valuesOf(before)).includes('_stopped"'));
          await desk.work();
          assert.ok(!(await pressOf(before)), 'the older one still waits');
          assert.ok(!J(await valuesOf(before)).includes('_stopped"'));
          {
            const recordId = await florble('After');
            const press = await pressOf(recordId);
            assert.ok(press);
            const first = await as((view) => buttons.read(view, press, null));
            const form = asked(first);
            const idOf = (label: string) =>
              form.asks.find((ask) => ask.label === label)!.id;
            const seen = form.asks.find((ask) => ask.label === 'Seen by');
            assert.ok(seen?.type === 'text' && seen.required, J(form.asks));
            const empty = asked(
              await as((view) =>
                buttons.read(view, press, { [idOf('Reason')]: 'It rattled.' }),
              ),
            );
            assert.match(String(empty.problem), /Fill in “Seen by”/u);
            const values = {
              [idOf('Reason')]: 'It rattled.',
              [idOf('Seen by')]: 'Ines',
            };
            const review = await as((view) =>
              buttons.read(view, press, values),
            );
            assert.ok(review?.kind === 'review', J(review));
            const done = await as((view) =>
              buttons.agree(view, press, values, review),
            );
            assert.equal(done?.kind, 'done', J(done));
            assert.equal((await valuesOf(recordId))[SEEN], 'Ines');
          }
          assert.ok(STOP);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

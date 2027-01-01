// postgres-suite: postgres-862 (estimate 420 s)
/**
 * START-1 on PostgreSQL: a clock of the company starts its own workflow, once,
 * whoever looks, whatever stops and however late; with the rights of whose clock
 * it is; and a run that is killed or fails does nothing twice. On a made-up type.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { writePicture } from '../../packages/canonical-model/src/picture.js';

import { inSignedStore, openPrograms } from '../helpers/programs-word.js';
import { clockAskScenarios } from '../helpers/workflow-clock-asks.js';
import { clockDesk, threeTallies } from '../helpers/workflow-clock-desk.js';
import { clockFailScenarios } from '../helpers/workflow-clock-fails.js';
import { clockPeopleScenarios } from '../helpers/workflow-clock-people.js';
import {
  clockReadScenarios,
  clockRightScenarios,
} from '../helpers/workflow-clock-rights.js';
import {
  clockMoveScenarios,
  clockScenarios,
} from '../helpers/workflow-clock-scenarios.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'a clock starts a workflow of the company once, and says what became of each time',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-clock',
      async ({ connection, pool }) => {
        const desk = await clockDesk(connection, pool, 'clocks');
        try {
          const draft = await desk.automate(threeTallies());
          await t.test('whoever approves it reads it as a picture', () => {
            assert.ok(draft.workflowPicture);
            const { texts } = writePicture(
              draft.workflowPicture,
              new Map(),
              () => '#',
            );
            assert.ok(
              texts.includes('A clock starts it. Then 1.'),
              texts.join(' | '),
            );
          });
          await clockPeopleScenarios(t, desk);
          await clockScenarios(t, desk);
          await clockReadScenarios(t, desk);
          await clockFailScenarios(t, desk);
          await clockRightScenarios(t, desk);
          await clockMoveScenarios(t, desk);
          await clockAskScenarios(t, desk);
          await t.test(
            'PROGRAMS-SIGNED-1: with the real sign-in no clock is set and none starts anything; with the word on it does',
            async () => {
              const ada = await desk.approver();
              const clock = await desk.set(ada, 'three-tallies');
              await inSignedStore(pool, async () => {
                await assert.rejects(
                  desk.set(ada, 'three-tallies', { instead: clock }),
                  /notAllowed/u,
                );
                await desk.due(clock, '2026-10-01');
                await desk.look().catch(() => undefined);
                await desk.work();
                assert.deepEqual(await desk.clockRuns(clock), []);
                await openPrograms(pool);
                const open = await desk.set(ada, 'three-tallies');
                await desk.due(open, '2026-10-02');
                await desk.look();
                await desk.work();
                assert.deepEqual(
                  (await desk.clockRuns(open)).map(({ status }) => status),
                  ['COMPLETED'],
                );
              });
            },
          );
          await t.test(
            'PROGRAMS-SIGNED-1: words of ours that changed since stop no program that is live; without the words it was made with it stands still',
            async () => {
              const ada = await desk.approver();
              /** As if this release had been made with these words. */
              const madeWith = async (kept: boolean) =>
                pool.query(
                  `DO $$ DECLARE was text; BEGIN SET LOCAL session_replication_role='replica';
                     UPDATE platform.workflow_definitions SET sdk_words=NULL, sdk_digest=encode(sha256('/* an older line */'),'hex') WHERE workflow_id='three-tallies';
                     ${kept ? "UPDATE platform.workflow_definitions SET sdk_words='/* an older line */' WHERE workflow_id='three-tallies';" : ''}
                     UPDATE platform.workflow_activation_watermarks w SET definition_bindings=jsonb_set(w.definition_bindings,'{three-tallies,digest}',to_jsonb(platform.workflow_definition_digest(d)))
                       FROM platform.workflow_definitions d WHERE (d.release_id,d.workflow_id)=(w.release_id,'three-tallies'); END $$`,
                );
              const ends = async (day: string) => {
                const clock = await desk.set(ada, 'three-tallies');
                await desk.due(clock, day);
                await desk.look();
                await desk.work();
                return (await desk.clockRuns(clock)).map(
                  ({ status, reason }) => [status, reason],
                );
              };
              await madeWith(true);
              assert.deepEqual(await ends('2026-11-01'), [['COMPLETED', null]]);
              await madeWith(false);
              assert.deepEqual(await ends('2026-11-02'), [
                ['SUSPENDED', 'unavailable-sdk-artifact'],
              ]);
              await assert.rejects(
                pool.query(
                  "UPDATE platform.workflow_definitions SET sdk_words='other words' WHERE workflow_id='three-tallies'",
                ),
                /sdk_words|immutable|never/iu,
              );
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

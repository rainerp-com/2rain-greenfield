// postgres-suite: postgres-875 (estimate 420 s)
/**
 * START-1 on PostgreSQL: a clock of the company starts its own workflow, once,
 * whoever looks, whatever stops and however late; with the rights of whose clock
 * it is; and a run that is killed or fails does nothing twice. On a made-up type.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { writePicture } from '../../packages/canonical-model/src/picture.js';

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
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

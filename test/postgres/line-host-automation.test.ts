// postgres-suite: postgres-242 (estimate 200 s)
/**
 * LINE-HOST-1, review round 1: what the owner and the approver read about
 * automations is what happens. One on the lines' own type starts when somebody
 * clocks out on a line; one on their record does not hear it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  TIME_CLOCK_STATE_FACT,
  TIME_CLOCK_VALUES,
} from '../../packages/canonical-model/src/time-clock.js';
import {
  customPermissionBindings,
  LINE_HOURS_SENTENCES,
} from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { automationDesk } from '../helpers/happened-world.js';
import {
  applied,
  JOB,
  JOB_ID,
  lineTypes,
  patch,
  TASK,
  TASK_ID,
  TASK_PARENT,
  withClocks,
} from '../helpers/line-host-fixture.js';
import { timeWorld } from '../helpers/time-clock-world.js';
import { readApp } from '../helpers/time-totals-fixture.js';

const { clockedIn, clockedOut } = TIME_CLOCK_VALUES;
const FOLLOW_UP = `${NS}:entity.custom_follow_up`;

function release() {
  const base = readApp();
  const chain = [
    ...withClocks(base, lineTypes, [TASK_ID, JOB_ID]),
    patch({
      kind: 'addRecordType',
      label: 'Follow up',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    }),
  ];
  const authored = applied(base, chain);
  authored.package = base.package;
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

test('an automation on the lines starts when somebody clocks out on a line, and their record is told of no such clock', async () => {
  // The sentence this file holds to be true.
  assert.equal(
    LINE_HOURS_SENTENCES.heard('Tasks', 'Job'),
    'An automation on Job does not hear these clocks. One on Tasks does.',
  );
  const compiledApplication = release();
  const w = await timeWorld('line-host-automation', compiledApplication);
  try {
    await w.link(w.ana);
    const customize = await openCustomizeService({
      databaseUrl: w.world.databaseUrl,
      tenantSlug: w.world.tenantSlug,
      compiledApplication,
    });
    // One go-live here: each takes a minute and a half.
    const desk = await automationDesk(
      w.admin,
      w.world.databaseUrl,
      w.world.runtime.identity,
      customize.service,
      [COMPANY],
      {
        entity: FOLLOW_UP,
        name: `${NS}:field.custom_follow_up_name`,
        link: '',
        source: TASK_ID,
      },
    );
    try {
      await desk.automate({
        workflowId: 'clocked-on-a-task',
        trigger: {
          kind: 'engineFactChanged',
          triggerVersion: 'v1',
          factId: TIME_CLOCK_STATE_FACT,
          recordTypeId: TASK_ID,
          fromValueId: clockedIn,
          toValueId: clockedOut,
        },
        name: 'Check the hours',
        key: 'subjectId',
      });
      const job = await w.record(JOB, 'Repair the gate');
      const line = randomUUID();
      const made = await w.world.invoke(`${TASK}_create`, {
        recordId: line,
        legalEntityId: COMPANY,
        values: {
          [`${NS}:field.${TASK}_line_number`]: '1',
          [`${NS}:field.${TASK}_description`]: 'Paint the frame',
        },
        relations: { [TASK_PARENT]: job },
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      const clock = async (local: string, record: string) => {
        const { entryId } = await w.clockIn(w.ana, local, record);
        await w.clockOut(w.ana, local, record, String(entryId), 1);
        await desk.work();
        await desk.work();
        return String(entryId);
      };
      const onLine = await clock(TASK, line);
      const ran = [['clocked-on-a-task', 'COMPLETED', COMPANY]];
      assert.deepEqual(
        await desk.runs(line),
        ran,
        'the automation on the lines did not hear a clock on a line',
      );
      assert.deepEqual(await desk.followUps(), [[onLine, COMPANY]]);
      // Nothing is said about the record, so nothing on it can start; its own
      // clock is said, and is none of the lines' automation.
      assert.deepEqual(await desk.facts(job), []);
      await clock(JOB, job);
      assert.equal((await desk.facts(job)).length, 2);
      assert.deepEqual(await desk.runs(job), []);
      assert.deepEqual(await desk.runs(line), ran);
    } finally {
      await desk.close();
      await customize.close();
    }
  } finally {
    await w.close();
  }
});

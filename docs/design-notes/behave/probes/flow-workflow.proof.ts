/**
 * LIST-FLOW-1: two faults of today in the workflow engine, on PostgreSQL.
 *   ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH \
 *     node --import tsx --test docs/design-notes/behave/probes/flow-workflow.proof.ts
 * It asserts what the code DOES, not what it should do. Made-up type: a kettle.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { STEP_CATALOG } from '../../../../packages/canonical-model/src/step-catalog.js';
import { COMPANY } from '../../../../test/agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../../../../test/helpers/postgres.js';
import { flowDesk } from '../../../../test/helpers/workflow-flow-desk.js';
import { DAY, J } from '../../../../test/helpers/workflow-flow-text.js';
import {
  entity,
  field,
  operation,
} from '../../../../test/helpers/workflow-flow-world.js';

const COOL = operation('kettle_action_cool');
const design = [
  {
    kind: 'addRecordType',
    label: 'Kettle',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Why', type: 'text', required: true },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: entity('kettle'),
    initial: 'Hot',
    states: [{ label: 'Hot' }, { label: 'Cold' }],
    transitions: [{ from: 'Hot', to: 'Cold', label: 'Heat off' }],
  },
  {
    // The move asks for a value: today a person gets a box for it on the record.
    kind: 'extendLifecycle',
    entity: entity('kettle'),
    states: [],
    transitions: [
      { from: 'Hot', to: 'Cold', label: 'Cool', asks: [field('kettle_why')] },
    ],
  },
];
const begun = (recordId: string) => ({
  type: 'recordCreated',
  eventId: randomUUID(),
  recordTypeId: entity('kettle'),
  recordId,
  legalEntityId: COMPANY,
});
const trigger = {
  kind: 'recordCreated',
  triggerVersion: 'v1',
  recordTypeId: entity('kettle'),
};
const SAYS = 'It is too hot.';
const cools = () => {
  const recordId = randomUUID();
  return {
    workflowId: 'cool-it',
    trigger,
    grants: { operations: [], queries: [], proposes: [COOL] },
    body: `const t = sdk.propose(${J(COOL)}, { recordId: event.recordId }, ${J(SAYS)}); sdk.waitFor([{ ticket: t }]);`,
    fixtures: [
      {
        event: begun(recordId),
        effects: [
          {
            call: { kind: 'propose', act: COOL, input: { recordId }, says: SAYS },
            result: 0,
          },
          {
            call: { kind: 'waitFor', branches: [{ ticket: 0 }] },
            result: {
              branch: 0,
              tickets: [{ ticket: 0, answer: 'done', recordId }],
            },
          },
        ],
      },
    ],
  };
};
const PASSED = '2026-01-02';
const waits = () => ({
  workflowId: 'wait-for-a-day',
  trigger,
  grants: { operations: [], queries: [], proposes: [COOL] },
  body: `sdk.waitFor([{ day: ${J(PASSED)} }]);`,
  fixtures: [
    {
      event: begun(randomUUID()),
      effects: [
        {
          call: { kind: 'waitFor', branches: [{ day: PASSED }] },
          result: { branch: 0, tickets: [] },
        },
      ],
    },
  ],
});

test('two faults of the workflow engine', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'flow-workflow-proof',
    async ({ connection, pool }) => {
      const desk = await flowDesk(
        connection,
        pool,
        'kettles',
        ['kettle'],
        design,
      );
      try {
        await t.test(
          '1. a proposed move that asks for a value: the yes is refused for good, and no box gives it',
          async () => {
            await desk.automate(cools());
            const { recordId } = await desk.world.create('custom_kettle', {
              name: 'First',
              why: 'New',
            });
            await desk.work();
            const [one] = (
              await desk.as('manager', (a, view) =>
                a.open(view, { record: recordId }),
              )
            ).rows;
            assert.ok(one, 'the proposal is there');
            const seen = await desk.as('manager', (a, view) =>
              a.read(view, one.proposalId),
            );
            t.diagnostic(
              `read: ${String(seen?.status)} ${seen?.status === 'refused' ? `${(seen.error as Error).name}: ${(seen.error as Error).message} ${String((seen.error as { code?: string }).code)}` : ''}`,
            );
            assert.equal(seen?.status, 'refused');
            const pressed = await desk.as('manager', (a, view) =>
              a.yes(view, one.proposalId, 'a'.repeat(64)),
            );
            assert.equal(pressed?.status, 'refused');
            // What "Say yes" asks of the person: nothing at all.
            assert.deepEqual(STEP_CATALOG.sayYes.button?.asks, []);
            // The run waits, and goes on waiting.
            desk.later(400 * DAY);
            await desk.work();
            const [run] = await desk.runs(recordId, 'cool-it');
            assert.deepEqual([run?.status, run?.reason], ['WAITING', null]);
            // With the value given the same act goes through on the record.
            const by = await desk.world.invoke('custom_kettle_action_cool', {
              recordId,
              expectedRevision: 1,
              arguments: { [field('kettle_why')]: 'By hand' },
            });
            t.diagnostic(`by hand: ${J(by).slice(0, 200)}`);
          },
        );
        await t.test(
          '2. waiting for a day in a company without a calendar: it waits for ever',
          async () => {
            await desk.automate(waits());
            const first = await desk.world.create('custom_kettle', {
              name: 'With a calendar',
              why: 'New',
            });
            await desk.work();
            const [a] = await desk.runs(first.recordId, 'wait-for-a-day');
            t.diagnostic(`with a calendar: ${String(a?.status)}`);
            assert.equal(a?.status, 'COMPLETED');
            const client = await pool.connect();
            try {
              // A company that never declared one (as a second company may be).
              await client.query('BEGIN');
              await client.query(
                "SET LOCAL session_replication_role = 'replica'",
              );
              await client.query('DELETE FROM platform.business_calendar_versions');
              await client.query('DELETE FROM platform.business_calendars');
              await client.query('COMMIT');
            } finally {
              client.release();
            }
            const second = await desk.world.create('custom_kettle', {
              name: 'Without one',
              why: 'New',
            });
            await desk.work();
            for (let year = 0; year < 3; year += 1) {
              desk.later(365 * DAY);
              await desk.work();
            }
            const [b] = await desk.runs(second.recordId, 'wait-for-a-day');
            t.diagnostic(`without: ${String(b?.status)} ${String(b?.reason)}`);
            assert.deepEqual([b?.status, b?.reason], ['WAITING', null]);
            // And nobody is told: it is in no list of what failed.
            const failed = await desk.approver((answers, view) =>
              answers.runs(view, { failed: true }),
            );
            assert.equal(failed.runs.length, 0);
          },
        );
      } finally {
        await desk.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});

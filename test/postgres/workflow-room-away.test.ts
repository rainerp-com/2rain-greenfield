// postgres-suite: postgres-797 (estimate 300 s)
/**
 * CODE-ROOM-1: the room where a company's programs run goes away while a change
 * is made live and while a workflow has work to do, and comes back. The company
 * loses nothing by it: its workflow is not left out of the release, its run is
 * not put aside, and what the run does happens once.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { companyCodeRunsIn } from '../../packages/postgres-provider/src/company-code-place.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { roomThatComesAndGoes } from '../helpers/room-that-comes-and-goes.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import {
  entity,
  field,
  operation,
  relation,
} from '../helpers/workflow-flow-world.js';

const PROBE = operation('probe_create');
/** Every new quillon is probed at once, by one act and nothing else. */
function probeAtOnce() {
  const recordId = randomUUID();
  const inputOf = (quillon: string) => ({
    recordId: quillon,
    legalEntityId: COMPANY,
    values: {
      [field('probe_name')]: 'First probe',
      [field('probe_reading')]: '7.5',
    },
    relations: { [relation('probe_quillon')]: quillon },
  });
  const code = JSON.stringify(inputOf('@')).replaceAll('"@"', 'event.recordId');
  return {
    workflowId: 'probe-at-once',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity('quillon'),
    },
    grants: { operations: [PROBE], queries: [] },
    body: `sdk.operation(${JSON.stringify(PROBE)}, ${code});`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('quillon'),
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: { kind: 'operation', id: PROBE, input: inputOf(recordId) },
            result: {
              outcome: 'succeeded',
              readBack: { recordId, revision: 1, values: {} },
            },
          },
        ],
      },
    ],
  };
}

test(
  'a room that is away costs a company neither its workflow nor its run, and the run acts once',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-room-away',
      async ({ connection, pool }) => {
        const desk = await flowDesk(connection, pool, 'glade', [
          'quillon',
          'probe',
        ]);
        const { room, state } = roomThatComesAndGoes();
        // From here on as on a signed-in server: a room, or nobody.
        companyCodeRunsIn(room);
        const live = async () =>
          (
            await pool.query<{ release_id: string }>(
              'SELECT release_id FROM platform.active_release_pointers WHERE tenant_id=$1',
              [desk.tenantId],
            )
          ).rows[0]!.release_id;
        const rests = async () =>
          (await desk.service.workflows()).flatMap((one) =>
            one.workflowId === 'probe-at-once'
              ? ['rests' in one ? one.rests : null]
              : [],
          );
        const probes = async () =>
          Number(
            (
              await pool.query<{ count: string }>(
                `SELECT count(*) FROM platform.record_creation_occurrences
                  WHERE tenant_id=$1 AND record_type=$2`,
                [desk.tenantId, entity('probe')],
              )
            ).rows[0]!.count,
          );

        await t.test(
          'a workflow is checked and made live through rooms',
          async () => {
            await desk.automate(probeAtOnce());
            assert.deepEqual(await rests(), [null]);
            assert.ok(state.asked > 0, 'no room was asked');
          },
        );

        await t.test(
          'another change made live while the room is away does not leave the workflow out; with the room back it goes live',
          async () => {
            const change = {
              kind: 'declareNumbering',
              entity: entity('zibbet'),
              numberField: field('zibbet_name'),
              prefix: 'Z',
              start: '0001',
            };
            const before = await live();
            state.away = true;
            await assert.rejects(
              desk.publish(change),
              /Programs of a company cannot run right now/u,
            );
            assert.equal(await live(), before, 'it went live without a room');
            state.away = false;
            await desk.publish(change);
            assert.notEqual(await live(), before);
            assert.deepEqual(
              await rests(),
              [null],
              'the workflow rests because the room was away',
            );
          },
        );

        await t.test(
          'a run that finds no room waits as it was, and then acts once',
          async () => {
            const before = await probes();
            const { recordId } = await desk.world.create('custom_quillon', {
              name: 'Heavy',
              weight: '12.5',
            });
            state.away = true;
            await assert.rejects(desk.work());
            await assert.rejects(desk.work());
            const [waiting] = await desk.runs(recordId, 'probe-at-once');
            assert.deepEqual(
              [waiting?.status, waiting?.reason, waiting?.journal],
              ['RUNNABLE', null, []],
              'an outage was told as the fault of the workflow',
            );
            assert.equal(await probes(), before);
            state.away = false;
            await desk.work();
            const [done] = await desk.runs(recordId, 'probe-at-once');
            assert.equal(done?.status, 'COMPLETED', JSON.stringify(done));
            await desk.work();
            assert.equal(await probes(), before + 1);
          },
        );
        await desk.close();
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

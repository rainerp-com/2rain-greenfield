// postgres-suite: postgres-473 (estimate 200 s)
/**
 * NUMBER-OWN-1 on PostgreSQL, the other half: a number people typed until now
 * goes on by itself, a first number that is taken is refused in words, a type
 * every company shares has one series, somebody typing at the moment of the
 * switch cannot take a number twice, and a rollback takes nothing from anybody.
 *
 * Agreements and zones are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import {
  AGREEMENTS,
  NUMBERED,
  NUMBER_SETUP,
  ZONES,
} from '../helpers/own-numbering-fixture.js';
import { field, N } from '../helpers/proof-names.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NUMBER = field(`${AGREEMENTS}_agreement_number`);

test('a typed number goes on by itself', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'own-numbering-typed',
    async ({ connection: c, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'own-numbering-typed',
        compiledApplication: installableRelease(
          composeSteps(NUMBER_SETUP).changes.map(({ patch }) => patch),
        ),
      };
      const app = await startComposedApplication({ ...options, port: 0 });
      const { service, close } = await openCustomizeService(options);
      try {
        const world = worldOver(app.runtime, String(c.database));
        const press = async (operation: string, input: unknown) => {
          const done = await world.invoke(operation, input as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const create = async (type: string, values: Record<string, string>) =>
          (await world.create(type, values)).recordId;
        const agreement = (number: string) =>
          create(AGREEMENTS, { agreement_number: number });
        const read = async (id: string) =>
          (await world.read(AGREEMENTS, id)).values[NUMBER];
        const draft = (member: Record<string, unknown>) =>
          service.draft(
            member as unknown as CustomizationPatch,
            'visualBuilder',
          );
        const zone = async (name: string) => {
          const recordId = randomUUID();
          await press(`${ZONES}_create`, {
            recordId,
            values: { [field(`${ZONES}_name`)]: name },
            relations: {},
          });
          return recordId;
        };
        const old = [
          await agreement('A-0149'),
          await agreement('Smith 7'),
          await agreement('Smith 7'),
          await agreement('a-0150'),
        ];
        const cancelled = await agreement('B-20260001');
        await press(`${AGREEMENTS}_archive`, {
          recordId: cancelled,
          expectedRevision: (await world.read(AGREEMENTS, cancelled)).revision,
        });

        await t.test(
          'a first number that is taken already is refused, and the refusal says which to take',
          async () => {
            const low = await draft({
              ...NUMBERED.agreements.draft(),
              start: '0101',
            });
            assert.equal(low.status, 'refused');
            assert.match(
              (low as { message: string }).message,
              /A-0150 is already in “Agreement number” \(archived records count too\), so the numbers cannot start at A-0101\. Start at 0151 or higher, choose other letters, or correct that number first if it is a mistake\./u,
            );
            // Far off, on an archived record.
            const far = await draft({
              ...NUMBERED.agreements.draft(),
              prefix: 'B',
              start: '0001',
            });
            assert.match(
              (far as { message: string }).message,
              /B-20260001 is already in “Agreement number”.*Start at 20260002 or higher/u,
            );
          },
        );

        await t.test(
          'who types at the moment of the switch cannot take a number the series then gives',
          async () => {
            const change = await draft(NUMBERED.agreements.draft());
            assert.ok(change.status === 'drafted', JSON.stringify(change));
            await service.approve(change.patchId);
            const typed = {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: { [NUMBER]: 'A-0151' },
              relations: {},
            };
            const { rows } = await pool.query<{ name: string }>(
              `SELECT DISTINCT table_name AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`,
            );
            let companies = '';
            for (const { name } of rows)
              if (
                (
                  await pool.query(
                    `SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`,
                    [COMPANY],
                  )
                ).rowCount
              )
                companies ||= name;
            const late = {
              ...typed,
              recordId: randomUUID(),
              values: { [NUMBER]: 'A-0152' },
            };
            const holder = await pool.connect();
            const lateAnswer = await app.runtime.entry.run(
              MANAGER,
              async (view) => {
                const pressed = (input: unknown) =>
                  app.runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: `${N}operation.${AGREEMENTS}_create`,
                      input: input as never,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: null,
                    },
                    app.runtime.operationMediation.issueInvocation(view, 'UI'),
                  );
                // One save by the old release stands in the middle of its work...
                await holder.query('BEGIN');
                await holder.query(
                  `SELECT 1 FROM north_star_module."${companies}" WHERE record_id = $1 FOR UPDATE`,
                  [COMPANY],
                );
                const inFlight = pressed(typed);
                await new Promise((resolve) => setTimeout(resolve, 300));
                const live = service.activate(change.patchId);
                await new Promise((resolve) => setTimeout(resolve, 700));
                await holder.query('ROLLBACK');
                assert.equal((await inFlight).outcome, 'succeeded');
                assert.equal((await live).status, 'activated');
                // ...and one page of the old release is sent after the switch.
                return pressed(late).then(
                  ({ outcome }) => outcome,
                  (error: unknown) => String(error),
                );
              },
            );
            holder.release();
            assert.notEqual(lateAnswer, 'succeeded');
            assert.equal(await read(typed.recordId), 'A-0151');
            const next = await create(AGREEMENTS, { place: 'Yard' });
            assert.equal(await read(next), 'A-0152');
          },
        );

        await t.test(
          'typed numbers stay as they are; new ones differ from every one',
          async () => {
            assert.deepEqual(await Promise.all(old.map(read)), [
              'A-0149',
              'Smith 7',
              'Smith 7',
              'a-0150',
            ]);
            const made = await Promise.all(
              ['Shop', 'Site', 'Dock'].map((place) =>
                create(AGREEMENTS, { place }),
              ),
            );
            assert.deepEqual((await Promise.all(made.map(read))).sort(), [
              'A-0153',
              'A-0154',
              'A-0155',
            ]);
          },
        );

        await t.test(
          'a type every company shares has one series, and a rollback keeps every number',
          async () => {
            const north = await zone('North');
            const change = await draft(NUMBERED.zones.draft());
            assert.ok(change.status === 'drafted', JSON.stringify(change));
            await service.approve(change.patchId);
            assert.equal(
              (await service.activate(change.patchId)).status,
              'activated',
            );
            const zoneNumber = async (id: string) =>
              (await world.read(ZONES, id)).values[
                field(`${ZONES}_zone_number`)
              ] ?? null;
            const east = await zone('East');
            assert.equal(await zoneNumber(north), null);
            assert.equal(await zoneNumber(east), 'Z-1');
            assert.equal(await zoneNumber(await zone('South')), 'Z-2');
            // Back to the release before: nobody loses a number, work goes on.
            await service.rollback();
            const west = await zone('West');
            await press(`${ZONES}_update`, {
              recordId: west,
              expectedRevision: 1,
              patch: { [field(`${ZONES}_name`)]: 'Far west' },
            });
            assert.equal((await world.read(ZONES, west)).revision, 2);
            const again = await create(AGREEMENTS, { place: 'Quay' });
            assert.equal(await read(again), 'A-0156');
            // The change once more: the numbers are still there, and it says so.
            const back = await draft(NUMBERED.zones.draft());
            assert.match(
              (back as { message?: string }).message ?? '',
              /Z-2 is already in “Zone number”.*Start at 3 or higher/u,
            );
          },
        );
      } finally {
        await close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});

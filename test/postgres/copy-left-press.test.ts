// postgres-suite: postgres-910 (estimate 120 s)
/**
 * COPY-LEFT-1 on PostgreSQL: a button copies only what is left of each line,
 * where what a line has is worked out from the records that link to it. Read at
 * the moment of the press, under the key that keeps two presses apart; refused
 * to whoever may not see all it counts. Made-up types only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { registeredSemanticQueryFromPinnedView } from '../../packages/runtime/src/semantic-query-gateway.js';
import { worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  CAME,
  CRATE,
  DESIGN,
  field,
  id,
  nextCrate,
  WISH,
  WISHED,
} from '../helpers/copy-left-design.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const PRESS = 'custom_wish_crate_generate';
const plain = (value: unknown) =>
  typeof value === 'string' && value.includes('.')
    ? value.replace(/\.?0+$/u, '')
    : value;

test('a button copies what is left and never more', { timeout: 600_000 }, (t) =>
  withEphemeralPostgres(
    'copy-left-press',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const runtime = await startRuntime(databaseUrl, 'copy-left-press', {
        compiledApplication: installableRelease([
          ...DESIGN,
          nextCrate('done_with'),
        ] as never),
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      });
      try {
        const world = worldOver(runtime, String(connection.database));
        let number = 0;
        const wish = async (...lines: Record<string, string>[]) => {
          const head = await world.create(WISH, { name: 'Spring' });
          const ids: string[] = [];
          for (const values of lines)
            ids.push(
              (
                await world.create(
                  WISHED,
                  { line_number: String(++number), ...values },
                  { parent: head.recordId },
                )
              ).recordId,
            );
          return { recordId: head.recordId, lines: ids };
        };
        const crate = async (
          of: { recordId: string },
          line: string,
          kite: string,
          came: string,
        ) => {
          const head = await world.create(
            CRATE,
            { name: 'By hand' },
            { wish: of.recordId },
          );
          return world.create(
            CAME,
            { line_number: String(++number), kite, came },
            { parent: head.recordId, of: line },
          );
        };
        const press = async (
          of: { recordId: string },
          idempotencyKey: string = randomUUID(),
        ) =>
          world.invoke(
            PRESS,
            {
              recordId: of.recordId,
              expectedRevision: (await world.read(WISH, of.recordId)).revision,
            },
            { idempotencyKey },
          );
        /** What came of these kites, crate by crate. */
        const came = async (...kites: readonly string[]) =>
          (await world.list(id('query', `${CAME}_list`)))
            .filter((row) =>
              kites.includes(String(row.values[field(`${CAME}_kite`)])),
            )
            .map((row) => plain(row.values[field(`${CAME}_came`)]))
            .sort();

        await t.test('twelve of twenty are there: eight go over', async () => {
          const one = await wish(
            { kite: 'Red', wanted: '20', lost: '0' },
            { kite: 'Blue', wanted: '5', lost: '0.75' },
            { kite: 'Green', wanted: '3', lost: '0' },
          );
          await crate(one, one.lines[0]!, 'Red', '12');
          await crate(one, one.lines[2]!, 'Green', '4');
          const key = randomUUID();
          await press(one, key);
          // Green has more than it needs and is left out.
          assert.deepEqual(await came('Red', 'Blue', 'Green'), [
            '12',
            '4',
            '4.25',
            '8',
          ]);
          // The same press again is the same crate.
          await press(one, key);
          assert.deepEqual(await came('Red', 'Blue', 'Green'), [
            '12',
            '4',
            '4.25',
            '8',
          ]);
          await assert.rejects(press(one), /nothing is left/u);
          assert.deepEqual(await came('Red', 'Blue', 'Green'), [
            '12',
            '4',
            '4.25',
            '8',
          ]);
        });

        await t.test('what is taken back is left again', async () => {
          const one = await wish({ kite: 'Amber', wanted: '20', lost: '0' });
          const line = await crate(one, one.lines[0]!, 'Amber', '20');
          await assert.rejects(press(one), /nothing is left/u);
          await world.invoke(`${CAME}_archive`, {
            recordId: line.recordId,
            expectedRevision: line.revision,
          });
          await press(one);
          assert.deepEqual(await came('Amber'), ['20']);
        });

        await t.test('presses at once never both take the rest', async () => {
          const one = await wish({ kite: 'Pink', wanted: '20', lost: '0' });
          await crate(one, one.lines[0]!, 'Pink', '12');
          const all = await Promise.allSettled(
            Array.from({ length: 6 }, () => press(one)),
          );
          assert.equal(
            all.filter(({ status }) => status === 'fulfilled').length,
            1,
            'two presses at once both took the rest',
          );
          for (const ended of all)
            if (ended.status === 'rejected')
              assert.match(
                String(ended.reason),
                /Something changed|nothing is left/u,
              );
          assert.deepEqual(await came('Pink'), ['12', '8']);
        });

        await t.test(
          'a figure without a value is never taken for nothing',
          async () => {
            const one = await wish({ kite: 'Teal', wanted: '20' });
            await crate(one, one.lines[0]!, 'Teal', '12');
            await assert.rejects(
              press(one),
              /what it has cannot be worked out/u,
              'a figure without a value was taken for nothing, and too much was copied',
            );
            assert.deepEqual(await came('Teal'), ['12']);
          },
        );

        await t.test(
          'who may not see all that came is refused and told no number',
          async () => {
            const one = await wish({ kite: 'Grey', wanted: '20', lost: '0' });
            await crate(one, one.lines[0]!, 'Grey', '12');
            const { tenantId, environmentId } = runtime.identity;
            const permission = await runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                Promise.resolve(
                  registeredSemanticQueryFromPinnedView(
                    view,
                    id('query', `${CAME}_list`),
                  )!.permissionId,
                ),
            );
            const revoked = await pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
                  WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                    AND revoked_at IS NULL`,
              [tenantId, environmentId, permission],
            );
            assert.ok(revoked.rowCount);
            const crates = await world.list(id('query', `${CRATE}_list`));
            await assert.rejects(press(one), (error: Error) => {
              assert.match(
                error.message,
                /you may not see all that it counts/u,
                'a figure was told to somebody who may not see what it counts',
              );
              assert.doesNotMatch(error.message, /\d/u);
              return true;
            });
            assert.equal(
              (await world.list(id('query', `${CRATE}_list`))).length,
              crates.length,
            );
          },
        );
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);

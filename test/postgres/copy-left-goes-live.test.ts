// postgres-suite: postgres-907 (estimate 150 s)
/**
 * COPY-LEFT-1 on PostgreSQL, through Customize on a company that has records:
 * a total that is worked out when it is looked at goes live and counts what was
 * there before it; a value that is written when a record is saved is refused
 * while it is drafted, in words, before anybody builds on it. Made-up types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  CAME,
  CAME_SO_FAR,
  CRATE,
  field,
  id,
  nextCrate,
  TYPES,
  value,
  WISH,
  WISHED,
} from '../helpers/copy-left-design.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'a total goes live over records and counts them; a stored value is refused at the draft',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'copy-left-goes-live',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = installableRelease(TYPES as never);
        const runtime = await startRuntime(databaseUrl, 'copy-left-goes-live', {
          compiledApplication,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const opened = await openCustomizeService({
            databaseUrl,
            tenantSlug: 'copy-left-goes-live',
            compiledApplication: compiledApplication as never,
          });
          const { service } = opened;
          try {
            const head = await world.create(WISH, { name: 'Spring' });
            const line = await world.create(
              WISHED,
              { line_number: '1', kite: 'Red', wanted: '20' },
              { parent: head.recordId },
            );
            const crate = await world.create(
              CRATE,
              { name: 'First' },
              { wish: head.recordId },
            );
            await world.create(
              CAME,
              { line_number: '1', came: '12' },
              { parent: crate.recordId, of: line.recordId },
            );

            const stored = await service.draft(
              value(WISHED, {
                kind: 'derived',
                fieldId: field(`${WISHED}_lost`),
                expression: {
                  kind: 'arithmetic',
                  operator: 'multiply',
                  left: { kind: 'field', fieldId: field(`${WISHED}_wanted`) },
                  right: { kind: 'decimalLiteral', value: '2' },
                },
              }),
              'visualBuilder',
            );
            assert.ok(
              stored.status === 'refused',
              'a stored value was drafted over records it could never go live on',
            );
            assert.equal(stored.code, 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS');
            assert.match(stored.message, /“Kites wished” has records already/u);

            const drafted = await service.draft(
              { kind: 'changeSet', patches: [CAME_SO_FAR, nextCrate()] },
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            await service.activate(drafted.patchId);
            assert.match(
              String(
                (await world.read(WISHED, line.recordId)).values[
                  field(`${WISHED}_came_so_far`)
                ],
              ),
              /^12(\.0+)?$/u,
              'the total did not count what was there before it',
            );
            await world.invoke('custom_wish_crate_generate', {
              recordId: head.recordId,
              expectedRevision: (await world.read(WISH, head.recordId))
                .revision,
            });
            const all = await world.list(id('query', `${CAME}_list`));
            assert.deepEqual(
              all
                .map((row) => Number(row.values[field(`${CAME}_came`)]))
                .sort((a, b) => a - b),
              [8, 12],
            );
            // And it may be taken back over them.
            await service.rollback();
          } finally {
            await opened.close();
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

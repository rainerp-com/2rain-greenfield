// postgres-suite: postgres-433 (estimate 237 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  EQUIPMENT,
  compiledApplication,
  createEquipment,
  equipment,
  listEquipment,
} from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const EQUIPMENT_ENTITY = 'northstar.app:entity.custom_equipment';
const LINK = 'northstar.app:relation.custom_equipment_parent_unit';

test(
  'a link added to a published type with rows is a nullable column that replays and rolls back',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-link-later',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customize-link-later',
          compiledApplication,
        };
        const runtime = await openComposedApplicationRuntime(options);
        const service = await openCustomizeService(options);
        const save = async (change: unknown) => {
          const draft = await service.service.draft(
            change,
            'declarativeEditor',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          await service.service.approve(draft.patchId);
          return service.service.activate(draft.patchId);
        };
        const physical = async () =>
          (
            await pool.query<{
              table_schema: string;
              table_name: string;
              column_name: string;
              is_nullable: string;
              data_type: string;
            }>(
              `SELECT table_schema, table_name, column_name, is_nullable, data_type
                 FROM information_schema.columns
                WHERE table_schema NOT IN ('pg_catalog','information_schema')
                ORDER BY table_schema, table_name, ordinal_position`,
            )
          ).rows;
        const first = randomUUID();
        const second = randomUUID();
        try {
          const published = await save(equipment);
          assert.equal(
            (await createEquipment(runtime, first)).outcome,
            'succeeded',
          );
          const before = await physical();

          // Required: refused at drafting with the declared rule, nothing
          // stored. The target differs from the source, so the same-type
          // refusal cannot be the one that fires.
          const refused = await service.service.draft(
            {
              kind: 'addLink',
              entity: EQUIPMENT_ENTITY,
              label: 'Owner',
              target: 'northstar.app:entity.party',
              required: true,
            },
            'declarativeEditor',
          );
          assert.equal(refused.status, 'unsupported', JSON.stringify(refused));
          assert.equal(
            (refused as { missingCapability?: string }).missingCapability,
            'a required link on a published record type',
          );
          assert.deepEqual(await physical(), before);

          // Optional: a live upgrade of the published type, which has a row.
          const linked = await save({
            kind: 'addLink',
            entity: EQUIPMENT_ENTITY,
            label: 'Parent unit',
            target: EQUIPMENT_ENTITY,
          });
          assert.notEqual(linked.releaseId, published.releaseId);
          const after = await physical();
          const added = after.filter(
            (column) =>
              !before.some(
                (old) =>
                  old.table_schema === column.table_schema &&
                  old.table_name === column.table_name &&
                  old.column_name === column.column_name,
              ),
          );
          const relationColumns = added.filter(
            (column) => column.data_type === 'uuid',
          );
          assert.equal(relationColumns.length, 1, JSON.stringify(added));
          const column = relationColumns[0]!;
          assert.equal(column.is_nullable, 'YES');
          const table = `"${column.table_schema}"."${column.table_name}"`;
          const name = `"${column.column_name}"`;

          // Existing rows keep null; the foreign key keeps the tenant scope.
          const link = async (id: string) =>
            (
              await pool.query<{ link: string | null }>(
                `SELECT ${name}::text AS link FROM ${table} WHERE record_id = $1`,
                [id],
              )
            ).rows.map((row) => row.link);
          assert.deepEqual(await link(first), [null]);
          const foreignKey = await pool.query<{ definition: string }>(
            `SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
              WHERE contype='f' AND conrelid = $1::regclass
                AND pg_get_constraintdef(oid) LIKE '%' || $2 || '%'`,
            [table, column.column_name],
          );
          assert.equal(foreignKey.rows.length, 1);
          assert.match(foreignKey.rows[0]!.definition, /tenant_id/u);
          assert.match(foreignKey.rows[0]!.definition, /environment_id/u);

          // A new record picks the link; the old one stays empty.
          const created = await runtime.entry.run(
            { headers: { authorization: 'local' } },
            (view) =>
              runtime.operationGateway.invoke(
                view,
                {
                  confirmationGrant: null,
                  idempotencyKey: randomUUID(),
                  input: {
                    recordId: second,
                    relations: { [LINK]: first },
                    values: {
                      [EQUIPMENT.name]: 'Forklift 4',
                      [EQUIPMENT.serial]: 'FL-0004',
                      [EQUIPMENT.purchaseDate]: '2026-11-02',
                      [EQUIPMENT.status]: EQUIPMENT.inService,
                    },
                  },
                  operationId: EQUIPMENT.create,
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                },
                runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
          );
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          assert.deepEqual(await link(second), [first]);
          assert.deepEqual(await link(first), [null]);

          // Replay: a fresh boot from the stored patch chain serves the same
          // release, the same rows and the same physical shape.
          const status = await service.service.status();
          assert.equal(status.activeReleaseId, linked.releaseId);
          await service.close();
          await runtime.close();
          const replayed = await openComposedApplicationRuntime(options);
          const again = await openCustomizeService(options);
          try {
            assert.equal(replayed.activeReleaseId, linked.releaseId);
            assert.deepEqual(await physical(), after);
            const listed = (await listEquipment(replayed)).records.map(
              (record) => record.recordId,
            );
            assert.ok(listed.includes(first) && listed.includes(second));

            // Rollback: the previous release serves; no row is lost.
            const rolledBack = await again.service.rollback();
            assert.equal(rolledBack.releaseId, published.releaseId);
            assert.equal(
              (await again.service.status()).activeReleaseId,
              published.releaseId,
            );
            assert.deepEqual(await link(first), [null]);
            assert.deepEqual(await link(second), [first]);
            await again.close();
            await replayed.close();

            // The rolled-back release serves without the link: a record is
            // still created on it with the extra nullable column in place,
            // and a record that names the link is refused.
            const old = await openComposedApplicationRuntime(options);
            try {
              assert.equal(old.activeReleaseId, published.releaseId);
              const third = randomUUID();
              assert.equal(
                (await createEquipment(old, third)).outcome,
                'succeeded',
              );
              assert.deepEqual(await link(third), [null]);
              await assert.rejects(
                old.entry.run({ headers: { authorization: 'local' } }, (view) =>
                  old.operationGateway.invoke(
                    view,
                    {
                      confirmationGrant: null,
                      idempotencyKey: randomUUID(),
                      input: {
                        recordId: randomUUID(),
                        relations: { [LINK]: first },
                        values: {
                          [EQUIPMENT.name]: 'Forklift 5',
                          [EQUIPMENT.serial]: 'FL-0005',
                          [EQUIPMENT.purchaseDate]: '2026-11-03',
                          [EQUIPMENT.status]: EQUIPMENT.inService,
                        },
                      },
                      operationId: EQUIPMENT.create,
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    },
                    old.operationMediation.issueInvocation(view, 'UI'),
                  ),
                ),
                { code: 'MODULE_RELATION_UNSUPPORTED' },
              );
            } finally {
              await old.close();
            }
          } finally {
            await again.close().catch(() => undefined);
            await replayed.close().catch(() => undefined);
          }
        } finally {
          await service.close().catch(() => undefined);
          await runtime.close().catch(() => undefined);
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

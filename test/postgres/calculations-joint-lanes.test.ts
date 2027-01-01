// postgres-suite: postgres-323 (estimate 69 s)
/**
 * CALCULATIONS-JOINT-1 round 2 on PostgreSQL: a totals refresh keeps every
 * linked value of its record, also one no line reads and also when a
 * calculation sets the record's entered quantity; and a priced line whose
 * percent a calculation sets is priced from it or refused. Each case names
 * the check whose removal reds it
 * (test/evidence/CALCULATIONS-JOINT-1.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import * as customization from '../../packages/customization/src/index.js';
import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  clientField,
  LANE_UNIT,
  laneClient,
  laneField,
  laneParent,
  lanesAuthored,
  type LaneType,
} from '../helpers/calculations-joint-lanes-fixture.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

interface StoragePlan {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly columns: readonly {
      readonly canonicalFieldId: string;
      readonly physicalName: string;
    }[];
  }[];
}

const canonical = (value: unknown) =>
  typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : (value ?? null);

test(
  'CALCULATIONS-JOINT-1: a totals refresh keeps linked values and a priced line follows its calculation',
  { timeout: 900_000 },
  async (t) => {
    const { authored, job, kit } = lanesAuthored();
    await withEphemeralPostgres(
      'calculations-joint-lanes',
      async ({ connection, pool }) => {
        const tenantSlug = 'calculations-joint-lanes';
        const compiledApplication = rentalApplication(
          authored,
          customization.customPermissionBindings(authored),
        );
        const migrating = await pool.connect();
        try {
          await runMigrations(migrating, await loadMigrations('db/migrations'));
        } finally {
          migrating.release();
        }
        const scope = await ensureScope(pool, tenantSlug, 'production');
        await provisionLocalDemoAuthorization(
          pool,
          scope.runtime,
          releasePolicyBindings(
            parseCompiledApplication(compiledApplication).application
              .normalizedDefinitionBytes,
            true,
          ),
        );
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(databaseUrl, tenantSlug, {
          compiledApplication,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const invoke = async (
            operation: string,
            input: Record<string, unknown>,
          ) => {
            const result = await world.invoke(operation, input as never);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!.recordId;
          };
          const outcomeOf = async (
            operation: string,
            input: Record<string, unknown>,
          ) => {
            try {
              return (await world.invoke(operation, input as never)).outcome;
            } catch (error) {
              return (error as { code?: string }).code ?? String(error);
            }
          };
          const patchOf = async (
            entity: string,
            recordId: string,
            patch: Record<string, string>,
          ) => ({
            recordId,
            expectedRevision: (await world.read(entity, recordId)).revision,
            patch,
          });
          const edit = async (
            entity: string,
            recordId: string,
            patch: Record<string, string>,
          ) =>
            invoke(`${entity}_update`, await patchOf(entity, recordId, patch));
          const stored = async (
            entity: string,
            recordId: string,
            fields: Record<string, string>,
          ) => {
            const { values } = await world.read(entity, recordId);
            return Object.fromEntries(
              Object.entries(fields).map(([name, id]) => [
                name,
                canonical(values[id]),
              ]),
            );
          };
          const u = job.unit;
          // Release verification wrote the types' fixed base unit and archived
          // it, and an archived code stays reserved: restore that unit.
          const { plan } = (
            await pool.query<{ plan: StoragePlan }>(
              `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenants tn ON tn.id = p.tenant_id
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                   AND blob.artifact_kind = 'projectionChunk'
                WHERE tn.slug = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
              [tenantSlug],
            )
          ).rows[0]!;
          const units = plan.entities.find(
            (entry) => entry.entityId === u.entityId,
          )!;
          const code = units.columns.find(
            (entry) => entry.canonicalFieldId === u.codeId,
          )!.physicalName;
          const archived = await pool.query<{
            record_id: string;
            revision: string;
          }>(
            `SELECT record_id, revision
               FROM north_star_module.${escapeIdentifier(units.physicalTableName)}
              WHERE ${escapeIdentifier(code)} = $1
                AND environment_id IN (SELECT id FROM platform.environments WHERE trial_of IS NULL)`,
            [LANE_UNIT],
          );
          assert.equal(archived.rowCount, 1);
          await invoke('custom_measure_restore', {
            recordId: archived.rows[0]!.record_id,
            expectedRevision: Number(archived.rows[0]!.revision),
          });
          const client = () =>
            invoke('custom_joint_client_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [clientField('name')]: 'Client',
                [clientField('discount_percent')]: '10',
              },
            });
          const recordOf = (type: LaneType, clientId: string) =>
            invoke(`custom_${type}_create`, {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [laneField(type, 'name')]: 'Record',
                [(type === 'joint_job' ? job : kit).enteredFieldId]: '1',
                [(type === 'joint_job' ? job : kit).enteredCodeId]: LANE_UNIT,
              },
              relations: { [laneClient(type)]: clientId },
            });
          const lineValues = (
            type: LaneType,
            recordId: string,
            values: Record<string, string>,
          ) => ({
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [laneField(`${type}_lines`, 'line_number')]: '1',
              [laneField(`${type}_lines`, 'name')]: 'Part',
              [laneField(`${type}_lines`, 'count')]: '1',
              [laneField(`${type}_lines`, 'unit_price')]: '100',
              ...(type === 'joint_job'
                ? { [laneField('joint_job_lines', 'tier')]: '1' }
                : {}),
              ...values,
            },
            relations: { [laneParent(type)]: recordId },
          });
          const price = (type: LaneType) =>
            laneField(`${type}_lines`, 'unit_price');
          const JOB = {
            percent: laneField('joint_job', 'linked_percent'),
            total: laneField('joint_job', 'lines_total'),
            pieces: job.enteredFieldId,
            stones: job.fieldId,
          };
          const KIT = {
            linked: laneField('joint_kit', 'linked_pieces'),
            total: laneField('joint_kit', 'lines_total'),
            stones: kit.fieldId,
          };

          await t.test(
            'a line write keeps a linked value no line reads; only a save of the record reads it again',
            async () => {
              const clientId = await client();
              const id = await recordOf('joint_job', clientId);
              const lineId = await invoke(
                'custom_joint_job_lines_create',
                lineValues('joint_job', id, {}),
              );
              assert.deepEqual(await stored('custom_joint_job', id, JOB), {
                percent: '10',
                total: '100',
                pieces: '1',
                stones: '1',
              });
              await edit('custom_joint_client', clientId, {
                [clientField('discount_percent')]: '20',
              });
              await edit('custom_joint_job_lines', lineId, {
                [price('joint_job')]: '200',
              });
              assert.deepEqual(
                await stored('custom_joint_job', id, JOB),
                { percent: '10', total: '200', pieces: '1', stones: '1' },
                'a line write read the linked record again for a value no line reads',
              );
              await edit('custom_joint_job', id, {
                [laneField('joint_job', 'name')]: 'Saved',
              });
              assert.deepEqual(await stored('custom_joint_job', id, JOB), {
                percent: '20',
                total: '200',
                pieces: '1',
                stones: '1',
              });
            },
          );

          await t.test(
            'a line write whose new total makes a calculation set the entered quantity converts it and keeps the linked value',
            async () => {
              const clientId = await client();
              const id = await recordOf('joint_job', clientId);
              const lineId = await invoke(
                'custom_joint_job_lines_create',
                lineValues('joint_job', id, {}),
              );
              await edit('custom_joint_client', clientId, {
                [clientField('discount_percent')]: '20',
              });
              await edit('custom_joint_job_lines', lineId, {
                [price('joint_job')]: '2000',
              });
              assert.deepEqual(
                await stored('custom_joint_job', id, JOB),
                { percent: '10', total: '2000', pieces: '2', stones: '2' },
                'a line write read the linked record again when a calculation set the entered quantity',
              );
            },
          );

          await t.test(
            'a line write whose new total makes a calculation set a quantity a linked read is calculated with is refused; nothing is stored',
            async () => {
              const clientId = await client();
              const id = await recordOf('joint_kit', clientId);
              const lineId = await invoke(
                'custom_joint_kit_lines_create',
                lineValues('joint_kit', id, {}),
              );
              const before = { linked: '11', total: '100', stones: '1' };
              assert.deepEqual(
                await stored('custom_joint_kit', id, KIT),
                before,
              );
              await edit('custom_joint_client', clientId, {
                [clientField('discount_percent')]: '20',
              });
              assert.equal(
                await outcomeOf(
                  'custom_joint_kit_lines_update',
                  await patchOf('custom_joint_kit_lines', lineId, {
                    [price('joint_kit')]: '2000',
                  }),
                ),
                'MODULE_LOGIC_BLOCK_REFUSED',
                'a line write stored a formula of the entered quantity from a newer linked value than the record was saved with',
              );
              assert.deepEqual(
                await stored('custom_joint_kit', id, KIT),
                before,
              );
            },
          );

          await t.test(
            'a priced line whose percent off a calculation sets is priced from it, and refused by name when the percent gives no price',
            async () => {
              const id = await recordOf('joint_job', await client());
              const LINE = {
                percent: laneField('joint_job_lines', 'percent_off'),
                amount: laneField('joint_job_lines', 'amount'),
              };
              const priced = (tier: string) => ({
                [laneField('joint_job_lines', 'tier')]: tier,
                [laneField('joint_job_lines', 'list_price')]: '80',
              });
              const lineId = await invoke(
                'custom_joint_job_lines_create',
                lineValues('joint_job', id, priced('1')),
              );
              assert.deepEqual(
                await stored('custom_joint_job_lines', lineId, LINE),
                { percent: '0', amount: '80' },
              );
              const tier = (value: string) =>
                patchOf('custom_joint_job_lines', lineId, {
                  [laneField('joint_job_lines', 'tier')]: value,
                });
              await invoke('custom_joint_job_lines_update', await tier('2'));
              assert.deepEqual(
                await stored('custom_joint_job_lines', lineId, LINE),
                { percent: '50', amount: '40' },
                'a priced line kept its old amount after a calculation set its percent off',
              );
              assert.equal(
                await outcomeOf(
                  'custom_joint_job_lines_update',
                  await tier('3'),
                ),
                'MODULE_DERIVED_PRICING_INVALID',
                'a percent off over 100 set by a calculation stored a line with no amount',
              );
              assert.deepEqual(
                await stored('custom_joint_job_lines', lineId, LINE),
                { percent: '50', amount: '40' },
              );
            },
          );
        } finally {
          await runtime.close();
        }
      },
    );
  },
);

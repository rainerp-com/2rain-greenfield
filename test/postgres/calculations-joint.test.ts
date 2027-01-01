// postgres-suite: postgres-441 (estimate 182 s)
/**
 * CALCULATIONS-JOINT-1 on PostgreSQL: formulas through links and over line
 * totals (UNIVERSAL-CALCULATIONS-2) together with approved calculations
 * (SANDBOXED-LOGIC-2), on an Order whose record and lines both carry a
 * measured quantity, so every write of either derives twice. After any
 * committed write no stored derived value is stale or wrong. Each case names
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
  cf,
  jointAuthored,
  of,
  olf,
  ORDER_CLIENT,
  ORDER_PARENT,
  ORDER_UNIT,
} from '../helpers/calculations-joint-fixture.js';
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
  'CALCULATIONS-JOINT-1: no stored calculated value is stale or wrong after a write, with both formula reach and approved calculations',
  { timeout: 900_000 },
  async (t) => {
    const { authored, order, line } = jointAuthored();
    await withEphemeralPostgres(
      'calculations-joint',
      async ({ connection, pool }) => {
        const tenantSlug = 'calculations-joint';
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
          const ORDER_FIELDS = {
            discount: of('linked_discount'),
            total: of('lines_total'),
            discounted: of('discounted_total'),
          };
          const u = order.unit;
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
            [ORDER_UNIT],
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
                [cf('name')]: 'Client',
                [cf('discount_percent')]: '10',
              },
            });
          const orderOf = (clientId: string, values: Record<string, string>) =>
            invoke('custom_joint_order_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [of('name')]: 'Order',
                [of('factor')]: '1',
                [of('count')]: '1',
                [of('grade')]: '1',
                [order.enteredFieldId]: '500',
                [order.enteredCodeId]: ORDER_UNIT,
                ...values,
              },
              relations: { [ORDER_CLIENT]: clientId },
            });
          const lineOf = (orderId: string, unitPrice: string) =>
            invoke('custom_joint_order_lines_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [olf('line_number')]: '1',
                [olf('name')]: 'Part',
                [olf('unit_price')]: unitPrice,
                [line.enteredFieldId]: '3',
                [line.enteredCodeId]: ORDER_UNIT,
              },
              relations: { [ORDER_PARENT]: orderId },
            });

          await t.test(
            'a header save that changes two fields stores the whole new chain on a line with a quantity entry',
            async () => {
              const id = await orderOf(await client(), {
                [of('factor')]: '2',
                [of('count')]: '8',
              });
              const lineId = await lineOf(id, '10');
              const LINE = {
                net: olf('net_price'),
                extended: olf('extended'),
                charge: olf('charge'),
              };
              assert.deepEqual(
                await stored('custom_joint_order_lines', lineId, LINE),
                { net: '20', extended: '160', charge: '144' },
              );
              await edit('custom_joint_order', id, {
                [of('factor')]: '3',
                [of('count')]: '4',
              });
              // Net 10 x 3 = 30; Extended 30 x 4 = 120 (never 20 x 4 = 80);
              // Charge 120 less 10 % = 108.
              assert.deepEqual(
                await stored('custom_joint_order_lines', lineId, LINE),
                { net: '30', extended: '120', charge: '108' },
                'a header save stored a line amount mixing the old price with the new count',
              );
              assert.deepEqual(
                await stored('custom_joint_order', id, ORDER_FIELDS),
                { discount: '10', total: '108', discounted: '97.2' },
                'the stored total is not the total of its lines as written',
              );
            },
          );

          await t.test(
            'a line write refreshes the totals of an order with a quantity and keeps its linked discount, until the order is saved',
            async () => {
              const clientId = await client();
              const id = await orderOf(clientId, {});
              const lineId = await lineOf(id, '100');
              await edit('custom_joint_client', clientId, {
                [cf('discount_percent')]: '20',
              });
              await edit('custom_joint_order_lines', lineId, {
                [olf('unit_price')]: '200',
              });
              // The line stays priced at 10 %: 180. The total follows; the
              // discount the lines were priced from stays; 180 less 10 %.
              assert.deepEqual(
                await stored('custom_joint_order_lines', lineId, {
                  charge: olf('charge'),
                }),
                { charge: '180' },
              );
              assert.deepEqual(
                await stored('custom_joint_order', id, ORDER_FIELDS),
                { discount: '10', total: '180', discounted: '162' },
                'a line write took the new linked discount into an order with a quantity',
              );
              await edit('custom_joint_order', id, { [of('name')]: 'Saved' });
              assert.deepEqual(
                await stored('custom_joint_order_lines', lineId, {
                  charge: olf('charge'),
                }),
                { charge: '160' },
              );
              assert.deepEqual(
                await stored('custom_joint_order', id, ORDER_FIELDS),
                { discount: '20', total: '160', discounted: '128' },
                'an order save did not move its lines, total and discount together',
              );
            },
          );

          await t.test(
            'a formula over the lines total and a field a calculation sets keeps the total',
            async () => {
              const id = await orderOf(await client(), {});
              await lineOf(id, '100');
              const RATED = { rate: of('rate'), rated: of('rated_total') };
              assert.deepEqual(await stored('custom_joint_order', id, RATED), {
                rate: '2',
                rated: '180',
              });
              await edit('custom_joint_order', id, { [of('grade')]: '2' });
              // 90.00 of lines x the new rate 3.
              assert.deepEqual(
                await stored('custom_joint_order', id, RATED),
                { rate: '3', rated: '270' },
                'a formula over a total lost the total when a calculation set its other operand',
              );
            },
          );

          await t.test(
            'a line write whose new total makes a calculation change a value the lines read is refused; nothing is stored',
            async () => {
              const id = await orderOf(await client(), {});
              const lineId = await lineOf(id, '100');
              const before = await stored('custom_joint_order_lines', lineId, {
                price: olf('unit_price'),
                surcharged: olf('surcharged'),
              });
              assert.deepEqual(before, { price: '100', surcharged: '100' });
              // 2000 less 10 % = 1800: the surcharge would become 5.
              assert.equal(
                await outcomeOf(
                  'custom_joint_order_lines_update',
                  await patchOf('custom_joint_order_lines', lineId, {
                    [olf('unit_price')]: '2000',
                  }),
                ),
                'MODULE_LOGIC_BLOCK_REFUSED',
                'a line write let a calculation change a header value its lines read, and left the lines stale',
              );
              assert.deepEqual(
                await stored('custom_joint_order_lines', lineId, {
                  price: olf('unit_price'),
                  surcharged: olf('surcharged'),
                }),
                before,
              );
              assert.deepEqual(
                await stored('custom_joint_order', id, {
                  surcharge: of('surcharge'),
                  total: of('lines_total'),
                }),
                { surcharge: '0', total: '90' },
              );
            },
          );

          await t.test(
            'a line write whose new total makes a calculation change the other operand of a linked read is refused; no second linked value is stored',
            async () => {
              const clientId = await client();
              const id = await orderOf(clientId, {});
              const lineId = await lineOf(id, '100');
              await edit('custom_joint_client', clientId, {
                [cf('discount_percent')]: '20',
              });
              // 600 less 10 % = 540: Band would become 2, and Band discount
              // 2 x the client's discount of today beside the stored 10.
              assert.equal(
                await outcomeOf(
                  'custom_joint_order_lines_update',
                  await patchOf('custom_joint_order_lines', lineId, {
                    [olf('unit_price')]: '600',
                  }),
                ),
                'MODULE_LOGIC_BLOCK_REFUSED',
                'a line write stored a formula from a newer linked value than the order holds',
              );
              assert.deepEqual(
                await stored('custom_joint_order', id, {
                  discount: of('linked_discount'),
                  band: of('band_discount'),
                  total: of('lines_total'),
                }),
                { discount: '10', band: '10', total: '90' },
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

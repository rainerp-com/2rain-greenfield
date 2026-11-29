// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { escapeIdentifier } from 'pg';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  canonicalize,
  CanonicalIdSchema,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  declareStockQuery,
  stockEngineRoles,
  stockField,
  stockQueryId,
} from '../../packages/canonical-model/src/stock-projection.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { serializeRelease } from '../../packages/customization/src/index.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticRecordDto,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../packages/runtime/src/list-behavior/index.js';
import {
  declaredCellText,
  type DeclaredListColumn,
} from '../../apps/web/src/list-declaration.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  withEphemeralPostgres,
  LINEAGE_INSTALL_VOLUME,
} from '../helpers/postgres.js';
import {
  compileStock,
  ns,
  ref,
  retained,
  stockFixture,
} from '../helpers/stock-projection-fixture.js';

const item = '71000000-0000-4000-8000-000000000011',
  location = '71000000-0000-4000-8000-000000000021';
const metric = (role: string) => stockField(ns, role);
const registry = stockEngineRoles(ns);

function assertAbsent(row: SemanticRecordDto, role: string, label: string) {
  const field = CanonicalIdSchema.parse(metric(role));
  const column: DeclaredListColumn = {
    columnId: CanonicalIdSchema.parse(ref('list_column.' + role.toLowerCase())),
    label: role,
    field,
    role: 'value',
    orderKey: 10,
    priority: 1,
    sortable: false,
  };
  assert.equal(row.values[field], null);
  assert.equal(declaredCellText(column, row), label);
}

function assertWithheld(row: SemanticRecordDto, roles: string[]) {
  const fields = roles.map(metric).sort();
  assert.deepEqual(row.withheldFieldIds, fields);
  for (const field of fields) assert.ok(!Object.hasOwn(row.values, field));
}

for (const supply of [true, false]) {
  test(
    supply
      ? 'stock projection nets engine balances and holds in the authorized company and withholds incomplete reads'
      : 'stock projection labels absent quantities and reports truncated positions',
    { timeout: 900_000 },
    async () => {
      const def = stockFixture(supply);
      if (!supply) {
        declareStockQuery(def);
        def.queries.find(
          (q) => q.queryId === stockQueryId(ns),
        )!.maximumResultCount = 2;
      }
      const compiled = compileStock(def);
      assert.ok(
        compiled.status === 'compiled',
        JSON.stringify(
          compiled.status === 'compiled' ? null : compiled.diagnostics,
        ),
      );
      const application = serializeRelease({
        compiled,
        normalizedDefinitionBytes: Buffer.from(
          canonicalize(normalizeApplicationPackage(def)),
        ),
      });
      await withEphemeralPostgres(
        'stock-projection',
        async ({ pool, connection }) => {
          const databaseUrl =
            'postgresql://' +
            connection.user +
            '@' +
            connection.host +
            ':' +
            connection.port +
            '/' +
            connection.database;
          const app = await startComposedApplication({
            databaseUrl,
            port: 0,
            tenantSlug: 'projection',
            compiledApplication: {
              schemaVersion: 'northstar.web:compiled-application-release/v1',
              bootstrap: serializeRelease(retained.bootstrap),
              application,
            },
          });
          try {
            const world = worldOver(app.runtime, String(connection.database));
            const query = (
              company: string = COMPANY,
              sharedList = false,
              limit?: number,
              cursor: string | null = null,
            ) =>
              app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  app.runtime.queryGateway.invoke(view, {
                    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: stockQueryId(ns),
                    arguments: {
                      [ref('parameter.stock_projection_legal_entity_scope')]:
                        company,
                      ...(limit !== undefined && !sharedList ? { limit } : {}),
                      ...(sharedList
                        ? {
                            includeArchived: false,
                            list: {
                              cursor,
                              matchMode: 'substring',
                              pageSize: limit ?? 50,
                              relationLabels: [],
                              schemaVersion: SHARED_LIST_QUERY_VERSION,
                              search: '',
                              sort: [
                                {
                                  fieldId: registry.balances.item,
                                  direction: 'ascending',
                                },
                              ],
                            },
                          }
                        : {}),
                    },
                  }),
              );
            const position = async () => {
              const result = requireSharedListResult(
                await query(COMPANY, true),
              );
              const row = result.records.find(
                (r) =>
                  r.values[registry.balances.item] === item &&
                  r.values[registry.balances.location] === location,
              );
              assert.ok(row, JSON.stringify(result));
              return row;
            };
            const scopedCreate = async (
              local: string,
              company: string,
              values: Record<string, string>,
              relations: Record<string, string>,
            ) => {
              const result = await world.invoke(local + '_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: Object.fromEntries(
                  Object.entries(values).map(([k, v]) => [
                    ref('field.' + local + '_' + k),
                    v,
                  ]),
                ),
                relations: Object.fromEntries(
                  Object.entries(relations).map(([k, v]) => [
                    ref('relation.' + local + '_' + k),
                    v,
                  ]),
                ),
              });
              assert.ok(result.readBack, JSON.stringify(result));
              return result.readBack;
            };
            const ticket = (
              company: string = COMPANY,
              depot: string | null = location,
            ) =>
              scopedCreate(
                'custom_ticket',
                company,
                { name: 'Open ticket' },
                depot ? { depot } : {},
              );
            const part = (
              header: string,
              number: string,
              open: string,
              unit = 'EA',
              company: string = COMPANY,
              partId = item,
            ) =>
              scopedCreate(
                'custom_ticket_lines',
                company,
                { line_number: number, open, unit, due: '2026-11-29' },
                { parent: header, part: partId },
              );
            const move = async (
              local: string,
              record: { recordId: string; revision: number },
            ) => {
              const r = await world.invoke(local, {
                recordId: record.recordId,
                expectedRevision: record.revision,
              });
              assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
            };
            const demand = await ticket();
            const line = await part(demand.recordId, '1', '15');
            if (!supply) {
              const p = await position();
              assertAbsent(p, 'incoming', 'not included');
              assert.equal(p.values[metric('shortage')], '15');
              const unassigned = await part(
                (await ticket(COMPANY, null)).recordId,
                '1',
                '7',
              );
              const complete = await query();
              assert.equal(complete.stockCoverage?.hasMore, false);
              const row = complete.records.find(
                (r) => r.values[registry.balances.location] === null,
              );
              assert.ok(row);
              assert.equal(row.values[metric('demand')], '7');
              assert.match(
                JSON.stringify(row.values[metric('lines')]),
                new RegExp(unassigned.recordId),
              );
              for (const role of [
                'onHand',
                'reserved',
                'projected',
                'shortage',
              ])
                assertAbsent(row, role, 'location not assigned');
              const limited = await query(COMPANY, false, 1);
              assert.equal(limited.records.length, 1);
              assert.equal(
                limited.stockCoverage?.hasMore,
                true,
                'a truncated stock read had no more-rows signal',
              );

              const secondDepot = '71000000-0000-4000-8000-000000000022';
              await part(
                (await ticket(COMPANY, secondDepot)).recordId,
                '1',
                '3',
              );
              const capped = await query();
              assert.equal(capped.records.length, 2);
              assert.equal(
                capped.stockCoverage?.hasMore,
                true,
                'the default result cap hid a position without a signal',
              );
              const firstPage = await query(COMPANY, true);
              assert.equal(firstPage.stockCoverage?.hasMore, true);
              const first = requireSharedListResult(firstPage);
              assert.ok(first.listCoverage.nextCursor);
              const last = await query(
                COMPANY,
                true,
                50,
                first.listCoverage.nextCursor,
              );
              assert.equal(last.stockCoverage?.hasMore, false);
              assert.equal(
                new Set(
                  [...first.records, ...last.records].map((r) => r.recordId),
                ).size,
                3,
              );
              return;
            }
            const inbound = await ticket();
            await part(inbound.recordId, '1', '4');
            await move('custom_ticket_action_receive', inbound);
            // Arrange a real posting and two independent live engine holds. None
            // of the declared ticket lines owns either hold.
            const now = new Date().toISOString(),
              stockId = randomUUID();
            const stock = await world.create(
              'inventory_transaction',
              {
                actor_id: 'projection-fixture',
                recorded_at: now,
                effective_at: now,
                source_id: stockId,
                source_type: 'inventoryTransaction',
                reason_code: 'SETUP',
                reason_narrative: 'Projection opening stock',
                state: ref('option.inventory_transaction_state_draft'),
                type: ref('option.inventory_transaction_type_adjustment'),
              },
              {},
              stockId,
            );
            await world.create(
              'inventory_transaction_line',
              {
                item_id: item,
                quantity: '12',
                line_number: '1',
                to_location_id: location,
                unit_id: 'EA',
              },
              { transaction: stockId },
            );
            await move('inventory_transaction_post', stock);
            const customer = '71000000-0000-4000-8000-000000000001';
            const role = await world.invoke('party_role_create', {
              recordId: randomUUID(),
              values: {
                [ref('field.party_role_kind')]: ref('option.customer'),
                [ref('field.party_role_status')]: ref('option.active'),
              },
              relations: { [ref('relation.party_role_party')]: customer },
            });
            assert.equal(role.outcome, 'succeeded', JSON.stringify(role));
            const order = await world.create('sales_order', {
              currency: 'CAD',
              customer_party_id: customer,
              order_date: now,
              requested_date: now,
              ship_to_name: 'Shop',
              ship_to_street: '1 Main',
              ship_to_city: 'Calgary',
              ship_to_region: 'AB',
              ship_to_postal_code: 'T2P 0A1',
              ship_to_country: 'Canada',
            });
            const orderLine = await world.create(
              'sales_order_line',
              {
                item_id: item,
                line_number: '1',
                ordered_quantity: '5',
                unit_id: 'EA',
                unit_price: '10',
              },
              { order: order.recordId },
            );
            await move('sales_order_release', order);
            for (const amount of ['2', '3']) {
              const hold = await world.create(
                'reservation',
                {
                  item_id: item,
                  location_id: location,
                  number: 'RSV-' + randomUUID(),
                  quantity: amount,
                  reason: 'Fixture',
                  state: ref('option.reservation_state_draft'),
                  unit_id: 'EA',
                },
                { order_line: orderLine.recordId },
              );
              await move('reservation_reserve', hold);
            }
            async function createCompany(code: string) {
              const created = await world.invoke('legal_entity_create', {
                recordId: randomUUID(),
                values: {
                  [ref('field.legal_entity_code')]: code,
                  [ref('field.legal_entity_name')]: code,
                  [ref('field.legal_entity_status')]: ref(
                    'option.legal_entity_status_active',
                  ),
                  [ref('field.legal_entity_is_default')]: false,
                },
              });
              assert.ok(created.readBack, JSON.stringify(created));
              return created.readBack;
            }
            const other = (await createCompany('SOUTH')).recordId;
            await part((await ticket(other)).recordId, '1', '99', 'EA', other);
            const p = await position();
            assert.equal(
              p.values[metric('demand')],
              '15',
              'foreign company demand reached the projection',
            );
            assert.deepEqual(
              ['onHand', 'reserved', 'incoming', 'projected', 'shortage'].map(
                (k) => p.values[metric(k)],
              ),
              ['12', '5', '4', '-4', '4'],
              'the net position or remaining engine holds are wrong',
            );
            assert.match(
              JSON.stringify(p.values[metric('lines')]),
              new RegExp(line.recordId),
            );
            const setStatus = async (status: string, revision: number) => {
              const result = await world.invoke('location_update', {
                recordId: location,
                expectedRevision: revision,
                patch: {
                  [registry.locations.status]: ref(
                    'option.location_status_' + status,
                  ),
                },
              });
              assert.ok(result.readBack, JSON.stringify(result));
              return result.readBack.revision;
            };
            const quarantined = await setStatus('quarantine', 1);
            const excluded = (await query()).records.find(
              (r) => r.recordId === p.recordId,
            );
            assert.ok(excluded, 'demand at an unusable location disappeared');
            assert.equal(excluded.values[metric('demand')], '15');
            assert.deepEqual(
              excluded.values[metric('lines')],
              p.values[metric('lines')],
            );
            for (const role of ['onHand', 'reserved', 'incoming'])
              assertAbsent(excluded, role, 'location not usable');
            assert.equal(excluded.values[metric('projected')], '-15');
            assert.equal(excluded.values[metric('shortage')], '15');
            await setStatus('usable', quarantined);
            const bad = await part(demand.recordId, '2', '2', 'box of 12');
            const mismatch = await position();
            assert.ok(
              mismatch.withheldFieldIds?.includes(metric('shortage')) &&
                !Object.hasOwn(mismatch.values, metric('demand')),
              'a malformed open line was dropped',
            );
            await move('custom_ticket_lines_archive', bad);
            const { tenantId, environmentId } = app.runtime.identity;
            for (const [index, input] of [
              { open: '-1', linked: true },
              { open: null, linked: true },
              { open: '1', linked: false },
            ].entries()) {
              const malformed = await scopedCreate(
                'custom_ticket_lines',
                COMPANY,
                {
                  line_number: String(index + 3),
                  unit: 'EA',
                  ...(input.open !== null ? { open: input.open } : {}),
                },
                {
                  parent: demand.recordId,
                  ...(input.linked ? { part: item } : {}),
                },
              );
              const affected = await query();
              assert.ok(
                affected.records.some(
                  (row) =>
                    row.withheldFieldIds?.includes(metric('demand')) &&
                    !Object.hasOwn(row.values, metric('shortage')),
                ),
              );
              if (!input.linked)
                assert.ok(
                  affected.stockCoverage?.withheldFieldIds.includes(
                    metric('demand'),
                  ),
                );
              await move('custom_ticket_lines_archive', malformed);
            }
            for (const [permission, field] of [
              ['posted_stock_balance_read', 'onHand'],
              ['reservation_read', 'reserved'],
              ['reservation_balance_read', 'reserved'],
            ] as const) {
              const bindings = [
                tenantId,
                environmentId,
                ref('permission.' + permission),
              ];
              const revoked = await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id',
                bindings,
              );
              assert.ok(revoked.rowCount);
              const missing = await position();
              assert.ok(missing.withheldFieldIds?.includes(metric(field)));
              assert.ok(!Object.hasOwn(missing.values, metric('shortage')));
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
                [...bindings, revoked.rows.map((row) => row.role_id)],
              );
            }
            const denied = await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id',
              [
                tenantId,
                environmentId,
                ref('permission.custom_ticket_lines_read'),
              ],
            );
            assert.ok(denied.rowCount);
            const hidden = await query();
            assert.ok(
              hidden.records.some(
                (r) =>
                  r.withheldFieldIds?.includes(metric('demand')) &&
                  !Object.hasOwn(r.values, metric('projected')),
              ),
              'unreadable demand was counted as zero',
            );
            assert.ok(!JSON.stringify(hidden).includes(line.recordId));
            // Changing a hidden line's existence cannot change any public byte.
            await move('custom_ticket_lines_archive', line);
            assert.deepEqual(
              await query(),
              hidden,
              'hidden demand changed the public answer',
            );
            await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])',
              [
                tenantId,
                environmentId,
                ref('permission.custom_ticket_lines_read'),
                denied.rows.map((r) => r.role_id),
              ],
            );
            const activeItem = '71000000-0000-4000-8000-000000000013';
            await part(demand.recordId, '10', '8', 'EA', COMPANY, activeItem);
            const demandOnlyItem = '71000000-0000-4000-8000-000000000012';
            const secondDepot = '71000000-0000-4000-8000-000000000022';
            const demandOnlyLine = await part(
              (await ticket(COMPANY, secondDepot)).recordId,
              '1',
              '15',
              'BOX',
              COMPANY,
              demandOnlyItem,
            );
            const beforeArchive = await query();
            const active = beforeArchive.records.find(
              (r) => r.values[registry.balances.item] === activeItem,
            );
            assert.ok(active);
            assert.equal(active.values[metric('shortage')], '8');
            const original = beforeArchive.records.find(
              (r) => r.values[registry.balances.item] === demandOnlyItem,
            );
            assert.ok(original);
            assert.equal(original.values[metric('shortage')], '15');
            // The writer protects posted references. Model historical archives
            // while the original balance, holds and open lines survive.
            async function archiveMasters(entity: string, ids: string[]) {
              const table = escapeIdentifier(physicalNameFor('table', entity));
              const result = await pool.query(
                `UPDATE north_star_module.${table} SET archived_at=now(), revision=revision+1
                 WHERE tenant_id=$1 AND environment_id=$2 AND record_id=ANY($3::uuid[]) AND archived_at IS NULL`,
                [tenantId, environmentId, ids],
              );
              assert.equal(result.rowCount, ids.length);
            }
            await archiveMasters(registry.items.entity, [item, demandOnlyItem]);
            const afterArchive = await query();
            assert.deepEqual(afterArchive.stockCoverage?.withheldFieldIds, []);
            const retainedDemand = afterArchive.records.find(
              (r) => r.recordId === original.recordId,
            );
            assert.ok(
              retainedDemand,
              'demand for an archived item disappeared',
            );
            assert.partialDeepStrictEqual(
              retainedDemand.values[metric('lines')],
              [
                {
                  recordId: demandOnlyLine.recordId,
                  openQuantity: '15.00',
                  unit: 'BOX',
                },
              ],
            );
            const unmeasured = [
              'onHand',
              'reserved',
              'incoming',
              'projected',
              'shortage',
            ];
            assertWithheld(retainedDemand, [...unmeasured, 'demand']);
            assert.deepEqual(
              afterArchive.records.filter(
                (r) => r.recordId !== original.recordId,
              ),
              [active],
              'archived stock withheld an unrelated position',
            );
            await archiveMasters(registry.locations.entity, [location]);
            const afterLocationArchive = await query();
            const atArchivedLocation = afterLocationArchive.records.find(
              (r) => r.recordId === active.recordId,
            );
            assert.ok(
              atArchivedLocation,
              'demand at an archived location disappeared',
            );
            assert.equal(atArchivedLocation.values[metric('demand')], '8');
            assert.deepEqual(
              atArchivedLocation.values[metric('lines')],
              active.values[metric('lines')],
            );
            assertWithheld(atArchivedLocation, unmeasured);
            assert.deepEqual(
              afterLocationArchive.records.filter(
                (r) => r.recordId !== active.recordId,
              ),
              [retainedDemand],
            );
            const archived = await createCompany('CLOSED');
            await move('legal_entity_archive', archived);
            assert.equal(
              await refusal(archived.recordId),
              await refusal(randomUUID()),
            );
            await pool.query(
              'UPDATE platform.current_policy_memberships SET legal_entity_id=$3 WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id IS NULL AND revoked_at IS NULL',
              [tenantId, environmentId, COMPANY],
            );
            async function refusal(company: string) {
              return query(company).then(
                () => assert.fail('company was admitted'),
                (error: Error & { code?: string }) => {
                  assert.equal(error.code, 'SEMANTIC_QUERY_POLICY_DENIED');
                  return JSON.stringify({ ...error, message: error.message });
                },
              );
            }
            assert.equal(await refusal(other), await refusal(randomUUID()));
          } finally {
            await app.close();
          }
        },
        LINEAGE_INSTALL_VOLUME,
      );
    },
  );
}

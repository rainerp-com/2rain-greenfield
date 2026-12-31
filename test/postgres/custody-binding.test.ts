// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import {
  compositionRelationTargets,
  loadSurfaceComposition,
  renderCompositionChildren,
  renderCompositionFields,
} from '../../apps/web/src/surface-composition.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  custodyApplication,
  custodySources,
} from '../helpers/custody-fixture.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'two declared record types expose the outstanding unit beside its dated events',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'custody-binding',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'custody-binding';
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          compiledApplication: custodyApplication(),
          databaseUrl,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          migrationsDirectory,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          tenantSlug,
        });
        try {
          t.diagnostic('installed the custody release');
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const party = (
            await world.create('custom_partner', { name: 'Workshop' })
          ).recordId;
          const kind = (
            await world.create('custom_rack_kind', { measure: 'each' })
          ).recordId;
          const field = (local: string) =>
            'northstar.app:field.custom_' + local;
          for (const source of custodySources) {
            const { name, header, holder, count, date, direction } = source;
            const local = 'custom_' + name;
            const parent =
              header !== name
                ? await world.create(
                    'custom_' + header,
                    { name: 'Arrival' },
                    { [holder]: party },
                  )
                : undefined;
            const make = (quantity: number, day: string, lot?: string) =>
              world.create(
                local,
                {
                  name: 'Movement ' + day,
                  [count]: String(quantity),
                  [date]: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil: day + 'T10:00:00',
                    zone: 'UTC',
                  },
                },
                {
                  ...(parent
                    ? { waybill: parent.recordId }
                    : { [holder]: party }),
                  [source.kind]: kind,
                  ...(lot && { lot }),
                },
              );
            const input = (recordId: string) => ({
              recordId,
              expectedRevision: 1,
              arguments: {
                companyId: COMPANY,
                kindRevision: 1,
                ...(parent && { parentRevision: 1 }),
              },
            });
            const document = await make(3, '2026-11-01');
            const key = randomUUID(),
              request = input(document.recordId);
            const issued = await world.invoke(local + '_issue', request, {
              idempotencyKey: key,
            });
            assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
            t.diagnostic('issued ' + source.name);
            const replay = await world.invoke(local + '_issue', request, {
              idempotencyKey: key,
            });
            assert.equal(
              replay.trust?.invocationId,
              issued.trust?.invocationId,
            );
            const positions = await world.list(
              'northstar.app:query.custom_holding_list',
            );
            const position = positions.find(
              (p) => p.values[field('holding_direction')] === direction,
            );
            assert.ok(position);
            const history = () =>
              world.list('northstar.app:query.custom_handback_list', {
                parentScope: {
                  recordId: position.recordId,
                  relationId: 'northstar.app:relation.custom_handback_holding',
                },
              });
            const [lot] = await history();
            assert.ok(lot);
            const returned = await make(2, '2026-11-02', lot.recordId);
            const result = await world.invoke(
              local + '_return',
              input(returned.recordId),
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            const shown = await world.read('custom_holding', position.recordId);
            assert.equal(String(shown.values[field('holding_balance')]), '1');
            await runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => {
                const surface = readCompiledSurfaceManifest(view).surfaces.find(
                  (s) =>
                    s.surfaceId ===
                    'northstar.app:surface.custom_holding_detail',
                );
                assert.ok(surface);
                const record = await runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: surface.dataSourceQueryId,
                  arguments: {
                    recordId: position.recordId,
                    includeArchived: false,
                    'northstar.app:parameter.custom_holding_get_legal_entity_scope':
                      COMPANY,
                    relationTargets: [
                      ...compositionRelationTargets(view, surface),
                    ],
                  },
                });
                assert.ok(record.records[0]);
                const data = await loadSurfaceComposition(
                  view,
                  surface,
                  record.records[0],
                  '/record',
                  COMPANY,
                  runtime,
                );
                assert.equal(data.fieldsFailed, false);
                assert.match(
                  renderCompositionFields(surface, data),
                  /<dt>Outstanding<\/dt><dd><a data-total-opens href="[^"]*custom_holding_balance">1<\/a><\/dd>/u,
                );
                assert.deepEqual(
                  data.children[0]?.rows.map(
                    (r) => r.record.values[field('handback_action')],
                  ),
                  ['issue', 'return'],
                );
                assert.match(
                  renderCompositionChildren(data, surface, view),
                  /Dated history/u,
                );
              },
            );
            if (source.name === 'dispatch') {
              const operationId =
                'northstar.app:operation.custom_dispatch_issue';
              const keys: string[] = [];
              const refused = {
                code: 'SEMANTIC_OPERATION_INPUT_INVALID',
                message: 'custody.unavailable',
              };
              await runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                async (view) => {
                  for (const channel of [
                    'UI',
                    'AGENT',
                    'WORKFLOW',
                    'IMPORT',
                  ] as const) {
                    const idempotencyKey = randomUUID();
                    keys.push(idempotencyKey);
                    const forged = {
                      ...request,
                      arguments: {
                        ...request.arguments,
                        actorId: randomUUID(),
                      },
                    };
                    const confirmationGrant =
                      runtime.operationMediation.issueConfirmationGrant(
                        view,
                        operationId,
                        forged,
                      );
                    await assert.rejects(
                      runtime.operationGateway.invoke(
                        view,
                        {
                          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                          operationId,
                          input: forged,
                          confirmationGrant,
                          idempotencyKey,
                        },
                        runtime.operationMediation.issueInvocation(
                          view,
                          channel,
                        ),
                      ),
                      refused,
                    );
                  }
                },
              );
              const secondCompany = randomUUID();
              const createdCompany = await world.invoke('legal_entity_create', {
                recordId: secondCompany,
                relations: {},
                values: {
                  'northstar.app:field.legal_entity_name': 'Other workshop',
                  'northstar.app:field.legal_entity_code': 'CUSTB',
                  'northstar.app:field.legal_entity_is_default': false,
                  'northstar.app:field.legal_entity_status':
                    'northstar.app:option.legal_entity_status_active',
                },
              });
              assert.equal(createdCompany.outcome, 'succeeded');
              const pairs: ReadonlyArray<readonly [string, string]> = [
                [secondCompany, request.recordId],
                [secondCompany, randomUUID()],
                [randomUUID(), request.recordId],
              ];
              for (const [other, recordId] of pairs) {
                const key = randomUUID();
                keys.push(key);
                await assert.rejects(
                  world.invoke(
                    local + '_issue',
                    {
                      ...request,
                      recordId,
                      arguments: { ...request.arguments, companyId: other },
                    },
                    { idempotencyKey: key },
                  ),
                  refused,
                );
              }
              const receipts = await pool.query(
                'SELECT 1 FROM platform.semantic_operation_receipts WHERE idempotency_key=ANY($1::uuid[])',
                [keys],
              );
              assert.equal(receipts.rowCount, 0);
            }
            const events = (await history()).map((row) => ({
              action: row.values[field('handback_action')],
              date: row.values[field('handback_occurred')],
              actor: row.values[field('handback_recorder')],
            }));
            assert.equal(events.length, 2);
            for (const [action, day] of [
              ['issue', '01'],
              ['return', '02'],
            ]) {
              const event = events.find((e) => e.action === action);
              assert.ok(event?.actor);
              assert.equal(
                (event.date as { instant: string }).instant,
                '2026-11-' + day + 'T10:00:00.000Z',
              );
            }
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

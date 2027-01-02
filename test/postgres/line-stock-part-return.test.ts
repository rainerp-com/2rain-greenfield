// postgres-suite: postgres-322 (estimate 126 s)
/**
 * RETURN-PART-1, slice 2: an owner-built order of 6 takes 6 from stock and puts
 * 2 back, then the rest. Every reader counts the quantity: planning demand, the
 * line's own shipped figure, the next Take, and the record's page, which keeps
 * saying that parts are still out. The design is the one Customize makes, with
 * its return given lines by a test helper; Customize does not write that yet.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { itemFlowsOf } from '../../packages/canonical-model/src/item-flow.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  deriveLineStockIds,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import {
  createComposedApplicationRuntime,
  parseCompiledApplication,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { lineStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import { readReservationLineFigures } from '../../packages/postgres-provider/src/reservation-line-figures.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { projectionPayload } from '../compiler/helpers.js';
import { receivePricedStock } from '../helpers/builder-priced-receipt.js';
import { stockCount } from '../helpers/change-count.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withPartReturns } from '../helpers/part-return-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const source = 'custom_outgoing_requests';
const entity = ns + 'entity.' + source;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Json = Record<string, unknown>;

function design() {
  const drafted = CustomizationPatchSchema.parse(
    draftLinkedDocument(
      firstPartyAuthored,
      ns + 'entity.location',
      'Outgoing requests',
      'number',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: ns + 'entity.party' },
        reference: { label: 'Product', target: ns + 'entity.item' },
        stock: 'demandAndTakeWithCost',
      },
    ),
  ) as Json;
  const members = drafted.patches as Json[];
  const at = members.findIndex((m) => m.kind === 'declareLineStock');
  const change = CustomizationPatchSchema.parse({
    ...drafted,
    patches: [
      ...members.slice(0, at),
      {
        kind: 'declareJournalCostObject',
        entityId: entity,
        scope: 'line',
        relationId: ns + 'relation.custom_journal_outgoing_request',
        operationId: ns + 'operation.bookkeeping_draft_post',
      },
      { ...members[at], costObjectLink: 'record' },
      ...members.slice(at + 1),
    ],
  });
  const applied = applyCustomizationPatches(
    firstPartyAuthored,
    [preparePatchForRecording(change)],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const ids = deriveLineStockIds(entity + '_lines');
  const quantity = (applied.authored.fields as Json[]).find(
    (f) =>
      f.fieldId ===
      ids.slipLineEntityId.replace(':entity.', ':field.') + '_quantity',
  )!;
  return withPartReturns(
    applied.authored,
    entity + '_lines',
    Number((quantity.fieldType as Json).scale),
  );
}

test(
  'an order of 6 with 2 put back needs 2 again, everywhere it is counted',
  { timeout: 600_000 },
  async (t) => {
    const authored = design();
    const compiledApplication = rentalApplication(
      authored as never,
      customPermissionBindings(authored),
    );
    const storage = projectionPayload<StorageTargetPayloadV1>(
      parseCompiledApplication(compiledApplication).application.compiled,
      PROJECTION_FAMILY_IDS.storageTarget,
    );
    const stock = deriveLineStockIds(entity + '_lines');
    await withEphemeralPostgres(
      'line-stock-part-return',
      async ({ pool, connection }) => {
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          tenantSlug: 'line-stock-part-return',
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          queryPolicyNarrowing: 'none',
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          const world = worldOver(runtime, String(connection.database));
          const scope = await runtime.entry.run(manager, async (v) => [
            v.tenantId,
            v.environmentId,
            COMPANY,
          ]);
          for (const sql of [
            "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
            'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
          ])
            await pool.query(sql, scope);
          const made = async (local: string, values: Json) => {
            const recordId = randomUUID();
            const r = await world.invoke(local + '_create', {
              recordId,
              relations: {},
              values: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [
                  `${ns}field.${local}_${k}`,
                  v,
                ]),
              ) as never,
            });
            assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
            return recordId;
          };
          const location = await made('location', {
            code: 'MAIN',
            name: 'Main',
            type: ns + 'option.warehouse',
          });
          const customer = await made('party', {
            number: 'C-01',
            name: 'Account A',
            contact_summary: 'Agreed terms',
          });
          const product = await made('item', {
            sku: 'UNIT-1',
            name: 'Sample',
            base_unit: 'EA',
          });
          await receivePricedStock(world, product, location);
          const { recordId } = await world.create(
            source,
            { name: 'Job 1', currency: 'CAD' },
            { customer, location },
          );
          const { recordId: line } = await world.create(
            source + '_lines',
            {
              line_number: '1',
              description: 'Part',
              requested: '6',
              charge: '33.06',
            },
            { parent: recordId, product },
          );
          const opened = await world.invoke(source + '_action_open', {
            recordId,
            expectedRevision: 1,
          });
          assert.equal(opened.outcome, 'succeeded');

          const post = async (operationId: string, id: string) => {
            const reviewed = await runtime.entry.run(manager, (view) =>
              runtime.operationGateway.prepareIssueConfirmation(
                view,
                operationId,
                id,
                COMPANY,
              ),
            );
            const result = await runtime.entry.run(manager, (view) =>
              runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: reviewed.review.input,
                  confirmationGrant: reviewed.grant,
                  idempotencyKey: randomUUID(),
                },
                runtime.operationMediation.issueInvocation(view, 'UI'),
              ),
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const take = async () => {
            const r = await world.invoke(
              stock.takeOperationId.slice((ns + 'operation.').length),
              { recordId },
            );
            assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
            return r.readBack!.recordId;
          };
          const table = (entityId: string) => {
            const found = storage.entities.find(
              (e) => e.entityId === entityId,
            )!;
            return {
              name: `north_star_module.${found.physicalTableName}`,
              column: (fieldId: string) =>
                found.columns.find((c) => c.canonicalFieldId === fieldId)!
                  .physicalName,
              link: (relationId: string) =>
                storage.relations.find((r) => r.relationId === relationId)!
                  .relationColumn.physicalName,
            };
          };
          const operation = (operationId: string) =>
            (authored.operations as Json[]).find(
              (o) => o.operationId === operationId,
            )!.documentPosting as {
              header: { entity: string };
              state: { field: string; from: string };
              roles: Record<string, string>;
              lines: Record<string, string>;
            };
          const issue = operation(stock.issueOperationId);
          const back = operation(stock.returnOperationId);
          const hostOfReturn = (
            (authored.operations as Json[]).find(
              (o) => o.operationId === stock.takeOperationId,
            )!.lineStock as { return: { host: string } }
          ).return.host;
          const local = (id: string) => id.split(/:[a-z]+\./u)[1]!;
          /** A return made by hand; readied as the draft step will ready it. */
          const putBack = async (slip: string, quantity?: string) => {
            const id = randomUUID();
            const created = await world.invoke(
              local(back.header.entity) + '_create',
              {
                recordId: id,
                legalEntityId: COMPANY,
                values: {
                  [back.header.entity.replace(':entity.', ':field.') + '_name']:
                    'Return',
                  [back.roles.effectiveAt!]: new Date().toISOString(),
                },
                relations: {
                  [back.roles.originalIssue!]: slip,
                  [hostOfReturn]: recordId,
                },
              },
            );
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            if (quantity !== undefined) {
              const slipLines = table(stock.slipLineEntityId);
              const {
                rows: [slipLine],
              } = await pool.query<{ id: string }>(
                `SELECT record_id AS id FROM ${slipLines.name} WHERE ${slipLines.link(issue.lines.relation!)}=$1`,
                [slip],
              );
              const lineCreated = await world.invoke(
                local(back.lines.entity!) + '_create',
                {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [back.lines.entity!.replace(':entity.', ':field.') +
                    '_line_number']: '1',
                    [back.lines.quantity!]: quantity,
                  },
                  relations: {
                    [back.lines.relation!]: id,
                    [back.lines.originalLine!]: slipLine!.id,
                  },
                },
              );
              assert.equal(lineCreated.outcome, 'succeeded');
            }
            const headers = table(back.header.entity);
            await pool.query(
              `UPDATE ${headers.name} SET ${headers.column(back.state.field)}=$1 WHERE record_id=$2`,
              [back.state.from, id],
            );
            await post(stock.returnOperationId, id);
          };

          const flow = itemFlowsOf(authored).find(
            (f) => f.settledStockOperationId === stock.takeOperationId,
          )!;
          const demand = async () => {
            const result = await runtime.entry.run(manager, (view) =>
              runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: ns + 'query.item_stock_list',
                arguments: {
                  includeArchived: false,
                  [ns + 'parameter.item_stock_list_legal_entity_scope']:
                    COMPANY,
                  list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 10,
                    relationLabels: [],
                    schemaVersion: 'northstar.shared-list-query/v1',
                    search: '',
                    sort: [],
                    figures: {
                      sums: [
                        {
                          figureId: flow.figureId,
                          rows: {
                            matchThrough: 'relation',
                            matchFieldId: flow.itemRelationId,
                            quantityFieldId: flow.quantityFieldId,
                            queryId: flow.lineQueryId,
                          },
                          within: {
                            fieldId: flow.stateFieldId,
                            queryId: flow.recordQueryId,
                            relationId: flow.parentRelationId,
                            values: [...flow.states],
                          },
                          sum: 'remaining',
                          settledStockOperationId: stock.takeOperationId,
                        },
                      ],
                    },
                  },
                },
              }),
            );
            const row = result.records.find((r) => r.recordId === product);
            assert.ok(row, JSON.stringify(result));
            return Number(row.values[flow.figureId]);
          };
          const shipped = async () => {
            const result = await runtime.entry.run(manager, async (view) => {
              const read = async (local_: string, id: string) =>
                (await world.read(local_, id)).revision;
              return readReservationLineFigures({
                gateway: runtime.queryGateway,
                view,
                release: {
                  releaseId: view.release.releaseId,
                  contentHash: view.release.contentHash,
                  storage,
                },
                lines: flow.parentRelationId,
                line: {
                  releaseId: view.release.releaseId,
                  legalEntityId: COMPANY,
                  orderId: recordId,
                  orderRevision: await read(source, recordId),
                  lineId: line,
                  lineRevision: await read(source + '_lines', line),
                  itemId: product,
                  locationId: location,
                  unit: 'EA',
                  quantity: '6',
                  availability: 'notEvaluated',
                },
                queryPolicyNarrowing: 'none',
              });
            });
            assert.equal(
              result.shipped.status,
              'available',
              JSON.stringify(result),
            );
            return result.shipped.status === 'available'
              ? result.shipped.quantity
              : '';
          };
          const missing = async () => {
            const page = (await world.read(source, recordId))
              .costObjectProfitAndLoss;
            assert.ok(page?.status === 'available', JSON.stringify(page));
            return page.partsNotIncluded;
          };
          const counted = async () => [
            await demand(),
            await shipped(),
            await missing(),
          ];

          // BATCH-254: the figures on the record's own page (TAKE-QUANTITY-1).
          const shownFigures = async () => {
            const [figures] = await runtime.entry.run(manager, (view) =>
              lineStockPositionRead(runtime.queryGateway)(view, COMPANY, {
                entityId: entity,
                recordId,
              }),
            );
            assert.ok(figures?.status === 'ready', JSON.stringify(figures));
            assert.equal(figures.strays, false, 'a returned line is no stray');
            return figures.lines.map((l) => [
              l.ordered,
              l.taken,
              l.putBack,
              l.owed,
            ]);
          };

          const out = await stockCount(pool, {
            tenant: scope[0]!,
            environment: scope[1]!,
            company: COMPANY,
            entity,
            line: entity + '_lines',
            take: stock.takeOperationId,
          });
          assert.deepEqual(await counted(), [6, '0', 0], 'nothing taken');
          const slip = await take();
          const waiting = await out();
          await post(stock.issueOperationId, slip);
          assert.deepEqual(await counted(), [0, '6', 1], 'all taken');
          const taken = await out();
          let partlyBack: bigint | null | undefined;
          let onTwoSlips: bigint | null | undefined;
          let secondSlip: string | undefined;

          await t.test(
            '2 of 6 back: 2 are needed again, 4 are out',
            async () => {
              await putBack(slip, '2');
              partlyBack = await out();
              assert.deepEqual(await counted(), [2, '4', 1]);
              assert.deepEqual(
                await shownFigures(),
                [['6', '6', '2', '2']],
                'the page counted a part put back as the whole slip',
              );
            },
          );
          await t.test('the next Take prepares exactly the 2', async () => {
            const next = await take();
            secondSlip = next;
            const lines = table(stock.slipLineEntityId);
            const { rows } = await pool.query<{ quantity: string }>(
              `SELECT trim_scale(${lines.column(issue.roles.quantity!)})::text AS quantity FROM ${lines.name}
                WHERE ${lines.link(issue.lines.relation!)}=$1`,
              [next],
            );
            assert.deepEqual(rows, [{ quantity: '2' }]);
            await post(stock.issueOperationId, next);
            onTwoSlips = await out();
            assert.deepEqual(await counted(), [0, '6', 2]);
            assert.deepEqual(await shownFigures(), [['6', '8', '2', '0']]);
          });
          await t.test(
            'a return without lines brings back all that is still out',
            async () => {
              await putBack(slip);
              assert.deepEqual(await counted(), [4, '2', 1]);
              assert.deepEqual(await shownFigures(), [['6', '8', '6', '4']]);
              const { rows } = await pool.query<{ quantity: string }>(
                `SELECT trim_scale(m.quantity_delta)::text AS quantity FROM platform.inventory_movement_facts m
                   JOIN platform.inventory_movement_facts i ON i.movement_id=m.reversal_of_movement_id
                  WHERE i.source_record_id=$1 ORDER BY m.recorded_at`,
                [slip],
              );
              assert.deepEqual(rows, [{ quantity: '2' }, { quantity: '4' }]);
            },
          );
          await t.test(
            'stock still out counts the original line once within its company',
            async () => {
              assert.equal(waiting, 0n, 'a prepared slip moved stock');
              assert.equal(taken, 1n, 'the taken slip disappeared');
              assert.equal(
                partlyBack,
                1n,
                'a part return closed the entire line',
              );
              assert.equal(
                onTwoSlips,
                1n,
                'two slips counted the same line twice',
              );
              assert.equal(
                await out(),
                1n,
                'a whole return also cleared a different slip',
              );
              const other = await made('legal_entity', {
                code: 'OUT-B',
                name: 'Second company',
                is_default: false,
                status: ns + 'option.legal_entity_status_active',
              });
              assert.equal(
                await out({ company: other }),
                0n,
                'another company inherited the stock',
              );
              assert.ok(secondSlip);
              // Ask against deliberately inconsistent copies on the owner's
              // connection. Roll each probe back without changing any fact.
              const refuseBrokenCopy = async (
                sql: string,
                id: string,
                reason: string,
              ) => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  const result = await client.query(sql, [...scope, id]);
                  assert.equal(result.rowCount, 1);
                  assert.equal(await out({}, client), null, reason);
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              };
              const entries = table(stock.slipLineEntityId);
              const owner = table(entity);
              await refuseBrokenCopy(
                `UPDATE ${entries.name} SET ${entries.column(issue.roles.quantity!)}=3
                 WHERE (tenant_id,environment_id,legal_entity_id,${entries.link(issue.lines.relation!)})=($1,$2,$3,$4)`,
                secondSlip,
                'a slip that disagreed with the movement supplied a count',
              );
              await refuseBrokenCopy(
                `UPDATE ${owner.name} SET archived_at=now()
                 WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)`,
                recordId,
                'a missing original record supplied a count',
              );
              const returned = table(back.lines.entity!);
              await refuseBrokenCopy(
                `UPDATE ${returned.name} SET ${returned.column(back.lines.quantity!)}=7
                 WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
                   AND ${returned.link(back.lines.originalLine!)} IN (
                     SELECT record_id FROM ${entries.name}
                      WHERE (tenant_id,environment_id,legal_entity_id,${entries.link(issue.lines.relation!)})=($1,$2,$3,$4))`,
                slip,
                'a return larger than its original quantity supplied a count',
              );
              assert.equal(await out(), 1n);
              await putBack(secondSlip, '2');
              assert.equal(
                await out(),
                0n,
                'stock stayed out after both slips were back',
              );
            },
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

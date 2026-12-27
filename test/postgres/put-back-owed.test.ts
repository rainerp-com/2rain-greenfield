// postgres-suite: postgres-449 (estimate 182 s)
/**
 * RETURN-PART-2, review round 1 (defect 1): "No, they are no longer owed"
 * closes only what that return really left owed, never goods the order did not
 * owe. The page, planning demand, the line's own shipped figure and the next
 * Take must all give the figures of the table below, which was worked out by
 * hand: out = taken - back; "No" closes what is owed after it, at most what
 * came back; a lowered line gives up what it closed beyond ordered - out.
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
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { projectionPayload } from '../compiler/helpers.js';
import { receivePricedStock } from '../helpers/builder-priced-receipt.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ns = 'northstar.app:';
const source = 'custom_outgoing_requests';
const entity = ns + 'entity.' + source;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Json = Record<string, unknown>;

type Step =
  | { readonly ordered: string }
  /** TAKEN-LINE-1: below what is out, as lines from before that rule are. */
  | { readonly wasLowered: string }
  | { readonly take: string }
  | { readonly back: string; readonly again: boolean };
/** Ordered, taken, put back, not sent again, still owed. */
type Row = readonly [string, string, string, string, string];

const PATHS: Readonly<Record<string, readonly (readonly [Step, Row])[]>> = {
  'the order is lowered first, then the goods come back': [
    [{ take: '7' }, ['7', '7', '0', '0', '0']],
    [{ wasLowered: '5' }, ['5', '7', '0', '0', '-2']],
    // The order owed nothing: 5 ordered, 5 out. "No" closes nothing.
    [{ back: '2', again: false }, ['5', '7', '2', '0', '0']],
    [{ ordered: '6' }, ['6', '7', '2', '0', '1']],
    [{ ordered: '7' }, ['7', '7', '2', '0', '2']],
    [{ take: '2' }, ['7', '9', '2', '0', '0']],
  ],
  'the goods come back first, then the order is lowered': [
    [{ take: '7' }, ['7', '7', '0', '0', '0']],
    [{ back: '2', again: false }, ['7', '7', '2', '2', '0']],
    [{ ordered: '5' }, ['5', '7', '2', '0', '0']],
    [{ ordered: '6' }, ['6', '7', '2', '0', '1']],
    [{ ordered: '7' }, ['7', '7', '2', '0', '2']],
  ],
  'different answers, and a raise between two returns': [
    [{ take: '7' }, ['7', '7', '0', '0', '0']],
    [{ back: '2', again: false }, ['7', '7', '2', '2', '0']],
    [{ ordered: '8' }, ['8', '7', '2', '2', '1']],
    [{ back: '1', again: true }, ['8', '7', '3', '2', '2']],
    [{ back: '1', again: false }, ['8', '7', '4', '3', '2']],
    [{ ordered: '6' }, ['6', '7', '4', '3', '0']],
    // 3 are out: of 5 ordered only 2 can still be closed.
    [{ ordered: '5' }, ['5', '7', '4', '2', '0']],
    [{ ordered: '7' }, ['7', '7', '4', '2', '2']],
  ],
  'only a part of what comes back was still owed': [
    [{ take: '7' }, ['7', '7', '0', '0', '0']],
    [{ wasLowered: '6' }, ['6', '7', '0', '0', '-1']],
    [{ back: '2', again: false }, ['6', '7', '2', '1', '0']],
    [{ ordered: '7' }, ['7', '7', '2', '1', '1']],
  ],
};

const applied = applyCustomizationPatches(
  firstPartyAuthored,
  [
    preparePatchForRecording(
      CustomizationPatchSchema.parse(
        draftLinkedDocument(
          firstPartyAuthored,
          ns + 'entity.location',
          'Outgoing requests',
          'number',
          {
            linesLabel: 'Entries',
            valueLabel: 'Requested',
            headerReference: { label: 'Customer', target: ns + 'entity.party' },
            reference: { label: 'Product', target: ns + 'entity.item' },
            stock: 'demandAndTakeWithCost',
            partReturns: true,
          },
        ),
      ),
    ),
    // This design's lines change only in Draft; its owner lets it go back.
    preparePatchForRecording(
      CustomizationPatchSchema.parse({
        kind: 'extendLifecycle',
        entity,
        states: [],
        transitions: [{ label: 'Reopen', from: 'Open', to: 'Draft' }],
      }),
    ),
  ],
  undefined,
  true,
);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const { authored } = applied;

test(
  'RETURN-PART-2: "No" closes only what the return left owed, everywhere it is counted',
  { timeout: 600_000 },
  async (t) => {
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
      'put-back-owed',
      async ({ pool, connection }) => {
        const runtime = await createComposedApplicationRuntime({
          compiledApplication,
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          tenantSlug: 'put-back-owed',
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
          const succeeded = (r: Awaited<ReturnType<typeof world.invoke>>) => {
            assert.equal(r.outcome, 'succeeded', JSON.stringify(r));
            return r.readBack!;
          };
          const press = (operationId: string, input: Json) =>
            world.invoke(
              operationId.slice((ns + 'operation.').length),
              input as Record<string, ImmutableJsonValue>,
            );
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
          const issue = (authored.operations as Json[]).find(
            (o) => o.operationId === stock.issueOperationId,
          )!.documentPosting as { lines: Record<string, string> };
          const flow = itemFlowsOf(authored).find(
            (f) => f.settledStockOperationId === stock.takeOperationId,
          )!;

          const product = await made('item', {
            sku: 'UNIT-1',
            name: 'Sample',
            base_unit: 'EA',
          });
          await receivePricedStock(world, product, location, '60');
          /** What the orders before this one still ask of the same item. */
          let others = 0;
          const begin = async (name: string) => {
            const { recordId } = await world.create(
              source,
              { name },
              { customer, location },
            );
            const { recordId: line } = await world.create(
              source + '_lines',
              { line_number: '1', description: 'Part', requested: '7' },
              { parent: recordId, product },
            );
            succeeded(
              await world.invoke(source + '_action_open', {
                recordId,
                expectedRevision: 1,
              }),
            );
            const slips: string[] = [];
            const page = async (): Promise<Row> => {
              const [figures] = await runtime.entry.run(manager, (view) =>
                lineStockPositionRead(runtime.queryGateway)(view, COMPANY, {
                  entityId: entity,
                  recordId,
                }),
              );
              assert.ok(figures?.status === 'ready', JSON.stringify(figures));
              const [l] = figures.lines;
              return [
                l!.ordered,
                l!.taken,
                l!.putBack,
                l!.notAgain ?? '0',
                l!.owed,
              ];
            };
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
                      pageSize: 50,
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
              return Number(row.values[flow.figureId]) - others;
            };
            const shipped = async (quantity: string) => {
              const result = await runtime.entry.run(manager, async (view) =>
                readReservationLineFigures({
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
                    orderRevision: (await world.read(source, recordId))
                      .revision,
                    lineId: line,
                    lineRevision: (await world.read(source + '_lines', line))
                      .revision,
                    itemId: product,
                    locationId: location,
                    unit: 'EA',
                    quantity,
                    availability: 'notEvaluated',
                  },
                  queryPolicyNarrowing: 'none',
                }),
              );
              assert.ok(
                result.shipped.status === 'available',
                JSON.stringify(result.shipped),
              );
              return Number(result.shipped.quantity);
            };
            const move = async (local: string) =>
              succeeded(
                await world.invoke(`${source}_action_${local}`, {
                  recordId,
                  expectedRevision: (await world.read(source, recordId))
                    .revision,
                }),
              );
            const order = async (ordered: string) => {
              await move('reopen');
              succeeded(
                await world.invoke(source + '_lines_update', {
                  recordId: line,
                  expectedRevision: (await world.read(source + '_lines', line))
                    .revision,
                  patch: { [`${ns}field.${source}_lines_requested`]: ordered },
                }),
              );
              await move('open');
            };
            const draftBack = async (quantity: string, sendAgain: boolean) => {
              const lines = table(stock.slipLineEntityId);
              const { rows } = await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${lines.name} WHERE ${lines.link(issue.lines.relation!)}=$1`,
                [slips[0]],
              );
              return succeeded(
                await press(stock.putBackOperationId, {
                  recordId: slips[0]!,
                  quantities: [{ lineId: rows[0]!.id, quantity }],
                  sendAgain,
                }),
              ).recordId;
            };
            const run = async (step: Step) => {
              if ('ordered' in step) await order(step.ordered);
              else if ('wasLowered' in step) {
                // No door lowers it any more; the table's owner still can.
                await assert.rejects(order(step.wasLowered), {
                  code: 'LINE_STOCK_PARTS_OUT',
                });
                await move('open');
                const lines = table(entity + '_lines');
                await pool.query(
                  `UPDATE ${lines.name} SET ${lines.column(`${ns}field.${source}_lines_requested`)}=$2::numeric, revision=revision+1 WHERE record_id=$1`,
                  [line, step.wasLowered],
                );
              } else if ('take' in step) {
                // Take offers all that is owed: the slip says how much.
                const slip = succeeded(
                  await press(stock.takeOperationId, { recordId }),
                ).recordId;
                slips.push(slip);
                const lines = table(stock.slipLineEntityId);
                const { rows } = await pool.query<{ quantity: string }>(
                  `SELECT trim_scale(${lines.column(`${stock.slipLineEntityId.replace(':entity.', ':field.')}_quantity`)})::text AS quantity
                     FROM ${lines.name} WHERE ${lines.link(issue.lines.relation!)}=$1`,
                  [slip],
                );
                assert.deepEqual(
                  rows.map((r) => r.quantity),
                  [step.take],
                  'Take offers another quantity than is owed',
                );
                await post(stock.issueOperationId, slip);
              } else
                await post(
                  stock.returnOperationId,
                  await draftBack(step.back, step.again),
                );
            };
            others += (await demand()) - 7;
            return {
              recordId,
              line,
              page,
              demand,
              shipped,
              order,
              draftBack,
              run,
            };
          };

          for (const [name, path] of Object.entries(PATHS))
            await t.test(name, async () => {
              const o = await begin(name.slice(0, 40));
              const said: unknown[] = [];
              const right: unknown[] = [];
              for (const [step, row] of path) {
                await o.run(step);
                const [ordered, , , , owed] = row;
                const page = await o.page();
                said.push([
                  JSON.stringify(step),
                  page.join(' '),
                  await o.demand(),
                  await o.shipped(ordered),
                ]);
                right.push([
                  JSON.stringify(step),
                  row.join(' '),
                  Math.max(Number(owed), 0),
                  // What the line needs no more of: ordered less what is owed.
                  Number(ordered) - Number(owed),
                ]);
              }
              assert.deepEqual(
                said,
                right,
                'a return closed goods the order did not owe',
              );
            });

          await t.test(
            'drafted before the order changes and confirmed after: what is owed then decides',
            async () => {
              const o = await begin('DRAFTED');
              await o.run({ take: '7' });
              const back = await o.draftBack('2', false);
              // By every door the lines wait for the return.
              await assert.rejects(
                o.order('5'),
                /is waiting\. Take or discard it before/u,
              );
              // Changed all the same (here by the table's owner): the return
              // counts what the order says when it is confirmed.
              const lines = table(entity + '_lines');
              await pool.query(
                `UPDATE ${lines.name} SET ${lines.column(`${ns}field.${source}_lines_requested`)}=5, revision=revision+1 WHERE record_id=$1`,
                [o.line],
              );
              await post(stock.returnOperationId, back);
              assert.deepEqual(
                await o.page(),
                ['5', '7', '2', '0', '0'],
                'a return closed goods the order did not owe',
              );
              await o.run({ ordered: '7' });
              assert.deepEqual(await o.page(), ['7', '7', '2', '0', '2']);
              assert.equal(await o.demand(), 2);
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

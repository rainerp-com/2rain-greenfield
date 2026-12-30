// postgres-suite: postgres-176 (estimate 448 s)
/**
 * BUILTIN-LINKS-2 on PostgreSQL, through the Customize service a person uses.
 * Every change is drafted from the live catalog (the choice the screen form
 * and the AI drafter submit), approved and activated, then used:
 *
 * - Drop ship: "Order from supplier" on a sales order raises one draft
 *   purchase order through the purchase order's own create, in the sales
 *   order's company, its two lines copied (item and quantity; no price). A
 *   second press raises nothing. A line in another unit than its item
 *   refuses the press, naming the line, and nothing is created (review S1).
 * - The party rule: a sales order linked to its own customer's agreement is
 *   kept; one linked to ANOTHER customer's agreement in the same company is
 *   refused, and so is an edit that moves a linked order to another
 *   customer. Nothing is stored.
 * - A purchase order's link to another company's agreement is refused by the
 *   runtime's company lookup (review item 3).
 * - Without the agreement read grant, the linked agreement's values are
 *   never shown: the sales order list carries no agreement value, and the
 *   party rule cannot read the agreement, so the write is refused rather
 *   than answered.
 *
 * "Agreement" and "drop ship" are test names only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { draftDocumentGeneration } from '../../packages/customization/src/index.js';
import { fieldComparisonValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { NAMES } from '../agent/arrange.js';
import { COMPANY, seededId, worldOver } from '../agent/agent-world.js';
import {
  DROP,
  LINKS as L,
  PARTY_RULE_INPUT,
  dropShipChoice,
  dropShipField,
  linkTypes,
  salesOrderAgreementLink,
} from '../helpers/builtin-links-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app:';
const c = L.custom;
const a = L.app;
const local = (operationId: string) => operationId.split(':operation.')[1]!;
const outcomeText = (promise: Promise<unknown>) =>
  promise.then(
    (result) => JSON.stringify(result),
    (error: unknown) =>
      `${String((error as { code?: string }).code)} ${String(error)}`,
  );

test(
  'BUILTIN-LINKS-2: a sales order raises a drop-ship purchase order; an order cannot link to another customer’s agreement; a linked value needs its read grant',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'builtin-links-2',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'builtin-links-2',
        };
        const app = await startComposedApplication({
          ...options,
          port: 0,
          seedProfile: 'distributor',
        });
        const customer = seededId(NAMES.lethbridge);
        const otherCustomer = seededId(NAMES.cascade);
        const supplier = seededId(NAMES.cascade);
        const item = seededId(NAMES.notebook);
        const opened = await openCustomizeService(options);
        try {
          const ship = async (change: unknown) => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            const activated = await opened.service.activate(drafted.patchId);
            assert.equal(activated.status, 'activated');
          };
          await ship(linkTypes());
          await ship({
            kind: 'changeSet',
            patches: [
              salesOrderAgreementLink(),
              { ...salesOrderAgreementLink(), entity: L.purchaseOrder },
              dropShipField(),
            ],
          });
          const live = await opened.service.targets();
          await ship(
            draftDocumentGeneration(
              live.documentGenerations!,
              dropShipChoice(),
            ),
          );

          const world = worldOver(app.runtime, String(connection.database));
          const succeeded = (result: {
            outcome: string;
            readBack?: { recordId: string; revision: number } | null;
          }) => {
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const companyB = randomUUID();
          succeeded(
            await world.invoke('legal_entity_create', {
              recordId: companyB,
              relations: {},
              values: {
                [`${NS}field.legal_entity_name`]: 'Second company',
                [`${NS}field.legal_entity_code`]: 'BLKC',
                [`${NS}field.legal_entity_is_default`]: false,
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
              },
            }),
          );

          // Storage, read as the test owner (never through the runtime).
          const plan = (
            await pool.query<{
              plan: {
                entities: {
                  entityId: string;
                  physicalTableName: string;
                  legalEntity?: { column: string };
                  columns: { canonicalFieldId: string; physicalName: string }[];
                }[];
                relations: {
                  relationId: string;
                  relationColumn: { physicalName: string };
                }[];
              };
            }>(
              `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
                 JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
                 JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                  AND blob.artifact_kind = 'projectionChunk'
                WHERE p.tenant_id = $1
                  AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
              [app.runtime.identity.tenantId],
            )
          ).rows[0]!.plan;
          const table = (entityId: string) =>
            plan.entities.find((e) => e.entityId === entityId)!;
          const tableName = (entityId: string) =>
            `north_star_module.${escapeIdentifier(table(entityId).physicalTableName)}`;
          const col = (entityId: string, fieldId: string) =>
            escapeIdentifier(
              table(entityId).columns.find(
                (x) => x.canonicalFieldId === fieldId,
              )!.physicalName,
            );
          const stateCol = (entityId: string) =>
            escapeIdentifier(
              table(entityId).columns.find((x) =>
                x.canonicalFieldId.startsWith(`${NS}derived_state_field.`),
              )!.physicalName,
            );
          const rel = (relationId: string) =>
            escapeIdentifier(
              plan.relations.find((r) => r.relationId === relationId)!
                .relationColumn.physicalName,
            );
          const companyCol = (entityId: string) =>
            escapeIdentifier(table(entityId).legalEntity!.column);
          const countOf = async (entityId: string) =>
            Number(
              (
                await pool.query<{ n: string }>(
                  `SELECT count(*)::text AS n FROM ${tableName(entityId)} WHERE tenant_id = $1`,
                  [app.runtime.identity.tenantId],
                )
              ).rows[0]!.n,
            );

          const agreement = async (
            name: string,
            company: string,
            customerId = customer,
          ) =>
            succeeded(
              await world.invoke('custom_agreement_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: {
                  [c('agreement_name')]: name,
                  [c('agreement_customer_id')]: customerId,
                  [c('agreement_currency_code')]: 'CAD',
                },
                relations: {},
              }),
            );
          const salesOrder = (
            agreementId: string | null,
            extra: Record<string, string> = {},
          ) =>
            world.invoke('sales_order_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [a('sales_order_customer_party_id')]: customer,
                [a('sales_order_currency')]: 'CAD',
                [a('sales_order_order_date')]: new Date().toISOString(),
                [a('sales_order_notes')]: 'Drop ship to the site',
                ...extra,
              },
              relations: agreementId
                ? { [L.salesOrderAgreement]: agreementId }
                : {},
            });

          await t.test(
            'drop ship: a sales order raises one draft purchase order with its lines in its own company; a second press raises nothing',
            async () => {
              let order = succeeded(
                await salesOrder(null, { [DROP.supplierField]: supplier }),
              );
              for (const [n, quantity] of [
                ['1', '5'],
                ['2', '3'],
              ] as const)
                succeeded(
                  await world.invoke('sales_order_line_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [a('sales_order_line_line_number')]: n,
                      [a('sales_order_line_item_id')]: item,
                      [a('sales_order_line_ordered_quantity')]: quantity,
                      [a('sales_order_line_unit_id')]: 'EA',
                      [a('sales_order_line_unit_price')]: '12.50',
                    },
                    relations: { [DROP.salesLines]: order.recordId },
                  }),
                );
              order = await world.read('sales_order', order.recordId);
              const purchases = await countOf(L.purchaseOrder);
              const press = () =>
                world.invoke(
                  local(DROP.operation),
                  {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                  },
                  { actor: 'manager', idempotencyKey: randomUUID() },
                );
              const pressed = await press();
              succeeded(pressed as never);
              const raised = (
                pressed as unknown as { capabilityResult: { raised: string[] } }
              ).capabilityResult.raised;
              assert.equal(raised.length, 1);
              assert.equal(await countOf(L.purchaseOrder), purchases + 1);
              const made = (
                await pool.query<Record<string, string | null>>(
                  `SELECT ${stateCol(L.purchaseOrder)}::text AS state,
                          ${col(L.purchaseOrder, a('purchase_order_supplier_party_id'))}::text AS supplier,
                          ${col(L.purchaseOrder, a('purchase_order_notes'))} AS notes,
                          ${companyCol(L.purchaseOrder)}::text AS company
                     FROM ${tableName(L.purchaseOrder)}
                    WHERE tenant_id = $1 AND record_id = $2`,
                  [app.runtime.identity.tenantId, raised[0]],
                )
              ).rows[0]!;
              assert.ok(
                made.state?.endsWith('purchase_order_draft'),
                made.state ?? '',
              );
              assert.deepEqual(
                [made.supplier, made.notes, made.company],
                [supplier, 'Drop ship to the site', COMPANY],
              );
              const lineTable = 'northstar.app:entity.purchase_order_line';
              const lines = (
                await pool.query<Record<string, string | null>>(
                  `SELECT ${col(lineTable, a('purchase_order_line_item_id'))}::text AS item,
                          ${col(lineTable, a('purchase_order_line_ordered_quantity'))}::text AS quantity,
                          ${col(lineTable, a('purchase_order_line_unit_price'))}::text AS price,
                          ${companyCol(lineTable)}::text AS company
                     FROM ${tableName(lineTable)}
                    WHERE tenant_id = $1 AND ${rel(DROP.purchaseLines)} = $2
                    ORDER BY ${col(lineTable, a('purchase_order_line_line_number'))}`,
                  [app.runtime.identity.tenantId, raised[0]],
                )
              ).rows;
              assert.deepEqual(
                lines.map((x) => [x.item, Number(x.quantity), x.company]),
                [
                  [item, 5, COMPANY],
                  [item, 3, COMPANY],
                ],
              );
              assert.ok(
                lines.every((x) => x.price === null || Number(x.price) === 0),
                `the sale price never becomes the purchase cost: ${JSON.stringify(lines)}`,
              );
              assert.match(
                await outcomeText(press()),
                /Order from supplier: this record already raised one/u,
                'a second press raises no second purchase order',
              );
              assert.equal(await countOf(L.purchaseOrder), purchases + 1);
            },
          );

          await t.test(
            'a line in another unit than its item refuses the press, naming the line; nothing is created',
            async () => {
              // Review S1: the line's own create accepts a unit other than
              // the item's (a Raise, an import or an API write can save one);
              // the purchase order line counts in the item's own unit.
              let order = succeeded(
                await salesOrder(null, { [DROP.supplierField]: supplier }),
              );
              for (const [n, quantity, unit] of [
                ['1', '4', 'EA'],
                ['2', '2', 'CS'],
              ] as const)
                succeeded(
                  await world.invoke('sales_order_line_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [a('sales_order_line_line_number')]: n,
                      [a('sales_order_line_item_id')]: item,
                      [a('sales_order_line_ordered_quantity')]: quantity,
                      [a('sales_order_line_unit_id')]: unit,
                      [a('sales_order_line_unit_price')]: '12.50',
                    },
                    relations: { [DROP.salesLines]: order.recordId },
                  }),
                );
              order = await world.read('sales_order', order.recordId);
              const purchases = await countOf(L.purchaseOrder);
              const purchaseLines = await countOf(
                'northstar.app:entity.purchase_order_line',
              );
              const outcome = await outcomeText(
                world.invoke(
                  local(DROP.operation),
                  {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                  },
                  { actor: 'manager', idempotencyKey: randomUUID() },
                ),
              );
              assert.doesNotMatch(
                outcome,
                /"outcome":"succeeded"/u,
                'a line in another unit never raises a purchase order',
              );
              assert.match(
                outcome,
                /Line 2 is in CS; the line it raises is counted in the item's own unit, EA, and CS has no exact conversion to EA\. Nothing was raised\./u,
                'the refusal names the line and both units',
              );
              assert.equal(await countOf(L.purchaseOrder), purchases);
              assert.equal(
                await countOf('northstar.app:entity.purchase_order_line'),
                purchaseLines,
                'nothing is created',
              );
            },
          );

          await t.test(
            "the party rule: an order keeps its own customer's agreement; another customer's agreement in the same company is refused, on create and on an edit",
            async () => {
              // The rule goes live here: activation runs its proved examples
              // through the runtime, so a runtime that would not refuse the
              // violating example never lets the rule go live.
              const orderTarget = (
                await opened.service.targets()
              ).validationTargets!.find((v) => v.entityId === L.salesOrder)!;
              const live = await (async () => {
                const drafted = await opened.service.draft(
                  fieldComparisonValidationDraft(orderTarget, PARTY_RULE_INPUT),
                  'visualBuilder',
                );
                if (drafted.status !== 'drafted')
                  return JSON.stringify(drafted);
                await opened.service.approve(drafted.patchId);
                return String(
                  (await opened.service.activate(drafted.patchId)).status,
                );
              })().catch((error: unknown) => String(error));
              assert.equal(
                live,
                'activated',
                "the party rule goes live only when another customer's agreement is refused",
              );
              const mine = await agreement('AGR-10 mine', COMPANY);
              const theirs = await agreement(
                'AGR-11 another customer',
                COMPANY,
                otherCustomer,
              );
              const kept = succeeded(await salesOrder(mine.recordId));
              succeeded(await salesOrder(null));
              const orders = await countOf(L.salesOrder);
              assert.match(
                await outcomeText(salesOrder(theirs.recordId)),
                /This agreement belongs to another customer\./u,
                "a link to another customer's agreement is refused",
              );
              assert.equal(
                await countOf(L.salesOrder),
                orders,
                'nothing is stored',
              );
              assert.match(
                await outcomeText(
                  world.invoke('sales_order_update', {
                    recordId: kept.recordId,
                    expectedRevision: kept.revision,
                    patch: {
                      [a('sales_order_customer_party_id')]: otherCustomer,
                    },
                  }),
                ),
                /This agreement belongs to another customer\./u,
                'moving a linked order to another customer is refused',
              );
              const stored = (
                await pool.query<{ customer: string }>(
                  `SELECT ${col(L.salesOrder, a('sales_order_customer_party_id'))}::text AS customer
                     FROM ${tableName(L.salesOrder)} WHERE tenant_id = $1 AND record_id = $2`,
                  [app.runtime.identity.tenantId, kept.recordId],
                )
              ).rows[0]!.customer;
              assert.equal(stored, customer);
              // Review announce 4: an existing order linked later. The
              // built-in order's update takes no link (it is set at create;
              // Customize emits no set operation for it), so the write is
              // refused before any rule is read.
              const unlinked = succeeded(await salesOrder(null));
              const later = await outcomeText(
                world.invoke('sales_order_update', {
                  recordId: unlinked.recordId,
                  expectedRevision: unlinked.revision,
                  patch: { [a('sales_order_notes')]: 'Linked later' },
                  relations: { [L.salesOrderAgreement]: theirs.recordId },
                }),
              );
              assert.doesNotMatch(
                later,
                /"outcome":"succeeded"/u,
                "an existing order is never linked later to another customer's agreement",
              );
              assert.match(later, /operation input has unknown keys/u);
              const link = (
                await pool.query<{ link: string | null }>(
                  `SELECT ${rel(L.salesOrderAgreement)}::text AS link
                     FROM ${tableName(L.salesOrder)} WHERE tenant_id = $1 AND record_id = $2`,
                  [app.runtime.identity.tenantId, unlinked.recordId],
                )
              ).rows[0]!.link;
              assert.equal(link, null, 'nothing is stored');
            },
          );

          await t.test(
            "a purchase order's link to another company's agreement is refused by the runtime's company lookup",
            async () => {
              const theirs = await agreement('AGR-12 theirs', companyB);
              const purchases = await countOf(L.purchaseOrder);
              assert.match(
                await outcomeText(
                  world.invoke('purchase_order_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    relations: { [L.purchaseOrderAgreement]: theirs.recordId },
                    values: {
                      [a('purchase_order_supplier_party_id')]: supplier,
                      [a('purchase_order_order_date')]:
                        new Date().toISOString(),
                      [a('purchase_order_currency')]: 'CAD',
                    },
                  }),
                ),
                /relation target was not found/u,
                "a purchase order cannot link to another company's agreement",
              );
              assert.equal(await countOf(L.purchaseOrder), purchases);
            },
          );

          await t.test(
            'without the agreement read grant, no agreement value is shown through the link and the party rule refuses rather than reads',
            async () => {
              const mine = await agreement('AGR-13 mine', COMPANY);
              const linkedOrder = succeeded(await salesOrder(mine.recordId));
              const grant = async (revoke: boolean) => {
                const changed = await pool.query(
                  `UPDATE platform.current_policy_permission_grants
                      SET revoked_at = ${revoke ? 'transaction_timestamp()' : 'NULL'}
                    WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                      AND revoked_at IS ${revoke ? 'NULL' : 'NOT NULL'}
                    RETURNING permission_id`,
                  [
                    app.runtime.identity.tenantId,
                    app.runtime.identity.environmentId,
                    `${NS}permission.custom_agreement_read`,
                  ],
                );
                assert.ok(
                  changed.rows.length > 0,
                  'the agreement read grant exists',
                );
              };
              await grant(true);
              try {
                const listed = await outcomeText(
                  world.list(`${NS}query.sales_order_list`),
                );
                // The list answers the person's own sales orders; nothing of
                // the agreement (its name, its customer) is read for them.
                assert.doesNotMatch(
                  listed,
                  /AGR-13 mine/u,
                  'no agreement label leaks',
                );
                // Review announce 4: the list is not denied as a whole; the
                // linked order is still listed (the screen's label path,
                // `relationLabels`, is not exercised here).
                assert.ok(
                  listed.startsWith('[') &&
                    listed.includes(linkedOrder.recordId),
                  `the sales order list still answers: ${listed.slice(0, 200)}`,
                );
                const orders = await countOf(L.salesOrder);
                const written = await outcomeText(salesOrder(mine.recordId));
                assert.doesNotMatch(
                  written,
                  /"outcome":"succeeded"/u,
                  'the write is refused without the agreement read',
                );
                assert.match(
                  written,
                  /MODULE_VALIDATION_OPERAND_UNREADABLE/u,
                  'the rule cannot read the agreement, so the write is refused',
                );
                assert.doesNotMatch(
                  written,
                  /AGR-13|Lethbridge/u,
                  'nothing of the agreement is returned',
                );
                assert.equal(await countOf(L.salesOrder), orders);
              } finally {
                await grant(false);
              }
              succeeded(await salesOrder(mine.recordId));
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

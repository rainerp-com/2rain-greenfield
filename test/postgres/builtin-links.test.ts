// postgres-suite: postgres-592 (estimate 235 s)
/**
 * BUILTIN-LINKS-1 on PostgreSQL, through the Customize service a person
 * uses. The record types, the link on the built-in sales order and both
 * buttons are drafted from the shared catalog (the choice the screen form
 * and the AI drafter submit), approved and activated, then used by a person:
 *
 * - A sales order created in a company keeps its link to an agreement of
 *   that company; a link to another company's agreement is refused by the
 *   storage foreign key and nothing is created.
 * - An agreement raises one draft sales order through the sales order's own
 *   create, linked back to it; a second press raises nothing.
 * - A Done visit raises one Scheduled visit of the same type that points
 *   back to it; a second press raises nothing; the button is not offered on
 *   a Scheduled visit (the loop guard holds at the press too).
 *
 * "Visit" and "Agreement" are test names only (rule 17).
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
import { NAMES } from '../agent/arrange.js';
import { COMPANY, seededId, worldOver } from '../agent/agent-world.js';
import {
  LINKS as L,
  bookReturnVisit,
  linkChoice,
  linkTypes,
  releaseOrder,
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

test(
  'BUILTIN-LINKS-1: a sales order links to an owner record in its own company; an agreement raises a linked sales order; a visit raises a visit',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'builtin-links',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'builtin-links',
        };
        const app = await startComposedApplication({
          ...options,
          port: 0,
          seedProfile: 'distributor',
        });
        const customer = seededId(NAMES.lethbridge);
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
          const before = await opened.service.targets();
          assert.ok(
            before.builtInLinkSources?.some((s) => s.entityId === L.salesOrder),
            'the live catalog offers the sales order as a link source',
          );
          await ship(salesOrderAgreementLink());
          const offered = (await opened.service.targets()).documentGenerations;
          assert.ok(offered?.length, 'the live catalog lists the buttons');
          await ship({
            kind: 'changeSet',
            patches: [bookReturnVisit(), releaseOrder()].map((member) =>
              draftDocumentGeneration(offered, linkChoice(member)),
            ),
          });

          const world = worldOver(app.runtime, String(connection.database));
          const succeeded = (result: {
            outcome: string;
            readBack?: { recordId: string; revision: number } | null;
          }) => {
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const raisedBy = (outcome: unknown) => {
            succeeded(outcome as { outcome: string });
            return (
              outcome as {
                capabilityResult: { raised: string[]; notes: string[] };
              }
            ).capabilityResult;
          };
          const companyB = randomUUID();
          succeeded(
            await world.invoke('legal_entity_create', {
              recordId: companyB,
              relations: {},
              values: {
                [`${NS}field.legal_entity_name`]: 'Second company',
                [`${NS}field.legal_entity_code`]: 'BLKB',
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
          const row = async (
            entityId: string,
            recordId: string,
            sql: string,
          ) => {
            const found = (
              await pool.query<Record<string, string | null>>(
                `SELECT ${sql} FROM ${tableName(entityId)}
                  WHERE tenant_id = $1 AND record_id = $2`,
                [app.runtime.identity.tenantId, recordId],
              )
            ).rows[0];
            assert.ok(found, `${entityId} ${recordId} is stored`);
            return found;
          };

          const agreement = async (name: string, company: string) =>
            succeeded(
              await world.invoke('custom_agreement_create', {
                recordId: randomUUID(),
                legalEntityId: company,
                values: {
                  [c('agreement_name')]: name,
                  [c('agreement_customer_id')]: customer,
                  [c('agreement_currency_code')]: 'CAD',
                },
                relations: {},
              }),
            );
          const salesOrder = (agreementId: string) =>
            world.invoke('sales_order_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [a('sales_order_customer_party_id')]: customer,
                [a('sales_order_currency')]: 'CAD',
                [a('sales_order_order_date')]: new Date().toISOString(),
                [a('sales_order_notes')]: 'Linked by hand',
              },
              relations: { [L.salesOrderAgreement]: agreementId },
            });

          await t.test(
            "a sales order keeps its link to its own company's agreement; another company's agreement is refused and nothing is created",
            async () => {
              const mine = await agreement('AGR-1 mine', COMPANY);
              const order = succeeded(await salesOrder(mine.recordId));
              const stored = await row(
                L.salesOrder,
                order.recordId,
                `${rel(L.salesOrderAgreement)}::text AS link, ${companyCol(L.salesOrder)}::text AS company`,
              );
              assert.deepEqual(stored, {
                link: mine.recordId,
                company: COMPANY,
              });
              const theirs = await agreement('AGR-2 theirs', companyB);
              const orders = await countOf(L.salesOrder);
              const crossed = await salesOrder(theirs.recordId).then(
                (result) => result as { outcome: string },
                (error: unknown) => ({ outcome: String(error) }),
              );
              assert.match(
                crossed.outcome,
                /relation target was not found/u,
                "a link to another company's agreement is refused",
              );
              assert.equal(await countOf(L.salesOrder), orders);
              // Behind the runtime's back, the storage foreign key carries
              // the company on both sides: pointing company A's order at
              // company B's agreement fails in the database itself.
              await assert.rejects(
                pool.query(
                  `UPDATE ${tableName(L.salesOrder)} SET ${rel(L.salesOrderAgreement)} = $1
                    WHERE tenant_id = $2 AND record_id = $3`,
                  [
                    theirs.recordId,
                    app.runtime.identity.tenantId,
                    order.recordId,
                  ],
                ),
                (error: { code?: string }) => error.code === '23503',
                'the foreign key refuses a crossed company link',
              );
            },
          );

          await t.test(
            'an agreement raises one draft sales order linked back to it; a second press raises nothing',
            async () => {
              const agr = await agreement('AGR-3 release', COMPANY);
              const press = () =>
                world.invoke(
                  local(L.agreementOperation),
                  { recordId: agr.recordId, expectedRevision: agr.revision },
                  { actor: 'buyer', idempotencyKey: randomUUID() },
                );
              const result = raisedBy(await press());
              assert.equal(result.raised.length, 1);
              const made = await row(
                L.salesOrder,
                result.raised[0]!,
                `${stateCol(L.salesOrder)}::text AS state,
                 ${rel(L.salesOrderAgreement)}::text AS link,
                 ${col(L.salesOrder, a('sales_order_notes'))} AS notes,
                 ${companyCol(L.salesOrder)}::text AS company`,
              );
              assert.ok(
                made?.state?.endsWith('sales_order_draft'),
                made?.state ?? '',
              );
              assert.deepEqual(
                [made.link, made.notes, made.company],
                [agr.recordId, 'AGR-3 release', COMPANY],
              );
              const orders = await countOf(L.salesOrder);
              await assert.rejects(
                press(),
                /Release order: this record already raised one/u,
                'a second press raises no second sales order',
              );
              assert.equal(await countOf(L.salesOrder), orders);
            },
          );

          await t.test(
            'a Done visit raises one Scheduled visit pointing back; a second press raises nothing; a Scheduled visit cannot raise',
            async () => {
              let visit = succeeded(
                await world.invoke('custom_visit_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [c('visit_name')]: 'VIS-1 boiler',
                    [c('visit_address')]: '12 Main St',
                  },
                  relations: {},
                }),
              );
              const press = (head: { recordId: string; revision: number }) =>
                world.invoke(
                  local(L.visitOperation),
                  { recordId: head.recordId, expectedRevision: head.revision },
                  { actor: 'buyer', idempotencyKey: randomUUID() },
                );
              const visits = await countOf(L.visit);
              await assert.rejects(
                press(visit),
                /Book return visit is not available in this record's current state\./u,
                'a Scheduled visit cannot raise',
              );
              assert.equal(await countOf(L.visit), visits);
              visit = succeeded(
                await world.invoke('custom_visit_action_finish', {
                  recordId: visit.recordId,
                  expectedRevision: visit.revision,
                }),
              );
              succeeded(await press(visit));
              // A tenant target names no raised record in the press result;
              // the new visit is the one whose link points back.
              const raised = (
                await pool.query<{ id: string }>(
                  `SELECT record_id::text AS id FROM ${tableName(L.visit)}
                    WHERE tenant_id = $1 AND ${rel(L.visitReturnOf)} = $2`,
                  [app.runtime.identity.tenantId, visit.recordId],
                )
              ).rows.map((x) => x.id);
              assert.equal(raised.length, 1, 'one visit points back');
              const made = await row(
                L.visit,
                raised[0]!,
                `${stateCol(L.visit)}::text AS state,
                 ${rel(L.visitReturnOf)}::text AS back,
                 ${col(L.visit, c('visit_name'))} AS name,
                 ${col(L.visit, c('visit_address'))} AS address,
                 ${companyCol(L.visit)}::text AS company`,
              );
              assert.ok(
                made?.state?.endsWith('visit_scheduled'),
                made?.state ?? '',
              );
              assert.deepEqual(
                [made.back, made.name, made.address, made.company],
                [visit.recordId, 'VIS-1 boiler', '12 Main St', COMPANY],
              );
              assert.equal(await countOf(L.visit), visits + 1);
              await assert.rejects(
                press(visit),
                /Book return visit: this record already raised one/u,
                'a second press raises no second visit',
              );
              assert.equal(await countOf(L.visit), visits + 1);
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

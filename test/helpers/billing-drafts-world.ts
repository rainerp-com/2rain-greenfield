/**
 * BILLING-SUPPLY-SEAM: the billing-drafts fixture installed on PostgreSQL,
 * with the reads and writes its scenarios share (an agreement billed weekly
 * in advance, drafted onto a fee note by Generate charges, issued through
 * the document core). The world is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { escapeIdentifier, type Pool } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  createComposedApplicationRuntime,
  parseCompiledApplication,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  billingDraftsApplication,
  billingDraftsAuthored,
  FEES_PLAN,
  WEEKLY_PLAN,
  type BillingDraftsOptions,
} from './billing-drafts-fixture.js';
import { migrationsDirectory } from './customization-fixture.js';
import {
  line,
  note,
  NOTE,
  NOTE_ACCOUNT,
  NOTE_LINES,
  NOTE_LINES_PARENT,
} from './open-item-fixture.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { CUSTOMER, ENDS, STARTS, ZONE, field } from './role-binding-fixture.js';

const NS = 'northstar.app:';
export const DAY = 86_400_000;
export const outcome = (promise: Promise<{ outcome: string }>) =>
  promise.then(
    (result) =>
      result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result),
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );
/** A logical date-time `days` from now, to the minute, in the plan's zone. */
export function civil(days: number, midnight = false): ImmutableJsonValue {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(Date.now() + days * DAY))
      .map((p) => [p.type, p.value]),
  );
  return {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${parts.year}-${parts.month}-${parts.day}T${midnight ? '00:00' : parts.hour + ':' + parts.minute}`,
    zone: ZONE,
  };
}
/** The billed record's text field a `{fieldId}` tax code reads. */
export const CODE_FIELD = field('agreement_customer_code');

interface StoragePlan {
  readonly entities: readonly {
    readonly entityId: string;
    readonly physicalTableName: string;
    readonly legalEntity?: { readonly column: string };
    readonly columns: readonly {
      readonly canonicalFieldId: string;
      readonly physicalName: string;
    }[];
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly relationColumn: { readonly physicalName: string };
  }[];
}

export interface DraftedLine {
  readonly lineId: string;
  readonly note: string;
  readonly amount: string;
  readonly role: string | null;
  readonly code: string | null;
}

export async function previewPosting(
  pool: Pool,
  world: ReturnType<typeof worldOver>,
  operation: string,
  recordId: string,
  company: string = COMPANY,
) {
  return world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
          [view.tenantId, view.environmentId, view.principalId],
        );
        await client.query('SET LOCAL ROLE north_star_runtime');
        const result = await client.query<{
          plan: {
            postingDigest: string;
            legs: {
              accountId: string;
              roleId: string;
              qualifier: string | null;
              side: string;
              amount: string;
            }[];
          };
        }>('SELECT platform.open_item_post_preview($1,$2,$3,$4) AS plan', [
          view.release.releaseId,
          NS + 'operation.' + operation,
          recordId,
          company,
        ]);
        await client.query('COMMIT');
        return result.rows[0]!.plan;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
  );
}

/** The agreement's own interval: days from now, and whether on midnight. */
export interface AgreementDates {
  readonly starts: number | null;
  readonly ends: number | null;
  readonly midnight?: boolean;
}
export interface BookingStep {
  readonly bookingId: string;
  readonly revision: number;
  readonly state: string;
}

export interface BillingDraftsWorld {
  readonly pool: Pool;
  readonly tenant: string;
  readonly environment: string;
  readonly world: ReturnType<typeof worldOver>;
  readonly physical: (entityId: string) => {
    readonly table: string;
    readonly column: (fieldId: string) => string;
    readonly relation: (relationId: string) => string;
    /** The company column of a company-owned record type. */
    readonly company: string;
  };
  /** One customer and one agreement whose tax code field holds `code`. */
  readonly service: (
    name: string,
    code?: string,
    dates?: AgreementDates,
  ) => Promise<{
    readonly customer: string;
    readonly hire: { readonly recordId: string; readonly revision: number };
    readonly lines: () => Promise<readonly DraftedLine[]>;
    /** RENTAL-INVOICE-JOURNEY-1: a Booking step on this hire (`booking`). */
    readonly book: (
      verb:
        | 'hold'
        | 'confirm'
        | 'cancel'
        | 'start'
        | 'return'
        | 'exchange'
        | 'down'
        | 'works_again'
        | 'down_undo'
        | 'charge_stop'
        | 'collected'
        | 'correctActuals',
      args: Record<string, ImmutableJsonValue>,
    ) => Promise<BookingStep>;
    /** The tracked unit the hire books: a second agreement record, or an
     * Equipment record when the role was made by the slot member. */
    readonly equipment: () => Promise<string>;
    /** The stored possession legs, latest revision of each, in order. */
    readonly possession: (
      bookingId?: string,
    ) => Promise<
      readonly { readonly start: string; readonly end: string | null }[]
    >;
  }>;
  readonly activateLines: (
    lines: NonNullable<BillingDraftsOptions['lines']>,
  ) => Promise<void>;
  /** Publish the active plan's rate table (a new digest needs its own). */
  readonly publishRates: () => Promise<void>;
  /** RUNNING-CHARGE-2: a customer's own rate table for the active plan. */
  readonly overrideRates: (
    customer: string,
    values: Record<string, string>,
  ) => Promise<void>;
  /** Activate a successor release with other options, over the same database. */
  readonly activateOptions: (
    changes: Partial<BillingDraftsOptions>,
  ) => Promise<void>;
  readonly generate: (recordId: string) => Promise<string>;
  /** BILLING-MANY-1: publish the fees binding's prices (`publishLater`). */
  readonly publishFees: () => Promise<void>;
  /** The live drafted lines addressed to a customer. */
  readonly linesOf: (customer: string) => Promise<readonly DraftedLine[]>;
  /** Address an agreement to another customer, as a new revision (in SQL: no
   * released action re-points a required link). */
  readonly changeCustomer: (
    recordId: string,
    customer: string,
  ) => Promise<void>;
  readonly voidNote: (noteId: string) => Promise<string>;
  /** The released quote query's explanation for one agreement. */
  readonly readQuote: (
    recordId: string,
    /** BILLING-MANY-1: a named binding's own quote. */
    binding?: string,
  ) => Promise<{
    readonly status: string;
    readonly cycle?: { readonly start: string; readonly end: string };
    readonly quote: {
      readonly lines: readonly Record<string, unknown>[];
      readonly inputs: { readonly evidence: Record<string, unknown> };
    };
  }>;
  readonly updateAgreement: (
    recordId: string,
    patch: Record<string, ImmutableJsonValue>,
  ) => Promise<void>;
  /** The header's document date, which supply never writes (days ago). */
  readonly dateNote: (
    noteId: string,
    daysAgo?: number | string,
  ) => Promise<void>;
  readonly issue: (
    noteId: string,
    total: string,
    postingDigest?: string | null,
  ) => Promise<string>;
}

/**
 * Install the fixture (with `options`) on its own database and run `body`.
 * `rates` are the published rate table's values (CAD 30 a day by default).
 */
export async function withBillingDraftsWorld(
  slug: string,
  options: BillingDraftsOptions,
  rates: Record<string, string>,
  body: (world: BillingDraftsWorld) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    slug,
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      let current = billingDraftsApplication(options);
      const boot = (compiledApplication: typeof current) =>
        createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          compiledApplication,
          databaseUrl,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          migrationsDirectory,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          tenantSlug: slug,
        });
      let runtime = await boot(current);
      const activeWorld = () =>
        worldOver(runtime, String(connection.database), databaseUrl, slug);
      try {
        let world = activeWorld();
        const { tenant, environment } = (
          await pool.query<{ tenant: string; environment: string }>(
            `SELECT p.tenant_id AS tenant, p.environment_id AS environment
               FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
              WHERE tn.slug = $1`,
            [slug],
          )
        ).rows[0]!;
        const storage = (
          await pool.query<{ plan: StoragePlan }>(
            `SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
               JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
                 AND blob.artifact_kind = 'projectionChunk'
              WHERE (p.tenant_id, p.environment_id) = ($1,$2)
                AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`,
            [tenant, environment],
          )
        ).rows[0]!.plan;
        const physical = (entityId: string) => {
          const entity = storage.entities.find((e) => e.entityId === entityId)!;
          return {
            table: `north_star_module.${escapeIdentifier(entity.physicalTableName)}`,
            column: (fieldId: string) =>
              escapeIdentifier(
                entity.columns.find((c) => c.canonicalFieldId === fieldId)!
                  .physicalName,
              ),
            relation: (relationId: string) =>
              escapeIdentifier(
                storage.relations.find((r) => r.relationId === relationId)!
                  .relationColumn.physicalName,
              ),
            company: escapeIdentifier(
              entity.legalEntity?.column ?? 'legal_entity_id',
            ),
          };
        };
        const notes = physical(NOTE),
          lines = physical(NOTE_LINES);
        const codeColumn = options.tax
          ? `l.${lines.column(line('tax_code'))}`
          : 'NULL';
        const drafted = async (party: string) =>
          (
            await pool.query<DraftedLine>(
              `SELECT l.record_id::text AS "lineId",
                      l.${lines.relation(NOTE_LINES_PARENT)}::text AS note,
                      l.${lines.column(line('amount'))}::text AS amount,
                      l.${lines.column(line('item'))}::text AS role,
                      ${codeColumn}::text AS code
                 FROM ${lines.table} l JOIN ${notes.table} n
                   ON (n.tenant_id, n.environment_id, n.record_id) = (l.tenant_id, l.environment_id, l.${lines.relation(NOTE_LINES_PARENT)})
                WHERE (l.tenant_id, l.environment_id) = ($1,$2) AND l.archived_at IS NULL
                  AND n.${notes.relation(NOTE_ACCOUNT)} = $3
                ORDER BY l.${lines.column(line('amount'))}`,
              [tenant, environment, party],
            )
          ).rows;
        const revisionOf = async (table: string, recordId: string) =>
          Number(
            (
              await pool.query<{ revision: string }>(
                `SELECT revision::text FROM ${table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                [tenant, environment, recordId],
              )
            ).rows[0]!.revision,
          );
        const liveLines = async (noteId: string) =>
          (
            await pool.query<{ recordId: string; revision: number }>(
              `SELECT record_id::text AS "recordId", revision::int AS revision FROM ${lines.table}
                WHERE (tenant_id, environment_id) = ($1,$2) AND ${lines.relation(NOTE_LINES_PARENT)} = $3
                  AND archived_at IS NULL`,
              [tenant, environment, noteId],
            )
          ).rows;
        const succeeded = (result: {
          outcome: string;
          readBack?: { recordId: string; revision: number } | null;
        }) => {
          assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          return result.readBack!;
        };
        const account = async (name: string) =>
          succeeded(
            await world.invoke('custom_account_create', {
              recordId: randomUUID(),
              relations: {},
              values: { [`${NS}field.custom_account_name`]: name },
            }),
          ).recordId;
        const agreements = physical(`${NS}entity.custom_agreement`).table;
        const agreement = async (o: {
          customer: string;
          code?: string;
          proposal?: unknown;
          dates?: AgreementDates;
        }) =>
          succeeded(
            await world.invoke('custom_agreement_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              values: {
                [field('agreement_name')]: 'Hire',
                [field('agreement_currency')]: 'CAD',
                [CODE_FIELD]: o.code ?? 'UNUSED',
                ...(o.dates?.starts !== null && {
                  [STARTS]: o.dates
                    ? civil(o.dates.starts, o.dates.midnight ?? false)
                    : civil(options.posting ? -10 : -3, options.posting),
                }),
                ...(o.dates
                  ? o.dates.ends !== null && {
                      [ENDS]: civil(o.dates.ends, o.dates.midnight ?? false),
                    }
                  : options.posting && { [ENDS]: civil(-3, true) }),
                ...(o.proposal !== undefined && {
                  [field('agreement_billing_proposal')]: JSON.stringify(
                    o.proposal,
                  ),
                }),
              },
              relations: { [CUSTOMER]: o.customer },
            }),
          );
        let active = options;
        let publications = 0;
        const planOf = (o: BillingDraftsOptions) =>
          BillingPlanSchema.parse(
            billingDraftsAuthored(o).authored.billingPlans.find(
              (p: { id: string }) => p.id === WEEKLY_PLAN,
            ),
          );
        /** Publish the rate table of the active plan (rates are keyed by its digest). */
        const publishRates = async () => {
          const publisher = await agreement({
            customer: await account(
              publications++ === 0
                ? 'Rate Holder'
                : `Rate Holder ${String(publications)}`,
            ),
            proposal: {
              schemaVersion: 'northstar.billing-rate-table/v1',
              version: publications === 1 ? 'a' : `v${String(publications)}`,
              currency: 'CAD',
              selector: { kind: 'base' },
              planDigest: compileRatePlan(planOf(active)).digest,
              effectiveFrom: '2020-01-01T00:00:00.000Z',
              values: rates,
            },
          });
          succeeded(
            await world.invoke('custom_agreement_billing_publish', {
              recordId: publisher.recordId,
              expectedRevision: publisher.revision,
            }),
          );
        };
        await publishRates();
        const overrideRates = async (
          customer: string,
          values: Record<string, string>,
        ) => {
          const proposer = await agreement({
            customer: await account(`Override for ${customer}`),
            proposal: {
              schemaVersion: 'northstar.billing-rate-table/v1',
              version: `customer-${customer}`,
              currency: 'CAD',
              selector: { kind: 'customer', customerId: customer },
              planDigest: compileRatePlan(planOf(active)).digest,
              effectiveFrom: '2020-01-01T00:00:00.000Z',
              values,
            },
          });
          succeeded(
            await world.invoke('custom_agreement_billing_override', {
              recordId: proposer.recordId,
              expectedRevision: proposer.revision,
            }),
          );
        };
        // BILLING-MANY-1: the fees binding's prices, through its own action.
        const publishFees = async () => {
          const publisher = await agreement({
            customer: await account('Fee Holder'),
          });
          const fees = BillingPlanSchema.parse(
            billingDraftsAuthored(active).authored.billingPlans.find(
              (p: { id: string }) => p.id === FEES_PLAN,
            ),
          );
          succeeded(
            await world.invoke('custom_agreement_update', {
              recordId: publisher.recordId,
              expectedRevision: publisher.revision,
              patch: {
                [field('agreement_fees_billing_proposal')]: JSON.stringify({
                  schemaVersion: 'northstar.billing-rate-table/v1',
                  version: 'a',
                  currency: 'CAD',
                  selector: { kind: 'base' },
                  planDigest: compileRatePlan(fees).digest,
                  effectiveFrom: '2020-01-01T00:00:00.000Z',
                  values: active.fees!.rates!,
                }),
              },
            }),
          );
          succeeded(
            await world.invoke('custom_agreement_fees_billing_publish', {
              recordId: publisher.recordId,
              expectedRevision: publisher.revision + 1,
            }),
          );
        };
        if (options.fees?.rates && !options.fees.publishLater)
          await publishFees();
        await body({
          pool,
          tenant,
          environment,
          get world() {
            return world;
          },
          publishRates,
          publishFees,
          overrideRates,
          linesOf: drafted,
          activateOptions: async (changes) => {
            active = { ...active, ...changes };
            const next = billingDraftsApplication(
              active,
              parseCompiledApplication(current),
            );
            const successor = await boot(next);
            await runtime.close();
            current = next;
            runtime = successor;
            world = activeWorld();
          },
          activateLines: async (lines) => {
            const next = billingDraftsApplication(
              { ...active, lines },
              parseCompiledApplication(current),
            );
            const successor = await boot(next);
            await runtime.close();
            current = next;
            runtime = successor;
            world = activeWorld();
          },
          physical,
          service: async (name, code, dates) => {
            const customer = await account(name);
            const hire = await agreement({
              customer,
              ...(code !== undefined && { code }),
              ...(dates && { dates }),
            });
            const book = async (
              verb:
                | 'hold'
                | 'confirm'
                | 'cancel'
                | 'start'
                | 'return'
                | 'exchange'
                | 'down'
                | 'works_again'
                | 'down_undo'
                | 'charge_stop'
                | 'collected'
                | 'correctActuals',
              args: Record<string, ImmutableJsonValue>,
            ) => {
              // BILLING-BINDINGS 1b: the Equipment role the slot member made
              // names its operations by the role; the hand-built fixture's
              // carry `_service`.
              const result = await world.invoke(
                options.possession
                  ? `custom_agreement_equipment_${verb === 'correctActuals' ? 'correct_actuals' : verb}`
                  : `custom_agreement_${verb === 'correctActuals' ? 'correct_actuals' : verb}_service`,
                {
                  recordId: hire.recordId,
                  expectedRevision: await revisionOf(agreements, hire.recordId),
                  arguments: args,
                },
              );
              assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
              return result.capabilityResult as unknown as BookingStep;
            };
            const equipment = async () =>
              options.possession
                ? succeeded(
                    await world.invoke('custom_equipment_create', {
                      recordId: randomUUID(),
                      legalEntityId: COMPANY,
                      relations: {},
                      values: {
                        [`${NS}field.custom_equipment_name`]: `${name} unit`,
                      },
                    }),
                  ).recordId
                : (
                    await agreement({
                      customer: await account(`${name} unit`),
                    })
                  ).recordId;
            const possession = async (bookingId?: string) =>
              (
                await pool.query<{ start: string; end: string | null }>(
                  `SELECT to_jsonb(u.effective_start)#>>'{}' AS start, to_jsonb(u.effective_end)#>>'{}' AS "end"
                     FROM platform.booking_use_revisions u
                    WHERE (u.tenant_id, u.environment_id) = ($1,$2)
                      AND u.evidence_kind = 'use' AND NOT u.voided
                      AND ($3::uuid IS NULL OR u.booking_id = $3::uuid)
                      AND u.revision = (SELECT max(m.revision) FROM platform.booking_use_revisions m
                                         WHERE (m.tenant_id, m.environment_id, m.booking_id, m.evidence_id) = (u.tenant_id, u.environment_id, u.booking_id, u.evidence_id))
                    ORDER BY u.effective_start`,
                  [tenant, environment, bookingId ?? null],
                )
              ).rows;
            return {
              customer,
              hire,
              lines: () => drafted(customer),
              book,
              equipment,
              possession,
            };
          },
          readQuote: async (recordId, binding) => {
            const quote = `custom_agreement_${binding === undefined ? '' : `${binding}_`}billing`;
            const result = await world.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                world.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}query.${quote}_quote`,
                  arguments: {
                    recordId,
                    [`${NS}parameter.custom_agreement_get_legal_entity_scope`]:
                      COMPANY,
                  },
                }),
            );
            return JSON.parse(
              String(
                result.records[0]!.values[`${NS}metric.${quote}_explanation`],
              ),
            );
          },
          generate: async (recordId) =>
            outcome(
              world.invoke('custom_agreement_billing_generate', {
                recordId,
                expectedRevision: await revisionOf(agreements, recordId),
              }),
            ),
          changeCustomer: async (recordId, customer) => {
            const agreementTable = physical(`${NS}entity.custom_agreement`);
            const moved = await pool.query(
              `UPDATE ${agreementTable.table}
                  SET ${agreementTable.relation(CUSTOMER)} = $4, revision = revision + 1
                WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
              [tenant, environment, recordId, customer],
            );
            assert.equal(moved.rowCount, 1);
          },
          voidNote: async (noteId) =>
            outcome(
              world.invoke('custom_fee_note_action_void', {
                recordId: noteId,
                expectedRevision: await revisionOf(notes.table, noteId),
                arguments: {},
              }),
            ),
          updateAgreement: async (recordId, patch) => {
            succeeded(
              await world.invoke('custom_agreement_update', {
                recordId,
                expectedRevision: await revisionOf(agreements, recordId),
                patch,
              }),
            );
          },
          dateNote: async (noteId, daysAgo = 1) => {
            succeeded(
              await world.invoke('custom_fee_note_update', {
                recordId: noteId,
                expectedRevision: await revisionOf(notes.table, noteId),
                patch: {
                  [note('document_date')]:
                    typeof daysAgo === 'string'
                      ? daysAgo
                      : new Date(Date.now() - daysAgo * DAY)
                          .toISOString()
                          .slice(0, 10),
                },
              }),
            );
          },
          issue: async (noteId, total, postingDigest) =>
            outcome(
              world.invoke('custom_fee_note_action_issue', {
                recordId: noteId,
                expectedRevision: await revisionOf(notes.table, noteId),
                arguments: {
                  total,
                  ...(options.posting &&
                    postingDigest !== null && {
                      postingDigest:
                        postingDigest ??
                        (
                          await previewPosting(
                            pool,
                            world,
                            'custom_fee_note_action_issue',
                            noteId,
                          )
                        ).postingDigest,
                    }),
                  lineSetDigest: openItemLineSetDigest(await liveLines(noteId)),
                },
              }),
            ),
        });
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

// postgres-suite: postgres-commercial-2
/**
 * BILLING-1 s3b on PostgreSQL: a tenant-built agreement billed weekly in
 * advance has its charges drafted as lines of a tenant-declared receivable
 * fee note by Generate charges, through the installed gateways and the
 * document core. A re-run adds nothing, a source edit fences the draft until
 * it is refreshed, issue numbers it, and a void bills the period again. Each
 * assertion message names the silent harm its removal would let through
 * (rule 8; test/evidence/BILLING-1-s3b.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  billingDraftsApplication,
  billingDraftsAuthored,
  WEEKLY_PLAN,
} from '../helpers/billing-drafts-fixture.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  line,
  note,
  NOTE,
  NOTE_ACCOUNT,
  NOTE_LINES,
  NOTE_LINES_PARENT,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  CUSTOMER,
  ENDS,
  STARTS,
  ZONE,
  field,
} from '../helpers/role-binding-fixture.js';

const NS = 'northstar.app:';
const DAY = 86_400_000;
const outcome = (promise: Promise<{ outcome: string }>) =>
  promise.then(
    (result) =>
      result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result),
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );
/**
 * One instant for every dated value of this file. Two reads of the clock a
 * second apart can straddle a minute, and a 2-day interval that gains a
 * minute bills a third day; the test must not depend on when it runs.
 */
const TEST_NOW = Date.now();
/** A logical date-time `days` from the test's instant, to the minute, in the plan's zone. */
function civil(days: number): ImmutableJsonValue {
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
      .formatToParts(new Date(TEST_NOW + days * DAY))
      .map((p) => [p.type, p.value]),
  );
  return {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`,
    zone: ZONE,
  };
}
const plan = BillingPlanSchema.parse(
  billingDraftsAuthored().authored.billingPlans.find(
    (p: { id: string }) => p.id === WEEKLY_PLAN,
  ),
);

test(
  'BILLING-1 s3b: an agreement billed weekly in advance is drafted, fenced, refreshed, issued and voided',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'billing-drafts',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'billing-drafts';
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          compiledApplication: billingDraftsApplication(),
          databaseUrl,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          migrationsDirectory,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          tenantSlug,
        });
        try {
          const world = worldOver(
            runtime,
            String(connection.database),
            databaseUrl,
            tenantSlug,
          );
          const { tenant, environment } = (
            await pool.query<{ tenant: string; environment: string }>(
              `SELECT p.tenant_id AS tenant, p.environment_id AS environment
                 FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id = p.tenant_id
                WHERE tn.slug = $1`,
              [tenantSlug],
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
            const entity = storage.entities.find(
              (e) => e.entityId === entityId,
            )!;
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
              company: escapeIdentifier(entity.legalEntity!.column),
            };
          };
          const notes = physical(NOTE),
            lines = physical(NOTE_LINES);
          /** Every live fee note line: its note, amount and note company. */
          const drafted = async (party: string) =>
            (
              await pool.query<{
                note: string;
                amount: string;
                company: string;
                number: string | null;
              }>(
                `SELECT l.${lines.relation(NOTE_LINES_PARENT)}::text AS note,
                        l.${lines.column(line('amount'))}::text AS amount,
                        n.${notes.company}::text AS company,
                        n.${notes.column(note('number'))} AS number
                   FROM ${lines.table} l JOIN ${notes.table} n
                     ON (n.tenant_id, n.environment_id, n.record_id) = (l.tenant_id, l.environment_id, l.${lines.relation(NOTE_LINES_PARENT)})
                  WHERE (l.tenant_id, l.environment_id) = ($1,$2) AND l.archived_at IS NULL
                    AND n.${notes.relation(NOTE_ACCOUNT)} = $3
                  ORDER BY l.${lines.column(line('amount'))}`,
                [tenant, environment, party],
              )
            ).rows;
          const noteRevision = async (noteId: string) =>
            Number(
              (
                await pool.query<{ revision: string }>(
                  `SELECT revision::text FROM ${notes.table} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                  [tenant, environment, noteId],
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
          const issue = async (noteId: string, total: string) =>
            outcome(
              world.invoke('custom_fee_note_action_issue', {
                recordId: noteId,
                expectedRevision: await noteRevision(noteId),
                arguments: {
                  total,
                  lineSetDigest: openItemLineSetDigest(await liveLines(noteId)),
                },
              }),
            );
          const voidNote = async (noteId: string) =>
            outcome(
              world.invoke('custom_fee_note_action_void', {
                recordId: noteId,
                expectedRevision: await noteRevision(noteId),
                arguments: {},
              }),
            );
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
          const harbour = await account('Harbour Clinic');
          const agreement = async (options: {
            company?: string;
            customer?: string;
            proposal?: unknown;
            end?: ImmutableJsonValue;
          }) =>
            succeeded(
              await world.invoke('custom_agreement_create', {
                recordId: randomUUID(),
                legalEntityId: options.company ?? COMPANY,
                values: {
                  [field('agreement_name')]: 'Hire',
                  [field('agreement_currency')]: 'CAD',
                  [field('agreement_customer_code')]: 'UNUSED',
                  [STARTS]: civil(-3),
                  ...(options.end && { [ENDS]: options.end }),
                  ...(options.proposal !== undefined && {
                    [field('agreement_billing_proposal')]: JSON.stringify(
                      options.proposal,
                    ),
                  }),
                },
                relations: { [CUSTOMER]: options.customer ?? harbour },
              }),
            );
          const current = async (recordId: string) =>
            Number(
              (
                await pool.query<{ revision: string }>(
                  `SELECT revision::text FROM ${physical(`${NS}entity.custom_agreement`).table}
                    WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                  [tenant, environment, recordId],
                )
              ).rows[0]!.revision,
            );
          const generate = async (recordId: string) =>
            outcome(
              world.invoke('custom_agreement_billing_generate', {
                recordId,
                expectedRevision: await current(recordId),
              }),
            );
          // CAD 30 a day in company A.
          succeeded(
            await world.invoke(
              'custom_agreement_billing_publish',
              await (async () => {
                const record = await agreement({
                  proposal: {
                    schemaVersion: 'northstar.billing-rate-table/v1',
                    version: 'a',
                    currency: 'CAD',
                    selector: { kind: 'base' },
                    planDigest: compileRatePlan(plan).digest,
                    effectiveFrom: '2020-01-01T00:00:00.000Z',
                    values: { daily: '30' },
                  },
                });
                return {
                  recordId: record.recordId,
                  expectedRevision: record.revision,
                };
              })(),
            ),
          );
          /** One customer and one agreement per scenario, so each stands alone. */
          const service = async (name: string) => {
            const customer = await account(name);
            const hire = await agreement({ customer });
            return { customer, hire, lines: () => drafted(customer) };
          };

          /** Drafted, then issued at 210.00: the week opened three days ago. */
          const issuedWeek = async (name: string) => {
            const s = await service(name);
            assert.equal(await generate(s.hire.recordId), 'succeeded');
            const [draft] = await s.lines();
            assert.equal(await issue(draft!.note, '210'), 'succeeded');
            return { ...s, note: draft!.note };
          };

          await t.test(
            'Generate drafts the opened week once, and a re-run adds nothing',
            async () => {
              const s = await service('Once Rentals');
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              assert.deepEqual(
                (await s.lines()).map((l) => [l.amount, l.company, l.number]),
                [['210.00', COMPANY, null]],
                'the opened week must be drafted once, unnumbered, in the stored company',
              );
              // A re-run under a fresh request key: nothing is added.
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              assert.deepEqual(
                (await s.lines()).map((l) => l.amount),
                ['210.00'],
                'a re-run must never draft a covered period twice (double billing)',
              );
            },
          );

          await t.test(
            'a source edit fences the draft until Generate refreshes it',
            async () => {
              const s = await service('Fence Hire');
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              const [draft] = await s.lines();
              // The agreed end is set to yesterday: the agreement's revision moves.
              succeeded(
                await world.invoke('custom_agreement_update', {
                  recordId: s.hire.recordId,
                  expectedRevision: await current(s.hire.recordId),
                  patch: { [ENDS]: civil(-1) },
                }),
              );
              assert.match(
                await issue(draft!.note, '210'),
                /openItem\.lineSourceChanged/u,
                'a draft whose source moved must never be issued (fence bypass)',
              );
              // The refresh withdraws the stale 210.00 and drafts two days
              // onto the same draft.
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              assert.deepEqual(
                (await s.lines()).map((l) => [l.note, l.amount]),
                [[draft!.note, '60.00']],
                'the stale line must be withdrawn and the period re-drafted on current evidence',
              );
              assert.equal(await issue(draft!.note, '60'), 'succeeded');
            },
          );

          await t.test('an issued week is never drafted again', async () => {
            const s = await issuedWeek('Issued Rentals');
            assert.equal(await generate(s.hire.recordId), 'succeeded');
            assert.deepEqual(
              (await s.lines()).map((l) => l.amount),
              ['210.00'],
              'an issued period must never be drafted again (double billing)',
            );
          });

          await t.test(
            'a void bills the period again, and only once',
            async () => {
              const s = await issuedWeek('Void Rentals');
              assert.equal(await voidNote(s.note), 'succeeded');
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              const after = await s.lines();
              assert.deepEqual(
                after.map((l) => l.amount),
                ['210.00', '210.00'],
                'a voided period must be billed again (lost period)',
              );
              assert.notEqual(
                after.find((l) => l.number === null)?.note,
                s.note,
                'the re-billed period goes on a new draft, never the voided item',
              );
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              assert.equal(
                (await s.lines()).length,
                2,
                'a re-run after the re-bill must add nothing (double billing)',
              );
            },
          );

          await t.test(
            'a hand-added line on a billing draft is issued with it and never counts as coverage',
            async () => {
              const s = await service('Extras Hire');
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              const [draft] = await s.lines();
              succeeded(
                await world.invoke('custom_fee_note_lines_create', {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [line('item')]: 'Delivery',
                    [line('amount')]: '25',
                  },
                  relations: { [NOTE_LINES_PARENT]: draft!.note },
                }),
              );
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              assert.equal(await issue(draft!.note, '235'), 'succeeded');
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              assert.deepEqual(
                (await s.lines()).map((l) => l.amount),
                ['25.00', '210.00'],
                'a hand-added line must not stand in for, or add to, billed coverage',
              );
            },
          );

          await t.test(
            'issue numbers each fee note once, in one gap-free series per company (ruling 14)',
            async () => {
              // Every note issued above in company A, the voided one included.
              const numbers = (
                await pool.query<{ number: string }>(
                  `SELECT ${notes.column(note('number'))} AS number FROM ${notes.table}
                    WHERE (tenant_id, environment_id) = ($1,$2) AND ${notes.column(note('number'))} IS NOT NULL
                    ORDER BY 1`,
                  [tenant, environment],
                )
              ).rows.map((r) => r.number);
              assert.deepEqual(
                numbers,
                numbers.map((_, k) => `FN-${String(k + 1).padStart(6, '0')}`),
                'issue must number each fee note once, gap-free, at issue only',
              );
              assert.equal(numbers.length, 4, JSON.stringify(numbers));
            },
          );

          await t.test(
            'STANDING-YES-1: a period is free again once the draft that billed it is archived',
            async () => {
              const s = await service('Archived Clinic');
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              const [first] = await s.lines();
              for (const one of await liveLines(first!.note))
                assert.equal(
                  await outcome(
                    world.invoke('custom_fee_note_lines_archive', {
                      recordId: one.recordId,
                      expectedRevision: one.revision,
                    }),
                  ),
                  'succeeded',
                );
              assert.equal(
                await outcome(
                  world.invoke('custom_fee_note_archive', {
                    recordId: first!.note,
                    expectedRevision: await noteRevision(first!.note),
                  }),
                ),
                'succeeded',
              );
              assert.equal(await generate(s.hire.recordId), 'succeeded');
              const found = await s.lines();
              const live = found.filter(({ note }) => note !== first!.note);
              assert.equal(live.length, 1, JSON.stringify(found));
              assert.equal(live[0]!.amount, first!.amount);
            },
          );

          await t.test(
            'the supplied rows and coverage are not the serving role’s to write',
            async () => {
              const grants = await pool.query<{ table: string }>(
                `SELECT c.relname AS table FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                  WHERE n.nspname = 'platform'
                    AND c.relname IN ('open_item_supplied_lines','billing_service_coverage','billing_charge_sets','billing_charge_lines')
                    AND (has_table_privilege('north_star_runtime', c.oid, 'INSERT')
                      OR has_table_privilege('north_star_runtime', c.oid, 'UPDATE')
                      OR has_table_privilege('north_star_runtime', c.oid, 'DELETE'))`,
              );
              assert.deepEqual(
                grants.rows,
                [],
                'a direct write would let coverage or the issue fence be forged',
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

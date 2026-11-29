// postgres-suite: postgres-commercial
/**
 * G1-ENGINE-ROLE-BINDING on PostgreSQL: a tenant-built agreement, billed on
 * its customer LINK and its Customize logical date-times, quotes through the
 * installed Semantic gateways on two companies of one tenant; each of its
 * lines quotes with every role read from the agreement through the parent
 * relation. Each assertion message names the silent harm its removal would let
 * through (rule 8; test/evidence/G1-ENGINE-ROLE-BINDING.expected-red.json).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import type { quoteBillingService } from '../../packages/domain/src/billing/quote.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  CUSTOMER,
  ENDS,
  HEADER_PLAN,
  LINE_PLAN,
  PARENT,
  STARTS,
  ZONE,
  field,
  query,
  roleBindingApplication,
  roleBindingAuthored,
} from '../helpers/role-binding-fixture.js';

const NS = 'northstar.app:';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Quote = ReturnType<typeof quoteBillingService> & {
  source: { sourceRevision: string; parent?: { recordId: string } };
};
const when = (civil: string, zone = ZONE): ImmutableJsonValue => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil,
  zone,
});
const planOf = (id: string) =>
  BillingPlanSchema.parse(
    roleBindingAuthored().authored.billingPlans.find(
      (p: { id: string }) => p.id === id,
    ),
  );
const table = (
  planId: string,
  version: string,
  values: { daily: string; weekly: string },
  selector: unknown = { kind: 'base' },
) => ({
  schemaVersion: 'northstar.billing-rate-table/v1',
  version,
  currency: 'CAD',
  selector,
  planDigest: compileRatePlan(planOf(planId)).digest,
  effectiveFrom: '2025-01-01T00:00:00.000Z',
  values,
});

test(
  'G1: a tenant-built agreement bills on its customer link and logical date-times, and its lines read them from the header, on two companies',
  { timeout: 1_800_000 },
  async (t) => {
    await withEphemeralPostgres(
      'engine-role-binding',
      async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'engine-role-binding';
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
          compiledApplication: roleBindingApplication(),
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
          const succeeded = (result: {
            outcome: string;
            readBack?: { recordId: string; revision: number } | null;
          }) => {
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          // A second company of the same tenant and environment.
          const companyB = randomUUID();
          succeeded(
            await world.invoke('legal_entity_create', {
              recordId: companyB,
              relations: {},
              values: {
                [`${NS}field.legal_entity_name`]: 'Second company',
                [`${NS}field.legal_entity_code`]: 'ROLEB',
                [`${NS}field.legal_entity_is_default`]: false,
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
              },
            }),
          );
          const account = async (name: string) =>
            succeeded(
              await world.invoke('custom_account_create', {
                recordId: randomUUID(),
                relations: {},
                values: { [field('account_name')]: name },
              }),
            ).recordId;
          const harbour = await account('Harbour Clinic');
          const ridge = await account('Ridge Rentals');
          const agreement = async (
            options: {
              company?: string;
              customer?: string;
              start?: ImmutableJsonValue;
              end?: ImmutableJsonValue;
              proposal?: unknown;
            } = {},
          ) =>
            succeeded(
              await world.invoke('custom_agreement_create', {
                recordId: randomUUID(),
                legalEntityId: options.company ?? COMPANY,
                values: {
                  [field('agreement_name')]: 'Hire',
                  [field('agreement_currency')]: 'CAD',
                  [field('agreement_customer_code')]: 'UNUSED',
                  [STARTS]: options.start ?? when('2025-01-06T09:00'),
                  [ENDS]: options.end ?? when('2025-01-15T09:00'),
                  ...(options.proposal !== undefined && {
                    [field('agreement_billing_proposal')]: JSON.stringify(
                      options.proposal,
                    ),
                  }),
                },
                relations: { [CUSTOMER]: options.customer ?? harbour },
              }),
            );
          let lineNumber = 0;
          const line = async (
            parent: string,
            options: { company?: string; proposal?: unknown } = {},
          ) =>
            world.invoke('custom_agreement_lines_create', {
              recordId: randomUUID(),
              legalEntityId: options.company ?? COMPANY,
              values: {
                [field('agreement_lines_line_number')]: String(++lineNumber),
                [field('agreement_lines_description')]: 'Unit',
                ...(options.proposal !== undefined && {
                  [field('agreement_lines_billing_proposal')]: JSON.stringify(
                    options.proposal,
                  ),
                }),
              },
              relations: { [PARENT]: parent },
            });
          const terms = async (
            operation: string,
            record: { recordId: string; revision: number },
          ) =>
            succeeded(
              await world.invoke(operation, {
                recordId: record.recordId,
                expectedRevision: record.revision,
              }),
            );
          const quote = (
            local: 'agreement' | 'agreement_line',
            owner: 'agreement' | 'agreement_lines',
            recordId: string,
            company: string = COMPANY,
          ) =>
            runtime.entry.run(MANAGER, (view) =>
              runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: query(`${local}_billing_quote`),
                arguments: {
                  recordId,
                  [`${NS}parameter.custom_${owner}_get_legal_entity_scope`]:
                    company,
                },
              }),
            );
          const explained = async (
            ...args: Parameters<typeof quote>
          ): Promise<Quote> => {
            const read = await quote(...args);
            assert.equal(read.outcome, 'exact', JSON.stringify(read));
            const text =
              read.records[0]!.values[
                `${NS}metric.custom_${args[0]}_billing_explanation`
              ];
            return JSON.parse(String(text)) as Quote;
          };
          const cents = (q: Quote) =>
            q.lines.reduce((sum, l) => sum + BigInt(l.differenceCents), 0n);

          // Rates: a base table per plan in company A, a customer override
          // for Ridge in company A, and its own base table in company B.
          await terms(
            'custom_agreement_billing_publish',
            await agreement({
              proposal: table(HEADER_PLAN, 'a', { daily: '30', weekly: '100' }),
            }),
          );
          await terms(
            'custom_agreement_billing_override',
            await agreement({
              proposal: table(
                HEADER_PLAN,
                'ridge',
                { daily: '50', weekly: '200' },
                { kind: 'customer', customerId: ridge },
              ),
            }),
          );
          await terms(
            'custom_agreement_billing_publish',
            await agreement({
              company: companyB,
              proposal: table(HEADER_PLAN, 'b', { daily: '40', weekly: '120' }),
            }),
          );

          await t.test(
            'the customer is the linked record, and its own prices apply',
            async () => {
              // Nine days from 09:00 Edmonton: one week and two days.
              const forHarbour = await agreement();
              const q = await explained(
                'agreement',
                'agreement',
                forHarbour.recordId,
              );
              assert.equal(
                q.inputs.evidence.customerId,
                harbour,
                'the quote billed another customer than the agreement links',
              );
              assert.equal(
                cents(q),
                16000n,
                'the base table did not price the agreement',
              );
              const forRidge = await agreement({ customer: ridge });
              const r = await explained(
                'agreement',
                'agreement',
                forRidge.recordId,
              );
              assert.equal(
                r.inputs.evidence.customerId,
                ridge,
                'the quote billed another customer than the agreement links',
              );
              assert.equal(
                cents(r),
                30000n,
                "the linked customer's own prices were not applied",
              );
            },
          );

          await t.test(
            'a logical date-time is billed as its stored instant, in the plan zone only',
            async () => {
              const hire = await agreement();
              const q = await explained(
                'agreement',
                'agreement',
                hire.recordId,
              );
              assert.equal(
                q.inputs.evidence.anchor,
                '2025-01-06T16:00:00.000Z',
                'the service start was not the stored instant',
              );
              assert.equal(
                q.inputs.evidence.serviceEnd,
                '2025-01-15T16:00:00.000Z',
              );
              const elsewhere = await agreement({
                start: when('2025-01-06T09:00', 'America/Toronto'),
                end: when('2025-01-15T09:00', 'America/Toronto'),
              });
              await assert.rejects(
                () => explained('agreement', 'agreement', elsewhere.recordId),
                /captured in another zone/u,
                'a date-time typed in another zone than the plan was billed',
              );
            },
          );

          await t.test(
            "each company quotes its own agreements on its own prices, and never another company's",
            async () => {
              const inB = await agreement({ company: companyB });
              const q = await explained(
                'agreement',
                'agreement',
                inB.recordId,
                companyB,
              );
              assert.equal(q.inputs.evidence.companyId, companyB);
              assert.equal(
                cents(q),
                20000n,
                "company B's prices were not applied",
              );
              const crossed = await quote(
                'agreement',
                'agreement',
                inB.recordId,
                COMPANY,
              );
              assert.equal(
                crossed.records.length,
                0,
                "company A quoted company B's agreement",
              );
            },
          );

          await t.test(
            'a line reads its customer, currency and dates from its agreement, as the agreement now stands',
            async () => {
              const header = await agreement({ customer: ridge });
              await terms(
                'custom_agreement_line_billing_publish',
                succeeded(
                  await line(header.recordId, {
                    proposal: table(LINE_PLAN, 'a', {
                      daily: '30',
                      weekly: '100',
                    }),
                  }),
                ),
              );
              const unit = succeeded(await line(header.recordId));
              const q = await explained(
                'agreement_line',
                'agreement_lines',
                unit.recordId,
              );
              assert.equal(
                q.inputs.evidence.customerId,
                ridge,
                "the line billed another customer than its agreement's",
              );
              assert.equal(
                q.inputs.evidence.anchor,
                '2025-01-06T16:00:00.000Z',
                "the line's start was not its agreement's stored instant",
              );
              assert.equal(q.source.parent?.recordId, header.recordId);
              assert.equal(cents(q), 16000n);
              // One more day on the agreement moves every line's quote and its
              // source revision, though the line itself did not change.
              succeeded(
                await world.invoke('custom_agreement_update', {
                  recordId: header.recordId,
                  expectedRevision: header.revision,
                  patch: { [ENDS]: when('2025-01-16T09:00') },
                }),
              );
              const later = await explained(
                'agreement_line',
                'agreement_lines',
                unit.recordId,
              );
              assert.equal(
                cents(later),
                19000n,
                "the line billed its agreement's old dates",
              );
              assert.notEqual(
                later.source.sourceRevision,
                q.source.sourceRevision,
                "a header edit left the line's source revision unchanged",
              );
              // A line of company A's agreement is never read under company B.
              const crossed = await quote(
                'agreement_line',
                'agreement_lines',
                unit.recordId,
                companyB,
              );
              assert.equal(
                crossed.records.length,
                0,
                "company B quoted company A's line",
              );
              // The platform already refuses a line whose company differs
              // from its agreement's; were one written, the parent read under
              // the line's company would find no agreement.
              const stray = await line(header.recordId, {
                company: companyB,
              }).then(
                (result) => result,
                (error: Error & { code?: string }) => error,
              );
              // G16 A3: refused as an unknown agreement id would be.
              if (stray instanceof Error)
                assert.equal(stray.code, 'MODULE_RELATION_TARGET_NOT_FOUND');
              else if (stray.outcome === 'succeeded')
                await assert.rejects(
                  () =>
                    explained(
                      'agreement_line',
                      'agreement_lines',
                      stray.readBack!.recordId,
                      companyB,
                    ),
                  "a line in company B billed from company A's agreement",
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

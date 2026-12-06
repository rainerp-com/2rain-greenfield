// postgres-suite: postgres-58 (estimate 200 s)
/**
 * BILLING-BINDINGS slice 1a on PostgreSQL: a release whose binding was made
 * by the Customize member bindRatePlan (not by hand) bills by the agreed
 * dates and drafts onto the owner's fee note through Generate charges.
 *
 * - The binding makes the fee note's Name and its lines' Line number
 *   optional: a drafted fee note has no name and unnumbered lines. (Binding
 *   onto a fee note already live is refused by the storage planner; pre-tenant
 *   that is a re-baseline, ADR-0066: see the unit test.)
 * - A6: Generate takes the billed record's stored company: an agreement in
 *   company South is priced from South's rate table and drafted into South.
 * - A14: Generate runs only with a person's confirmation grant, also when the
 *   assistant asks.
 *
 * Agreements and fee notes are a test case only (rule 17): a rental hire by
 * agreed dates, and a handyman call-out fee drafted onto a fee note.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  billingDraftsAuthored,
  WEEKLY_PLAN,
} from '../helpers/billing-drafts-fixture.js';
import {
  civil,
  withBillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
import {
  line,
  note,
  NOTE,
  NOTE_ACCOUNT,
  NOTE_LINES,
  NOTE_LINES_PARENT,
} from '../helpers/open-item-fixture.js';
import { CUSTOMER, STARTS, field } from '../helpers/role-binding-fixture.js';

const NS = 'northstar.app:';
const AGREEMENT = `${NS}entity.custom_agreement`;
const GENERATE = `${NS}operation.custom_agreement_billing_generate`;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const plan = BillingPlanSchema.parse(
  billingDraftsAuthored({ member: true }).authored.billingPlans.find(
    (p: { id: string }) => p.id === WEEKLY_PLAN,
  ),
);
const settled = (promise: Promise<{ outcome: string }>) =>
  promise.then(
    (result) =>
      result.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(result),
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );

test(
  'BILLING-BINDINGS 1a: a member-built binding drafts each company’s charges, with a person’s confirmation',
  { timeout: 1_800_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'billing-binding-interval',
      { member: true },
      { daily: '30' },
      async (w) => {
        const notes = w.physical(NOTE);
        const lines = w.physical(NOTE_LINES);
        const lineRelation = lines.relation(NOTE_LINES_PARENT);
        /** Each live drafted line of a customer: note, name, amount, company. */
        const drafted = async (party: string) =>
          (
            await w.pool.query<{
              note: string;
              name: string | null;
              lineNumber: string | null;
              amount: string;
              company: string;
            }>(
              `SELECT n.record_id::text AS note,
                      n.${notes.column(note('name'))} AS name,
                      l.${lines.column(line('line_number'))}::text AS "lineNumber",
                      l.${lines.column(line('amount'))}::text AS amount,
                      n.${notes.company}::text AS company
                 FROM ${lines.table} l JOIN ${notes.table} n
                   ON (n.tenant_id, n.environment_id, n.record_id) = (l.tenant_id, l.environment_id, l.${lineRelation})
                WHERE (l.tenant_id, l.environment_id) = ($1,$2) AND l.archived_at IS NULL
                  AND n.${notes.relation(NOTE_ACCOUNT)} = $3`,
              [w.tenant, w.environment, party],
            )
          ).rows;

        await t.test(
          'a drafted fee note has no name and unnumbered lines',
          async () => {
            // Generate drafts a fee note with no name and unnumbered lines.
            const hire = await w.service('Aspen');
            assert.equal(await w.generate(hire.hire.recordId), 'succeeded');
            const rows = await drafted(hire.customer);
            assert.equal(rows.length, 1, JSON.stringify(rows));
            assert.equal(rows[0]!.name, null);
            assert.equal(rows[0]!.lineNumber, null);
            assert.equal(rows[0]!.amount, '210.00');
            assert.equal(rows[0]!.company, COMPANY);
          },
        );

        await t.test('a record in company B drafts into B', async () => {
          const south = randomUUID();
          const company = await w.world.invoke('legal_entity_create', {
            recordId: south,
            relations: {},
            values: {
              [NS + 'field.legal_entity_code']: 'SOUTH',
              [NS + 'field.legal_entity_name']: 'South',
              [NS + 'field.legal_entity_is_default']: false,
              [NS + 'field.legal_entity_status']:
                NS + 'option.legal_entity_status_active',
            },
          });
          assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
          const succeeded = (result: {
            outcome: string;
            readBack?: { recordId: string; revision: number } | null;
          }) => {
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const account = succeeded(
            await w.world.invoke('custom_account_create', {
              recordId: randomUUID(),
              relations: {},
              values: { [`${NS}field.custom_account_name`]: 'Birch' },
            }),
          ).recordId;
          const southAgreement = async (proposal?: unknown) =>
            succeeded(
              await w.world.invoke('custom_agreement_create', {
                recordId: randomUUID(),
                legalEntityId: south,
                values: {
                  [field('agreement_name')]: 'South hire',
                  [field('agreement_currency')]: 'CAD',
                  [field('agreement_customer_code')]: 'UNUSED',
                  [STARTS]: civil(-3),
                  ...(proposal !== undefined && {
                    [field('agreement_billing_proposal')]:
                      JSON.stringify(proposal),
                  }),
                },
                relations: { [CUSTOMER]: account },
              }),
            );
          // South's own prices: 40 a day.
          const publisher = await southAgreement({
            schemaVersion: 'northstar.billing-rate-table/v1',
            version: 'a',
            currency: 'CAD',
            selector: { kind: 'base' },
            planDigest: compileRatePlan(plan).digest,
            effectiveFrom: '2020-01-01T00:00:00.000Z',
            values: { daily: '40' },
          });
          succeeded(
            await w.world.invoke('custom_agreement_billing_publish', {
              recordId: publisher.recordId,
              expectedRevision: publisher.revision,
            }),
          );
          const hire = await southAgreement();
          assert.equal(await w.generate(hire.recordId), 'succeeded');
          const rows = await drafted(account);
          assert.deepEqual(
            rows.map((r) => [r.amount, r.company]),
            [['280.00', south]],
            'a South agreement is priced and drafted in South, never in the default company',
          );
        });

        await t.test(
          'assistant Generate waits for approval and carries a confirmation grant',
          async () => {
            const hire = await w.service('Cedar');
            const agreements = w.physical(AGREEMENT).table;
            const revision = Number(
              (
                await w.pool.query<{ revision: string }>(
                  `SELECT revision::text FROM ${agreements} WHERE (tenant_id, environment_id, record_id) = ($1,$2,$3)`,
                  [w.tenant, w.environment, hire.hire.recordId],
                )
              ).rows[0]!.revision,
            );
            const input = {
              recordId: hire.hire.recordId,
              expectedRevision: revision,
            };
            const runtime = w.world.runtime;
            const asAssistant = (withGrant: boolean) =>
              settled(
                runtime.entry.run(manager, (view) =>
                  runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId: GENERATE,
                      input,
                      idempotencyKey: randomUUID(),
                      // The session asks a person and then holds this grant.
                      confirmationGrant: withGrant
                        ? runtime.operationMediation.issueOrdinaryGrant(
                            view,
                            GENERATE,
                            input,
                          )
                        : null,
                    },
                    runtime.operationMediation.issueInvocation(view, 'AGENT'),
                  ),
                ),
              );
            assert.match(
              await asAssistant(false),
              /SEMANTIC_OPERATION_CONFIRMATION_REQUIRED/u,
              'an assistant Generate without a person’s confirmation grant must be refused',
            );
            assert.deepEqual(await drafted(hire.customer), []);
            assert.equal(await asAssistant(true), 'succeeded');
            assert.equal((await drafted(hire.customer)).length, 1);
          },
        );
      },
    );
  },
);

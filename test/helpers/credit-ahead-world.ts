/**
 * CREDIT-AHEAD-1 on PostgreSQL: hires billed 28 days ahead at 100.00 a day,
 * 400.00 a week or 1,000.00 for 28 days, with a waiver of 12 %, onto an
 * invoice whose lines a credit note can take back. Hires are a test case only
 * (rule 17).
 */
import assert from 'node:assert/strict';

import { BillingPlansSchema } from '../../packages/canonical-model/src/billing.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { AHEAD_PLAN, AHEAD_RATES } from './credit-ahead-plan.js';
import { hireInvoices, publishedEarlier } from './hire-invoices.js';
import {
  withHires,
  type HireRule,
  type Hires,
  type HiresOptions,
} from './rate-hires.js';

const NS = 'northstar.app:';
export const AGREED = '2026-05-04T10:00';
/** Its price rule only brings the invoice type. */
export const BRINGS_INVOICE = {
  local: 'custom_loans',
  label: 'Loans',
  tools: 'Saws',
  schedule: 'end',
  rule: 'Loan rates',
  units: ['day'],
  prices: ['100'],
} as const satisfies HireRule;
export const AHEAD = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28',
  rule: AHEAD_PLAN,
  units: ['day', 'week', 'fourWeek'],
  prices: [],
  ahead: {},
} as const satisfies HireRule;

export interface AheadWorld {
  readonly hires: Hires;
  readonly books: Awaited<ReturnType<typeof hireInvoices>>;
}
export const withAheadHires = (
  name: string,
  type: HireRule,
  run: (world: AheadWorld) => Promise<void>,
  options: HiresOptions = {},
) =>
  withHires(
    name,
    [BRINGS_INVOICE, type],
    false,
    async (hires) => {
      const { pool, world, hire, app } = hires;
      const plan = await app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          Promise.resolve(
            BillingPlansSchema.parse(
              (view.projections.surface.payload as { billingPlans: unknown })
                .billingPlans,
            ).find((p) => p.id === AHEAD_PLAN)!,
          ),
      );
      // Prices are published through the rule's own action, on a hire's page.
      const { recordId } = await hire(type, AGREED, 90);
      const succeeded = (result: { outcome: string }) =>
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      const revision = async () =>
        (await world.read(type.local, recordId)).revision;
      succeeded(
        await world.invoke(`${type.local}_update`, {
          recordId,
          expectedRevision: await revision(),
          patch: {
            [`${NS}field.${type.local}_billing_proposal`]: JSON.stringify({
              schemaVersion: 'northstar.billing-rate-table/v1',
              version: 'a',
              currency: 'CAD',
              selector: { kind: 'base' },
              planDigest: compileRatePlan(plan).digest,
              effectiveFrom: '2020-01-01T00:00:00.000Z',
              values: AHEAD_RATES,
            }),
          },
        }),
      );
      succeeded(
        await world.invoke(`${type.local}_billing_publish`, {
          recordId,
          expectedRevision: await revision(),
        }),
      );
      await publishedEarlier({ pool });
      await run({ hires, books: await hireInvoices({ app, pool, world }) });
    },
    { onTestClock: true, credits: true, ...options },
  );

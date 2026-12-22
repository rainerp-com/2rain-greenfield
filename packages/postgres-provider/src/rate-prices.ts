import type { Pool } from 'pg';
import {
  BillingRateTableSchema,
  type AuthoredBillingPlan,
  type BillingRateTable,
} from '../../canonical-model/src/billing.js';
import {
  billingPricingPlan,
  normalizeBillingPlan,
} from '../../canonical-model/src/billing-normalization.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import {
  resolveTypedEntry,
  zoneOffsetSeconds,
} from '../../canonical-model/src/date-time-field.js';
import { planPriceWords } from '../../customization/src/booked-record-draft.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { billingPlansIn } from './billing-quote.js';
import { checkedRateTable, ratePlanDigest } from './billing-terms.js';
import { withTrustedRequestRead } from './request-context.js';

/**
 * RENTAL-FORMS-1: the price form's server half. It names the rate plans a
 * record page can price, reads their published prices under the database's
 * own check of the reader's grants (`billing_quote_terms`), and writes and
 * reads the one proposal text the terms operation already publishes. It
 * holds no authority: the price is published by the plan's own Publish
 * action, under its own permission and confirmation, from the exact record
 * revision that stores the proposal.
 */
export interface RatePriceSlot {
  readonly id: string;
  /** What the amount is, such as "per day (CAD)". */
  readonly label: string;
}
export interface RatePriceRow {
  /** The day it applies from, in the plan's zone. */
  readonly from: string;
  /** Each amount in words, such as "CAD 45.00 per day". */
  readonly prices: readonly string[];
}
export interface RatePricePlan {
  readonly planId: string;
  readonly publishOperationId: string;
  readonly termsFieldId: string;
  readonly zone: string;
  readonly slots: readonly RatePriceSlot[];
}

type Slot = AuthoredBillingPlan['slots'][number];

const plansOf = (view: RequestRuntimeView, termsQueryId: string) =>
  billingPlansIn(view.projections.surface.payload).flatMap((plan) => {
    const b = plan.bindings;
    return b?.termsQueryId === termsQueryId && b.agreedInterval
      ? [{ plan, b, zone: b.agreedInterval.zone }]
      : [];
  });

/** What one slot's amount buys. A plan with other terms is not described by
 * one price: its slot is named by its ID, and the words say there is more. */
const slotWords = (plan: AuthoredBillingPlan, slot: Slot) =>
  (plan.slots.length === 1 ? planPriceWords(plan) : null) ??
  `for ${slot.id.replace(/[_-]+/gu, ' ')}, with the rule’s other terms`;
const slotUnit = (slot: Slot) =>
  slot.kind === 'money'
    ? slot.currency
    : slot.kind === 'quantity'
      ? slot.unit
      : '%';

/** The stored decimal, never rounded, with at least the slot's cents. */
const amountText = (value: string, slot: Slot) => {
  if (slot.kind !== 'money') return value;
  const [whole = '0', fraction = ''] = value.split('.');
  return `${whole}.${fraction.padEnd(Math.min(slot.scale, 2), '0')}`;
};
const priceWords = (plan: AuthoredBillingPlan, table: BillingRateTable) =>
  plan.slots.map((slot) => {
    const value = amountText(table.values[slot.id] ?? '', slot);
    const amount =
      slot.kind === 'money'
        ? `${slot.currency} ${value}`
        : `${value} ${slotUnit(slot)}`;
    return `${amount} ${slotWords(plan, slot)}`;
  });
const dayIn = (instant: string, zone: string) => {
  const at = Date.parse(instant);
  return new Date(at + zoneOffsetSeconds(zone, at) * 1000)
    .toISOString()
    .slice(0, 10);
};

export function ratePrices(pool: Pool) {
  return {
    /** The plans whose prices are published on this record page. */
    plans(
      view: RequestRuntimeView,
      termsQueryId: string,
    ): readonly RatePricePlan[] {
      return plansOf(view, termsQueryId).map(({ plan, b, zone }) => ({
        planId: plan.id,
        publishOperationId: b.publishOperationId,
        termsFieldId: b.termsFieldId,
        zone,
        slots: plan.slots.map((slot) => ({
          id: slot.id,
          label: `${slotWords(plan, slot)} (${slotUnit(slot)})`,
        })),
      }));
    },

    /**
     * The prices published for everyone, the one that applies latest first;
     * null when the reader may not read this plan's prices.
     */
    async published(
      view: RequestRuntimeView,
      termsQueryId: string,
      planId: string,
      company: string,
    ): Promise<readonly RatePriceRow[] | null> {
      const found = plansOf(view, termsQueryId).find(
        ({ plan }) => plan.id === planId,
      );
      if (!found) return null;
      const rows = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ tables: unknown[] }>(
              'SELECT tables FROM platform.billing_quote_terms($1,$2,$3,$4)',
              [
                view.release.releaseId,
                company,
                canonicalize(
                  billingPricingPlan(normalizeBillingPlan(found.plan)),
                ),
                '',
              ],
            )
          ).rows[0]?.tables ?? [],
      );
      return rows
        .flatMap((row) => {
          const { publishedAt, ...body } = row as Record<string, unknown>;
          const table = BillingRateTableSchema.parse(body);
          return table.selector.kind === 'base'
            ? [{ table, publishedAt: String(publishedAt) }]
            : [];
        })
        .sort(
          (a, b) =>
            Date.parse(b.table.effectiveFrom) -
              Date.parse(a.table.effectiveFrom) ||
            Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
        )
        .map(({ table }) => ({
          from: dayIn(table.effectiveFrom, found.zone),
          prices: priceWords(found.plan, table),
        }));
    },

    /** The proposal text for these typed amounts, or the sentence to show. */
    propose(
      view: RequestRuntimeView,
      termsQueryId: string,
      planId: string,
      amounts: Readonly<Record<string, string>>,
      from: string,
      version: string,
    ): { readonly text: string } | { readonly refusal: string } {
      const found = plansOf(view, termsQueryId).find(
        ({ plan }) => plan.id === planId,
      );
      if (!found) return { refusal: 'Choose a listed price rule.' };
      const { plan, zone } = found;
      for (const slot of plan.slots) {
        const value = amounts[slot.id] ?? '';
        const places =
          slot.kind === 'money' ? Math.min(slot.scale, 2) : slot.scale;
        if (!/^(?:0|[1-9]\d{0,14})(?:\.\d+)?$/u.test(value))
          return {
            refusal: `Enter the price ${slotWords(plan, slot)} as a number, such as 45.00.`,
          };
        if ((value.split('.')[1]?.length ?? 0) > places)
          return {
            refusal: `Enter the price ${slotWords(plan, slot)} with at most ${String(places)} decimal places.${places < slot.scale ? ` This form takes no more, although this price rule could hold ${String(slot.scale)}.` : ''}`,
          };
      }
      if (!/^\d{4}-\d{2}-\d{2}$/u.test(from))
        return { refusal: 'Choose the day the price applies from.' };
      const at = resolveTypedEntry(`${from}T00:00`, zone);
      if (at.status !== 'resolved') return { refusal: at.message };
      try {
        const table = checkedRateTable(plan, {
          schemaVersion: 'northstar.billing-rate-table/v1',
          version,
          planDigest: ratePlanDigest(plan),
          currency: plan.currency,
          effectiveFrom: at.instant,
          selector: { kind: 'base' },
          values: Object.fromEntries(
            plan.slots.map((slot) => [slot.id, amounts[slot.id]!]),
          ),
        });
        return { text: canonicalize(table) };
      } catch (error) {
        return {
          refusal: `This price cannot be published: ${(error as Error).message}.`,
        };
      }
    },

    /** What a stored proposal would publish, read back from its text. */
    stored(
      view: RequestRuntimeView,
      termsQueryId: string,
      planId: string,
      text: unknown,
    ): RatePriceRow | null {
      const found = plansOf(view, termsQueryId).find(
        ({ plan }) => plan.id === planId,
      );
      if (!found || typeof text !== 'string') return null;
      try {
        const table = checkedRateTable(found.plan, JSON.parse(text));
        return table.selector.kind === 'base'
          ? {
              from: dayIn(table.effectiveFrom, found.zone),
              prices: priceWords(found.plan, table),
            }
          : null;
      } catch {
        return null;
      }
    },
  };
}

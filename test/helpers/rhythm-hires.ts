/**
 * RHYTHM-CUSTOMER-1 on PostgreSQL: one kind of hire whose rhythm of billing
 * follows the hire, then its customer, then the company. Drafts only, by the
 * functions of Customize's forms; what a test types is typed as a page does it.
 * Hires and pumps are a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookingSlot,
  draftPriceRule,
  draftSettlement,
} from '../../packages/customization/src/index.js';
import type { PriceRuleChoice } from '../../packages/customization/src/booked-record-draft.js';
import { hireSteps, hireType, INVOICE, PUMP } from './proof-hire-designs.js';
import { ZONE, N, entity, field, relation, type Json } from './proof-names.js';
import type { Step } from './three-in-one-setup.js';

export const HIRE = hireType('Hires', { schedule: 'days28Reached' });
export const ruleChoice = (
  more: Partial<PriceRuleChoice>,
): PriceRuleChoice => ({
  record: entity(HIRE.local),
  name: HIRE.rule,
  unit: 'day',
  also: ['week', 'fourWeek'],
  schedule: 'days28Reached',
  rhythm: {},
  currency: 'CAD',
  customer: relation(`${HIRE.local}_customer`),
  currencyField: field(`${HIRE.local}_currency`),
  start: field(`${HIRE.local}_starts_at`),
  end: field(`${HIRE.local}_ends_at`),
  zone: ZONE,
  slot: `${N}slot.${HIRE.local}_pumps`,
  early: 'actualEnd',
  invoice: { target: entity(INVOICE) },
  ...more,
});
const rule = (more: Partial<PriceRuleChoice>): Step => ({
  name: `${HIRE.label}: price rule`,
  draft: (authored) => draftPriceRule(authored, ruleChoice(more)),
});
/** An agreement without anything booked: another trade, the same rule. */
export const STORE = hireType('Agreements');
/** A return may be written down as much as a month late: the same role, drafted
 * with another number of days. */
const lateReturns = (step: Step): Step => ({
  ...step,
  draft: (authored) => {
    const { patches, ...change } = step.draft(authored) as {
      patches: { kind: string }[];
    };
    const at = patches.findIndex((p) => p.kind === 'declareBookableResource');
    const before = applyCustomizationPatches(
      authored,
      patches.slice(0, at) as never,
      undefined,
      true,
    );
    assert.equal(before.status, 'applied');
    const { authored: made } = before as unknown as { authored: never };
    const slot = draftBookingSlot(
      bookableResourceTargets(made),
      bookingOwnerTargets(made),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity(HIRE.local),
          resourceEntityId: entity(PUMP),
          role: 'pumps',
          roleLabel: 'Pumps',
          fulfilment: 'tracked',
          maxBackdateDays: 31,
        },
      },
      [patches[at] as never],
    );
    return {
      ...change,
      patches: patches.map((p) => (p.kind === slot.kind ? slot : p)),
    };
  },
});
const withRule = (last: readonly Step[], types = [HIRE]) =>
  hireSteps(types).flatMap((step) =>
    step.name === `${HIRE.label}: price rule`
      ? last
      : step.name === `${STORE.label}: price rule`
        ? [
            {
              name: step.name,
              draft: (authored: Json) => {
                const { slot, early, ...choice } = ruleChoice({
                  record: entity(STORE.local),
                  name: STORE.rule,
                  schedule: 'days28',
                  customer: relation(`${STORE.local}_customer`),
                  currencyField: field(`${STORE.local}_currency`),
                  start: field(`${STORE.local}_starts_at`),
                  end: field(`${STORE.local}_ends_at`),
                });
                void [slot, early];
                return draftPriceRule(authored, choice);
              },
            },
          ]
        : step.name === HIRE.label
          ? [lateReturns(step)]
          : [step],
  );
export const RHYTHM_STEPS: readonly Step[] = withRule(
  [rule({ invoice: { newLabel: 'Hire invoice', prefix: 'HI' } })],
  [HIRE, STORE],
);
/** The same, where a customer can also ask to be billed ahead: the invoice and
 * its credit note are there before the rule. */
export const RHYTHM_AHEAD_STEPS: readonly Step[] = withRule([
  {
    name: 'A fee charged once brings the invoice',
    draft: (authored) =>
      draftPriceRule(authored, {
        record: entity(HIRE.local),
        name: 'Delivery',
        unit: 'atStart',
        schedule: 'end',
        currency: 'CAD',
        customer: relation(`${HIRE.local}_customer`),
        currencyField: field(`${HIRE.local}_currency`),
        start: field(`${HIRE.local}_starts_at`),
        end: field(`${HIRE.local}_ends_at`),
        zone: ZONE,
        invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
      }),
  },
  {
    name: 'A credit note that takes invoice lines back',
    draft: (authored) =>
      draftSettlement(authored, 'Hire credit', {
        target: entity(INVOICE),
        applicationLabel: 'Use hire credit',
        prefix: 'HC',
        creditRole: CREDIT_INVOICE_LINES,
      }),
  },
  rule({ rhythm: { ahead: true } }),
]);

export const BILLED = {
  days: 'billed_every_so_many_days',
  day: 'billed_monthly_through_this_day',
  done: 'billed_when_it_is_done',
  ahead: 'billed_ahead',
} as const;
export type Says = Partial<
  Record<keyof typeof BILLED, number | boolean | null>
>;

/** What these steps need of the world of a proof (`proof-world.ts`): named here,
 * so that a unit test takes the design without a database. */
interface Pages {
  readonly press: (operation: string, input: Json) => Promise<unknown>;
  readonly onRecord: (type: string, id: string) => Promise<Json>;
}
interface Database {
  readonly pool: { readonly query: (sql: string) => Promise<unknown> };
}

/** What a record says about how often it is billed, typed on it now. */
export async function says(
  w: Pages,
  type: string,
  id: string,
  what: Says,
): Promise<void> {
  // A field added to a ready-made record type carries `custom_` in its ID.
  const own = type.startsWith('custom_') ? type : `custom_${type}`;
  await w.press(`${type}_update`, {
    ...(await w.onRecord(type, id)),
    patch: Object.fromEntries(
      Object.entries(what).map(([k, value]) => [
        field(`${own}_${BILLED[k as keyof typeof BILLED]}`),
        // A page types a whole number as text.
        typeof value === 'number' ? String(value) : value,
      ]),
    ) as Json,
  });
}

/** The history of a record on the test's clock too: bookings are confirmed by
 * it, so what a customer said then must be kept by the same one. */
export async function historyOnTheClock(w: Database): Promise<void> {
  await w.pool.query(`
    CREATE FUNCTION public.history_on_the_clock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
      NEW.recorded_at := (SELECT instant FROM public.booking_test_clock) + (clock_timestamp() - statement_timestamp());
      RETURN NEW; END $$`);
  await w.pool.query(
    'CREATE TRIGGER history_on_the_clock BEFORE INSERT ON platform.trust_business_change_documents FOR EACH ROW EXECUTE FUNCTION public.history_on_the_clock()',
  );
}

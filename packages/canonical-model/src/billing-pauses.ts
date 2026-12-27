import { billingEvidenceQuery, type BillingPlan } from './billing.js';

/**
 * PAUSE-RENT-1: where a price rule and a recorded pause meet. A pause stands on
 * the use of what is booked. A rule that charges time by the agreed dates, or
 * in advance, never reads that use, so it would charge time the page says is
 * not charged. The two are refused together: here once, for the form, the
 * drafter and the compiler.
 */
type Row = Readonly<Record<string, unknown>>;
const rows = (source: unknown, key: string): readonly Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const target = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? value ?? '');

/** Whether a role of this record type records pauses. */
export function recordsPauses(
  source: unknown,
  ownerEntity: string,
  /** `stops`: whatever ends the charge before the return. */
  records?: 'stops',
): boolean {
  return rows(source, 'operations').some(
    (op) =>
      op.lifecycle !== 'retired' &&
      (records === 'stops'
        ? ['chargeStops', 'moments']
        : ['pauses', 'chargeStops', 'moments']
      ).includes(String((op.booking as Row | undefined)?.records)) &&
      (op.booking as Row).ownerEntity === ownerEntity,
  );
}

type Bound = Pick<BillingPlan, 'id' | 'components' | 'bindings'>;
/** The price rules bound to a record type that charge time. */
const timeRules = (source: unknown, ownerEntity: string) =>
  rows(source, 'billingPlans').flatMap((row) => {
    const plan = row as unknown as Bound;
    const { bindings } = plan;
    if (!bindings) return [];
    const evidence = rows(source, 'queries').find(
      (q) => q.queryId === bindings.evidenceQueryId,
    );
    const time = plan.components.filter((c) => c.kind === 'time');
    return target(evidence?.sourceEntity) === ownerEntity && time.length
      ? [
          {
            id: plan.id,
            source: bindings.arrearsSource,
            time,
            // RHYTHM-CUSTOMER-1: somebody may ask to be billed ahead.
            ahead: bindings.rhythm?.customer.aheadFieldId !== undefined,
          },
        ]
      : [];
  });

/** The bound price rules of a record type that charge time without reading
 * the use, by ID. */
export const pausesUnseenBy = (
  source: unknown,
  ownerEntity: string,
): readonly string[] =>
  timeRules(source, ownerEntity)
    .filter(
      (rule) =>
        !billingEvidenceQuery(rule.source) ||
        rule.ahead ||
        rule.time.some((c) => c.timing?.when === 'advance'),
    )
    .map(({ id }) => id);

/** Those that charge time after the return, to the agreed end or for a minimum
 * term. A stop before the return would leave out the days until the return and
 * charge the days after it: neither what the rule says nor what the stop says. */
export const stopsUndoneBy = (
  source: unknown,
  ownerEntity: string,
): readonly string[] =>
  timeRules(source, ownerEntity)
    .filter((rule) => {
      const early = billingEvidenceQuery(rule.source)?.earlyReturn;
      return early?.bill === 'agreedEnd' || early?.minimumTerm !== undefined;
    })
    .map(({ id }) => id);

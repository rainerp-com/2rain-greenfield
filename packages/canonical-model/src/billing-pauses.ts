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
export function recordsPauses(source: unknown, ownerEntity: string): boolean {
  return rows(source, 'operations').some(
    (op) =>
      op.lifecycle !== 'retired' &&
      (op.booking as Row | undefined)?.records === 'pauses' &&
      (op.booking as Row).ownerEntity === ownerEntity,
  );
}

/** The bound price rules of a record type that charge time without reading
 * the use, by ID. */
export function pausesUnseenBy(
  source: unknown,
  ownerEntity: string,
): readonly string[] {
  return rows(source, 'billingPlans').flatMap((row) => {
    const plan = row as unknown as Pick<
      BillingPlan,
      'id' | 'components' | 'bindings'
    >;
    const { bindings } = plan;
    if (!bindings) return [];
    const evidence = rows(source, 'queries').find(
      (q) => q.queryId === bindings.evidenceQueryId,
    );
    if (target(evidence?.sourceEntity) !== ownerEntity) return [];
    const time = plan.components.filter((c) => c.kind === 'time');
    if (!time.length) return [];
    return !billingEvidenceQuery(bindings.arrearsSource) ||
      time.some((c) => c.timing?.when === 'advance')
      ? [plan.id]
      : [];
  });
}

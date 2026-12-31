/**
 * TIME-PRICE-1: what ends an amount that repeats, in one wording for the form,
 * the preview, the approver, the assistant and the bill, and what a record type
 * can offer for it.
 */
import type { BillingQuoteEvidence } from '../../canonical-model/src/billing-evidence.js';
import { reading } from '../../canonical-model/src/billing-refusals.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (source: unknown, key: string): readonly Row[] =>
  ((source as Row)[key] as readonly Row[] | undefined) ?? [];
const targetOf = (value: unknown): unknown =>
  (value as Row | undefined)?.targetId;

export const SERVICE_ENDS = ['onDay', 'firstBack', 'allBack'] as const;
export type ServiceEndKind = (typeof SERVICE_ENDS)[number];
export const isServiceEnd = (value: unknown): value is ServiceEndKind =>
  SERVICE_ENDS.some((kind) => kind === value);
export const SERVICE_END_WORDS: Record<ServiceEndKind, string> = {
  onDay: 'On a day written on the record',
  firstBack: 'When the first thing handed over for it is back',
  allBack: 'When everything handed over for it is back',
};
/** The choice every rule has that says nothing: with the agreed end. */
export const SERVICE_END_USUAL = 'With the agreed end of the record';

/** What a rule with this choice does, for whoever says yes to it. */
export function serviceEndSentences(
  kind: ServiceEndKind,
  record: string,
  /** The date field of `onDay`, by its label. */
  day?: string,
): readonly string[] {
  if (kind === 'onDay')
    return [
      `The amount ends on the day in “${String(day)}”: that day is the last one it is charged for. While “${String(day)}” is empty, it ends with the agreed end.`,
      'The bill of the period in which it ended says so.',
    ];
  return [
    kind === 'firstBack'
      ? `The amount ends when the first of the things handed over for one of the ${record}, or for its lines, is back, also when that is before or after the agreed end.`
      : `The amount goes on until everything handed over for one of the ${record}, or for its lines, is back, also when that is before or after the agreed end. When something is handed over again later, it goes on again.`,
    'What is recorded as lost counts from then on like what is back, and the bill says that it was lost. Several booked together as one amount are back when all of them are.',
    'An exchange is no return. When nothing was handed over at all, it ends with the agreed end.',
    'The bill of the period in which it ended says what ended it, and when. A draft made before a return was corrected cannot be issued: generate the charges again.',
  ];
}

/** "Ended on 12 Mar 2027, 14:05: all 6 were back." for the period in which it
 * ended, else nothing. */
export function serviceEndedWords(
  line: {
    readonly servicePeriodStart: string;
    readonly servicePeriodEnd: string;
    readonly derivation: readonly unknown[];
  },
  zone: string | undefined,
): string {
  const ended = (
    line.derivation[0] as
      { readonly endedBy?: BillingQuoteEvidence['endedBy'] } | undefined
  )?.endedBy;
  if (!ended?.at || !zone) return '';
  const at = Date.parse(ended.at);
  if (
    at <= Date.parse(line.servicePeriodStart) ||
    at > Date.parse(line.servicePeriodEnd)
  )
    return '';
  // A day is charged whole, so it is named and not the midnight after it.
  if (ended.kind === 'onDay')
    return `Ended with ${reading(zone)(new Date(at - 1).toISOString())}, the day on the record.`;
  const out = ended.out ?? 0;
  const who =
    out === 1
      ? 'it'
      : `the ${ended.kind === 'firstBack' ? 'first' : 'last'} of ${String(out)}`;
  const what = `${who} was ${ended.lost ? 'lost' : 'back'}`;
  return `Ended on ${reading(zone, true)(ended.at)}, when ${what}.`;
}

/** Whether something is handed over for records of this type or their lines. */
export function handsThingsOver(source: unknown, entityId: string): boolean {
  const owners = new Set([
    entityId,
    ...rows(source, 'relations')
      .filter(
        (r) =>
          r.lifecycle !== 'retired' &&
          r.ownership === 'parentScopedChild' &&
          targetOf(r.targetEntity) === entityId,
      )
      .map((r) => String(targetOf(r.sourceEntity))),
  ]);
  return rows(source, 'operations').some((op) => {
    const booking = op.booking as Row | undefined;
    return (
      op.lifecycle !== 'retired' &&
      typeof booking?.ownerEntity === 'string' &&
      owners.has(booking.ownerEntity) &&
      booking.fulfilmentMode === 'tracked'
    );
  });
}
/** The date fields of a record type, which may say the last day. */
export const endDays = (
  source: unknown,
  entityId: string,
): readonly { readonly id: string; readonly label: string }[] =>
  rows(source, 'fields')
    .filter(
      (f) =>
        f.lifecycle !== 'retired' &&
        targetOf(f.entity) === entityId &&
        (f.fieldType as Row | undefined)?.kind === 'dateFieldType',
    )
    .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));

/** Why a rule cannot end so on this record type; null: it can. */
export function serviceEndProblem(
  source: unknown,
  entityId: string,
  label: string,
  ends:
    | { readonly kind: 'onDay'; readonly fieldId: string }
    | { readonly kind: 'firstBack' | 'allBack' },
): string | null {
  if (ends.kind === 'onDay')
    return endDays(source, entityId).some(({ id }) => id === ends.fieldId)
      ? null
      : `Choose a date of ${label} for the last day.`;
  return handsThingsOver(source, entityId)
    ? null
    : `Nothing is handed over for ${label} or its lines, so no return can end an amount. Add a booking with Hand over and Return first, or choose a day.`;
}

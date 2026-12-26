import {
  bookedTimeRoles,
  BOOKED_TIME_COUNTS,
  type BookedTimeCount,
} from '../../canonical-model/src/booked-time.js';
import { TOTAL_PLACES } from './derived-value.js';
import { literal } from './formula-text.js';

/**
 * FACTS-OF-DATES-1: "Time of a booking" in Customize: the booking roles whose
 * hand-over and return are recorded, and the change that shows their months,
 * weeks and days, with an allowance worked out of them if the owner says how
 * much one month, one week and one day allow.
 */
export interface BookedTimeOffer {
  readonly entityId: string;
  readonly label: string;
  readonly roles: readonly {
    readonly slotId: string;
    readonly label: string;
  }[];
}

interface Source {
  readonly entities: readonly unknown[];
  readonly operations?: readonly unknown[] | undefined;
  readonly queries?: readonly unknown[] | undefined;
}
type Row = Readonly<Record<string, unknown>>;

/** A role by the words of its Hold, as every other form calls it. */
export function bookedRoleWords(source: unknown, slotId: string): string {
  const hold = ((source as Source).operations ?? []).find((one) => {
    const { booking } = one as Row;
    return (
      (booking as Row | undefined)?.slotId === slotId &&
      (booking as Row).operation === 'hold'
    );
  }) as Row | undefined;
  const label = String(hold?.label ?? slotId);
  return `“${label.startsWith('Hold ') ? label.slice(5) : label}”`;
}

export function bookedTimeOffers(definition: unknown): BookedTimeOffer[] {
  const source = definition as Source;
  return (source.entities as readonly Row[]).flatMap((entity) => {
    if (entity.lifecycle === 'retired') return [];
    const entityId = String(entity.entityId);
    const roles = bookedTimeRoles(
      { operations: source.operations ?? [], queries: source.queries ?? [] },
      entityId,
    ).map(({ slotId }) => ({
      slotId,
      label: bookedRoleWords(source, slotId).slice(1, -1),
    }));
    return roles.length
      ? [{ entityId, label: String(entity.label), roles }]
      : [];
  });
}

export interface BookedTimeChoice {
  readonly entityId: string;
  readonly slotId: string;
  /** What each of the three is called on the record. */
  readonly labels: Readonly<Record<BookedTimeCount, string>>;
  /** What one month, week and day allow, and what that is called. */
  readonly allowance?:
    | (Readonly<Record<BookedTimeCount, string>> & { readonly label: string })
    | undefined;
  readonly showOn?: readonly ('page' | 'list')[] | undefined;
}

const NUMBER = /^\d{1,9}(?:\.\d{1,4})?$/u;
/** The change a person's choices make; null when one is not offered. */
export function draftBookedTime(
  offers: readonly BookedTimeOffer[],
  choice: BookedTimeChoice,
): unknown {
  const offer = offers.find(({ entityId }) => entityId === choice.entityId);
  const { allowance } = choice;
  const names = [
    ...BOOKED_TIME_COUNTS.map((count) => choice.labels[count].trim()),
    ...(allowance ? [allowance.label.trim()] : []),
  ];
  if (
    !offer?.roles.some(({ slotId }) => slotId === choice.slotId) ||
    names.some((name) => !name) ||
    new Set(names.map((name) => name.toLowerCase())).size !== names.length ||
    (allowance &&
      BOOKED_TIME_COUNTS.some((count) => !NUMBER.test(allowance[count])))
  )
    return null;
  const showOn = [...(choice.showOn ?? TOTAL_PLACES)];
  const member = (value: Row) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: offer.entityId,
    value: { ...value, showOn },
  });
  const part = (count: BookedTimeCount) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left: { kind: 'value', label: choice.labels[count].trim() },
    right: { kind: 'decimalLiteral', value: literal(allowance![count], false) },
  });
  const plus = (left: Row, right: Row) => ({
    kind: 'arithmetic',
    operator: 'add',
    left,
    right,
  });
  return {
    kind: 'changeSet',
    patches: [
      ...BOOKED_TIME_COUNTS.map((count) =>
        member({
          kind: 'total',
          label: choice.labels[count].trim(),
          source: { kind: 'booking', slotId: choice.slotId, count },
        }),
      ),
      ...(allowance
        ? [
            member({
              kind: 'derivedTotal',
              label: allowance.label.trim(),
              expression: plus(
                plus(part('months'), part('weeks')),
                part('days'),
              ),
              scale: Math.max(
                ...BOOKED_TIME_COUNTS.map(
                  (count) =>
                    literal(allowance[count], false).split('.')[1]?.length ?? 0,
                ),
              ),
            }),
          ]
        : []),
    ],
  };
}

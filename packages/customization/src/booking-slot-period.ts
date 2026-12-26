import { followsRole } from '../../canonical-model/src/booking-kind.js';
import { createHash } from 'node:crypto';
import { canonicalize, CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

/**
 * BOOKING-EDGES-1 (N3): the booking a record raises takes its hours from the
 * record's own two dates. The owner names, for one booking role, which
 * date-and-time field of the booking record is the start and which the end;
 * Hold then starts from them, the review compares when the person chose other
 * hours, and the page says so when the record's dates change afterwards.
 *
 * It is a setting of an existing role (`addBookingSlotTasks` with `period`),
 * beside the stock setting: a later member replaces it and `period: null`
 * removes it. It is written on the Hold Task's own interval input, so nothing
 * about the booking itself changes and no booking is ever moved by it.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
export const slotPeriodChoices = z.strictObject({
  period: z.strictObject({ start: id, end: id }).nullable(),
});
export type SlotPeriodChoices = z.infer<typeof slotPeriodChoices>;
export const slotPeriodDraft = [
  z.strictObject({
    action: z.literal('takePeriod'),
    slotId: z.string().max(200),
    /** Listed date-and-time fields of the record that books. */
    start: id,
    end: id,
  }),
  z.strictObject({
    action: z.literal('leavePeriod'),
    slotId: z.string().max(200),
  }),
] as const;

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');
const labelOf = (source: unknown, entityId: string) =>
  String(
    rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

export function slotPeriodRevision(slotId: string, c: SlotPeriodChoices) {
  return (
    slotId.split(':')[0]! +
    ':revision.bk_' +
    createHash('sha256')
      .update(canonicalize(['booking.slotPeriod/v1', slotId, c]))
      .digest('hex')
  );
}

interface PeriodRole {
  readonly slotId: string;
  readonly role: string;
  readonly owner: string;
  /** The Hold Task's interval input on the owner's page. */
  readonly input: Row;
  /** The fields the page's own record read shows. */
  readonly shown: ReadonlySet<string>;
}
/** Every booking role whose record page asks for the hours of a Hold. */
function periodRoles(source: unknown): PeriodRole[] {
  const holds = new Map(
    rows(source, 'operations').flatMap((op) => {
      const b = op.booking as Row | undefined;
      return active(op) &&
        b?.bindingVersion === 'booking.commitment/v1' &&
        b.operation === 'hold' &&
        !followsRole(source, b)
        ? [[String(op.operationId), { op, b }] as const]
        : [];
    }),
  );
  return rows(source, 'surfaces').flatMap((surface) => {
    if (!active(surface) || surface.surfaceRole !== 'record') return [];
    const read = rows(source, 'queries').find(
      (q) => q.queryId === target(surface.dataSource),
    );
    return rows(surface.composition, 'actions').flatMap((action) => {
      const steps = rows(action, 'steps');
      const hold =
        steps.length === 1 ? holds.get(target(steps[0]!.operation)) : undefined;
      const input = rows(action, 'inputs').find((i) => i.type === 'interval');
      return hold && input && target(read?.sourceEntity) === hold.b.ownerEntity
        ? [
            {
              slotId: String(hold.b.slotId),
              role: String(hold.op.label ?? hold.b.slotId).replace(
                /^Hold /u,
                '',
              ),
              owner: String(hold.b.ownerEntity),
              input,
              shown: new Set(
                rows(read, 'selections').map((s) => target(s.field)),
              ),
            },
          ]
        : [];
    });
  });
}

export interface SlotPeriodTarget {
  readonly slotId: string;
  readonly role: string;
  readonly ownerLabel: string;
  readonly dates: readonly { readonly id: string; readonly label: string }[];
  /** The two dates the role takes today. */
  readonly taken?: { readonly start: string; readonly end: string };
}
export const SLOT_PERIOD_SENTENCES = Object.freeze({
  unknown: 'Choose a listed booking role whose page has a Hold button.',
  dates: (owner: string, labels: readonly string[]) =>
    `Choose two different date-and-time fields of ${owner}: ${labels.join(', ')}.`,
  same: 'Choose two different fields: when the booking starts, and when it ends.',
  unchanged: (role: string) => `“${role}” already takes its hours from these.`,
  notTaken: (role: string) =>
    `“${role}” does not take its hours from the record, so there is nothing to remove.`,
});

const datesOf = (source: unknown, role: PeriodRole) =>
  rows(source, 'dateTimeFields')
    .filter(
      (d) => d.entityId === role.owner && role.shown.has(String(d.fieldId)),
    )
    .flatMap((d) => {
      const field = rows(source, 'fields').find((f) => f.fieldId === d.fieldId);
      return active(field)
        ? [{ id: String(d.fieldId), label: String(field.label) }]
        : [];
    });
const takenOf = (role: PeriodRole) =>
  role.input.periodFrom as SlotPeriodTarget['taken'] | undefined;

/** The catalog the Customize form and the AI drafter share. */
export function slotPeriodTargets(source: unknown): SlotPeriodTarget[] {
  return periodRoles(source)
    .flatMap((role) => {
      const dates = datesOf(source, role);
      const taken = takenOf(role);
      return dates.length >= 2 || taken
        ? [
            {
              slotId: role.slotId,
              role: role.role,
              ownerLabel: labelOf(source, role.owner),
              dates,
              ...(taken ? { taken } : {}),
            },
          ]
        : [];
    })
    .sort((a, b) =>
      `${a.ownerLabel} ${a.role}`.localeCompare(`${b.ownerLabel} ${b.role}`),
    );
}

/** The sentence the form shows: what the owner turns on, in full. */
export const slotPeriodSentence = (t: SlotPeriodTarget): string =>
  `Hold for “${t.role}” starts from the two dates of the ${t.ownerLabel}. The person may choose other hours; the review then shows both. While it is booked those two dates belong to the booking: neither changes to another time until the booking is cancelled or over. If other hours were chosen, its page says so and shows both. A booking is never moved by itself.`;

/** The member for a listed role. Anything not listed is refused here. */
export function draftSlotPeriod(
  targets: readonly SlotPeriodTarget[],
  choice: z.infer<(typeof slotPeriodDraft)[number]>,
) {
  const t = targets.find((x) => x.slotId === choice.slotId);
  if (!t) throw new Error(SLOT_PERIOD_SENTENCES.unknown);
  if (choice.action === 'leavePeriod') {
    if (!t.taken) throw new Error(SLOT_PERIOD_SENTENCES.notTaken(t.role));
  } else {
    if (choice.start === choice.end)
      throw new Error(SLOT_PERIOD_SENTENCES.same);
    if (
      ![choice.start, choice.end].every((c) => t.dates.some((d) => d.id === c))
    )
      throw new Error(
        SLOT_PERIOD_SENTENCES.dates(
          t.ownerLabel,
          t.dates.map((d) => d.label),
        ),
      );
  }
  const choices = slotPeriodChoices.parse({
    period:
      choice.action === 'leavePeriod'
        ? null
        : { start: choice.start, end: choice.end },
  });
  return {
    kind: 'addBookingSlotTasks' as const,
    slotId: t.slotId,
    revision: slotPeriodRevision(t.slotId, choices),
    choices,
  };
}

/** Writes, replaces or removes one role's dates; a refusal's plain sentence. */
export function applySlotPeriod(
  authored: Row,
  slotId: string,
  { period }: SlotPeriodChoices,
): { readonly sentence: string; readonly subject: string } | null {
  const refuse = (sentence: string, subject = slotId) => ({
    sentence,
    subject,
  });
  const role = periodRoles(authored).find((r) => r.slotId === slotId);
  if (!role) return refuse(SLOT_PERIOD_SENTENCES.unknown);
  const taken = takenOf(role);
  if (!period) {
    if (!taken) return refuse(SLOT_PERIOD_SENTENCES.notTaken(role.role));
    delete role.input.periodFrom;
    return null;
  }
  if (period.start === period.end)
    return refuse(SLOT_PERIOD_SENTENCES.same, period.start);
  const dates = datesOf(authored, role);
  for (const chosen of [period.start, period.end])
    if (!dates.some((d) => d.id === chosen))
      return refuse(
        SLOT_PERIOD_SENTENCES.dates(
          labelOf(authored, role.owner),
          dates.map((d) => d.label),
        ),
        chosen,
      );
  if (taken && canonicalize(taken) === canonicalize(period))
    return refuse(SLOT_PERIOD_SENTENCES.unchanged(role.role));
  role.input.periodFrom = { ...period };
  return null;
}

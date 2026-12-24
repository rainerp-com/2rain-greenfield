/**
 * HIRE-CORRECT-1: what a person reads before a hand-over or a return is put
 * right: which moment becomes which, or what never happened; who else had the
 * unit then; what stays as it is; what stock says afterwards; and what of the
 * bill changes. Every amount is the billing engine's own, and the booking and
 * the stock engine decide again, under their locks, when it is confirmed.
 */
import type {
  DatesPrice,
  DatesPriceRequest,
  PlannedUse,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import type { BookingRecorded } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import { compiledStateField } from '../../../packages/canonical-model/src/cancel-effects.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/schemas.js';
import { openedRecordKey } from '../../../packages/runtime/src/opened-record-run.js';
import { pinnedRecordReadQuery } from '../../../packages/runtime/src/record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  type UnitStockPreview,
  type UseCorrection,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type {
  SemanticQueryGateway,
  SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { stateLabelFromId } from './linked-step-review.js';
import {
  actionBookingSlot,
  correctionOf,
  firstStepBooking,
  recordTitle,
  resourceTitle,
  slotBinding,
  stockNames,
  type StatableMove,
  zoned,
  type LiveBookings,
} from './booking-task.js';

type Action = SurfaceComposition['actions'][number];
type Invoke = SemanticQueryGateway['invoke'];

export interface CorrectionReview {
  readonly lines: readonly string[];
  /** Added to the step's arguments when it is confirmed. */
  readonly arguments: Readonly<Record<string, ImmutableJsonValue>>;
}

/** The moment a correction's form opens with: what is recorded now. */
export function recordedWhen(
  operation: StatableMove['operation'],
  action: Action,
  bookings: LiveBookings | undefined,
): { readonly at: string; readonly offset: string } {
  const slotId = actionBookingSlot(action);
  const last =
    bookings?.status === 'ready' &&
    (operation === 'correctStart' || operation === 'correctEnd')
      ? bookings.recorded?.find((r) => r.slotId === slotId)
      : undefined;
  const instant =
    operation === 'correctEnd' ? last?.returned : last?.handedOver;
  return {
    at:
      instant && bookings?.status === 'ready'
        ? zoned(instant, bookings.zone).replace(' ', 'T')
        : '',
    offset: '',
  };
}

/** The stage a record is in, in words; null for a type without stages. */
export function recordStage(
  view: RequestRuntimeView,
  record: Pick<SemanticRecordDto, 'entityId' | 'values'>,
): string | null {
  const field = compiledStateField(
    view.projections.operation.payload,
    record.entityId,
  );
  const state = field ? record.values[field] : null;
  return typeof state === 'string'
    ? stateLabelFromId(state, record.entityId)
    : null;
}

const cents = (amount: string) => BigInt(amount.replace('.', ''));
const amountOf = (value: bigint) => {
  const digits = value.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
};

/** What the correction does to the bill, in words; the amounts are the
 * engine's. An issued invoice never changes: what a person has to do is said. */
export function correctionPriceWords(
  price: DatesPrice,
  back: string | null,
): string[] {
  switch (price.status) {
    case 'none':
      return ['No price rule bills this record, so nothing is billed by it.'];
    case 'withheld':
      return [
        'You may not see what it costs. Ask somebody who may before you confirm.',
      ];
    case 'refused':
      return [`After this its charge cannot be worked out: ${price.reason}`];
    case 'price': {
      const [now, then] = price.amounts as [string, string];
      const money = (amount: string) => `${price.currency} ${amount}`;
      const lines = [
        `${back ? `Price if it comes back on ${back}` : 'Price'}: ${money(then)} before tax. ${now === then ? 'That is the same as for what is recorded now.' : `For what is recorded now: ${money(now)}.`}`,
      ];
      if (price.billed === 'withheld')
        lines.push(
          'You may not see what is invoiced already. An invoice that was issued does not change; ask somebody who may see it whether a credit is needed.',
        );
      else if (price.billed && cents(price.billed.issued) > 0n) {
        const { issued, credited } = price.billed;
        const byHand = cents(price.billed.byHand);
        const stands = cents(issued) + byHand - cents(credited);
        const over = stands - cents(then);
        const next = cents(then) - cents(issued);
        // Whether a credit counts as billed is not decided yet, so the charges
        // take no part of one that a correction asked for: a person does.
        const again =
          cents(price.billed.asked) - byHand + (next < 0n ? next : 0n);
        const credit =
          cents(credited) > 0n
            ? `, of which ${money(credited)} was credited`
            : '';
        lines.push(
          `${money(amountOf(cents(issued) + byHand))} is invoiced already${credit}, and that invoice does not change. ${
            over > 0n
              ? `That is ${money(amountOf(over))} too much${back ? ' if it comes back then' : ''}: give a credit for ${money(amountOf(over))}.`
              : over === 0n || (again <= 0n && next <= 0n)
                ? 'Nothing more is owed.'
                : [
                    ...(again <= 0n
                      ? []
                      : back
                        ? [
                            'A credit is not billed again by itself: what of it is owed is said on this record as time passes, and a person bills it by hand.',
                          ]
                        : [
                            `A credit is not billed again by itself: bill ${money(amountOf(again))} by hand.`,
                          ]),
                    ...(next <= 0n
                      ? []
                      : [
                          again > 0n
                            ? `The next charge bills the other ${money(amountOf(next))}.`
                            : 'The next charge bills the difference.',
                        ]),
                  ].join(' ')
          }`,
        );
      }
      return lines;
    }
  }
}

const HALF: Readonly<Record<'out' | 'back', string>> = {
  out: 'out',
  back: 'back where it is kept',
};
/** Where stock counts it after the correction, and from when until when. */
function stockLines(
  moved: UnitStockPreview,
  [item, home, out]: readonly [string, string, string],
  at: (instant: string) => string,
): string[] {
  return (moved.stretches ?? []).map(
    ({ counted, from, until }) =>
      `Stock counts ${moved.quantity} ${moved.unit} of ${item} as ${HALF[counted]}, at ${counted === 'out' ? out : home} and no longer at ${counted === 'out' ? home : out}, from ${at(from)}${until ? ` until ${at(until)}` : ' on'}.`,
  );
}

const overlaps = (
  one: { readonly start: string; readonly end?: string | undefined },
  from: number,
  until: number,
) =>
  Date.parse(one.start) < until &&
  (one.end === undefined || Date.parse(one.end) > from);

export async function correctionReview(
  view: RequestRuntimeView,
  action: Action,
  bookings: LiveBookings | undefined,
  record: SemanticRecordDto,
  scope: string | null,
  statedAt: string | null,
  ask: {
    readonly invoke: Invoke;
    readonly operationGateway: Pick<
      SemanticOperationGateway,
      'previewUnitStock'
    >;
    readonly isText: (fieldId: string) => boolean;
    readonly typeLabel: (entityId: string) => string;
    readonly owner: string;
    /** The stage the record is in now, in words, when it has one. */
    readonly stage: string | null;
    readonly forDates:
      ((request: DatesPriceRequest) => Promise<DatesPrice>) | undefined;
  },
): Promise<CorrectionReview | { readonly refusal: string } | null> {
  const what = correctionOf(action, firstStepBooking(view, action));
  if (!what) return null;
  const refusal = (sentence: string) => ({
    refusal: `${sentence} Nothing was changed.`,
  });
  const last: BookingRecorded | undefined =
    bookings?.status === 'ready'
      ? bookings.recorded?.find((r) => r.slotId === what.slotId)
      : undefined;
  if (!last || bookings?.status !== 'ready' || !scope)
    return refusal(
      'What was recorded of this booking cannot be read here now. Open the record again.',
    );
  const { zone } = bookings;
  const at = (instant: string) => zoned(instant, zone);
  const binding = slotBinding(view, what.slotId);
  const title =
    binding && last.resourceId
      ? await resourceTitle(
          view,
          binding,
          last.resourceId,
          scope,
          ask.invoke,
          ask.isText,
        ).catch(() => null)
      : null;
  const unit = title ?? 'The unit';
  const out = last.returned === null;
  const end = what.what;
  if (end === 'end' && out)
    return refusal(
      `${unit} is still out, so it has no return to correct. Use Return, and say there when it came back.`,
    );
  if (last.exchanged && (end === 'start' || (end === 'takeBack' && out)))
    return refusal(
      `${unit} came by an exchange, and its hand-over is the moment the other one came back. An exchange cannot be put right here.`,
    );
  const recordedAt = end === 'end' ? last.returned! : last.handedOver;
  // A page shows minutes; the seconds of a press are not a correction.
  if (end !== 'takeBack' && statedAt && at(statedAt) === at(recordedAt))
    return refusal(
      `${at(recordedAt)} is what is recorded already. Enter when it really was.`,
    );
  if (end !== 'takeBack' && !statedAt) return null;
  const use: PlannedUse | null =
    end === 'takeBack'
      ? out
        ? null
        : { start: last.handedOver, end: null }
      : {
          start: end === 'start' ? statedAt! : last.handedOver,
          end: end === 'end' ? statedAt! : last.returned,
        };
  if (use?.end && Date.parse(use.end) <= Date.parse(use.start))
    return refusal(
      `Then ${unit} would have come back on ${at(use.end)}, before it went out on ${at(use.start)}.`,
    );
  // Who else had it in the time that is added, by its record's own name.
  const added: readonly (readonly [number, number])[] = !use
    ? []
    : [
        [Date.parse(use.start), Date.parse(last.handedOver)],
        [
          Date.parse(last.returned ?? use.start),
          use.end === null ? (out ? 0 : Infinity) : Date.parse(use.end),
        ],
      ];
  const others = last.others.filter((o) =>
    added.some(([from, until]) => from < until && overlaps(o, from, until)),
  );
  const named = async (by: BookingRecorded['others'][number]['by']) => {
    const read = by && pinnedRecordReadQuery(view, by.entityId);
    const name =
      read &&
      (await recordTitle(
        view,
        read,
        by.recordId,
        scope,
        ask.invoke,
        ask.isText,
      ).catch(() => null));
    return name
      ? `${ask.typeLabel(by.entityId)} ${name}`
      : 'another booking that you may not see';
  };
  if (others.length)
    return refusal(
      `${unit} was out for somebody else then: ${(
        await Promise.all(
          others
            .slice(0, 3)
            .map(
              async (o) =>
                `${await named(o.by)}, from ${at(o.start)}${o.end ? ` to ${at(o.end)}` : ' and still'}`,
            ),
        )
      ).join('; ')}. Correct that one first, if it is the wrong one.`,
    );
  const lines: string[] = [];
  if (end === 'takeBack')
    lines.push(
      ...(out
        ? [
            `The hand-over of ${unit} on ${at(last.handedOver)} never happened. No use of it is left on this ${ask.owner}.`,
            ...(last.paused
              ? ['The down time recorded in it is taken back with it.']
              : []),
            `The booking stays confirmed, ${at(last.agreed.start)} to ${at(last.agreed.end)}, and ${unit} can be handed over later. Cancel the booking if it is not wanted.`,
          ]
        : [
            `The return of ${unit} on ${at(last.returned!)} never happened. It has been out since ${at(last.handedOver)} and still is. Press Return when it comes back.`,
            ...(last.paused
              ? [
                  'If it was down when it was returned, it is down again until somebody resumes it or it comes back.',
                ]
              : []),
          ]),
    );
  else
    lines.push(
      `${unit} ${end === 'start' ? 'was handed over' : 'came back'} on ${at(statedAt!)}, not on ${at(recordedAt)}.`,
    );
  if (end === 'end' && last.paused)
    lines.push(
      'Down time that ended with the return ends at the new time instead.',
    );
  if (ask.stage)
    lines.push(
      `The stage of this ${ask.owner} stays “${ask.stage}”, and ${unit} keeps its own. Move them yourself where that no longer fits.`,
    );
  // A record its return opened is about a unit that came back.
  if (end === 'takeBack' && !out && last.pressed) {
    const opens = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (op) =>
        op.opens &&
        'booking' in op &&
        op.booking?.slotId === what.slotId &&
        op.booking.operation === 'return',
    )?.opens;
    const read = opens && pinnedRecordReadQuery(view, opens.entityId);
    const name =
      read &&
      (await recordTitle(
        view,
        read,
        openedRecordKey(last.pressed, 'record'),
        scope,
        ask.invoke,
        ask.isText,
      ).catch(() => null));
    if (name)
      lines.push(
        `The return opened ${ask.typeLabel(opens.entityId)} ${name}. It has to be cancelled or archived first; if it is not, this is refused.`,
      );
  }
  const args: Record<string, ImmutableJsonValue> = {};
  const correction: UseCorrection =
    end === 'takeBack' ? { takeBack: true } : { [end]: statedAt! };
  if (what.stocked) {
    const moved = await ask.operationGateway.previewUnitStock(
      view as never,
      action.steps[0]!.operation.targetId,
      record.recordId,
      last.bookingId,
      scope,
      undefined,
      correction,
    );
    if (!moved)
      lines.push(
        `This moves no stock: ${unit} went out before its role moved stock.`,
      );
    else {
      const names = await stockNames(
        view,
        moved,
        scope,
        ask.invoke,
        ask.isText,
      );
      if (!names)
        return refusal(
          'You cannot see the item or the places this moves stock between, so it cannot be confirmed here. Ask whoever manages roles.',
        );
      // The places are those of the first transfer.
      const [item, from, to] = names;
      const outFirst =
        moved.stretches?.at(-1)?.until === null
          ? moved.stretches.at(-1)!.counted === 'out'
          : moved.stretches?.[0]?.counted === 'out';
      lines.push(
        ...stockLines(
          moved,
          outFirst ? [item, from, to] : [item, to, from],
          at,
        ),
      );
      Object.assign(args, moved.arguments);
    }
  }
  // The billing engine reads one spelling of an instant.
  const iso = (instant: string) => new Date(instant).toISOString();
  const agreed = { start: iso(last.agreed.start), end: iso(last.agreed.end) };
  if (ask.forDates)
    lines.push(
      ...correctionPriceWords(
        await ask
          .forDates({
            entityId: record.entityId,
            recordId: record.recordId,
            company: scope,
            slotId: what.slotId,
            billed: true,
            dates: [
              { record: {}, booked: agreed },
              {
                record: {},
                booked: agreed,
                use: use && {
                  start: iso(use.start),
                  end: use.end && iso(use.end),
                },
              },
            ],
          })
          .catch((): DatesPrice => ({
            status: 'refused',
            reason: 'Try again, or ask somebody who may see the prices.',
          })),
        use && use.end === null ? at(last.agreed.end) : null,
      ),
    );
  return { lines, arguments: args };
}

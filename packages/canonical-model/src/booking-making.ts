/**
 * PICK-1: “make a booking”, taken apart. What the booking engine asks today
 * stands here as choices with a closed list of answers (`act-behavior.ts`), and
 * beside them the answers that a company can choose since: it begins right away,
 * it ends after a fixed length, it is always one, it is firm at once.
 *
 * A role that chose nothing is made as before, by the same statement with the
 * same values: nothing here runs for it. Where a role did choose, this is the one
 * place that says which boxes there are, what is filled in and what is refused;
 * the page, the engine and the check of a set-up all ask it. The diary, what is
 * free, the approvals and what is once only are no choices. They stay in the
 * engine, whole. Nothing here names a record type, a page or a trade.
 */
import {
  BehaviorRefusal,
  completeAct,
  heldBehaviors,
  nameOfValue,
  type ActContract,
  type BehaviorValues,
  type ChosenBehaviors,
} from './act-behavior.js';
import type { BookingLength, BookingMakes } from './booking-binding-schema.js';

/** What is missing is refused by the names that the engine gives it today. */
const WHAT = 'booking.endpointUnavailable';
const WHEN = 'booking.invalidCalendar';
const MANY = 'booking.invalidQuantity';
/** Given all the same, where the company chose that nobody is asked. */
export const BOOKING_NOT_ASKED = 'booking.notAskedHere';
/** The start is asked, and what was given is no one moment. */
export const BOOKING_ONE_START = 'booking.oneStartHere';

const named = { from: [], mayFail: false } as const;

export const MAKE_BOOKING: ActContract = {
  act: 'booking.make',
  label: 'Make a booking',
  values: {
    what: 'what is booked',
    start: 'the start',
    end: 'the end',
    quantity: 'how many',
  },
  programs: ['confirm'],
  always: [
    {
      id: 'core',
      label: 'Booking',
      needs: [
        { value: 'what', refusal: WHAT },
        { value: 'quantity', refusal: MANY },
        { value: 'start', refusal: WHEN },
        { value: 'end', refusal: WHEN },
      ],
      shows: [{ value: 'what', must: true }],
    },
  ],
  choices: [
    {
      id: 'kind',
      label: 'What can be booked',
      width: 'recordType',
      answers: [
        { id: 'unit', label: 'one thing, by its name' },
        { id: 'class', label: 'some of a kind' },
      ],
    },
    {
      id: 'amount',
      label: 'How many at a time',
      width: 'recordType',
      answers: [
        {
          id: 'asked',
          label: 'asked',
          shows: [{ value: 'quantity', must: true }],
        },
        {
          id: 'one',
          label: 'always one',
          fills: [{ value: 'quantity', with: 'one', ...named }],
        },
      ],
    },
    {
      id: 'begins',
      label: 'When it begins',
      width: 'recordType',
      answers: [
        {
          id: 'asked',
          label: 'asked',
          shows: [{ value: 'start', must: true }],
        },
        {
          id: 'now',
          label: 'right away',
          fills: [{ value: 'start', with: 'rightAway', ...named }],
        },
      ],
    },
    {
      id: 'ends',
      label: 'When it ends',
      width: 'recordType',
      answers: [
        { id: 'asked', label: 'asked', shows: [{ value: 'end', must: true }] },
        {
          id: 'length',
          label: 'after a fixed length',
          fills: [
            { value: 'end', with: 'length', from: ['start'], mayFail: false },
          ],
        },
      ],
    },
    {
      id: 'firm',
      label: 'When it is firm',
      width: 'recordType',
      answers: [
        { id: 'later', label: 'after a second press' },
        { id: 'atOnce', label: 'at once', runs: ['confirm'] },
      ],
    },
    {
      id: 'followed',
      label: 'Whether it is handed over and taken back',
      width: 'recordType',
      answers: [
        { id: 'scheduled', label: 'no' },
        { id: 'tracked', label: 'yes' },
      ],
    },
  ],
  impossible: [
    {
      when: { kind: ['unit'], amount: ['asked'] },
      because: 'a thing that is booked by its name is one, and nothing else',
    },
  ],
};

/** The Hold of a role, as its release holds it. */
export interface MadeBooking {
  readonly kind?: unknown;
  readonly fulfilmentMode?: unknown;
  readonly makes?: BookingMakes | undefined;
}
/** The answers of a role; `firm` is told by its button, not by its Hold. */
export const chosenMaking = (
  booking: MadeBooking,
  firm = false,
): ChosenBehaviors => ({
  kind: booking.kind === 'class' ? 'class' : 'unit',
  amount:
    booking.kind !== 'class' || booking.makes?.amount === 'one'
      ? 'one'
      : 'asked',
  begins: booking.makes?.begins === 'now' ? 'now' : 'asked',
  ends: booking.makes?.length ? 'length' : 'asked',
  firm: firm ? 'atOnce' : 'later',
  followed: booking.fulfilmentMode === 'tracked' ? 'tracked' : 'scheduled',
});

/** Which of the boxes of a booking there are in this role. */
export function makingBoxes(booking: MadeBooking): {
  readonly start: boolean;
  readonly end: boolean;
  readonly quantity: boolean;
} {
  const { boxes } = heldBehaviors(MAKE_BOOKING, chosenMaking(booking));
  const shows = (value: string) => boxes.some((box) => box.value === value);
  return {
    start: shows('start'),
    end: shows('end'),
    quantity: shows('quantity'),
  };
}

const NOW = 'now';
const LENGTH = 'length';
const notAsked = (value: string) =>
  new BehaviorRefusal(
    BOOKING_NOT_ASKED,
    value,
    `Nobody is asked for ${nameOfValue(MAKE_BOOKING, value)} here.`,
  );
const oneStart = () =>
  new BehaviorRefusal(
    BOOKING_ONE_START,
    'start',
    'The start has to be one day with its hour, or right away.',
  );
/** All that hours are said with. */
const PARTS: readonly string[] = [
  ...['kind', 'start', 'end', 'length'],
  ...['startOffsetSeconds', 'endOffsetSeconds'],
];
const object = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What is filled in for an end: so long after its start. The database works
 * out when that is, so the same press again says the same. */
const same = (one: unknown, other: BookingLength | undefined) =>
  other !== undefined &&
  object(one) &&
  one.count === other.count &&
  one.unit === other.unit &&
  Object.keys(one).length === 2;

/**
 * The arguments of a Hold, complete. Where the company chose nothing they are the
 * very ones that were given. What is given for something that nobody is asked is
 * refused, unless it is what is filled in there anyway: a page that was read
 * before says just that.
 */
export async function completeMaking(
  booking: MadeBooking,
  given: BehaviorValues,
): Promise<BehaviorValues> {
  const { resourceId, quantity, interval, ...rest } = given;
  const typed = object(interval) ? interval : {};
  const { makes } = booking;
  if (typed.length !== undefined && !same(typed.length, makes?.length))
    throw notAsked('end');
  if (!makes) return given;
  const { length } = makes;
  // Whatever is given in another shape is refused, never passed over: it would be
  // booked for hours that whoever gave it did not mean.
  if (interval !== undefined && !object(interval))
    throw notAsked(makes.begins ? 'start' : 'end');
  const other = Object.keys(typed).find((part) => !PARTS.includes(part));
  if (other !== undefined) throw notAsked(makes.begins ? 'start' : 'end');
  // The engine's own two markers are not values a caller can put in a box.
  // Right away is selected by its kind; a length is the company's exact object.
  if (typed.start === NOW) throw makes.begins ? notAsked('start') : oneStart();
  if (typed.end === LENGTH)
    throw length
      ? notAsked('end')
      : new BehaviorRefusal(WHEN, 'end', 'The end must name a date or time.');
  if (
    makes.begins &&
    (typed.startOffsetSeconds !== undefined ||
      (typed.kind !== undefined && typed.kind !== 'now'))
  )
    throw notAsked('start');
  if (length && typed.endOffsetSeconds !== undefined) throw notAsked('end');
  // So many hours run from an hour: a day alone would begin when business does.
  if (length?.unit === 'hours' && typed.kind === 'date') throw oneStart();
  // “Now” beside an hour: one of the two is not meant, and nobody can say which.
  if (
    typed.kind === 'now' &&
    (typed.start !== undefined || typed.startOffsetSeconds !== undefined)
  )
    throw makes.begins ? notAsked('start') : oneStart();
  const values = await completeAct(
    MAKE_BOOKING,
    chosenMaking(booking),
    {
      what: resourceId,
      quantity,
      start: typed.start ?? (typed.kind === 'now' ? NOW : undefined),
      end: typed.end ?? (typed.length === undefined ? undefined : LENGTH),
    },
    { one: () => '1', rightAway: () => NOW, length: () => LENGTH },
  ).catch((error: unknown) => {
    throw error instanceof BehaviorRefusal && error.code.startsWith('behavior.')
      ? notAsked(error.value)
      : error;
  });
  const { kind, startOffsetSeconds, endOffsetSeconds } = typed;
  return {
    ...rest,
    resourceId: values.what,
    quantity: values.quantity,
    interval: {
      ...(values.start === NOW
        ? { kind: 'now' }
        : {
            kind: kind ?? 'time',
            start: values.start,
            ...(startOffsetSeconds !== undefined && { startOffsetSeconds }),
          }),
      ...(values.end === LENGTH
        ? { length }
        : {
            end: values.end,
            ...(endOffsetSeconds !== undefined && { endOffsetSeconds }),
          }),
    },
  };
}

/** “3 hours”, “1 day”. */
export const lengthWords = ({ count, unit }: BookingLength): string =>
  `${String(count)} ${count === 1 ? unit.slice(0, -1) : unit}`;

/** What the assistant is told to give a Hold whose role does not ask for all of
 * it: the parts that are asked and no other. Null: the role chose nothing. */
export function askedWhenBooked(
  booking: (MadeBooking & { readonly operation?: unknown }) | null | undefined,
): string | null {
  if (!booking?.makes || booking.operation !== 'hold') return null;
  const { start, end, quantity } = makingBoxes(booking);
  const hours = [
    start && '"start": "YYYY-MM-DDTHH:MM"',
    end && '"end": "YYYY-MM-DDTHH:MM"',
  ].filter(Boolean);
  return `required: {${[
    '"resourceId": "<record id of what is booked>"',
    quantity && '"quantity": "<how many>"',
    hours.length && `"interval": {${hours.join(', ')}}`,
  ]
    .filter(Boolean)
    .join(', ')}}; the company chose the rest, so give nothing else`;
}

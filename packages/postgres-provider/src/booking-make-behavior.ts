/**
 * BEHAVE-1 (a proof, reached from tests alone): the act "make a booking", up to
 * confirmed, as a small core and behavior blocks. It hands the same two commands
 * to `platform.booking_apply` as today; the diary, the locks, the approvals, what
 * is free and what is once only stay there, whole.
 */
import {
  BehaviorRefusal,
  completeAct,
  type ActContract,
  type BehaviorValues,
  type ChosenBehaviors,
} from '../../canonical-model/src/act-behavior.js';

const WHAT = 'booking.endpointUnavailable';
const WHEN = 'booking.invalidInterval';
const MANY = 'booking.invalidQuantity';

const VALUES = {
  what: 'what is booked',
  start: 'the start',
  end: 'the end',
  quantity: 'how many',
};

/** Today: `booking_apply`, and the actions a set-up makes
 * (`booking-slot.ts:1400-1432`, `booking-slot-kind.ts:870-895`). */
export const MAKE_BOOKING_TODAY: ActContract = {
  act: 'booking.make/today',
  label: 'Make a booking, as it is today',
  values: { ...VALUES, press: 'what every press carries' },
  always: [
    {
      id: 'core',
      label: 'Booking',
      needs: [
        { value: 'what', refusal: WHAT },
        { value: 'end', refusal: WHEN },
        { value: 'quantity', refusal: MANY },
        { value: 'press', refusal: WHAT },
      ],
      fills: [{ value: 'press', with: 'gateway' }],
    },
    {
      id: 'form',
      label: 'The action of a set-up',
      shows: [
        { value: 'what', must: true },
        { value: 'start', must: true },
        { value: 'end', must: true },
      ],
    },
  ],
  choices: [
    {
      id: 'kind',
      label: 'What can be booked',
      width: 'recordType',
      answers: [
        {
          id: 'unit',
          label: 'one thing',
          fills: [{ value: 'quantity', with: 'one' }],
        },
        {
          id: 'pool',
          label: 'an amount',
          shows: [{ value: 'quantity', must: true }],
        },
        {
          id: 'class',
          label: 'things of a kind',
          shows: [{ value: 'quantity', must: true }],
        },
      ],
    },
    {
      id: 'time',
      label: 'How the time is entered',
      width: 'recordType',
      answers: [
        {
          id: 'date',
          label: 'in days',
          needs: [{ value: 'start', refusal: WHEN }],
        },
        {
          id: 'time',
          label: 'in hours',
          needs: [{ value: 'start', refusal: WHEN }],
        },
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
};

export const MAKE_BOOKING: ActContract = {
  act: 'booking.make',
  label: 'Make a booking',
  values: VALUES,
  always: [
    {
      id: 'core',
      label: 'Booking',
      needs: [
        { value: 'what', refusal: WHAT },
        { value: 'start', refusal: WHEN },
        { value: 'end', refusal: WHEN },
        { value: 'quantity', refusal: MANY },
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
        { id: 'unit', label: 'one thing' },
        { id: 'pool', label: 'an amount' },
        { id: 'class', label: 'things of a kind' },
      ],
    },
    {
      id: 'amount',
      label: 'How many at a time',
      width: 'recordType',
      answers: [
        {
          id: 'one',
          label: 'always one',
          fills: [{ value: 'quantity', with: 'one' }],
        },
        {
          id: 'asked',
          label: 'asked',
          shows: [{ value: 'quantity', must: true }],
        },
      ],
    },
    {
      id: 'time',
      label: 'How the time is entered',
      width: 'recordType',
      answers: [
        { id: 'days', label: 'in days', runs: ['inDays'] },
        { id: 'hours', label: 'in hours', runs: ['inHours'] },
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
          fills: [{ value: 'start', with: 'rightAway' }],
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
          fills: [{ value: 'end', with: 'startAndLength' }],
        },
      ],
    },
    {
      id: 'firm',
      label: 'When it is firm',
      width: 'recordType',
      answers: [
        { id: 'atOnce', label: 'at once', runs: ['confirm'] },
        { id: 'later', label: 'after a second press' },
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
      because: 'one thing is booked whole: `chosenForBooking` answers "one"',
    },
  ],
};

export interface AppliedCommand {
  readonly bookingId: string;
  readonly revision: number;
  readonly state: string;
  readonly refused?: string;
}
export interface MakeBookingPort {
  /** What the released role says. */
  readonly role: {
    readonly kind: 'unit' | 'pool' | 'class';
    readonly mode: 'scheduled' | 'tracked';
  };
  /** The wall time of the business now, as YYYY-MM-DDTHH:MM. */
  readonly wallTime: () => Promise<string>;
  /** One command, through the door of today. */
  readonly press: (
    command: 'hold' | 'confirm',
    input: Readonly<Record<string, unknown>>,
  ) => Promise<AppliedCommand>;
}
/** The answers a role has no place for yet, given by hand here. */
export interface BookingAnswers {
  readonly amount?: 'one' | 'asked';
  readonly time?: 'days' | 'hours';
  readonly begins?: 'asked' | 'now';
  readonly ends?: 'asked' | 'length';
  /** Days or hours, as the time is entered. */
  readonly length?: number;
  readonly firm?: 'atOnce' | 'later';
}

export const chosenForBooking = (
  role: MakeBookingPort['role'],
  answers: BookingAnswers = {},
): ChosenBehaviors => ({
  kind: role.kind,
  amount: role.kind === 'unit' ? 'one' : (answers.amount ?? 'asked'),
  time: answers.time ?? 'hours',
  begins: answers.begins ?? 'asked',
  ends: answers.ends ?? 'asked',
  firm: answers.firm ?? 'later',
  followed: role.mode,
});

type Interval = (v: BehaviorValues, begins: string) => object;
/** The code of the blocks, by the names the contract calls it by. */
const INTERVALS: Readonly<Record<string, Interval>> = {
  inDays: (v) => ({ kind: 'date', start: v.start, end: v.end }),
  // The database says when "now" is, not the clock of whoever presses.
  inHours: (v, begins) =>
    begins === 'now'
      ? { kind: 'now', end: v.end }
      : { kind: 'time', start: v.start, end: v.end },
};
export const MAKE_BOOKING_RUNS: readonly string[] = [
  ...Object.keys(INTERVALS),
  'confirm',
];

const later = (start: string, days: boolean, length: number) => {
  const at = new Date(`${days ? `${start}T00:00` : start}Z`);
  at.setTime(at.getTime() + length * (days ? 86_400_000 : 3_600_000));
  return at.toISOString().slice(0, days ? 10 : 16);
};

export async function makeBooking(
  port: MakeBookingPort,
  press: {
    readonly recordId: string;
    readonly expectedOwnerRevision: number;
    readonly given: BehaviorValues;
    readonly answers?: BookingAnswers;
  },
): Promise<AppliedCommand> {
  const chosen = chosenForBooking(port.role, press.answers);
  const days = chosen.time === 'days';
  const length = press.answers?.length;
  if (chosen.ends === 'length' && !(length !== undefined && length > 0))
    throw new TypeError('a fixed length is a number above zero');
  const values = await completeAct(MAKE_BOOKING, chosen, press.given, {
    one: () => '1',
    rightAway: async () => (await port.wallTime()).slice(0, days ? 10 : 16),
    // Without a start there is no end either; the start is then what is missing.
    startAndLength: (v) =>
      typeof v.start === 'string' && !Number.isNaN(Date.parse(v.start))
        ? later(v.start, days, length!)
        : v.start,
  });
  const interval = INTERVALS[days ? 'inDays' : 'inHours']!;
  const owner = {
    recordId: press.recordId,
    expectedOwnerRevision: press.expectedOwnerRevision,
  };
  const held = await port.press('hold', {
    ...owner,
    resourceId: values.what,
    expectedRevision: 0,
    quantity: values.quantity,
    interval: interval(values, chosen.begins!),
  });
  if (held.refused)
    throw new BehaviorRefusal(held.refused, 'moment', held.refused);
  if (chosen.firm === 'later') return held;
  const firm = await port.press('confirm', {
    ...owner,
    bookingId: held.bookingId,
    expectedRevision: held.revision,
  });
  if (firm.refused)
    throw new BehaviorRefusal(firm.refused, 'moment', firm.refused);
  return firm;
}

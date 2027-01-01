/**
 * SAY-BOOK-CURE: the designs of the reader of SAY-BOOK (a small rental and repair
 * business), each made by the changes an owner sends, and beside each wrong one
 * its right twin. No code names their types.
 */
import {
  books,
  bookingDesign,
  clocksOn,
  datesCanChange,
  sameAs,
  slotOf,
  stops,
  type Change,
} from './config-booking.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import type { Row } from './company-rule-fixture.js';
import {
  check,
  compare,
  entity,
  fixed,
  id,
  lines,
  link,
  operation,
  own,
  relation,
  role,
  stages,
  type,
  waits,
} from './config-made-up.js';

const size = (options: readonly string[] | null) => ({
  ...{ label: 'Size', required: true },
  ...(options ? { type: 'choice', options } : { type: 'text' }),
});
const only = (owner: string, ...states: string[]) => ({
  ...{ kind: 'declareClockStages', entity: entity(owner), of: entity(owner) },
  states: states.map((one) => id(`state.custom_${owner}_${one}`)),
});
const sized = (options: readonly string[] | null): readonly Change[] => [
  type('Bike', [size(options)]),
  type('Hire', [size(options)]),
  books('hire', 'bike'),
  sameAs('hire', 'bike', ['hire_size'], 'bike_size'),
];
const stand = (...more: readonly (readonly [string, string, string])[]) => ({
  ...stages('repair', ['Brought', 'Ready', 'Finish'], ...more),
  states: ['Brought', 'On the stand', 'Ready'].map((label) => ({ label })),
});
const tours = ({ back = true, late = false } = {}): readonly Change[] => [
  ...[type('Sledge'), type('Ride'), type('Tour')],
  stages('sledge', ['Home', 'Out', 'Send'], ['Out', 'Home', 'Fetch']),
  link('tour', 'Sledge', 'sledge', true),
  stages(
    'tour',
    ['Asked', 'Gone', 'Go'],
    ...(back
      ? ([
          ['Gone', 'Back', 'Return'],
          ['Back', 'Over', 'Close'],
        ] as const)
      : []),
    [late ? 'Back' : 'Gone', 'Lost', 'Write off'],
  ),
  books('ride', 'sledge'),
  stops('sledge', ['out']),
  ...[['Go', 'send'], ...(back ? [['Return', 'fetch']] : [])].map(
    ([action, then]) => ({
      ...{ kind: 'addLinkedStep', entity: entity('tour'), action },
      ...{ link: relation('tour_sledge') },
      operation: operation(`sledge_action_${then!}`),
    }),
  ),
];
const DESIGNS = {
  /** Right: a bike is hired by the hour; somebody at the counter does it all,
   * but for other hours. What was recorded can be put right. */
  bikes: [
    type('Bike'),
    type('Hire'),
    books('hire', 'bike'),
    datesCanChange('hire', 'bike'),
    role('counter', 'Counter', [
      ...['bike_read', 'hire_read', 'hire_create', 'hire_update'],
      'hire_bookings',
    ]),
  ],
  /** Right: stages of its own and a booking. */
  rental: [
    type('Tool'),
    type('Rental'),
    stages(
      'rental',
      ['Asked', 'Agreed', 'Agree'],
      ['Agreed', 'Done', 'Finish'],
    ),
    books('rental', 'tool'),
    datesCanChange('rental', 'tool'),
  ],
  /** Wrong: each has a list of sizes of its own, and the one has to be the same
   * as the other. */
  twoLists: sized(['Small', 'Large']),
  /** Its twin: both are typed. */
  bothTyped: sized(null),
  /** Neither right nor wrong: a check of the company has a say in one of them. */
  checked: [
    ...sized(null),
    check(
      'bike',
      'known',
      compare(
        own('bike_size'),
        'equal',
        fixed({ kind: 'text', value: 'Large' }),
      ),
    ),
  ],
  /** Wrong: a clock only at a stage that no action leads to. */
  nowhere: [
    ...[type('Repair'), stand(), clocksOn('repair')],
    only('repair', 'on_the_stand'),
  ],
  /** Its twin: an action leads there, and on from there. */
  onTheStand: [
    type('Repair'),
    stand(
      ['Brought', 'On the stand', 'Take up'],
      ['On the stand', 'Ready', 'Take down'],
    ),
    clocksOn('repair'),
    only('repair', 'on_the_stand'),
  ],
  /** A repair that is worked on, on itself and on its lines, that ends by an
   * ordinary action or is called off; one that waits for the clocks by a rule of
   * its own; and a party whose lines have tents. */
  ending: [
    type('Repair'),
    {
      ...stages('repair', ['Brought', 'Ready', 'Finish']),
      states: ['Brought', 'Ready', 'Off'].map((label) => ({ label })),
      transitions: [
        { from: 'Brought', to: 'Ready', label: 'Finish' },
        { from: 'Brought', to: 'Off', label: 'Call off', cancels: true },
      ],
    },
    lines('repair', 'Jobs', [{ label: 'Part', type: 'text', required: true }]),
    ...[clocksOn('repair'), clocksOn('repair_lines')],
    type('Wash'),
    stages('wash', ['Wet', 'Dry', 'Hang up'], ['Dry', 'Wet', 'Rinse again']),
    clocksOn('wash'),
    type('Polish'),
    stages('polish', ['Dull', 'Bright', 'Buff']),
    clocksOn('polish'),
    waits('polish', 'Buff', { kind: 'clocksStopped' }),
    type('Tent'),
    type('Party'),
    stages('party', ['Planned', 'Over', 'End']),
    lines('party', 'Tents', [{ label: 'Place', type: 'text', required: true }]),
    books('party_lines', 'tent'),
  ],
  /** An action of the record moves what it has booked itself: it brings the van
   * out, and to its check when the trip ends. */
  moved: [
    type('Van'),
    stages('van', ['Ready', 'Out', 'Leave'], ['Out', 'Ready', 'Check in']),
    type('Trip'),
    link('trip', 'Van', 'van', true),
    stages('trip', ['Planned', 'Gone', 'Go'], ['Gone', 'Over', 'End']),
    books('trip', 'van'),
    stops('van', ['out']),
    ...[
      ['Go', 'leave'],
      ['End', 'check_in'],
    ].map(([action, then]) => ({
      ...{ kind: 'addLinkedStep', entity: entity('trip'), action },
      ...{ link: relation('trip_van') },
      operation: operation(`van_action_${then!}`),
    })),
    (design: Row) =>
      draftSlotExchange(slotExchangeTargets(design), {
        ...{ action: 'allowExchange', slotId: slotOf('trip', 'van') },
      }),
  ],
  /** What is matched may be put right after the return. */
  putRight: [
    ...sized(null),
    (design: Row) =>
      draftSlotCorrections(slotCorrectionsTargets(design), {
        ...{ action: 'allowCorrections', slotId: slotOf('hire', 'bike') },
      }),
  ],
  /** CHECK-JOIN-2: Go takes a sledge out of the stages in which it is booked, and
   * Return brings it back; Write off ends the tour without that. */
  took: tours(),
  /** Its twins: nothing else gives it back, so the tour ends all the same; and
   * Write off is only there once the sledge is home. */
  tookForGood: tours({ back: false }),
  tookAndHome: tours({ late: true }),
} satisfies Readonly<Record<string, readonly Change[]>>;
export const readerDesign = (name: keyof typeof DESIGNS): Row =>
  bookingDesign(DESIGNS[name]);

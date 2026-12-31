/** READ-SAY-BOOK: four designs of a small rental and repair business, made by the
 * changes an owner sends, and one more for what the lines of a paper book. No
 * code names their types. */
import {
  books,
  bookingDesign,
  clocksOn,
  datesCanChange,
  sameAs,
  type Change,
} from '../../test/helpers/config-booking.js';
import {
  entity,
  id,
  lines,
  role,
  stages,
  type,
} from '../../test/helpers/config-made-up.js';

const size = (...options: string[]) => ({
  ...{ label: 'Size', type: 'choice', required: true, options },
});
const only = (owner: string, ...states: string[]) => ({
  ...{ kind: 'declareClockStages', entity: entity(owner), of: entity(owner) },
  states: states.map((one) => id(`state.custom_${owner}_${one}`)),
});
const desk = role('counter', 'Counter', [
  ...['bike_read', 'hire_read', 'hire_create', 'hire_update'],
  'hire_bookings',
]);

const PARTS: Readonly<Record<string, readonly Change[]>> = {
  /** Right: a bike is hired by the hour; somebody at the counter does it all. */
  R1: [
    type('Bike'),
    type('Hire'),
    books('hire', 'bike'),
    datesCanChange('hire', 'bike'),
    desk,
  ],
  /** Right: stages of its own AND a booking, with the buttons Customize makes. */
  R2: [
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
  /** Wrong: the bike and the hire each have a list of sizes of their own, and the
   * one has to be the same as the other. */
  W1: [
    type('Bike', [size('Small', 'Large')]),
    type('Hire', [size('Small', 'Large')]),
    books('hire', 'bike'),
    sameAs('hire', 'bike', ['hire_size'], 'bike_size'),
  ],
  /** Wrong: the clock of a repair starts only on the stand, and no action brings
   * a repair there. */
  W2: [
    type('Repair'),
    {
      ...stages('repair', ['Brought', 'Ready', 'Finish']),
      states: ['Brought', 'On the stand', 'Ready'].map((label) => ({ label })),
    },
    clocksOn('repair'),
    only('repair', 'on_the_stand'),
  ],
  /** Beside them: a repair that is worked on, and a party whose lines have tents;
   * each ends by an ordinary action. */
  E1: [
    type('Repair'),
    stages('repair', ['Brought', 'Ready', 'Finish']),
    clocksOn('repair'),
    type('Tent'),
    type('Party'),
    stages('party', ['Planned', 'Over', 'End']),
    lines('party', 'Tents', [{ label: 'Place', type: 'text', required: true }]),
    books('party_lines', 'tent'),
  ],
};
export const DESIGNS = Object.fromEntries(
  Object.entries(PARTS).map(([name, parts]) => [
    name,
    () => bookingDesign(parts),
  ]),
);

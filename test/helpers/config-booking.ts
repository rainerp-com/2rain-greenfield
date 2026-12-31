/**
 * SAY-BOOK: things of a made-up trade (lamps and beacons) that are booked for
 * a watch, for the statements of the booking engine. No code names these types;
 * every part is a change of Customize.
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  bookingStatesTargets,
  draftBookableResource,
  draftBookingSlot,
  draftBookingStates,
  draftSlotDates,
  slotDatesTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  bookingRuleTargets,
  draftResourceBlock,
  draftResourceEligibility,
  lifecycleStateField,
} from '../../packages/customization/src/booking-rules.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import {
  draftSlotPause,
  slotPauseTargets,
} from '../../packages/customization/src/booking-slot-pause.js';
import {
  draftSlotStop,
  slotStopTargets,
} from '../../packages/customization/src/booking-slot-stop.js';
import {
  draftSlotMoments,
  slotMomentsTargets,
} from '../../packages/customization/src/booking-slot-moments.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import {
  draftSlotLate,
  slotLateTargets,
} from '../../packages/customization/src/booking-slot-late.js';
import { timeEntriesChange } from '../../packages/customization/src/time-clock.js';
import { hireBase, type Row } from './company-rule-fixture.js';
import {
  entity,
  field,
  id,
  lines,
  link,
  operation,
  relation,
  role,
  stages,
  type,
} from './config-made-up.js';

/** Changes, one after another; one that needs to see the design is a function. */
export type Change = Row | ((design: Row) => unknown);
export function bookingDesign(changes: readonly Change[]): Row {
  const base = hireBase();
  let design = base;
  // Together with all before them: a booking is added to by its own changes.
  const all: CustomizationPatch[] = [];
  for (const one of changes) {
    const next = typeof one === 'function' ? one(design) : one;
    all.push(...([next].flat() as CustomizationPatch[]));
    const applied = applyCustomizationPatches(base, all);
    assert.equal(
      applied.status,
      'applied',
      `${JSON.stringify(next).slice(0, 300)}: ${JSON.stringify(applied).slice(0, 600)}`,
    );
    design = (applied as { authored: Row }).authored;
  }
  return design;
}
export const slotOf = (owner: string, role: string) =>
  id(`slot.custom_${owner}_${role}`);
/** This type books one of those, under the name of the role. */
export const books =
  (
    owner: string,
    thing: string,
    role = thing,
    more: Row = { fulfilment: 'tracked', maxBackdateDays: 1 },
    /** How long one is held that nobody confirms. */
    holdSeconds?: number,
  ): Change =>
  (design) => {
    const offers = bookableResourceTargets(design as never);
    const known = offers.find(
      (one) => one.entityId === entity(thing),
    )?.declared;
    const resource = draftBookableResource(offers, {
      kind: 'declareBookableResource',
      bookableResource: {
        ...{ action: 'declare', entityId: entity(thing) },
        ...(holdSeconds === undefined ? {} : { holdSeconds }),
      },
    });
    const slot = draftBookingSlot(
      offers,
      bookingOwnerTargets(design as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          ...{ action: 'declare', role, ...more },
          ...{ ownerEntityId: entity(owner), resourceEntityId: entity(thing) },
          roleLabel: role.charAt(0).toUpperCase() + role.slice(1),
        },
      },
      known ? [] : [resource],
    );
    return { kind: 'changeSet', patches: known ? [slot] : [resource, slot] };
  };
export const booksOnlyIn =
  (owner: string, role: string, states: readonly string[], more: Row = {}) =>
  (design: Row) =>
    draftBookingStates(bookingStatesTargets(design), {
      kind: 'limitBookingStates',
      bookingStates: {
        ...{ action: 'limit', slotId: slotOf(owner, role), states, ...more },
      },
    });
/** When a thing is not booked: by its stage, its hours, its days off. */
export const stops =
  (
    thing: string,
    states: readonly string[],
    plan?: Row,
    later: string[] = [],
  ) =>
  (design: Row) => {
    const machine = (design.stateMachines as Row[]).find(
      (one) => (one.entity as Row).targetId === entity(thing),
    );
    const idOf = (one: string) => id(`state.custom_${thing}_${one}`);
    return draftResourceBlock(bookingRuleTargets(design as never), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        ...{ action: 'declare', resourceEntity: entity(thing) },
        ...(states.length
          ? {
              fieldId: lifecycleStateField(String(machine!.machineId)),
              values: states.map(idOf),
              ...(later.length ? { later: later.map(idOf) } : {}),
            }
          : {}),
        ...(plan ? { plan } : {}),
      },
    });
  };
/** What is booked has to say the same as the record that books it. */
export const sameAs =
  (owner: string, role: string, own: readonly string[], theirs: string) =>
  (design: Row) =>
    draftResourceEligibility(bookingRuleTargets(design as never), {
      kind: 'declareResourceEligibility',
      eligibility: {
        action: 'declare',
        holdOperationId: operation(`${owner}_${role}_hold`),
        condition: {
          ...{ source: 'candidate', required: true },
          ...{ workFields: own.map(field), fieldId: field(theirs) },
        },
      },
    });

/** A watch without stages that has one lamp, handed over and taken back. */
export const lampWatch = (more?: Row): readonly Change[] => [
  type('Lamp'),
  type('Watch'),
  books('watch', 'lamp', 'lamp', more),
  datesCanChange('watch', 'lamp'),
];
/** The dates of what is booked can be changed on the page. */
export const datesCanChange =
  (owner: string, role: string, dates: { start?: string; end?: string } = {}) =>
  (design: Row) =>
    draftSlotDates(slotDatesTargets(design), {
      ...{ action: 'allowDates', slotId: slotOf(owner, role), ...dates },
    });
const moment = (owner: string, label: string) => ({
  ...{
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
  },
  target: { kind: 'tenantRecordType', recordTypeId: entity(owner) },
  fieldId: field(`${owner}_${label.toLowerCase()}`),
  ...{ label, required: true },
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
/** A watch whose own two dates change with its lamp; and two people may have
 * the lamp at once. */
export const datedWatch = (): readonly Change[] => [
  type('Lamp', [{ label: 'Places', type: 'number' }]),
  type('Watch'),
  moment('watch', 'Starts'),
  moment('watch', 'Ends'),
  books('watch', 'lamp'),
  datesCanChange('watch', 'lamp', {
    ...{ start: field('watch_starts'), end: field('watch_ends') },
  }),
  stops('lamp', [], { capacityFieldId: field('lamp_places') }),
];
/** A watch whose lamp can also be exchanged for one of the same make, be down,
 * cost nothing for a while, be collected, go out late, and be put right. */
export const fullWatch = (): readonly Change[] => {
  const slotId = slotOf('watch', 'lamp');
  return [
    ...[type('Make'), type('Lamp'), link('lamp', 'Make', 'make', true)],
    ...lampWatch().slice(1),
    (design) =>
      draftSlotExchange(slotExchangeTargets(design), {
        ...{ action: 'allowExchange', slotId, askReason: true },
        sameLink: relation('lamp_make'),
      }),
    (design) =>
      draftSlotPause(slotPauseTargets(design), {
        ...{ action: 'recordDownTime', slotId },
      }),
    (design) =>
      draftSlotStop(slotStopTargets(design), {
        ...{ action: 'allowChargeStop', slotId },
      }),
    (design) =>
      draftSlotMoments(slotMomentsTargets(design), {
        ...{ action: 'allowCollection', slotId },
      }),
    (design) =>
      draftSlotCorrections(slotCorrectionsTargets(design), {
        ...{ action: 'allowCorrections', slotId },
      }),
    (design) =>
      draftSlotLate(slotLateTargets(design), { action: 'allowLate', slotId }),
  ];
};
/** Horns that two may have at once, and that may be checked for a while; flags
 * that say themselves whether they are torn; both booked on the lines of a
 * round, which may be called off. */
export const linedRound = (): readonly Change[] => [
  type('Horn', [{ label: 'Places', type: 'number' }]),
  {
    ...stages(
      'horn',
      ['Ready', 'Checking', 'Check'],
      ['Checking', 'Ready', 'Pass'],
    ),
    states: [{ label: 'Ready' }, { label: 'Checking', role: 'attention' }],
  },
  type('Flag', [
    {
      ...{ label: 'State', type: 'choice', required: true },
      options: ['Whole', 'Torn'],
    },
  ]),
  type('Round'),
  {
    ...stages('round', ['Planned', 'Off', 'Call off']),
    transitions: [
      { from: 'Planned', to: 'Off', label: 'Call off', cancels: true },
    ],
  },
  lines('round', 'Calls', [{ label: 'Street', type: 'text', required: true }]),
  books('round_lines', 'horn'),
  books('round_lines', 'flag'),
  stops('horn', ['checking'], { capacityFieldId: field('horn_places') }, [
    'checking',
  ]),
  (design) =>
    draftResourceBlock(bookingRuleTargets(design as never), {
      kind: 'declareResourceBlock',
      resourceBlock: {
        ...{ action: 'declare', resourceEntity: entity('flag') },
        ...{ fieldId: field('flag_state') },
        values: [id('option.custom_flag_state_torn')],
      },
    }),
];
/** For the check alone: when a button of a page is there is stated by nobody
 * yet, so a copy without that says what else is not known. */
export function conditionless(design: Row): Row {
  const copy = structuredClone(design);
  for (const { composition } of copy.surfaces as Row[])
    for (const action of ((composition as Row | undefined)?.actions ??
      []) as Row[])
      (action as { conditions: unknown[] }).conditions = [];
  return copy;
}
/** A voyage with stages, that books a beacon only while it is agreed; a beacon
 * of its own harbour, not while it is down, inside its hours, not on its days
 * off. */
export const beaconVoyage = ({
  harbour = true,
  first = 'Ready',
  release = false,
}: {
  harbour?: boolean;
  first?: string;
  release?: boolean;
} = {}): readonly Change[] => [
  type('Beacon', [{ label: 'Harbour', type: 'text', required: harbour }]),
  first === 'Ready'
    ? stages('beacon', ['Ready', 'Down', 'Break'], ['Down', 'Ready', 'Mend'])
    : stages('beacon', ['Down', 'Ready', 'Mend'], ['Ready', 'Down', 'Break']),
  type('Rest', [
    { label: 'From', type: 'date', required: true },
    { label: 'To', type: 'date', required: true },
  ]),
  link('rest', 'Beacon', 'beacon', true),
  type('Voyage', [{ label: 'Harbour', type: 'text', required: harbour }]),
  {
    ...stages(
      'voyage',
      ['Asked', 'Agreed', 'Agree'],
      ['Agreed', 'Over', 'End'],
      ['Agreed', 'Off', 'Call off'],
    ),
    transitions: [
      { from: 'Asked', to: 'Agreed', label: 'Agree' },
      { from: 'Agreed', to: 'Over', label: 'End' },
      { from: 'Agreed', to: 'Off', label: 'Call off', cancels: true },
    ],
  },
  books('voyage', 'beacon'),
  booksOnlyIn('voyage', 'beacon', ['Agreed'], release ? { release } : {}),
  sameAs('voyage', 'beacon', ['voyage_harbour'], 'beacon_harbour'),
  stops('beacon', ['down'], {
    calendar: { days: [1, 2, 3, 4, 5, 6, 7], from: '08:00', to: '18:00' },
    timeOff: {
      ...{ entityId: entity('rest'), relationId: relation('rest_beacon') },
      ...{ fromFieldId: field('rest_from'), toFieldId: field('rest_to') },
    },
  }),
];
/** People clock their time on such a record. */
export const clocksOn = (type: string) => (design: Row) =>
  timeEntriesChange(design as never, { entityId: entity(type) });
/** Somebody who may put time right; `sees`: and may see whose it can be. */
const putter = (sees: boolean): Row => {
  const made = role('putter', 'Putter', [
    ...['shift_read', 'shift_time_entries', 'shift_correct_time'],
    ...['shift_clock', 'shift_create'],
  ]);
  if (sees) made.role.applicationPermissions.push(id('permission.party_read'));
  return made;
};
/** Shifts without stages, whose time can be put right. */
export const shifts = (sees = true): readonly Change[] => [
  type('Shift'),
  clocksOn('shift'),
  { kind: 'declareTimeCorrections', entity: entity('shift') },
  // The right to put time right is given by its name alone.
  putter(sees),
];
/** Shifts whose hours cost what each person's rate says, where costs can be
 * booked on a shift. Both rights are given by their names alone. */
export const ratedShifts = (sees = true): readonly Change[] => {
  const payer = role('payer', 'Payer', [
    ...['shift_read', 'shift_create', 'shift_pay_rates_add'],
    ...(sees ? ['shift_pay_rates'] : []),
  ]);
  payer.role.applicationPermissions.push(id('permission.party_read'));
  return [
    ...[type('Shift'), clocksOn('shift')],
    {
      ...{ kind: 'declareJournalCostObject', entityId: entity('shift') },
      ...{ scope: 'line', relationId: id('relation.custom_journal_shift') },
      operationId: id('operation.bookkeeping_draft_post'),
    },
    {
      ...{ kind: 'declareLabourCost', entity: entity('shift') },
      worker: id('entity.party'),
    },
    payer,
  ];
};
/** Errands with stages and with lines, a clock on each: on the errand only
 * while it goes on, on a line while its errand is not over, and on a chore that
 * is open before the errand it belongs to. */
export const errands = (chosen = false): readonly Change[] => [
  type('Errand'),
  {
    ...stages('errand', ['Asked', 'Going', 'Begin']),
    transitions: [
      { from: 'Asked', to: 'Going', label: 'Begin' },
      { from: 'Going', to: 'Asked', label: 'Put off' },
      { from: 'Going', to: 'Off', label: 'Call off', cancels: true },
    ],
    states: ['Asked', 'Going', 'Off'].map((label) => ({ label })),
  },
  lines('errand', 'Stops', [{ label: 'Street', type: 'text', required: true }]),
  clocksOn('errand'),
  {
    kind: 'declareClockStages',
    entity: entity('errand'),
    of: entity('errand'),
    states: [id('state.custom_errand_going')],
  },
  clocksOn('errand_lines'),
  // `chosen`: on a line only while its errand goes on too.
  ...(chosen
    ? [
        {
          kind: 'declareClockStages',
          entity: entity('errand_lines'),
          of: entity('errand'),
          states: [id('state.custom_errand_going')],
        },
      ]
    : []),
  // And a clock for the whole day, beside those on work.
  type('Workday'),
  { kind: 'declareDayClock', entity: entity('workday') },
  type('Chore'),
  link('chore', 'Errand', 'errand'),
  stages('chore', ['Open', 'Done', 'Finish']),
  clocksOn('chore'),
  {
    kind: 'declareClockStages',
    entity: entity('errand'),
    of: entity('chore'),
    states: [id('state.custom_chore_open')],
  },
];
/** The same with every setting that a hold can have as well: a lamp stands where
 * it is not booked, has hours, days off and places, and has to be of the harbour
 * of its watch. */
export const wholeWatch = (): readonly Change[] => {
  const harbour = { label: 'Harbour', type: 'text', required: true };
  const [make, , madeOf, , , , ...more] = fullWatch();
  return [
    ...[make!, type('Lamp', [harbour, { label: 'Places', type: 'number' }])],
    ...[madeOf!, type('Watch', [harbour])],
    stages('lamp', ['Ready', 'Down', 'Break'], ['Down', 'Ready', 'Mend']),
    type('Rest', [
      { label: 'From', type: 'date', required: true },
      { label: 'To', type: 'date', required: true },
    ]),
    link('rest', 'Lamp', 'lamp', true),
    books('watch', 'lamp'),
    datesCanChange('watch', 'lamp'),
    ...more,
    sameAs('watch', 'lamp', ['watch_harbour'], 'lamp_harbour'),
    stops('lamp', ['down'], {
      calendar: { days: [1, 2, 3, 4, 5, 6, 7], from: '08:00', to: '18:00' },
      capacityFieldId: field('lamp_places'),
      timeOff: {
        ...{ entityId: entity('rest'), relationId: relation('rest_lamp') },
        ...{ fromFieldId: field('rest_from'), toFieldId: field('rest_to') },
      },
    }),
  ];
};

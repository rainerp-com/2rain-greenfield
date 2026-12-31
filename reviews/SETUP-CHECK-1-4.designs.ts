/**
 * READ-SETUP-CHECK-4, part 2: twelve new wrong designs of invented small
 * companies, each beside a right twin that differs in one thing. All stand where
 * the machine (`config-machine-make.ts`, 0a308ebe4e) makes nothing: a link to its
 * own type, two links to one type, a link in “no other”, a copied link, a button
 * for each linked record, a box of a certain size, two compared values, two
 * people of whom one may change only lines of their own, and an act that is open
 * in several stages. `expect` was written down BEFORE the check was run on them.
 */
import type { CheckInput } from '../packages/canonical-model/src/config-check.js';
import type { Row } from '../test/helpers/company-rule-fixture.js';
import {
  button,
  check,
  compare,
  designOf,
  entity,
  field,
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
  whole,
} from '../test/helpers/config-made-up.js';
import {
  all,
  asked,
  choice,
  f,
  given,
  lockedStages,
  option,
  over,
  rights,
  stageOf,
  state,
  step,
  text,
  who,
} from '../test/helpers/config-reader-three.js';

export type Which = 'wrong' | 'right';
export type Made = readonly [Row, CheckInput?];
/** One thing a person does; `by`: a role by its label, else the owner. */
export type Does = { readonly by?: string } & (
  | {
      readonly make: string;
      readonly as?: string;
      readonly values?: Row;
      readonly links?: Readonly<Record<string, string>>;
    }
  | {
      readonly press: string;
      readonly on: string;
      readonly of?: string;
      /** This role says yes to it. */
      readonly yes?: string;
    }
  | { readonly edit: Row; readonly on: string; readonly of?: string }
);
export interface Design {
  readonly key: string;
  /** What a person meets in the wrong one. */
  readonly meets: string;
  /** What I expect the check to say: of the wrong one, and of the right one. */
  readonly expect: string;
  readonly types: readonly string[];
  readonly wrong: () => Made;
  readonly right: () => Made;
  readonly press: (which: Which) => readonly Does[];
}

const decimal = (value: string) =>
  fixed({
    ...{ kind: 'decimal', value, precision: 38, scale: 18 },
    ...{ currency: null, unit: null },
  });
/** The linked record stands in this stage. */
const linkedStage = (owner: string, by: string, other: string, stage: string) =>
  all(
    given(`${owner}_name`),
    compare(over(by, stageOf(other)), 'equal', text(state(other, stage))),
  );

/** Office cleaner: one running contract for each customer; a new one may renew
 * an old one of the same customer, which has to be `stands` then. */
const renewal = (stands: string) =>
  designOf([
    type('Customer'),
    type('Contract'),
    link('contract', 'Customer', 'customer', true),
    link('contract', 'Renews', 'contract'),
    stages(
      'contract',
      ['Draft', 'Running', 'Start'],
      ['Running', 'Ended', 'End'],
    ),
    waits('contract', 'Start', {
      kind: 'noOther',
      same: [relation('contract_customer')],
      states: ['Running'],
    }),
    waits('contract', 'Start', {
      kind: 'linksAgree',
      link: relation('contract_renews'),
      theirs: relation('contract_customer'),
      own: relation('contract_customer'),
      saves: true,
    }),
    waits('contract', 'Start', {
      kind: 'linkedIn',
      link: relation('contract_renews'),
      states: [stands],
      whenEmpty: 'allow',
    }),
  ]);
/** Forwarder: above 1000 kilos a parcel goes by truck; the box takes less. */
const truck = (precision: number) =>
  designOf([
    type('Parcel', [
      f('exactDecimal', 'Weight', true, { precision, scale: 2 }),
    ]),
    stages(
      'parcel',
      ['New', 'On the truck', 'Load'],
      ['New', 'On the bicycle', 'Carry'],
    ),
    check(
      'parcel',
      'heavy',
      compare(own('parcel_weight'), 'greaterThan', decimal('1000')),
      ['action_load'],
    ),
  ]);
/** Kennel: a stay is saved only while its cage is free; Admit takes the cage,
 * and the stay is open for editing then, or closed. */
const kennel = (closed: readonly string[]) =>
  designOf([
    type('Cage'),
    stages('cage', ['Free', 'Taken', 'Take'], ['Taken', 'Free', 'Clear']),
    type('Stay', [f('text', 'Note')]),
    link('stay', 'Cage', 'cage', true),
    lockedStages(
      'stay',
      closed,
      ['Planned', 'Here', 'Admit'],
      ['Here', 'Gone', 'Leave'],
    ),
    asked(
      check('stay', 'free', linkedStage('stay', 'stay_cage', 'cage', 'free')),
    ),
    step('stay', 'Admit', 'stay_cage', 'cage_action_take'),
    waits('cage', 'Clear', {
      kind: 'linkedHereIn',
      link: relation('stay_cage'),
      states: ['Gone'],
    }),
  ]);
/** Guest house: the owner lets the room of a booking be changed in one stage; a
 * fixed booking stays as it is while its room is held. */
const guestHouse = (at: string) =>
  designOf([
    type('Room'),
    stages('room', ['Free', 'Held', 'Hold'], ['Held', 'Free', 'Release']),
    type('Booking'),
    link('booking', 'Room', 'room', true),
    stages('booking', ['Asked', 'Fixed', 'Fix'], ['Fixed', 'Over', 'Finish']),
    // The room is held by hand first, for this guest.
    waits('booking', 'Fix', {
      kind: 'linkedIn',
      link: relation('booking_room'),
      states: ['Held'],
    }),
    waits('room', 'Release', {
      kind: 'linkedHereIn',
      link: relation('booking_room'),
      states: ['Over'],
    }),
    {
      kind: 'declareLinkLater',
      entity: entity('booking'),
      links: [relation('booking_room')],
      change: 'yes',
      stages: [state('booking', at)],
    },
    {
      kind: 'declareKeptWhile',
      entity: entity('booking'),
      link: relation('booking_room'),
      linkedStates: [state('room', 'held')],
      states: [state('booking', 'fixed')],
      actions: [
        id('transition.custom_booking_fix'),
        id('transition.custom_booking_finish'),
      ],
    },
  ]);
/** Workshop: a job sets its machine running, and has a button for a service of
 * that machine; services stay as they are while it runs. */
const service = (...at: string[]) =>
  designOf([
    type('Machine'),
    stages('machine', ['Idle', 'Running', 'Run'], ['Running', 'Idle', 'Halt']),
    type('Job'),
    link('job', 'Machine', 'machine', true),
    stages(
      'job',
      ['Planned', 'Under way', 'Begin'],
      ['Under way', 'Finished', 'Finish'],
    ),
    step('job', 'Begin', 'job_machine', 'machine_action_run'),
    waits('machine', 'Halt', {
      kind: 'linkedHereIn',
      link: relation('job_machine'),
      states: ['Finished'],
    }),
    type('Service'),
    link('service', 'Machine', 'machine', true),
    link('service', 'Job', 'job'),
    stages('service', ['Open', 'Done', 'Tick off']),
    {
      kind: 'declareKeptWhile',
      entity: entity('service'),
      link: relation('service_machine'),
      linkedStates: [state('machine', 'running')],
      states: [state('service', 'done')],
      actions: [],
    },
    {
      ...button('job', 'Ask for a service', 'service', 'job', [
        ['name', 'name'],
      ]),
      gate: { states: at.map((one) => state('job', one)) },
      target: {
        ...button('job', '', 'service', 'job', [['name', 'name']]).target,
        header: [
          { from: field('job_name'), to: field('service_name') },
          { from: relation('job_machine'), to: relation('service_machine') },
        ],
      },
    },
  ]);
/** Wholesaler: the clerk writes the lines, the picker marks each as picked. */
const picker = (ownOnly: boolean, must = false): Made => [
  designOf([
    type('Order'),
    lines('order', 'Goods', [
      f('text', 'Article', true),
      choice('State', ['Picked', 'Missing'], must),
    ]),
    stages('order', ['Open', 'Gone', 'Send']),
    waits('order', 'Send', {
      kind: 'linesIn',
      lines: relation('order_lines_parent'),
      field: field('order_lines_state'),
      answers: ['Picked'],
    }),
    role('clerk', 'Clerk', [
      ...rights('order'),
      'order_action_send',
      'order_lines_create',
      'order_lines_read',
    ]),
    role('picker', 'Picker', ['order_read', ...rights('order_lines')]),
    ...(ownOnly
      ? [
          {
            kind: 'narrowPermission',
            target: { kind: 'operation', id: operation('order_lines_update') },
            roleKey: 'picker',
            own: true,
          },
        ]
      : []),
  ]),
  { people: [who('Lou', 'clerk'), who('Kim', 'picker')] },
];
/** Carpenter: a request above 100 needs a yes, and its amount is asked for. */
const amountLate = (at: string): Made => [
  designOf([
    type('Request', [f('number', 'Amount')]),
    stages(
      'request',
      ['Draft', 'Agreed', 'Agree'],
      ['Agreed', 'Ordered', 'Order'],
    ),
    waits('request', at, {
      kind: 'numberGiven',
      field: field('request_amount'),
    }),
    role('clerk', 'Clerk', [
      ...rights('request'),
      'request_action_agree',
      'request_action_order',
    ]),
    role('keeper', 'Keeper', ['request_read']),
    {
      kind: 'requireApproval',
      entity: entity('request'),
      action: 'Agree',
      inOrder: {
        steps: [
          {
            approver: { kind: 'role', roleKey: 'keeper' },
            when: compare(own('request_amount'), 'greaterThan', decimal('100')),
          },
        ],
      },
    },
    role('keeper', 'Keeper', ['request_read', 'request_approve_agree']),
  ]),
  { people: [who('Lou', 'clerk'), who('Kim', 'keeper')] },
];
/** Dance school: one press writes a diploma for each pupil in a stage; nobody
 * writes one by hand, and Leave waits for the printed one. */
const diplomas = (stage: string): Made => [
  designOf([
    type('Group'),
    type('Pupil'),
    link('pupil', 'Group', 'group', true),
    stages('pupil', ['Here', 'Passed', 'Pass'], ['Passed', 'Gone', 'Leave']),
    type('Diploma'),
    link('diploma', 'Pupil', 'pupil', true),
    stages('diploma', ['Written', 'Printed', 'Print']),
    waits('pupil', 'Leave', {
      kind: 'linkedHereIn',
      link: relation('diploma_pupil'),
      states: ['Printed'],
    }),
    {
      ...button('group', 'Write the diplomas', 'diploma', 'pupil', [
        ['name', 'name'],
      ]),
      target: {
        ...button('group', '', 'diploma', 'pupil', [['name', 'name']]).target,
        perLinked: {
          link: relation('pupil_group'),
          states: [state('pupil', stage)],
        },
      },
    },
    role('teacher', 'Teacher', [
      ...rights('group', 'pupil'),
      'pupil_action_pass',
      'pupil_action_leave',
      'group_diploma_generate',
      'diploma_read',
      'diploma_action_print',
    ]),
  ]),
  { people: [who('Ann', 'teacher')] },
];
/** Phone shop: an exchange sets the new phone aside, and swaps the two. */
const exchange = (from: string) =>
  designOf([
    type('Phone'),
    stages(
      'phone',
      ['Free', 'Aside', 'Set aside'],
      [from, 'Out', 'Give out'],
      ['Out', 'Free', 'Take back'],
    ),
    type('Exchange'),
    link('exchange', 'Old phone', 'phone', true),
    link('exchange', 'New phone', 'phone', true),
    stages(
      'exchange',
      ['Asked', 'Ready', 'Prepare'],
      ['Ready', 'Done', 'Swap'],
    ),
    step('exchange', 'Prepare', 'exchange_new_phone', 'phone_action_set_aside'),
    step('exchange', 'Swap', 'exchange_new_phone', 'phone_action_give_out'),
    step('exchange', 'Swap', 'exchange_old_phone', 'phone_action_take_back'),
  ]);
/** Gym: one running card for each member; a button renews it, and the old card
 * ends when the new one is `stands`. */
const card = (stands: string) =>
  designOf([
    type('Member'),
    type('Card'),
    link('card', 'Member', 'member', true),
    link('card', 'Follows', 'card'),
    stages('card', ['Ready', 'Running', 'Start'], ['Running', 'Over', 'End']),
    waits('card', 'Start', {
      kind: 'noOther',
      same: [relation('card_member')],
      states: ['Running'],
    }),
    waits('card', 'End', {
      kind: 'linkedHereIn',
      link: relation('card_follows'),
      states: [stands],
    }),
    {
      ...button('card', 'Renew', 'card', 'follows', [['name', 'name']]),
      gate: { states: [state('card', 'running')] },
      target: {
        ...button('card', '', 'card', 'follows', [['name', 'name']]).target,
        header: [
          { from: field('card_name'), to: field('card_name') },
          { from: relation('card_member'), to: relation('card_member') },
        ],
      },
    },
  ]);
/** Mail order: Send wants every line packed and closes them; Arrive looks for a
 * line with an answer. */
const arrival = (answer: string) =>
  designOf([
    type('Order'),
    lines('order', 'Goods', [
      f('text', 'Article', true),
      choice('State', ['Open', 'Packed'], true),
    ]),
    (() => {
      const made = lockedStages('order', ['Sent'], ['New', 'Sent', 'Send']);
      return {
        ...made,
        states: made.states.map((one) =>
          one.label === 'Sent' ? { ...one, role: 'success' } : one,
        ),
      };
    })(),
    waits('order', 'Send', {
      kind: 'linesIn',
      lines: relation('order_lines_parent'),
      field: field('order_lines_state'),
      answers: ['Packed'],
    }),
    type('Parcel'),
    link('parcel', 'Order', 'order', true),
    stages('parcel', ['On the way', 'There', 'Arrive']),
    waits('parcel', 'Arrive', {
      kind: 'linkedIn',
      link: relation('parcel_order'),
      states: ['Sent'],
    }),
    waits('parcel', 'Arrive', {
      kind: 'linkedActive',
      link: relation('parcel_order'),
      line: {
        lines: relation('order_lines_parent'),
        answers: [{ field: field('order_lines_state'), answer }],
      },
    }),
  ]);
/** Party rooms: fewer guests than seats, and a wedding has more than sixty. */
const wedding = (most: number) =>
  designOf([
    type('Hall', [f('number', 'Seats', true)]),
    check('hall', 'seats', compare(own('hall_seats'), 'lessThan', whole(most))),
    type('Party', [f('number', 'Guests', true)]),
    link('party', 'Hall', 'hall', true),
    stages(
      'party',
      ['Asked', 'Wedding', 'Book a wedding'],
      ['Asked', 'Dinner', 'Book a dinner'],
    ),
    asked(
      check(
        'party',
        'fits',
        all(
          given('party_name'),
          compare(
            own('party_guests'),
            'lessThan',
            over('party_hall', 'hall_seats'),
          ),
        ),
      ),
    ),
    check(
      'party',
      'many',
      compare(own('party_guests'), 'greaterThan', whole(60)),
      ['action_book_a_wedding'],
    ),
  ]);

/** Turner: a fine part is within less than a hundredth, and not at nothing. */
const fine = (scale: number) =>
  designOf([
    type('Part', [f('exactDecimal', 'Play', true, { precision: 8, scale })]),
    stages('part', ['New', 'Fine', 'Pass as fine'], ['New', 'Plain', 'Pass']),
    check(
      'part',
      'fine',
      all(
        compare(own('part_play'), 'greaterThan', decimal('0')),
        compare(own('part_play'), 'lessThan', decimal('0.01')),
      ),
      ['action_pass_as_fine'],
    ),
  ]);
/** Fitter: a visit may name a team, which waits for its site, that for its
 * region, that for its country: one link farther than is walked. `permit`: and
 * Finish waits for a permit too, which may be over by then. */
const visit = (permit: boolean) => {
  const waiting = (one: string, next: string) => [
    type(one),
    link(one.toLowerCase(), next, next.toLowerCase(), true),
    stages(one.toLowerCase(), ['New', 'Ready', 'Make ready']),
    waits(one.toLowerCase(), 'Make ready', {
      kind: 'linkedIn',
      link: relation(`${one.toLowerCase()}_${next.toLowerCase()}`),
      states: ['Ready'],
    }),
  ];
  return designOf([
    type('Country'),
    stages('country', ['New', 'Ready', 'Make ready']),
    ...waiting('Region', 'Country'),
    ...waiting('Site', 'Region'),
    ...waiting('Team', 'Site'),
    type('Permit'),
    stages('permit', ['Given', 'Over', 'End']),
    type('Visit'),
    link('visit', 'Team', 'team'),
    link('visit', 'Permit', 'permit', true),
    stages('visit', ['Asked', 'Done', 'Finish']),
    waits('visit', 'Finish', {
      kind: 'linkedIn',
      link: relation('visit_team'),
      states: ['Ready'],
      whenEmpty: 'allow',
    }),
    ...(permit
      ? [
          waits('visit', 'Finish', {
            kind: 'linkedIn',
            link: relation('visit_permit'),
            states: ['Given'],
          }),
        ]
      : []),
  ]);
};

/** Joiner: a part that is set stays as it is once its order is agreed (`kept`),
 * and Fit writes a note on it then. Made after world 700146 of the machine. */
const fitting = (kept: boolean) =>
  designOf([
    type('Order'),
    stages('order', ['New', 'Agreed', 'Agree']),
    type('Part', [f('text', 'Note')]),
    link('part', 'Order', 'order', true),
    stages('part', ['Planned', 'Set', 'Set it']),
    ...(kept
      ? [
          {
            kind: 'declareKeptWhile',
            entity: entity('part'),
            link: relation('part_order'),
            linkedStates: [state('order', 'agreed')],
            states: [state('part', 'set')],
            actions: [],
          },
        ]
      : []),
    type('Fitting'),
    link('fitting', 'Part', 'part', true),
    link('fitting', 'Order', 'order', true),
    stages('fitting', ['Asked', 'Fitted', 'Fit']),
    waits('fitting', 'Fit', {
      kind: 'linksAgree',
      link: relation('fitting_part'),
      theirs: relation('part_order'),
      own: relation('fitting_order'),
      saves: true,
    }),
    waits('fitting', 'Fit', {
      kind: 'linkedIn',
      link: relation('fitting_order'),
      states: ['Agreed'],
    }),
    waits('fitting', 'Fit', {
      kind: 'linkedIn',
      link: relation('fitting_part'),
      states: ['Set'],
    }),
    step('fitting', 'Fit', 'fitting_part', 'part_update', {
      setField: {
        fieldId: field('part_note'),
        value: { kind: 'fixed', value: 'Fitted' },
      },
    }),
  ]);

const FALSE_CLEAN =
  'wrong: nothing found, though refused; right: nothing found';
export const DESIGNS: readonly Design[] = [
  {
    key: 'U01 a renewal wants the old contract running, and no other running',
    meets: 'no contract that renews another one ever starts',
    expect: FALSE_CLEAN,
    types: ['customer', 'contract'],
    wrong: () => [renewal('Running')],
    right: () => [renewal('Ended')],
    press: () => [
      { make: 'customer' },
      { make: 'contract', links: { customer: 'customer' } },
      { press: 'start', on: 'contract' },
      {
        ...{ make: 'contract', as: 'new' },
        links: { customer: 'customer', renews: 'contract' },
      },
      { press: 'start', on: 'contract', of: 'new' },
      { press: 'end', on: 'contract' },
      { press: 'start', on: 'contract', of: 'new' },
    ],
  },
  {
    key: 'U02 a weight that the box cannot take',
    meets: 'Load wants above 1000, and the box ends at 999.99',
    expect: FALSE_CLEAN,
    types: ['parcel'],
    wrong: () => [truck(5)],
    right: () => [truck(8)],
    press: () => [
      { make: 'parcel', values: { weight: '999.99' } },
      { edit: { weight: '1000.01' }, on: 'parcel' },
      { press: 'load', on: 'parcel' },
    ],
  },
  {
    key: 'U03 a stay is saved only while its own cage is free',
    meets: 'while the dog is there no note can be written, though Edit is open',
    expect: FALSE_CLEAN,
    types: ['cage', 'stay'],
    wrong: () => [kennel([])],
    right: () => [kennel(['Here'])],
    press: () => [
      { make: 'cage' },
      { make: 'stay', links: { cage: 'cage' } },
      { press: 'admit', on: 'stay' },
      { edit: { note: 'Likes fish' }, on: 'stay' },
      { press: 'clear', on: 'cage' },
    ],
  },
  {
    key: 'U04 another room for a booking that is kept as it is',
    meets: 'the room may be changed when Fixed, and is held then',
    expect: FALSE_CLEAN,
    types: ['room', 'booking'],
    wrong: () => [guestHouse('fixed')],
    right: () => [guestHouse('asked')],
    press: (which) => [
      { make: 'room' },
      { make: 'room', as: 'other' },
      { make: 'booking', links: { room: 'room' } },
      { press: 'hold', on: 'room' },
      ...(which === 'wrong' ? [{ press: 'fix', on: 'booking' }] : []),
      { edit: { 'link room': 'other' }, on: 'booking' },
      ...(which === 'wrong' ? [{ press: 'release', on: 'room' }] : []),
    ],
  },
  {
    key: 'U05 a service is asked for while the machine runs',
    meets: 'the button stands where its machine runs, and none is made then',
    expect: FALSE_CLEAN,
    types: ['machine', 'job', 'service'],
    wrong: () => [service('under_way')],
    right: () => [service('finished')],
    press: (which) => [
      { make: 'machine' },
      { make: 'job', links: { machine: 'machine' } },
      { press: 'begin', on: 'job' },
      ...(which === 'right'
        ? [
            { press: 'finish', on: 'job' },
            { press: 'halt', on: 'machine' },
          ]
        : [{ press: 'halt', on: 'machine' }]),
      { press: 'service_generate', on: 'job' },
    ],
  },
  {
    key: 'U06 the picker may change only lines of their own',
    meets: 'a line that the clerk wrote is never picked, and the order stays',
    expect: FALSE_CLEAN,
    types: ['order', 'order_lines'],
    wrong: () => picker(true),
    right: () => picker(false),
    press: () => [
      { by: 'Clerk', make: 'order' },
      {
        ...{ by: 'Clerk', make: 'order_lines' },
        links: { parent: 'order' },
        values: { article: 'Soap' },
      },
      {
        ...{ by: 'Picker', on: 'order_lines' },
        edit: { state: option('order_lines_state', 'picked') },
      },
      { by: 'Clerk', press: 'send', on: 'order' },
    ],
  },
  {
    key: 'U07 the amount is asked for after the yes went by it',
    meets: 'agreed without an amount, it is never ordered',
    expect: FALSE_CLEAN,
    types: ['request'],
    wrong: () => amountLate('Order'),
    right: () => amountLate('Agree'),
    press: (which) => [
      {
        ...{ by: 'Clerk', make: 'request' },
        ...(which === 'right' ? { values: { amount: '500' } } : {}),
      },
      { by: 'Clerk', press: 'agree', on: 'request', yes: 'Keeper' },
      ...(which === 'wrong'
        ? [
            { by: 'Clerk', press: 'order', on: 'request' },
            { by: 'Clerk', edit: { amount: '500' }, on: 'request' },
          ]
        : []),
      { by: 'Clerk', press: 'order', on: 'request' },
    ],
  },
  {
    key: 'U08 the diplomas are written for those who left',
    meets: 'Leave waits for a diploma, which is written after Leave',
    expect: 'wrong: a fault; right: a fault too, and a false alarm',
    types: ['group', 'pupil', 'diploma'],
    wrong: () => diplomas('gone'),
    right: () => diplomas('passed'),
    press: () => [
      { by: 'Teacher', make: 'group' },
      { by: 'Teacher', make: 'pupil', links: { group: 'group' } },
      { by: 'Teacher', press: 'pass', on: 'pupil' },
      { by: 'Teacher', press: 'diploma_generate', on: 'group' },
      { by: 'Teacher', press: 'print', on: 'diploma' },
      { by: 'Teacher', press: 'leave', on: 'pupil' },
    ],
  },
  {
    key: 'U09 the new phone is set aside, and Give out begins at Free',
    meets: 'no exchange that was prepared is ever done',
    expect: 'wrong: a fault; right: nothing found',
    types: ['phone', 'exchange'],
    wrong: () => [exchange('Free')],
    right: () => [exchange('Aside')],
    press: (which) => [
      { make: 'phone', as: 'old' },
      { make: 'phone', as: 'new' },
      ...(which === 'right'
        ? [{ press: 'set_aside', on: 'phone', of: 'old' }]
        : []),
      { press: 'give_out', on: 'phone', of: 'old' },
      { make: 'exchange', links: { old_phone: 'old', new_phone: 'new' } },
      { press: 'prepare', on: 'exchange' },
      { press: 'swap', on: 'exchange' },
    ],
  },
  {
    key: 'U10 the old card ends when the new one runs',
    meets: 'the new one never starts, for the old one runs; no card ever ends',
    expect: FALSE_CLEAN,
    types: ['member', 'card'],
    wrong: () => [card('Running')],
    right: () => [card('Ready')],
    press: () => [
      { make: 'member' },
      { make: 'card', links: { member: 'member' } },
      { press: 'start', on: 'card' },
      { press: 'card_generate', on: 'card' },
      { press: 'start', on: 'card', of: 'the made one' },
      { press: 'end', on: 'card' },
      { press: 'start', on: 'card', of: 'the made one' },
    ],
  },
  {
    key: 'U11 Arrive looks for an open line of an order that is packed',
    meets: 'every line is Packed and closed by then; nothing arrives',
    expect: 'wrong: a fault; right: nothing found',
    types: ['order', 'order_lines', 'parcel'],
    wrong: () => [arrival('Open')],
    right: () => [arrival('Packed')],
    press: () => [
      { make: 'order' },
      {
        ...{ make: 'order_lines', links: { parent: 'order' } },
        values: {
          article: 'Soap',
          state: option('order_lines_state', 'packed'),
        },
      },
      { make: 'parcel', links: { order: 'order' } },
      { press: 'send', on: 'order' },
      { press: 'arrive', on: 'parcel' },
      {
        edit: { state: option('order_lines_state', 'open') },
        on: 'order_lines',
      },
    ],
  },
  {
    key: 'U12 a wedding has more guests than any hall has seats',
    meets: 'no wedding is ever booked',
    expect: 'wrong and right: not known, two values are compared',
    types: ['hall', 'party'],
    wrong: () => [wedding(50)],
    right: () => [wedding(500)],
    press: (which) => [
      { make: 'hall', values: { seats: which === 'wrong' ? '49' : '200' } },
      {
        ...{ make: 'party', links: { hall: 'hall' } },
        values: { guests: which === 'wrong' ? '48' : '100' },
      },
      { edit: { guests: '61' }, on: 'party' },
      { press: 'book_a_wedding', on: 'party' },
    ],
  },
  // Part 3: written after the twelve had run, against what I read in the walk,
  // and before the check was run on these.
  {
    key: 'V01 a service may be asked for in two stages, and one never works',
    meets: 'as U05, and the button stands at Finished too',
    expect: FALSE_CLEAN,
    types: ['machine', 'job', 'service'],
    wrong: () => [service('under_way', 'finished')],
    right: () => [service('finished')],
    press: () => [
      { make: 'machine' },
      { make: 'job', links: { machine: 'machine' } },
      { press: 'begin', on: 'job' },
      { press: 'halt', on: 'machine' },
      { press: 'service_generate', on: 'job' },
      { press: 'finish', on: 'job' },
      { press: 'halt', on: 'machine' },
      { press: 'service_generate', on: 'job' },
    ],
  },
  {
    key: 'V02 a play finer than its box can say',
    meets: 'above 0 and under 0.01, in a box of two decimals',
    expect: FALSE_CLEAN,
    types: ['part'],
    wrong: () => [fine(2)],
    right: () => [fine(3)],
    press: () => [
      { make: 'part', values: { play: '0.01' } },
      { edit: { play: '0.005' }, on: 'part' },
      { press: 'pass_as_fine', on: 'part' },
    ],
  },
  {
    key: 'V03 as U06, and each line says from the start that it is missing',
    meets: 'the clerk writes Missing, and the picker cannot change it',
    expect: FALSE_CLEAN,
    types: ['order', 'order_lines'],
    wrong: () => picker(true, true),
    right: () => picker(false, true),
    press: () => [
      { by: 'Clerk', make: 'order' },
      {
        ...{ by: 'Clerk', make: 'order_lines' },
        links: { parent: 'order' },
        values: {
          article: 'Soap',
          state: option('order_lines_state', 'missing'),
        },
      },
      {
        ...{ by: 'Picker', on: 'order_lines' },
        edit: { state: option('order_lines_state', 'picked') },
      },
      { by: 'Clerk', press: 'send', on: 'order' },
    ],
  },
  {
    key: 'V04 a team four links from what it waits for',
    meets: 'both work; the wrong one has a permit that may be over as well',
    expect:
      'with the permit: nothing found, a “perhaps” is lost; without: not known',
    types: ['permit', 'visit'],
    wrong: () => [visit(true)],
    right: () => [visit(false)],
    press: () => [],
  },
  {
    key: 'V05 Fit writes on a part that is kept as it is',
    meets:
      'a set part of an agreed order takes no note; nothing is ever fitted',
    expect: FALSE_CLEAN,
    types: ['order', 'part', 'fitting'],
    wrong: () => [fitting(true)],
    right: () => [fitting(false)],
    press: () => [
      { make: 'order' },
      { make: 'part', links: { order: 'order' } },
      { make: 'fitting', links: { part: 'part', order: 'order' } },
      { press: 'set_it', on: 'part' },
      { press: 'agree', on: 'order' },
      { press: 'fit', on: 'fitting' },
    ],
  },
];

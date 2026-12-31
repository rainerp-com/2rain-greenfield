/**
 * READ-SETUP-CHECK-3. T01 to T20 were written down and pushed BEFORE the check
 * was run on any of them. Each wrong one stands beside a right twin that differs
 * in one thing. Invented small companies; `press` is what people do there.
 * How to run it: the foot of `SETUP-CHECK-1-3.run.ts`.
 */
import type { CheckInput } from '../packages/canonical-model/src/config-check.js';
import type { Person } from '../packages/canonical-model/src/config-contract.js';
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
  V,
  waits,
  whole,
} from '../test/helpers/config-made-up.js';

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
  | { readonly press: string; readonly on: string; readonly of?: string }
  | { readonly edit: Row; readonly on: string; readonly of?: string }
);
export interface Design {
  readonly key: string;
  /** What a person meets in the wrong one. */
  readonly meets: string;
  readonly types: readonly string[];
  readonly wrong?: () => Made;
  readonly right: () => Made;
  readonly press: (which: Which) => readonly Does[];
}

export const f = (
  kind: string,
  label: string,
  required = false,
  more: Row = {},
) => ({ label, type: kind, required, ...more });
export const choice = (label: string, options: string[], required = false) =>
  f('choice', label, required, { options });
export const option = (of: string, one: string) =>
  id(`option.custom_${of}_${one}`);
export const text = (value: string) => fixed({ kind: 'text', value });
export const all = (...terms: unknown[]) => ({ ...V, kind: 'all', terms });
export const given = (local: string) => ({
  ...V,
  kind: 'required',
  operand: own(local),
});
export const over = (by: string, fieldId: string) => ({
  ...V,
  kind: 'path',
  relationIds: [relation(by)],
  fieldId: fieldId.includes(':') ? fieldId : field(fieldId),
});
export const stageOf = (type: string) =>
  id(`derived_state_field.machine.custom_${type}`);
export const state = (type: string, one: string) =>
  id(`state.custom_${type}_${one}`);
/** A check about a choice or a linked record, as Customize writes one. */
export const asked = (rule: ReturnType<typeof check>) => ({
  ...rule,
  whenThen: true,
});
export const step = (
  owner: string,
  action: string,
  by: string,
  does: string,
  more: Row = {},
) => ({
  kind: 'addLinkedStep',
  entity: entity(owner),
  action,
  link: relation(by),
  operation: operation(does),
  ...more,
});
export const sets = (local: string, value: string | boolean) => ({
  setField: { fieldId: field(local), value: { kind: 'fixed', value } },
});
/** Stages of which some take no change. */
export const lockedStages = (
  owner: string,
  locked: readonly string[],
  ...moves: (readonly [string, string, string])[]
) => {
  const made = stages(owner, ...moves);
  return {
    ...made,
    states: made.states.map((one) =>
      locked.includes(one.label) ? { ...one, locked: true } : one,
    ),
  };
};
export const once = (owner: string, local: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(owner),
  value: { kind: 'createOnly', fieldId: field(local) },
});
export const rights = (...locals: string[]) =>
  locals.flatMap((t) => [`${t}_create`, `${t}_read`, `${t}_update`]);
export const who = (name: string, roleKey: string): Person => ({
  name,
  roles: [{ roleKey, companies: 'all' }],
});
const marked = (
  made: ReturnType<typeof button>,
  local: string,
  one: string,
) => ({
  ...made,
  target: {
    ...made.target,
    mark: { field: field(local), option: option(local, one) },
  },
});

/** A shop: the last delivery completes the order, which waits for them all. */
const lastDelivery = (completes: boolean) =>
  designOf([
    type('Order'),
    stages('order', ['Open', 'Complete', 'Complete']),
    type('Delivery'),
    link('delivery', 'Order', 'order', true),
    stages('delivery', ['On the way', 'Arrived', 'Arrive']),
    waits('order', 'Complete', {
      kind: 'linkedHereIn',
      link: relation('delivery_order'),
      states: ['Arrived'],
    }),
    ...(completes
      ? [step('delivery', 'Arrive', 'delivery_order', 'order_action_complete')]
      : []),
  ]);
/** Each delivery completes the order; an order may come in two deliveries. */
const twoDeliveries = (goesOn: boolean) =>
  designOf([
    type('Order'),
    stages('order', ['Open', 'Complete', 'Complete']),
    type('Delivery'),
    link('delivery', 'Order', 'order', true),
    stages('delivery', ['On the way', 'Arrived', 'Arrive']),
    step(
      'delivery',
      'Arrive',
      'delivery_order',
      'order_action_complete',
      goesOn ? { whenRefused: 'goOn' } : {},
    ),
  ]);
/** Tool hire: Return takes the machine in, and says that it is dirty. */
const dirtyMachine = (writesFirst: boolean) => {
  const two = [
    step('rental', 'Return', 'rental_machine', 'machine_action_take_in'),
    step('rental', 'Return', 'rental_machine', 'machine_update', {
      ...sets('machine_note', 'To be cleaned'),
    }),
  ];
  return designOf([
    type('Machine', [f('text', 'Note')]),
    lockedStages(
      'machine',
      ['Cleaning'],
      ['Free', 'Hired', 'Give out'],
      ['Hired', 'Cleaning', 'Take in'],
      ['Cleaning', 'Free', 'Put back'],
    ),
    type('Rental'),
    link('rental', 'Machine', 'machine', true),
    stages(
      'rental',
      ['Planned', 'Out', 'Hand over'],
      ['Out', 'Back', 'Return'],
    ),
    step('rental', 'Hand over', 'rental_machine', 'machine_action_give_out'),
    ...(writesFirst ? two.reverse() : two),
  ]);
};
/** Restaurant: Confirm holds the table, Arrive seats the guests at it. */
const heldTable = (from: string) =>
  designOf([
    type('Table'),
    stages(
      'table',
      ['Free', 'Held', 'Hold'],
      [from, 'Taken', 'Seat'],
      ['Taken', 'Free', 'Clear'],
    ),
    type('Reservation'),
    link('reservation', 'Table', 'table', true),
    stages(
      'reservation',
      ['Asked', 'Confirmed', 'Confirm'],
      ['Confirmed', 'Here', 'Arrive'],
    ),
    step('reservation', 'Confirm', 'reservation_table', 'table_action_hold'),
    step('reservation', 'Arrive', 'reservation_table', 'table_action_seat'),
  ]);
/** Bicycle hire: Return waits for the bicycle, which only Return takes in. */
const bicycle = (stands: string) =>
  designOf([
    type('Bicycle'),
    stages('bicycle', ['Free', 'Out', 'Give out'], ['Out', 'Free', 'Take in']),
    type('Hire'),
    link('hire', 'Bicycle', 'bicycle', true),
    stages(
      'hire',
      ['Planned', 'Begun', 'Hand over'],
      ['Begun', 'Ended', 'Return'],
    ),
    step('hire', 'Hand over', 'hire_bicycle', 'bicycle_action_give_out'),
    waits('hire', 'Return', {
      kind: 'linkedIn',
      link: relation('hire_bicycle'),
      states: [stands],
    }),
    step('hire', 'Return', 'hire_bicycle', 'bicycle_action_take_in'),
  ]);
/** Wholesaler: a customer is active after its first paid purchase, and a
 * purchase is taken for active customers alone. */
const firstPurchase = (more: Row) =>
  designOf([
    type('Customer'),
    stages('customer', ['New', 'Active', 'Activate']),
    type('Purchase'),
    link('purchase', 'Customer', 'customer', true),
    stages('purchase', ['Open', 'Paid', 'Pay']),
    asked(
      check(
        'purchase',
        'active',
        all(
          given('purchase_name'),
          compare(
            over('purchase_customer', stageOf('customer')),
            'equal',
            text(state('customer', 'active')),
          ),
        ),
      ),
    ),
    waits('customer', 'Activate', {
      kind: 'linkedHereIn',
      link: relation('purchase_customer'),
      states: ['Paid'],
      ...more,
    }),
  ]);
/** Printer: a paused job begins again, and its press is still at work for it. */
const pausedJob = (goesOnTo: string) =>
  designOf([
    type('Press'),
    stages(
      'press',
      ['Free', 'Busy', 'Set to work'],
      ['Busy', 'Free', 'Free up'],
    ),
    type('Job'),
    link('job', 'Press', 'press', true),
    stages(
      'job',
      ['Planned', 'Working', 'Start'],
      ['Working', 'Paused', 'Pause'],
      ['Paused', goesOnTo, 'Go on'],
      ['Working', 'Done', 'Finish'],
    ),
    step('job', 'Start', 'job_press', 'press_action_set_to_work'),
    waits('press', 'Free up', {
      kind: 'linkedHereIn',
      link: relation('job_press'),
      states: ['Done'],
    }),
  ]);
/** Vet: no two patients with one chip; the chip is asked for too late. */
const chip = (required: boolean) =>
  designOf([
    type('Patient', [f('text', 'Chip', required)]),
    lockedStages(
      'patient',
      ['Seen'],
      ['Waiting', 'Seen', 'See'],
      ['Seen', 'Registered', 'Register'],
    ),
    waits('patient', 'Register', {
      kind: 'noOther',
      same: [field('patient_chip')],
      states: ['Registered'],
    }),
  ]);
/** Builder: Agree gives the number, and the button copies it before that. */
const tooEarlyNumber = (at: string) =>
  designOf([
    type('Agreement'),
    stages('agreement', ['Draft', 'Agreed', 'Agree']),
    {
      kind: 'declareNumbering',
      entity: entity('agreement'),
      label: 'Number',
      prefix: 'A',
      start: '1',
      onMoves: [id('transition.custom_agreement_agree')],
    },
    type('Work', [f('text', 'Agreement number', true)]),
    link('work', 'Agreement', 'agreement'),
    {
      ...button('agreement', 'Plan the work', 'work', 'agreement', [
        ['name', 'name'],
        ['number', 'agreement_number'],
      ]),
      gate: { states: [state('agreement', at)] },
    },
  ]);
/** Caterer: the hall may stay open, and can be chosen only after Confirm. */
const hallLater = (at: string) =>
  designOf([
    type('Hall'),
    stages('hall', ['Asked', 'Agreed', 'Agree']),
    type('Party'),
    link('party', 'Hall', 'hall'),
    stages(
      'party',
      ['Draft', 'Confirmed', 'Confirm'],
      ['Confirmed', 'Held', 'Hold'],
    ),
    waits('party', 'Confirm', {
      kind: 'linkedIn',
      link: relation('party_hall'),
      states: ['Agreed'],
    }),
    {
      kind: 'declareLinkLater',
      entity: entity('party'),
      links: [relation('party_hall')],
      change: 'yes',
      stages: [state('party', at)],
    },
  ]);
/** Caterer: each dish above the least of its order, which is above the most. */
const leastPerDish = (least: number) =>
  designOf([
    type('Feast', [f('number', 'Least', true)]),
    check(
      'feast',
      'least',
      compare(own('feast_least'), 'greaterThan', whole(least)),
    ),
    lines('feast', 'Dishes', [
      f('text', 'Dish', true),
      f('number', 'Plates', true),
    ]),
    check(
      'feast_lines',
      'most',
      compare(own('feast_lines_plates'), 'lessThan', whole(40)),
    ),
    asked(
      check(
        'feast_lines',
        'enough',
        compare(
          own('feast_lines_plates'),
          'greaterThan',
          over('feast_lines_parent', 'feast_least'),
        ),
      ),
    ),
    stages('feast', ['Open', 'Cooked', 'Cook']),
    waits('feast', 'Cook', {
      kind: 'hasLine',
      lines: relation('feast_lines_parent'),
    }),
  ]);
/** Web shop: a parcel that comes back is a Return for good, and only a Sale is
 * ever sent on. */
const comesBack = (fixedOnce: boolean) =>
  designOf([
    type('Sale'),
    type('Parcel', [choice('Kind', ['Sold', 'Returned'], true)]),
    link('parcel', 'Sale', 'sale'),
    ...(fixedOnce ? [once('parcel', 'parcel_kind')] : []),
    stages('parcel', ['Here', 'Sent', 'Send']),
    asked(
      check(
        'parcel',
        'sold',
        compare(
          own('parcel_kind'),
          'equal',
          text(option('parcel_kind', 'sold')),
        ),
        ['action_send'],
      ),
    ),
    marked(
      button('sale', 'Take it back', 'parcel', 'sale', [['name', 'name']]),
      'parcel_kind',
      'returned',
    ),
  ]);
/** Florist: orders only from near by, and Post only for far away. */
const zones = (post: boolean) => {
  const near = (is: boolean) =>
    all(
      compare(own('bouquet_stems'), 'greaterThan', whole(0)),
      compare(
        over('bouquet_buyer', 'buyer_near_by'),
        'equal',
        fixed({ kind: 'boolean', value: is }),
      ),
    );
  return designOf([
    type('Buyer', [f('yesNo', 'Near by', true)]),
    once('buyer', 'buyer_near_by'),
    type('Bouquet', [f('number', 'Stems', true)]),
    link('bouquet', 'Buyer', 'buyer', true),
    stages('bouquet', ['Bound', 'Posted', 'Post']),
    asked(check('bouquet', 'near', near(true))),
    asked(check('bouquet', 'post', near(post), ['action_post'])),
  ]);
};
/** Kitchen: a dish is cooked after its ticket is served, and the ticket is
 * served when each dish is ready. */
const kitchen = (at: string) =>
  designOf([
    type('Ticket'),
    lines('ticket', 'Dishes', [f('text', 'Dish', true)]),
    stages('ticket', ['Open', 'Served', 'Serve']),
    stages('ticket_lines', ['Waiting', 'Ready', 'Cook']),
    waits('ticket', 'Serve', {
      kind: 'linesIn',
      lines: relation('ticket_lines_parent'),
      field: stageOf('ticket_lines'),
      answers: ['Ready'],
    }),
    waits('ticket_lines', 'Cook', {
      kind: 'linkedIn',
      link: relation('ticket_lines_parent'),
      states: [at],
    }),
  ]);
/** Cleaner: hours are asked for at the end, when none can be written. */
const hoursLate = (at: string) =>
  designOf([
    type('Round'),
    lines('round', 'Hours', [f('text', 'Who', true)]),
    stages('round', ['Open', 'Billed', 'Bill'], ['Billed', 'Closed', 'Close']),
    waits('round', at, {
      kind: 'hasLine',
      lines: relation('round_lines_parent'),
    }),
  ]);
/** Joiner: three amounts, each check by itself is fine. */
const threeAmounts = (left: string, right: string) =>
  designOf([
    type('Cupboard', [
      f('number', 'Cost', true),
      f('number', 'Price', true),
      f('number', 'Budget', true),
    ]),
    check(
      'cupboard',
      'gain',
      compare(own('cupboard_cost'), 'lessThan', own('cupboard_price')),
    ),
    check(
      'cupboard',
      'fits',
      compare(own('cupboard_price'), 'lessThan', own('cupboard_budget')),
    ),
    stages('cupboard', ['Drawn', 'Ordered', 'Order']),
    check(
      'cupboard',
      'order',
      compare(own(`cupboard_${left}`), 'lessThan', own(`cupboard_${right}`)),
      ['action_order'],
    ),
  ]);
/** Movers: the van wants its kilometres, and takes no change while away. */
const van = (locked: readonly string[]) =>
  designOf([
    type('Van', [f('number', 'Kilometres')]),
    lockedStages(
      'van',
      locked,
      ['Home', 'Away', 'Drive off'],
      ['Away', 'Home', 'Bring back'],
    ),
    waits('van', 'Bring back', {
      kind: 'numberGiven',
      field: field('van_kilometres'),
    }),
    type('Move'),
    link('move', 'Van', 'van', true),
    stages(
      'move',
      ['Planned', 'Under way', 'Set off'],
      ['Under way', 'Done', 'Finish'],
    ),
    step('move', 'Set off', 'move_van', 'van_action_drive_off'),
    step('move', 'Finish', 'move_van', 'van_action_bring_back'),
  ]);
/** (After the first run `Level` became a text and `Gift` in T23 a yes/no: a
 * choice that is fixed once cannot go live, its release does not verify.)
 * Sports club: a renewal writes a level that is fixed when a member joins. */
const renewal = (fixedOnce: boolean) =>
  designOf([
    type('Member', [f('text', 'Level', true)]),
    ...(fixedOnce ? [once('member', 'member_level')] : []),
    type('Renewal'),
    link('renewal', 'Member', 'member', true),
    stages('renewal', ['Asked', 'Done', 'Renew']),
    step('renewal', 'Renew', 'renewal_member', 'member_update', {
      ...sets('member_level', 'Gold'),
    }),
  ]);
/** Dog groomer: the muzzle has to be named, and the groomer cannot see it. */
const groomer = (hidden: boolean): Made => [
  designOf([
    type('Visit', [choice('Bites', ['Yes', 'No'], true), f('text', 'Muzzle')]),
    stages('visit', ['Planned', 'Begun', 'Begin']),
    waits('visit', 'Begin', {
      kind: 'whenThen',
      when: {
        kind: 'choice',
        field: field('visit_bites'),
        options: [option('visit_bites', 'yes')],
      },
      then: { kind: 'field', field: field('visit_muzzle'), is: 'filled' },
    }),
    role('groomer', 'Groomer', [...rights('visit'), 'visit_action_begin']),
    ...(hidden
      ? [
          {
            kind: 'declareRoleReads',
            roleKey: 'groomer',
            entity: entity('visit'),
            hiddenFields: [field('visit_muzzle')],
          },
        ]
      : []),
  ]),
  { people: [who('Lou', 'groomer')] },
];
/** Shop: a change of an agreed product needs a yes, and a delivery writes on it
 * by itself. */
const agreedProduct = (whileIn: string) =>
  designOf([
    type('Product', [f('text', 'Stock note')]),
    stages('product', ['Draft', 'Agreed', 'Agree'], ['Agreed', 'Ended', 'End']),
    role('keeper', 'Keeper', ['product_read', 'product_update']),
    {
      kind: 'requireApproval',
      entity: entity('product'),
      changes: true,
      whileIn: [whileIn],
      approver: { kind: 'role', roleKey: 'keeper' },
    },
    role('keeper', 'Keeper', [
      'product_read',
      'product_update',
      'product_approve_changes',
    ]),
    type('Arrival'),
    link('arrival', 'Product', 'product', true),
    stages('arrival', ['Awaited', 'Here', 'Receive']),
    waits('arrival', 'Receive', {
      kind: 'linkedIn',
      link: relation('arrival_product'),
      states: ['Agreed'],
    }),
    step('arrival', 'Receive', 'arrival_product', 'product_update', {
      ...sets('product_stock_note', 'In stock'),
    }),
  ]);

/** Haulier: a button makes the load and leaves its ship open; Send wants the
 * ship of the sailing, and nobody can choose it any more. */
const loadOfButton = (more: Row) =>
  designOf([
    type('Ship'),
    type('Sailing'),
    link('sailing', 'Ship', 'ship', true),
    type('Load'),
    link('load', 'Sailing', 'sailing'),
    link('load', 'Ship', 'ship'),
    stages('load', ['Here', 'Sent', 'Send']),
    button('sailing', 'Add a load', 'load', 'sailing', [['name', 'name']]),
    waits(
      'load',
      'Send',
      {
        kind: 'linksAgree',
        link: relation('load_sailing'),
        theirs: relation('sailing_ship'),
        own: relation('load_ship'),
      },
      more,
    ),
  ]);
/** Garage: only a repair wants its lift free at the end, and the lift is freed
 * when its tasks are done. */
const lift = (stands: string) =>
  designOf([
    type('Lift'),
    stages('lift', ['Free', 'Busy', 'Take'], ['Busy', 'Free', 'Free up']),
    type('Task', [choice('Kind', ['Repair', 'Wash'], true)]),
    link('task', 'Lift', 'lift', true),
    stages('task', ['Planned', 'Begun', 'Start'], ['Begun', 'Done', 'Finish']),
    step('task', 'Start', 'task_lift', 'lift_action_take'),
    waits('lift', 'Free up', {
      kind: 'linkedHereIn',
      link: relation('task_lift'),
      states: ['Done'],
    }),
    waits('task', 'Finish', {
      kind: 'whenThen',
      when: {
        kind: 'choice',
        field: field('task_kind'),
        options: [option('task_kind', 'repair')],
      },
      then: {
        kind: 'linkedStage',
        link: relation('task_lift'),
        stages: [state('lift', stands)],
      },
    }),
  ]);
/** Gift shop: a gift costs nothing, and what is sent has a price. */
const gifts = (under: number) =>
  designOf([
    type('Voucher', [f('yesNo', 'Gift', true), f('number', 'Price', true)]),
    once('voucher', 'voucher_gift'),
    asked(
      check('voucher', 'gift', {
        ...V,
        kind: 'any',
        terms: [
          compare(
            own('voucher_gift'),
            'equal',
            fixed({ kind: 'boolean', value: false }),
          ),
          compare(own('voucher_price'), 'lessThan', whole(under)),
        ],
      }),
    ),
    stages('voucher', ['Written', 'Sent', 'Send']),
    check(
      'voucher',
      'price',
      compare(own('voucher_price'), 'greaterThan', whole(0)),
      ['action_send'],
    ),
  ]);

export const DESIGNS: readonly Design[] = [
  {
    key: 'T01 the last delivery completes the order',
    meets:
      'Arrive completes the order, which waits until this very one arrived',
    types: ['order', 'delivery'],
    wrong: () => [lastDelivery(true)],
    right: () => [lastDelivery(false)],
    press: (which) => [
      { make: 'order' },
      { make: 'delivery', links: { order: 'order' } },
      { press: 'arrive', on: 'delivery' },
      ...(which === 'right' ? [{ press: 'complete', on: 'order' }] : []),
    ],
  },
  {
    key: 'T02 two deliveries complete one order',
    meets: 'the second delivery can never arrive',
    types: ['order', 'delivery'],
    wrong: () => [twoDeliveries(false)],
    right: () => [twoDeliveries(true)],
    press: () => [
      { make: 'order' },
      { make: 'delivery', links: { order: 'order' } },
      { make: 'delivery', as: 'second', links: { order: 'order' } },
      { press: 'arrive', on: 'delivery' },
      { press: 'arrive', on: 'delivery', of: 'second' },
    ],
  },
  {
    key: 'T03 a note is written after the lock',
    meets: 'Return takes the machine to a locked stage, then writes on it',
    types: ['machine', 'rental'],
    wrong: () => [dirtyMachine(false)],
    right: () => [dirtyMachine(true)],
    press: () => [
      { make: 'machine' },
      { make: 'rental', links: { machine: 'machine' } },
      { press: 'hand_over', on: 'rental' },
      { press: 'return', on: 'rental' },
    ],
  },
  {
    key: 'T04 the table is held, and Seat begins at Free',
    meets: 'who confirmed can never arrive',
    types: ['table', 'reservation'],
    wrong: () => [heldTable('Free')],
    right: () => [heldTable('Held')],
    press: () => [
      { make: 'table' },
      { make: 'reservation', links: { table: 'table' } },
      { press: 'confirm', on: 'reservation' },
      { press: 'arrive', on: 'reservation' },
    ],
  },
  {
    key: 'T05 Return waits for what Return does',
    meets: 'the bicycle has to be Free before, and Out for the step',
    types: ['bicycle', 'hire'],
    wrong: () => [bicycle('Free')],
    right: () => [bicycle('Out')],
    press: (which) => [
      { make: 'bicycle' },
      { make: 'hire', links: { bicycle: 'bicycle' } },
      { press: 'hand_over', on: 'hire' },
      { press: 'return', on: 'hire' },
      ...(which === 'wrong'
        ? [
            { press: 'take_in', on: 'bicycle' },
            { press: 'return', on: 'hire' },
          ]
        : []),
    ],
  },
  {
    key: 'T06 active after the first purchase',
    meets: 'no purchase before Active, no Active before a purchase',
    types: ['customer', 'purchase'],
    wrong: () => [firstPurchase({})],
    right: () => [firstPurchase({ whenNone: 'allow' })],
    press: () => [
      { make: 'customer' },
      { press: 'activate', on: 'customer' },
      { make: 'purchase', links: { customer: 'customer' } },
    ],
  },
  {
    key: 'T07 the paused job begins again',
    meets: 'Start wants the press Free, and it is busy with this very job',
    types: ['press', 'job'],
    wrong: () => [pausedJob('Planned')],
    right: () => [pausedJob('Working')],
    press: (which) => [
      { make: 'press' },
      { make: 'job', links: { press: 'press' } },
      { press: 'start', on: 'job' },
      { press: 'pause', on: 'job' },
      { press: 'go_on', on: 'job' },
      ...(which === 'wrong'
        ? [
            { press: 'start', on: 'job' },
            { press: 'free_up', on: 'press' },
          ]
        : [
            { press: 'finish', on: 'job' },
            { press: 'free_up', on: 'press' },
          ]),
    ],
  },
  {
    key: 'T08 no other with this chip, and the chip is empty',
    meets: 'Register is refused, and the box is locked',
    types: ['patient'],
    wrong: () => [chip(false)],
    right: () => [chip(true)],
    press: (which) => [
      {
        make: 'patient',
        ...(which === 'right' ? { values: { chip: '528' } } : {}),
      },
      { press: 'see', on: 'patient' },
      { press: 'register', on: 'patient' },
      ...(which === 'wrong' ? [{ edit: { chip: '528' }, on: 'patient' }] : []),
    ],
  },
  {
    key: 'T09 a number is copied before it is given',
    meets: 'the button stands at Draft, and Agree gives the number',
    types: ['agreement', 'work'],
    wrong: () => [tooEarlyNumber('draft')],
    right: () => [tooEarlyNumber('agreed')],
    press: (which) => [
      { make: 'agreement' },
      ...(which === 'right' ? [{ press: 'agree', on: 'agreement' }] : []),
      { press: 'work_generate', on: 'agreement' },
    ],
  },
  {
    key: 'T10 the hall can be chosen only after Confirm',
    meets: 'Confirm waits for the hall, and the link opens after it',
    types: ['hall', 'party'],
    wrong: () => [hallLater('confirmed')],
    right: () => [hallLater('draft')],
    press: () => [
      { make: 'hall' },
      { press: 'agree', on: 'hall' },
      { make: 'party' },
      { edit: { 'link hall': 'hall' }, on: 'party' },
      { press: 'confirm', on: 'party' },
    ],
  },
  {
    key: 'T11 the least of the feast is above the most of a dish',
    meets: 'no dish can be written, so nothing is ever cooked',
    types: ['feast', 'feast_lines'],
    wrong: () => [leastPerDish(50)],
    right: () => [leastPerDish(5)],
    press: (which) => [
      { make: 'feast', values: { least: which === 'wrong' ? '51' : '6' } },
      {
        make: 'feast_lines',
        links: { parent: 'feast' },
        values: { dish: 'Soup', plates: '39' },
      },
      { press: 'cook', on: 'feast' },
    ],
  },
  {
    key: 'T12 what came back is never sent on',
    meets: 'the button marks it Returned, fixed once; Send wants Sold',
    types: ['sale', 'parcel'],
    wrong: () => [comesBack(true)],
    right: () => [comesBack(false)],
    press: () => [
      { make: 'sale' },
      { press: 'parcel_generate', on: 'sale' },
      { edit: { kind: option('parcel_kind', 'sold') }, on: 'parcel' },
      { press: 'send', on: 'parcel' },
    ],
  },
  {
    key: 'T13 orders from near by, post for far away',
    meets: 'Post is refused for every order that can be made',
    types: ['buyer', 'bouquet'],
    wrong: () => [zones(false)],
    right: () => [zones(true)],
    press: (which) => [
      { make: 'buyer', values: { near_by: true } },
      { make: 'bouquet', links: { buyer: 'buyer' }, values: { stems: '7' } },
      { press: 'post', on: 'bouquet' },
      ...(which === 'wrong'
        ? [
            { edit: { near_by: false }, on: 'buyer' },
            { press: 'post', on: 'bouquet' },
          ]
        : []),
    ],
  },
  {
    key: 'T14 the dish and its ticket wait for each other',
    meets: 'Cook waits for Served, Serve waits for Ready',
    types: ['ticket', 'ticket_lines'],
    wrong: () => [kitchen('Served')],
    right: () => [kitchen('Open')],
    press: () => [
      { make: 'ticket' },
      {
        make: 'ticket_lines',
        links: { parent: 'ticket' },
        values: { dish: 'Soup' },
      },
      { press: 'cook', on: 'ticket_lines' },
      { press: 'serve', on: 'ticket' },
    ],
  },
  {
    key: 'T15 hours are asked for when none can be written',
    meets: 'a round without hours is Billed and never Closed',
    types: ['round', 'round_lines'],
    wrong: () => [hoursLate('Close')],
    right: () => [hoursLate('Bill')],
    press: (which) => [
      { make: 'round' },
      ...(which === 'right'
        ? [
            {
              make: 'round_lines',
              links: { parent: 'round' },
              values: { who: 'Lou' },
            },
          ]
        : []),
      { press: 'bill', on: 'round' },
      ...(which === 'wrong'
        ? [
            {
              make: 'round_lines',
              links: { parent: 'round' },
              values: { who: 'Lou' },
            },
          ]
        : []),
      { press: 'close', on: 'round' },
    ],
  },
  {
    key: 'T16 cost under price, price under budget, budget under cost',
    meets: 'Order is refused for every cupboard',
    types: ['cupboard'],
    wrong: () => [threeAmounts('budget', 'cost')],
    right: () => [threeAmounts('cost', 'budget')],
    press: () => [
      { make: 'cupboard', values: { cost: '2', price: '5', budget: '9' } },
      { press: 'order', on: 'cupboard' },
    ],
  },
  {
    key: 'T17 the van wants its kilometres and is locked',
    meets: 'the move is never done, and the van stays away',
    types: ['van', 'move'],
    wrong: () => [van(['Away'])],
    right: () => [van([])],
    press: () => [
      { make: 'van' },
      { make: 'move', links: { van: 'van' } },
      { press: 'set_off', on: 'move' },
      { edit: { kilometres: '80' }, on: 'van' },
      { press: 'finish', on: 'move' },
    ],
  },
  {
    key: 'T18 a renewal writes what is fixed once',
    meets: 'Renew is refused for every Basic member',
    types: ['member', 'renewal'],
    wrong: () => [renewal(true)],
    right: () => [renewal(false)],
    press: () => [
      { make: 'member', values: { level: 'Basic' } },
      { make: 'renewal', links: { member: 'member' } },
      { press: 'renew', on: 'renewal' },
    ],
  },
  {
    key: 'T19 the groomer cannot see the box that is asked for',
    meets: 'a dog that bites never begins',
    types: ['visit'],
    wrong: () => groomer(true),
    right: () => groomer(false),
    press: () => [
      {
        by: 'Groomer',
        make: 'visit',
        values: { bites: option('visit_bites', 'yes') },
      },
      { by: 'Groomer', edit: { muzzle: 'Small' }, on: 'visit' },
      { by: 'Groomer', press: 'begin', on: 'visit' },
    ],
  },
  {
    key: 'T20 a delivery writes on what needs a yes',
    meets: 'Receive has no place to ask for the yes',
    types: ['product', 'arrival'],
    wrong: () => [agreedProduct('Agreed')],
    right: () => [agreedProduct('Ended')],
    press: () => [
      { make: 'product' },
      { press: 'agree', on: 'product' },
      { make: 'arrival', links: { product: 'product' } },
      { press: 'receive', on: 'arrival' },
    ],
  },
  // 21 to 23 stand in for 01, 17 and 19, which Customize refuses by itself.
  // Written before the check was run too.
  {
    key: 'T21 a button leaves the link open that Send compares',
    meets: 'no load made by the button is ever sent',
    types: ['ship', 'sailing', 'load'],
    wrong: () => [loadOfButton({})],
    right: () => [loadOfButton({ otherwise: 'warn' })],
    press: () => [
      { make: 'ship' },
      { make: 'sailing', links: { ship: 'ship' } },
      { press: 'load_generate', on: 'sailing' },
      { edit: { 'link ship': 'ship' }, on: 'load' },
      { press: 'send', on: 'load' },
    ],
  },
  {
    key: 'T22 only a repair waits for its own lift',
    meets: 'a repair wants the lift Free, which waits for the repair',
    types: ['lift', 'task'],
    wrong: () => [lift('free')],
    right: () => [lift('busy')],
    press: () => [
      { make: 'lift' },
      {
        make: 'task',
        links: { lift: 'lift' },
        values: { kind: option('task_kind', 'repair') },
      },
      { press: 'start', on: 'task' },
      { press: 'finish', on: 'task' },
      { press: 'free_up', on: 'lift' },
    ],
  },
  {
    key: 'T23 a gift costs nothing, and Send wants a price',
    meets: 'no gift is ever sent, everything else is',
    types: ['voucher'],
    wrong: () => [gifts(1)],
    right: () => [gifts(50)],
    press: (which) => [
      {
        make: 'voucher',
        values: {
          gift: true,
          price: which === 'wrong' ? '0' : '20',
        },
      },
      { press: 'send', on: 'voucher' },
      ...(which === 'wrong'
        ? [
            { edit: { price: '5' }, on: 'voucher' },
            { edit: { gift: false }, on: 'voucher' },
          ]
        : []),
    ],
  },
];

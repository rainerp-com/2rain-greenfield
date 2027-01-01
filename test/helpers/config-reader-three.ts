/**
 * SETUP-CHECK-4: the designs of the third independent reader
 * (`reviews/SETUP-CHECK-1-3.md`), as they wrote them. T01 to T20 were written
 * down BEFORE the check was run on any of them. Each wrong one stands beside a
 * right twin that differs in one thing. Invented small companies; `press` is
 * what people do there. M01 and M02 are of SETUP-CHECK-4.
 */
import type { CheckInput } from '../../packages/canonical-model/src/config-check.js';
import type { Person } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from './company-rule-fixture.js';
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
} from './config-made-up.js';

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
/** (After the first run `Level` became a text and `Gift` in T23 one
 * too: a choice or a yes/no that is fixed once cannot go live, its release does not verify.)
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
    type('Voucher', [f('text', 'Gift', true), f('number', 'Price', true)]),
    once('voucher', 'voucher_gift'),
    asked(
      check('voucher', 'gift', {
        ...V,
        kind: 'any',
        terms: [
          compare(own('voucher_gift'), 'notEqual', text('yes')),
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

/** Part 2, against `notAsked` in `waitsForEver`: the line a buyer needs can be
 * written only while the buyer is New. */
const paperOfBuyer = (locks: boolean) =>
  designOf([
    type('Buyer'),
    lines('buyer', 'Papers', [
      f('text', 'Paper', true),
      choice('State', ['Valid', 'Old'], true),
    ]),
    ...(locks ? [stages('buyer', ['New', 'Known', 'Accept'])] : []),
    type('Order'),
    link('order', 'Buyer', 'buyer', true),
    stages('order', ['Written', 'Sent', 'Send']),
    waits('order', 'Send', {
      kind: 'linkedActive',
      link: relation('order_buyer'),
      line: {
        lines: relation('buyer_lines_parent'),
        answers: [{ field: field('buyer_lines_state'), answer: 'Valid' }],
      },
    }),
  ]);
/** Part 2, against `notAsked` after `#leadsBack`: Pause hands the permit back,
 * and the only way out of Paused wants it Given. */
const permitBack = (again: boolean) =>
  designOf([
    type('Permit'),
    stages(
      'permit',
      ['Asked', 'Given', 'Give'],
      ['Given', 'Handed back', 'Hand back'],
      ...(again ? [['Handed back', 'Given', 'Give again'] as const] : []),
    ),
    type('Site'),
    link('site', 'Permit', 'permit', true),
    stages(
      'site',
      ['Planned', 'Working', 'Start'],
      ['Working', 'Paused', 'Pause'],
      ['Paused', 'Working', 'Go on'],
      ['Working', 'Done', 'Finish'],
    ),
    step('site', 'Pause', 'site_permit', 'permit_action_hand_back'),
    waits('site', 'Go on', {
      kind: 'linkedIn',
      link: relation('site_permit'),
      states: ['Given'],
    }),
  ]);
/** Part 2, the class of T04: two actions of one record, each with a step on the
 * same linked one, and the second begins where the first has not left it. */
const wash = (from: string) =>
  designOf([
    type('Car'),
    stages(
      'car',
      ['Dirty', 'Washed', 'Wash'],
      ['Washed', 'Dry', 'Dry'],
      [from, 'Waxed', 'Wax'],
    ),
    type('Visit'),
    link('visit', 'Car', 'car', true),
    stages(
      'visit',
      ['Booked', 'Begun', 'Begin'],
      ['Begun', 'Dried', 'Dry'],
      ['Dried', 'Ready', 'Finish'],
    ),
    step('visit', 'Begin', 'visit_car', 'car_action_wash'),
    step('visit', 'Dry', 'visit_car', 'car_action_dry'),
    step('visit', 'Finish', 'visit_car', 'car_action_wax'),
  ]);

/** The doubt of the review: a button makes a part of a job that is agreed, and
 * the parts of an agreed job stay as they are. */
const madeWhereKept = (at: string) =>
  designOf([
    type('Job'),
    stages('job', ['Open', 'Agreed', 'Agree'], ['Agreed', 'Done', 'Finish']),
    type('Part'),
    link('part', 'Job', 'job'),
    stages('part', ['Loose', 'Fixed', 'Fix']),
    {
      kind: 'declareKeptWhile',
      entity: entity('part'),
      link: relation('part_job'),
      linkedStates: [state('job', 'agreed')],
      states: [state('part', 'fixed')],
      actions: [],
    },
    {
      ...button('job', 'One more part', 'part', 'job', [['name', 'name']]),
      gate: { states: [state('job', at)] },
    },
  ]);

/** Of SETUP-CHECK-4: an agreed drawing is changed with a yes; it is open there. */
const changedWithYes = (stays: boolean): Made => [
  designOf([
    type('Drawing'),
    stages(
      'drawing',
      ['Draft', 'Agreed', 'Agree'],
      ['Agreed', 'Built', 'Build'],
    ),
    role('clerk', 'Clerk', [
      ...rights('drawing'),
      'drawing_action_agree',
      'drawing_action_build',
    ]),
    role('keeper', 'Keeper', ['drawing_read', 'drawing_update']),
    {
      kind: 'requireApproval',
      entity: entity('drawing'),
      changes: true,
      whileIn: ['Agreed'],
      approver: { kind: 'role', roleKey: 'keeper' },
    },
    role('keeper', 'Keeper', [
      'drawing_read',
      'drawing_update',
      'drawing_approve_changes',
    ]),
  ]),
  {
    people: [who('Lou', 'clerk'), ...(stays ? [who('Kim', 'keeper')] : [])],
  },
];
/** Part 3, ordinary ones that work. A hairdresser. */
const salon = () =>
  designOf([
    type('Hairdresser'),
    type('Appointment', [f('date', 'Day', true)]),
    link('appointment', 'Hairdresser', 'hairdresser', true),
    stages(
      'appointment',
      ['Asked', 'Fixed', 'Fix'],
      ['Fixed', 'Done', 'Finish'],
      ['Asked', 'Off', 'Call off'],
      ['Fixed', 'Off', 'Cancel'],
    ),
    waits('appointment', 'Fix', {
      kind: 'noOther',
      same: [field('appointment_day'), relation('appointment_hairdresser')],
      states: ['Fixed'],
    }),
  ]);
/** A printer: an offer with a yes, and an order from it. */
const offers = (): Made => [
  designOf([
    type('Offer', [f('number', 'Copies', true)]),
    stages('offer', ['Draft', 'Sent', 'Send'], ['Sent', 'Taken', 'Accept']),
    type('Order', [f('number', 'Copies', true)]),
    link('order', 'Offer', 'offer'),
    stages('order', ['New', 'Printed', 'Print']),
    {
      ...button('offer', 'Make the order', 'order', 'offer', [
        ['name', 'name'],
        ['copies', 'copies'],
      ]),
      gate: { states: [state('offer', 'taken')] },
    },
    role('clerk', 'Clerk', [
      ...rights('offer', 'order'),
      'offer_action_send',
      'offer_action_accept',
      'offer_order_generate',
      'order_action_print',
    ]),
    role('keeper', 'Keeper', ['offer_read']),
    { kind: 'requireApproval', entity: entity('offer'), action: 'Send' },
    role('keeper', 'Keeper', ['offer_read', 'offer_approve_send']),
  ]),
  { people: [who('Lou', 'clerk'), who('Kim', 'keeper')] },
];
/** A help desk: Close asks for the answer, and the box can be filled in. */
const helpDesk = () =>
  designOf([
    type('Question', [f('text', 'Answer')]),
    stages(
      'question',
      ['Open', 'Closed', 'Close'],
      ['Closed', 'Open', 'Reopen'],
    ),
    waits('question', 'Close', {
      kind: 'textGiven',
      field: field('question_answer'),
    }),
  ]);
/** A tailor: only what is made to measure needs its size. */
const tailor = () =>
  designOf([
    type('Garment', [
      choice('Kind', ['Ready made', 'To measure'], true),
      f('text', 'Size'),
    ]),
    stages('garment', ['New', 'Sewn', 'Sew'], ['Sewn', 'Gone', 'Hand over']),
    waits('garment', 'Sew', {
      kind: 'whenThen',
      when: {
        kind: 'choice',
        field: field('garment_kind'),
        options: [option('garment_kind', 'to_measure')],
      },
      then: { kind: 'field', field: field('garment_size'), is: 'filled' },
    }),
  ]);
/** A cleaner: each room of a round has to be clean. */
const rooms = () =>
  designOf([
    type('Round'),
    lines('round', 'Rooms', [
      f('text', 'Room', true),
      choice('State', ['Clean', 'Dirty'], true),
    ]),
    stages('round', ['Open', 'Done', 'Finish']),
    waits('round', 'Finish', {
      kind: 'linesIn',
      lines: relation('round_lines_parent'),
      field: field('round_lines_state'),
      answers: ['Clean'],
    }),
  ]);
/** A school: a course ends when nobody is in it any more. */
const course = () =>
  designOf([
    type('Course'),
    stages('course', ['Open', 'Over', 'End']),
    type('Pupil'),
    link('pupil', 'Course', 'course', true),
    stages('pupil', ['Here', 'Passed', 'Pass'], ['Here', 'Left', 'Leave']),
    waits('course', 'End', {
      kind: 'linkedHereIn',
      link: relation('pupil_course'),
      states: ['Passed', 'Left'],
      whenNone: 'allow',
    }),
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
    press: (which) => [
      { make: 'table' },
      { make: 'reservation', links: { table: 'table' } },
      { press: 'confirm', on: 'reservation' },
      { press: 'arrive', on: 'reservation' },
      ...(which === 'wrong' ? [{ press: 'archive', on: 'reservation' }] : []),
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
      {
        make: 'parcel',
        links: { sale: 'sale' },
        values: { kind: option('parcel_kind', 'returned') },
      },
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
      ...(which === 'wrong' ? [{ press: 'archive', on: 'round' }] : []),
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
          gift: 'yes',
          price: which === 'wrong' ? '0' : '20',
        },
      },
      { press: 'send', on: 'voucher' },
      ...(which === 'wrong'
        ? [
            { edit: { price: '5' }, on: 'voucher' },
            { edit: { gift: 'no' }, on: 'voucher' },
          ]
        : []),
    ],
  },
  // Part 2: written after the source was read, against reasons in doubt, and
  // before the check was run on them.
  {
    key: 'P01 the buyer needs a line that nobody can add any more',
    meets: 'an order to a known buyer without a valid paper is never sent',
    types: ['buyer', 'order'],
    wrong: () => [paperOfBuyer(true)],
    right: () => [paperOfBuyer(false)],
    press: (which) => [
      { make: 'buyer' },
      ...(which === 'wrong' ? [{ press: 'accept', on: 'buyer' }] : []),
      { make: 'order', links: { buyer: 'buyer' } },
      { press: 'send', on: 'order' },
      {
        make: 'buyer_lines',
        links: { parent: 'buyer' },
        values: { paper: 'A', state: option('buyer_lines_state', 'valid') },
      },
      { press: 'send', on: 'order' },
    ],
  },
  {
    key: 'P02 Pause hands the permit back, and Go on wants it',
    meets: 'no site that was paused ever goes on',
    types: ['permit', 'site'],
    wrong: () => [permitBack(false)],
    right: () => [permitBack(true)],
    press: (which) => [
      { make: 'permit' },
      { press: 'give', on: 'permit' },
      { make: 'site', links: { permit: 'permit' } },
      { press: 'start', on: 'site' },
      { press: 'pause', on: 'site' },
      ...(which === 'right' ? [{ press: 'give_again', on: 'permit' }] : []),
      { press: 'go_on', on: 'site' },
    ],
  },
  {
    key: 'P03 Finish waxes a car that is dry, and Wax begins at Washed',
    meets: 'no visit is ever finished',
    types: ['car', 'visit'],
    wrong: () => [wash('Washed')],
    right: () => [wash('Dry')],
    press: () => [
      { make: 'car' },
      { make: 'visit', links: { car: 'car' } },
      { press: 'begin', on: 'visit' },
      { press: 'dry', on: 'visit' },
      { press: 'finish', on: 'visit' },
    ],
  },
  {
    key: 'M01 a button makes what is kept as it is',
    meets: 'the button stands at Agreed, and an agreed job takes no new part',
    types: ['job', 'part'],
    wrong: () => [madeWhereKept('agreed')],
    right: () => [madeWhereKept('open')],
    press: (which) => [
      { make: 'job' },
      ...(which === 'wrong' ? [{ press: 'agree', on: 'job' }] : []),
      { press: 'part_generate', on: 'job' },
    ],
  },
  {
    key: 'M02 a change with a yes, and the keeper left',
    meets: 'an agreed drawing is never changed',
    types: ['drawing'],
    wrong: () => changedWithYes(false),
    right: () => changedWithYes(true),
    // The yes itself is pressed on its way.
    press: () => [{ by: 'Clerk', make: 'drawing' }],
  },
  // Part 3: they work, and none may be told as a fault.
  {
    key: 'R01 a hairdresser, one appointment a day',
    meets: '',
    types: ['hairdresser', 'appointment'],
    right: () => [salon()],
    press: () => [
      { make: 'hairdresser' },
      {
        make: 'appointment',
        links: { hairdresser: 'hairdresser' },
        values: { day: '2027-01-04' },
      },
      { press: 'fix', on: 'appointment' },
      { press: 'finish', on: 'appointment' },
    ],
  },
  {
    key: 'R02 an offer with a yes, and its order',
    meets: '',
    types: ['offer', 'order'],
    right: offers,
    // The yes itself is not pressed here.
    press: () => [
      { by: 'Clerk', make: 'offer', values: { copies: '5' } },
      { by: 'Clerk', make: 'order', values: { copies: '5' } },
      { by: 'Clerk', press: 'print', on: 'order' },
    ],
  },
  {
    key: 'R03 a question is closed with its answer',
    meets: '',
    types: ['question'],
    right: () => [helpDesk()],
    press: () => [
      { make: 'question' },
      { edit: { answer: 'Yes' }, on: 'question' },
      { press: 'close', on: 'question' },
    ],
  },
  {
    key: 'R04 a size only for what is made to measure',
    meets: '',
    types: ['garment'],
    right: () => [tailor()],
    press: () => [
      {
        make: 'garment',
        values: { kind: option('garment_kind', 'to_measure') },
      },
      { edit: { size: '52' }, on: 'garment' },
      { press: 'sew', on: 'garment' },
      { press: 'hand_over', on: 'garment' },
    ],
  },
  {
    key: 'R05 each room is clean',
    meets: '',
    types: ['round', 'round_lines'],
    right: () => [rooms()],
    press: () => [
      { make: 'round' },
      {
        make: 'round_lines',
        links: { parent: 'round' },
        values: { room: 'Hall', state: option('round_lines_state', 'dirty') },
      },
      {
        edit: { state: option('round_lines_state', 'clean') },
        on: 'round_lines',
      },
      { press: 'finish', on: 'round' },
    ],
  },
  {
    key: 'R06 a course ends when all have passed or left',
    meets: '',
    types: ['course', 'pupil'],
    right: () => [course()],
    press: () => [
      { make: 'course' },
      { make: 'pupil', links: { course: 'course' } },
      { press: 'leave', on: 'pupil' },
      { press: 'end', on: 'course' },
    ],
  },
];

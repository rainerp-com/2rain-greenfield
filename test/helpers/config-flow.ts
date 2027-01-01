/**
 * SAY-FLOW: records that a button makes from others, in a made-up trade (lamp
 * keepers), for the statements of `config-blocks-flow.ts`. No code names their
 * types; every part is a change of Customize. Pressed in `config-flow.proof.ts`.
 */
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import type { Row } from './company-rule-fixture.js';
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

export const option = (local: string) => id(`option.custom_${local}`);
export const state = (local: string) => id(`state.custom_${local}`);
export type Pairs = readonly (readonly [from: string, to: string])[];
/** Fields of these two types, by their local names. */
export const copied = (from: string, to: string, all: Pairs) =>
  all.map(([one, other]) => ({
    from: field(`${from}_${one}`),
    to: field(`${to}_${other}`),
  }));
/** A button that makes a record; `more` is what else its target says. */
export const makes = (
  source: string,
  label: string,
  made: string,
  back: string,
  header: readonly Row[],
  more: Row = {},
  gate?: readonly string[],
): Row => ({
  ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label },
  source: entity(source),
  ...(gate
    ? { gate: { states: gate.map((one) => state(`${source}_${one}`)) } }
    : {}),
  target: {
    ...{ kind: 'create', entity: entity(made), header, repeat: 'eachPress' },
    backLink: relation(`${made}_${back}`),
    ...more,
  },
});
const number = (label: string, required = false) => ({
  ...{ label, type: 'number', required },
});
const decimal = (label: string, required = false) => ({
  ...{ label, type: 'exactDecimal', required },
  ...{ precision: 20, scale: 2 },
});
export const moment = (owner: string, label: string, required = false) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity(owner) },
  fieldId: field(`${owner}_${label.toLowerCase().replaceAll(' ', '_')}`),
  ...{ label, required },
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const toWare = (owner: string, required: boolean) => ({
  kind: 'addLink',
  entity: entity(owner),
  ...{ label: 'Ware', target: id('entity.item'), required },
});
const choice = (label: string, ...options: string[]) => ({
  ...{ label, type: 'choice', options },
});

/** One made at each press, with its moment and what an answer becomes; `later`:
 * an answer that came after the button, with none beside it. */
export const stamped = (later = false): readonly unknown[] => [
  type('Lamp call', [choice('Haste', 'Now', 'Soon')]),
  type('Lamp visit', [choice('Order', 'First', 'Last')]),
  link('lamp_visit', 'Call', 'lamp_call'),
  moment('lamp_visit', 'Asked at', true),
  makes(
    ...(['lamp_call', 'Go there', 'lamp_visit', 'call'] as const),
    copied('lamp_call', 'lamp_visit', [['name', 'name']]),
    {
      stamp: field('lamp_visit_asked_at'),
      answers: [
        {
          from: field('lamp_call_haste'),
          to: field('lamp_visit_order'),
          map: [
            ['now', 'first'],
            ['soon', 'last'],
          ].map(([one, other]) => ({
            from: option(`lamp_call_haste_${one!}`),
            to: option(`lamp_visit_order_${other!}`),
          })),
        },
      ],
    },
  ),
  ...(later
    ? [
        {
          ...{ kind: 'addChoice', option: 'Never' },
          enumField: field('lamp_call_haste'),
        },
      ]
    : []),
];
/** One for each line of a record; `sure`, here and below: whatever the new
 * record has to have is a must where it is copied from. */
export const eachLine = (sure = true): readonly unknown[] => [
  type('Lamp round'),
  lines('lamp_round', 'Stops', [
    { label: 'Street', type: 'text', required: sure },
    number('Lamps'),
  ]),
  type('Lamp task', [
    { label: 'Street', type: 'text', required: true },
    number('Lamps'),
  ]),
  link('lamp_task', 'Round', 'lamp_round'),
  makes(
    ...(['lamp_round', 'Hand out', 'lamp_task', 'round'] as const),
    [
      ...copied('lamp_round', 'lamp_task', [['name', 'name']]),
      ...copied('lamp_round_lines', 'lamp_task', [
        ['street', 'street'],
        ['lamps', 'lamps'],
      ]),
    ],
    {
      repeat: 'once',
      perLine: { relation: relation('lamp_round_lines_parent') },
    },
  ),
];
/** Only what is short of what it needs. */
export const whatIsShort = (sure = true): readonly unknown[] => [
  type('Lamp list'),
  lines('lamp_list', 'Parts', [
    { label: 'Part', type: 'text', required: true },
    decimal('Needed'),
    decimal('There'),
  ]),
  lines('lamp_list', 'Hands', [{ label: 'Who', type: 'text', required: sure }]),
  type('Lamp plan'),
  link('lamp_plan', 'List', 'lamp_list'),
  lines('lamp_plan', 'Parts', [{ label: 'Part', type: 'text' }]),
  lines('lamp_plan', 'Hands', [{ label: 'Who', type: 'text', required: true }]),
  makes(
    ...(['lamp_list', 'Plan it', 'lamp_plan', 'list'] as const),
    copied('lamp_list', 'lamp_plan', [['name', 'name']]),
    {
      lines: {
        from: relation('lamp_list_lines_parent'),
        to: relation('lamp_plan_lines_parent'),
        map: copied('lamp_list_lines', 'lamp_plan_lines', [['part', 'part']]),
      },
      moreLines: [
        {
          from: relation('lamp_list_hands_parent'),
          to: relation('lamp_plan_hands_parent'),
          map: copied('lamp_list_hands', 'lamp_plan_hands', [['who', 'who']]),
        },
      ],
    },
  ),
  type('Lamp wish'),
  link('lamp_wish', 'List', 'lamp_list'),
  lines('lamp_wish', 'Parts', [
    { label: 'Part', type: 'text', required: true },
    decimal('Wanted', true),
  ]),
  makes(
    ...(['lamp_list', 'Ask for it', 'lamp_wish', 'list'] as const),
    copied('lamp_list', 'lamp_wish', [['name', 'name']]),
    {
      lines: {
        from: relation('lamp_list_lines_parent'),
        to: relation('lamp_wish_lines_parent'),
        map: copied('lamp_list_lines', 'lamp_wish_lines', [['part', 'part']]),
        short: {
          needed: field('lamp_list_lines_needed'),
          have: field('lamp_list_lines_there'),
          into: field('lamp_wish_lines_wanted'),
        },
      },
    },
  ),
];
/** One line from the record itself, counted in the unit of its ware. */
export const oneOfItsOwn = (sure = true): readonly unknown[] => [
  type('Lamp need', [
    decimal('Many', sure),
    { label: 'Words', type: 'text', required: sure },
  ]),
  toWare('lamp_need', sure),
  type('Lamp work'),
  link('lamp_work', 'Need', 'lamp_need'),
  lines('lamp_work', 'Wares', [
    decimal('Many', true),
    { label: 'Words', type: 'text' },
    { label: 'Unit', type: 'text' },
  ]),
  toWare('lamp_work_lines', false),
  makes(
    ...(['lamp_need', 'Make it', 'lamp_work', 'need'] as const),
    copied('lamp_need', 'lamp_work', [['name', 'name']]),
    {
      ownLine: {
        to: relation('lamp_work_lines_parent'),
        map: [
          ...copied('lamp_need', 'lamp_work_lines', [
            ['many', 'many'],
            ['words', 'words'],
          ]),
          {
            from: relation('lamp_need_ware'),
            to: relation('lamp_work_lines_ware'),
          },
        ],
        unit: {
          into: field('lamp_work_lines_unit'),
          item: relation('lamp_need_ware'),
        },
      },
    },
  ),
];
/** One for each record that links here and stands so; its own button, with
 * `own`, copies its lines and says when it is there. */
export const eachLinked = (
  own: boolean,
  sure = true,
  /** The stages in which its own button is there. */
  there: readonly string[] = ['seen'],
): readonly unknown[] => [
  type('Lamp street'),
  type('Lamp post', [number('Height', sure)]),
  link('lamp_post', 'Street', 'lamp_street'),
  stages('lamp_post', ['Old', 'Seen', 'Look'], ['Seen', 'Gone', 'Take away']),
  lines('lamp_post', 'Faults', [
    { label: 'Fault', type: 'text', required: sure },
  ]),
  type('Lamp repair', [number('Height', true)]),
  link('lamp_repair', 'Post', 'lamp_post'),
  lines('lamp_repair', 'Faults', [
    { label: 'Fault', type: 'text', required: true },
  ]),
  ...(own
    ? [
        makes(
          ...(['lamp_post', 'Repair it', 'lamp_repair', 'post'] as const),
          copied('lamp_post', 'lamp_repair', [
            ['name', 'name'],
            ['height', 'height'],
          ]),
          {
            repeat: 'once',
            lines: {
              from: relation('lamp_post_lines_parent'),
              to: relation('lamp_repair_lines_parent'),
              map: copied('lamp_post_lines', 'lamp_repair_lines', [
                ['fault', 'fault'],
              ]),
            },
          },
          there,
        ),
      ]
    : []),
  makes(
    ...(['lamp_street', 'Repair all', 'lamp_repair', 'post'] as const),
    copied('lamp_post', 'lamp_repair', [
      ['name', 'name'],
      ['height', 'height'],
    ]),
    {
      repeat: 'once',
      perLinked: {
        link: relation('lamp_post_street'),
        states: [state('lamp_post_seen')],
      },
    },
  ),
];
/** Who may press “Repair all”: one who sees no post, one who may not press its own
 * button, and one who may do all of it. */
export const lampRoles = (): readonly unknown[] => {
  const all = 'lamp_street_lamp_repair_generate';
  return [
    role('walker', 'Walker', [
      'lamp_street_read',
      all,
      'lamp_post_lamp_repair_generate',
    ]),
    role('sweeper', 'Sweeper', ['lamp_street_read', 'lamp_post_read', all]),
    role('fitter', 'Fitter', [
      ...['lamp_street_read', 'lamp_post_read', all],
      'lamp_post_lamp_repair_generate',
    ]),
  ];
};

/** A button that undoes what a press made, and leads back where that moved. */
const undoes = (
  source: string,
  label: string,
  press: string,
  back?: string,
): Row => ({
  ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label },
  source: entity(source),
  target: {
    ...{ kind: 'takeBack', press: operation(press) },
    ...(back ? { back: operation(back) } : {}),
  },
});
/** Stages, the last of which means that the work was called off. */
const ends = (
  owner: string,
  ...moves: (readonly [from: string, to: string, label: string])[]
) => {
  const { transitions, ...more } = stages(owner, ...moves);
  return {
    ...more,
    transitions: transitions.map((one, at) => ({
      ...one,
      ...(at === moves.length - 1 ? { cancels: true } : {}),
    })),
  };
};
/** A visit can order one more visit after it has been prepared. */
export const returnVisit = (): readonly unknown[] => {
  const owner = 'lamp_visit';
  const changes = stages(
    owner,
    ['New', 'Ready', 'Prepare'],
    ['New', 'Off', 'Call off'],
    ['Ready', 'Off', 'Abandon'],
  );
  return [
    type('Lamp visit'),
    link(owner, 'Previous', owner),
    {
      ...changes,
      transitions: changes.transitions.map((move) =>
        move.to === 'Off' ? { ...move, cancels: true } : move,
      ),
    },
    makes(
      owner,
      'Visit again',
      owner,
      'previous',
      copied(owner, owner, [['name', 'name']]),
      { repeat: 'once' },
      ['ready'],
    ),
    undoes(owner, 'Undo visit', 'lamp_visit_lamp_visit_generate'),
  ];
};

/** A lease with a paper for each of its parts, and a loan that makes its key when
 * it is handed over; each with the button that undoes it. */
export const undone = (): readonly unknown[] => [
  type('Lamp lease'),
  lines('lamp_lease', 'Parts', [
    { label: 'Part', type: 'text', required: true },
  ]),
  type('Lamp paper'),
  link('lamp_paper', 'Lease', 'lamp_lease'),
  ends(
    'lamp_paper',
    ['Written', 'Signed', 'Sign'],
    ['Written', 'Off', 'Call off'],
  ),
  makes(
    ...(['lamp_lease', 'Write papers', 'lamp_paper', 'lease'] as const),
    copied('lamp_lease_lines', 'lamp_paper', [['part', 'name']]),
    {
      repeat: 'once',
      perLine: { relation: relation('lamp_lease_lines_parent') },
    },
  ),
  undoes('lamp_lease', 'Undo papers', 'lamp_lease_lamp_paper_generate'),
  type('Lamp loan'),
  stages(
    'lamp_loan',
    ['Asked', 'Out', 'Hand over'],
    ['Out', 'Asked', 'Not yet'],
  ),
  type('Lamp key'),
  link('lamp_key', 'Loan', 'lamp_loan'),
  ends('lamp_key', ['Here', 'Gone', 'Call off']),
  makes(
    ...(['lamp_loan', 'Cut a key', 'lamp_key', 'loan'] as const),
    copied('lamp_loan', 'lamp_key', [['name', 'name']]),
    { repeat: 'once' },
  ),
  {
    ...{ kind: 'addLinkedStep', entity: entity('lamp_loan') },
    ...{
      action: 'Hand over',
      operation: operation('lamp_loan_lamp_key_generate'),
    },
  },
  undoes(
    ...(['lamp_loan', 'Undo it', 'lamp_loan_action_hand_over'] as const),
    'lamp_loan_action_not_yet',
  ),
];
/** Things in a box that somebody puts into another box of the same colour. */
export const movedLines = (): readonly unknown[] => [
  type('Lamp box', [{ label: 'Colour', type: 'text' }, number('Size')]),
  stages('lamp_box', ['Open', 'Shut', 'Shut it']),
  lines('lamp_box', 'Things', [
    { label: 'Thing', type: 'text', required: true },
  ]),
  // What is written on a thing goes along with it.
  lines('lamp_box', 'Labels', [
    { label: 'Words', type: 'text', required: true },
  ]),
  link('lamp_box_labels', 'Thing', 'lamp_box_lines'),
  {
    ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
    ...{ label: 'Move things', source: entity('lamp_box') },
    gate: { states: [state('lamp_box_open')] },
    target: {
      ...{ kind: 'moveLines', lines: relation('lamp_box_lines_parent') },
      along: [
        {
          lines: relation('lamp_box_labels_parent'),
          by: relation('lamp_box_labels_thing'),
        },
      ],
      ...{ same: [field('lamp_box_colour')], copy: [field('lamp_box_size')] },
    },
  },
];
/** Who may undo papers, and move things: one who sees no thing in a box, one who
 * may neither call a paper off nor edit a thing, and one who may do both. */
export const undoRoles = (): readonly unknown[] => {
  const all = [
    ...['lamp_lease_read', 'lamp_lease_lamp_paper_generate'],
    ...['lamp_paper_read', 'lamp_box_read', 'lamp_box_update'],
  ];
  return [
    role('walker', 'Walker', all),
    role('looker', 'Looker', [
      ...[...all, 'lamp_box_lines_read', 'lamp_box_labels_read'],
    ]),
    role('clerk', 'Clerk', [
      ...[...all, 'lamp_box_lines_read', 'lamp_box_lines_update'],
      ...['lamp_box_labels_read', 'lamp_box_labels_update'],
      'lamp_paper_action_call_off',
    ]),
  ];
};

/** Trips that are billed together: a bill gathers those of its buyer and of its
 * days. `sure`: what a trip is billed by has to be filled in there; `more`: what
 * else the button says of a trip. */
export const gathered = (sure = false, more: Row = {}): readonly unknown[] => [
  type('Wick buyer'),
  ...openDocument(
    entity('trip_bills'),
    'Trip bills',
    entity('wick_buyer'),
    'TB',
  ),
  ...['From', 'Until'].map((label) => ({
    ...{ kind: 'addField', entity: entity('trip_bills') },
    field: { label, type: 'date' },
  })),
  type('Wick trip', [
    { label: 'Currency', type: 'currency', required: sure },
    { label: 'Done on', type: 'date', required: sure },
    decimal('Hours', sure),
    decimal('Price', sure),
  ]),
  link('wick_trip', 'Buyer', 'wick_buyer', sure),
  stages('wick_trip', ['Open', 'Done', 'Finish'], ['Done', 'Open', 'Reopen']),
  {
    ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
    ...{ label: 'Gather trips', source: entity('trip_bills') },
    target: {
      kind: 'collect',
      period: {
        from: field('trip_bills_from'),
        to: field('trip_bills_until'),
      },
      sources: [
        {
          entity: entity('wick_trip'),
          counterparty: relation('wick_trip_buyer'),
          currency: { fieldId: field('wick_trip_currency') },
          states: [state('wick_trip_done')],
          earned: field('wick_trip_done_on'),
          quantity: { fieldId: field('wick_trip_hours') },
          price: { fieldId: field('wick_trip_price') },
          words: {
            into: field('trip_bills_lines_item'),
            own: field('wick_trip_name'),
          },
          ...more,
        },
      ],
    },
  },
];

/**
 * KIND-2: small designs about the blocks that were left, in the shape of
 * `config-ordinary.ts`: each right one works, the wrong one beside it has one
 * thing left out. Harbours, divers and lanterns; no code names their types.
 */
import type { Row } from './company-rule-fixture.js';
import { placeButtons } from './as-saved.js';
import type { Ordinary } from './config-ordinary.js';
import {
  compare,
  designOf,
  entity,
  field,
  id,
  lines,
  link,
  relation,
  stages,
  type,
  check,
  fixed,
  own,
} from './config-made-up.js';

const box = (label: string, kind: string, more: Row = {}): Row => ({
  ...{ label, type: kind },
  ...more,
});
const MUST = { required: true };
const number = (label: string, more: Row = {}) =>
  box(label, 'decimal', { precision: 12, scale: 2, ...more });

/** A shelf stands in a shed or in a yard, a shed in a yard; `both`: a shelf has to
 * name both. A crate may stand in a crate. The trees come last, as an owner adds
 * them: where a link can be changed later too, the rows that the release check
 * wrote and put away stand in two places, and the tree never goes live. */
export const places = (both = false): readonly unknown[] => [
  type('Yard'),
  type('Shed'),
  link('shed', 'Yard', 'yard', true),
  type('Shelf'),
  link('shelf', 'Shed', 'shed', both),
  link('shelf', 'Yard', 'yard', both),
  type('Crate'),
  link('crate', 'Inside', 'crate'),
  {
    ...{ kind: 'declareLinkLater', change: 'yes', entity: entity('crate') },
    links: [relation('crate_inside')],
  },
];
export const trees: readonly Row[] = [
  {
    ...{ kind: 'declareRecordTree', stands: 'yes', name: 'Where it is' },
    links: [
      ...[relation('shed_yard'), relation('shelf_shed')],
      relation('shelf_yard'),
    ],
  },
  {
    ...{ kind: 'declareRecordTree', stands: 'yes', name: 'Crates' },
    links: [relation('crate_inside')],
  },
];
export const standsIn = (both = false) => designOf([...places(both), ...trees]);

/** What a harbour calls our lanterns. */
export const theirCodes = () =>
  designOf([
    type('Harbour'),
    type('Lantern'),
    type('Their word', [box('Code', 'text', MUST)]),
    link('their_word', 'Harbour', 'harbour', true),
    link('their_word', 'Lantern', 'lantern', true),
    {
      ...{ kind: 'declarePartnerCodes', entity: entity('their_word') },
      codes: 'on',
      partner: relation('their_word_harbour'),
      thing: relation('their_word_lantern'),
      code: field('their_word_code'),
    },
  ]);

/** A dive reads the hours of a bell; `dayless`: a button writes them down and
 * does not say of which day. */
export const readings = ({ dayless = false, due = false } = {}) =>
  designOf([
    type('Bell', [
      box('First done', 'date'),
      number('Hours so far', dayless ? MUST : {}),
    ]),
    type('Dive', [
      box('Day', 'date'),
      number('Hours'),
      box('Reason', 'text'),
      box('New meter', 'yesNo'),
    ]),
    link('dive', 'Bell', 'bell', true),
    stages('dive', ['Planned', 'Done', 'Finish'], ['Done', 'Planned', 'Open']),
    {
      ...{ kind: 'addMeterReading', entity: entity('dive'), meter: 'Hours' },
      link: relation('dive_bell'),
      dayField: field('dive_day'),
      readingField: field('dive_hours'),
      reasonField: field('dive_reason'),
      newMeterField: field('dive_new_meter'),
    },
    ...(due || dayless
      ? [
          {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Plan the next dive',
            source: entity('bell'),
            target: {
              kind: 'create',
              entity: entity('dive'),
              backLink: relation('dive_bell'),
              header: [
                { from: field('bell_name'), to: field('dive_name') },
                ...(dayless
                  ? [
                      {
                        from: field('bell_hours_so_far'),
                        to: field('dive_hours'),
                      },
                    ]
                  : []),
              ],
              repeat: 'eachPress',
            },
          },
        ]
      : []),
    ...(due
      ? [
          {
            ...{ kind: 'declareDue', entity: entity('bell') },
            label: 'Yearly dive',
            followUp: relation('dive_bell'),
            doneStates: [id('state.custom_dive_done')],
            doneDay: field('dive_day'),
            ...{ every: '12', unit: 'month', soonDays: '30' },
            startDay: field('bell_first_done'),
          },
        ]
      : []),
  ]);

/** Boats take places on a pontoon, no more than it has; `checked`: and a check
 * of the company has a say in how many. */
export const taken = (checked = false) =>
  designOf([
    type('Pontoon', [number('Places')]),
    type('Mooring', [number('Takes', MUST)]),
    link('mooring', 'Pontoon', 'pontoon', true),
    {
      ...{ kind: 'addDerivedValue', schemaVersion: 'v6' },
      entity: entity('pontoon'),
      value: {
        ...{ kind: 'total', label: 'Taken', showOn: ['page'] },
        ...{ relationId: relation('mooring_pontoon'), operator: 'sum' },
        aggregandFieldId: field('mooring_takes'),
      },
    },
    {
      ...{ kind: 'declareTakenLimit', entity: entity('pontoon') },
      total: field('pontoon_taken'),
      atMost: field('pontoon_places'),
    },
    ...(checked
      ? [
          check(
            'mooring',
            'at_least_two',
            compare(
              own('mooring_takes'),
              'greaterThanOrEqual',
              fixed({
                ...{ kind: 'decimal', value: '2', precision: 12, scale: 2 },
                ...{ currency: null, unit: null },
              }),
            ),
          ),
        ]
      : []),
  ]);

/** An entry that was booked twice is worth a look, and somebody says that it is
 * right; `names`: on a type that has to name something more. */
export const worthALook = (names = false) =>
  designOf([
    type('Watchman'),
    {
      ...type('Said right', []),
      fields: [
        box('Mark', 'text', { required: true, unique: 'company' }),
        box('Why', 'text'),
      ],
    },
    link('said_right', 'Watchman', 'watchman', names),
    {
      kind: 'declareOddRule',
      source: 'northstar.ledger:source.posted_lines',
      ...{ label: 'Booked twice', how: 'twice', days: '0' },
      day: 'northstar.ledger:column.day',
      figure: 'northstar.ledger:column.net',
      by: ['northstar.ledger:column.account_number'],
      right: field('said_right_mark'),
      why: field('said_right_why'),
    },
  ]);

/** Kinds that are read when somebody looks, all on one small design. */
export const onlyRead = () =>
  designOf([
    {
      ...type('Tide row'),
      fields: [
        box('Account', 'text', MUST),
        box('Month', 'date', MUST),
        box('Amount', 'money', {
          currency: { kind: 'fixed', code: 'CAD' },
          ...MUST,
        }),
      ],
    },
    {
      ...{ kind: 'declareBudget', entity: entity('tide_row') },
      account: field('tide_row_account'),
      month: field('tide_row_month'),
      amountField: field('tide_row_amount'),
    },
    type('Bridge'),
    type('Bridge name'),
    link('bridge_name', 'Bridge', 'bridge', true),
    {
      ...{ kind: 'declareOtherNames', entity: entity('bridge') },
      ...{ names: 'on', from: relation('bridge_name_bridge') },
    },
    type('Repair'),
    lines('repair', 'Planks', [box('Plank', 'text', MUST)]),
    stages('repair', ['Asked', 'Made', 'Make']),
    {
      ...{ kind: 'declareStepDeadline', entity: entity('repair') },
      state: id('state.custom_repair_asked'),
      ...{ days: '2', weekdays: ['1', '2', '3'] },
    },
    {
      ...{ kind: 'declareErasing', entity: entity('repair') },
      ...{ title: 'Old repairs', parts: ['notes'], days: '180' },
      after: `stage ${id('state.custom_repair_made')}`,
      stages: [id('state.custom_repair_made')],
    },
  ]);

const one = (
  key: string,
  about: readonly string[],
  types: readonly string[],
  right: () => Row,
  more: Pick<Ordinary, 'told' | 'open'> & { readonly wrong?: () => Row } = {},
): Ordinary => {
  const { wrong, ...rest } = more;
  return {
    ...{ key, about, types, right: () => [right()] as const, ...rest },
    ...(wrong ? { wrong: () => [wrong()] as const } : {}),
  };
};
/** A plan of a voyage is copied with its stops; `later`: a must came after the
 * copy was set up, and it does not go along. */
export const copied = (later = false): Row => {
  const design = designOf([
    type('Voyage plan', [box('Where to', 'text', MUST), box('Day', 'date')]),
    lines('voyage_plan', 'Stops', [box('Stop', 'text', MUST), number('Hours')]),
    {
      ...{ kind: 'declareRecordCopy', entity: entity('voyage_plan') },
      ...{ name: 'Again', starts: 'asTheyWere' },
      along: [
        ...[field('voyage_plan_name'), field('voyage_plan_where_to')],
        ...[field('voyage_plan_lines_stop'), field('voyage_plan_lines_hours')],
      ],
    },
    ...(later
      ? [
          {
            ...{ kind: 'addField', entity: entity('voyage_plan') },
            field: box('Master', 'text', MUST),
          },
        ]
      : []),
  ]);
  placeButtons(['custom_voyage_plan', 'copyRecord'])(design);
  return design;
};

export const REST: readonly Ordinary[] = [
  one(
    'R01 a record stands in one place of a tree',
    ['record tree'],
    ['yard', 'shed', 'shelf', 'crate'],
    () => standsIn(),
    {
      wrong: () => standsIn(true),
      told: [
        'what',
        'record tree',
        'shelf_create',
        /a record stands in one place at a time/u,
      ],
    },
  ),
  one(
    'R02 one code of one partner stands for one thing',
    ['partner code'],
    ['harbour', 'lantern', 'their_word'],
    theirCodes,
  ),
  one(
    'R03 a reading counts from its day',
    ['meter reading'],
    ['bell', 'dive'],
    () => readings(),
    {
      wrong: () => readings({ dayless: true }),
      told: [
        'what',
        'meter reading',
        'bell_dive_generate',
        /“Day” has to be filled in with “Hours”/u,
      ],
    },
  ),
  one(
    'R04 what is due again, and the button for the next one',
    ['due again'],
    ['bell', 'dive'],
    () => readings({ due: true }),
  ),
  one(
    'R05 no more is taken than there is',
    ['taken limit'],
    ['pontoon', 'mooring'],
    () => taken(),
    {
      wrong: () => taken(true),
      told: [
        'open',
        'taken limit',
        'mooring_create',
        /has a say in “Takes” too/u,
      ],
    },
  ),
  one(
    'R06 somebody says that it is right',
    ['worth a look'],
    ['said_right', 'watchman'],
    () => worthALook(),
    {
      wrong: () => worthALook(true),
      told: [
        'what',
        'worth a look',
        'said_right',
        /a new Said right needs “Watchman”/u,
      ],
    },
  ),
  one(
    'R07 what is only read when somebody looks',
    ['otherNames', 'stepDeadlines', 'companyBudget', 'erasings'],
    ['tide_row', 'bridge', 'bridge_name', 'repair', 'repair_lines'],
    onlyRead,
  ),
  one(
    'R08 a copy of a record with its lines',
    ['record copy'],
    ['voyage_plan', 'voyage_plan_lines'],
    () => copied(),
    {
      wrong: () => copied(true),
      told: ['what', 'record', 'voyage_plan', /“Master”/u],
    },
  ),
];

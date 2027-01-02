/**
 * KIND-1: small designs about the ordinary blocks, all through the changes an
 * owner sends. Each right one works; the wrong one beside it has one thing left
 * out. A lamp maker and a ferry, and no code names their types.
 */
import type { CheckInput } from '../../packages/canonical-model/src/config-check.js';
import type { Row } from './company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  id,
  lines,
  link,
  relation,
  stages,
  type,
  waits,
} from './config-made-up.js';

type Made = readonly [Row, CheckInput?];
export interface Ordinary {
  readonly key: string;
  /** The kinds of block it is about. */
  readonly about: readonly string[];
  readonly types: readonly string[];
  readonly right: () => Made;
  /** What stays “not known” of the right one, with these words. */
  readonly open?: readonly [types: readonly string[], story: RegExp];
  readonly wrong?: () => Made;
  /** What is told of the wrong one: question, block, act and words. */
  readonly told?: readonly [
    question: string,
    block: string,
    act: string,
    story: RegExp,
  ];
}
const V6 = { schemaVersion: 'v6' } as const;
const number = (label: string, required = false): Row => ({
  ...{ label, type: 'decimal', precision: 12, scale: 2 },
  ...(required ? { required: true } : {}),
});
const choice = (label: string, ...options: string[]): Row => ({
  ...{ label, type: 'choice', options },
});
const word = (label: string, required = false): Row => ({
  ...{ label, type: 'text' },
  ...(required ? { required: true } : {}),
});
export const state = (owner: string, label: string) =>
  id(`state.custom_${owner}_${label}`);

/** Lamps are made after a pattern: its parts become the lines of the lamp. */
const fill = ({ named = true, copied = true } = {}) =>
  designOf([
    type('Pattern'),
    lines('pattern', 'Parts', [word('Part', true), number('Pieces', true)]),
    type('Lamp', [number('How many', true)]),
    lines('lamp', 'Parts', [word('Part', true), number('Pieces', true)]),
    link('lamp', 'Pattern', 'pattern', named),
    stages('lamp', ['Planned', 'Made', 'Make']),
    {
      ...{ kind: 'declareLineFill', ...V6, recordType: entity('lamp') },
      lines: relation('lamp_lines_parent'),
      sourceLink: relation('lamp_pattern'),
      sourceLines: relation('pattern_lines_parent'),
      quantity: field('lamp_how_many'),
      map: [
        ['line_number', false] as const,
        ...(copied ? [['part', false] as const] : []),
        ['pieces', true] as const,
      ].map(([one, scaled]) => ({
        from: field(`pattern_lines_${one}`),
        to: field(`lamp_lines_${one}`),
        scaled,
      })),
      states: [state('lamp', 'planned')],
      ...{ mode: 'append', offset: field('lamp_lines_line_number') },
    },
  ]);
/** Boxes that were asked for, and those that a load takes along. */
const count = (must: boolean) =>
  designOf([
    type('Request'),
    lines('request', 'Wishes', [number('Asked', true), word('Unit', true)]),
    type('Load'),
    lines('load', 'Boxes', [number('Taken', must), word('Unit', true)]),
    link('load_lines', 'Asked line', 'request_lines', true),
    {
      ...{ kind: 'declareLifecycle', ...V6, entity: entity('load') },
      initial: 'Packing',
      states: [{ label: 'Packing' }, { label: 'Loaded' }],
      transitions: [
        { label: 'Load', from: 'Packing', to: 'Loaded' },
        { label: 'Unload', from: 'Loaded', to: 'Packing' },
      ],
      progress: {
        sourceLink: relation('load_lines_asked_line'),
        quantity: field('load_lines_taken'),
        unit: field('load_lines_unit'),
        ...{ apply: 'Load', undo: 'Unload' },
        cap: {
          kind: 'stored',
          quantity: field('request_lines_asked'),
          unit: field('request_lines_unit'),
        },
      },
    },
  ]);
/** The cars of a crossing stay as they are once it is sold and its season is
 * settled; `asks`: sailing asks something of each of them. */
export const keptLines = (asks = false) =>
  designOf([
    type('Season'),
    stages('season', ['Open', 'Settled', 'Settle'], ['Settled', 'Over', 'End']),
    type('Crossing'),
    lines('crossing', 'Cars', [
      word('Plate', true),
      { ...choice('Weighed', 'Yes', 'No'), required: true },
    ]),
    link('crossing', 'Season', 'season', true),
    stages('crossing', ['Planned', 'Sold', 'Sell'], ['Sold', 'Sailed', 'Sail']),
    {
      ...{ kind: 'extendLifecycle', entity: entity('crossing') },
      ...{ states: [], transitions: [], editableIn: ['Sold'] },
    },
    {
      kind: 'declareKeptWhile',
      entity: entity('crossing'),
      link: relation('crossing_season'),
      linkedStates: [state('season', 'settled')],
      states: [state('crossing', 'sold')],
      actions: [id('transition.custom_crossing_sail')],
    },
    ...(asks
      ? [
          waits('crossing', 'Sail', {
            kind: 'linesIn',
            lines: relation('crossing_lines_parent'),
            field: field('crossing_lines_weighed'),
            answers: ['Yes'],
          }),
        ]
      : []),
  ]);
/** The fee of a passage starts as that of its harbour. */
export const lookedUp = () =>
  designOf([
    type('Quay', [number('Fee')]),
    type('Passage', [number('Fee', true)]),
    link('passage', 'Quay', 'quay', true),
    {
      kind: 'declareStartingValue',
      entity: entity('passage'),
      fieldId: field('passage_fee'),
      from: `${relation('passage_quay')} ${field('quay_fee')}`,
    },
  ]);
/** A name that is said once, and a kind that stays on what names it. */
export const once = (stays = true) =>
  designOf([
    type('Buoy', [{ ...word('Code', true), unique: 'company' }]),
    type('Oil'),
    type('Filling'),
    link('filling', 'Oil', 'oil'),
    ...(stays
      ? [
          {
            kind: 'declareKeptLinks',
            entity: entity('oil'),
            links: [relation('filling_oil')],
          },
        ]
      : []),
  ]);
/** What people outside may see of a boat, on a page of its own. */
const outside = () =>
  designOf([
    type('Boat for hire', [{ label: 'On the site', type: 'yesNo' }]),
    {
      ...{ kind: 'declareOutsideView', entity: entity('boat_for_hire') },
      ...{ audience: 'everyone', title: 'Our boats' },
      onlyWhen: field('boat_for_hire_on_the_site'),
      fields: [field('boat_for_hire_name')],
    },
  ]);

export const ORDINARY: readonly Ordinary[] = [
  {
    key: 'K01 lines are filled from the record that is named',
    about: ['line fill'],
    types: ['lamp', 'pattern', 'pattern_lines'],
    right: () => [fill()],
    wrong: () => [fill({ named: false })],
    told: [
      'marked',
      'line fill',
      'lamp',
      /has to be filled in, because the lines come from there/u,
    ],
  },
  {
    key: 'K02 a line needs what is not copied',
    about: ['line fill'],
    types: ['lamp', 'lamp_lines'],
    right: () => [fill()],
    wrong: () => [fill({ copied: false })],
    told: ['what', 'line fill', 'lamp', /each new line needs “Part”/u],
  },
  {
    key: 'K03 what is counted has to be filled in',
    about: ['count'],
    types: ['load', 'load_lines', 'request', 'request_lines'],
    right: () => [count(true)],
    open: [['load', 'load_lines'], /compared with what stands on the Wishes/u],
    wrong: () => [count(false)],
    told: [
      'marked',
      'count',
      'load_action_load',
      /“Taken” has to be filled in on every line, because it is counted/u,
    ],
  },
  {
    key: 'K04 lines that are held, and an answer that is asked of them later',
    about: ['kept lines'],
    types: ['crossing', 'crossing_lines', 'season'],
    right: () => [keptLines()],
    wrong: () => [keptLines(true)],
    told: [
      'open',
      'kept lines',
      'crossing_lines',
      /something asks for a value on them/u,
    ],
  },
  {
    key: 'K05 a value that is looked up, and one that somebody types',
    about: ['looked up'],
    types: ['quay', 'passage'],
    right: () => [lookedUp()],
  },
  {
    key: 'K06 a code that is said once, and a link that stays',
    about: ['only once'],
    types: ['buoy', 'oil', 'filling'],
    right: () => [once()],
  },
  {
    key: 'K07 a page for people outside',
    about: ['outsideViews'],
    types: ['boat_for_hire'],
    right: () => [outside()],
  },
];

/** One row of what only our own pages have, or what no change makes from
 * nothing. It need not compile: only which of its keys are read is watched. */
export function withButtons(): Row {
  const design = structuredClone(count(true)) as Record<string, unknown>;
  const all = (section: string) => (design[section] ??= []) as Row[];
  const ref = (targetId: string) => ({ targetId });
  const page = all('surfaces').find(
    (one) => one.surfaceId === id('surface.custom_load_detail'),
  )! as Record<string, unknown>;
  const taken = field('load_name');
  const [load, look] = ['send', 'look'].map((one) =>
    id(`operation.custom_load_${one}`),
  ) as [string, string];
  for (const operationId of [load, look])
    all('operations').push({
      operationId,
      effect: {
        kind: 'registeredCapabilityEffect',
        entity: ref(entity('load')),
        transitions: [ref(id('transition.custom_load_load'))],
      },
    });
  page.composition = {
    actions: [
      {
        label: 'Send',
        conditions: [
          {
            ...{ value: { source: 'record', field: taken }, compare: 'A' },
            operator: 'notEquals',
          },
        ],
        inputs: [
          {
            ...{ label: 'Whom', query: ref(id('query.party_list')) },
            required: true,
            eligibility: {
              queryId: id('query.party_role_list'),
              relationId: id('relation.party_role_party'),
              filters: [
                {
                  fieldId: id('field.party_role_kind'),
                  value: id('option.customer'),
                },
              ],
            },
          },
        ],
        steps: [{ operation: ref(load) }],
      },
      {
        ...{ label: 'Take off', inputs: [] },
        conditions: [
          {
            value: { source: 'selected', field: taken },
            ...{ operator: 'equals', compare: 'box' },
          },
        ],
        steps: [{ operation: ref(look) }],
      },
    ],
  };
  page.popupActions = [
    {
      ...{ status: 'active', label: { text: 'Sent' } },
      target: { kind: 'engineAction', action: 'markSent' },
    },
    {
      ...{ status: 'active', label: { text: 'Load the ticked ones' } },
      target: {
        ...{ kind: 'tickedRows', together: 'each', operationId: load },
        asks: [{ fieldId: field('load_kind'), per: 'press' }],
      },
    },
  ];
  all('openItems').push({
    entityId: entity('load'),
    issue: { operationId: id('operation.custom_load_action_load') },
    states: { open: state('load', 'loaded') },
  });
  const [measure] = all('progressMeasures');
  all('progressMeasures').push({
    ...measure!,
    id: id('measure.custom_next'),
    cap: {
      kind: 'link',
      linkIds: [all('progressLinks')[0]!.id],
      reduceLinkIds: [id('link.custom_next')],
    },
  });
  all('progressLinks').push({
    ...all('progressLinks')[0]!,
    ...{ id: id('link.custom_next'), kind: 'reduce' },
    referenceMatch: { headerRelation: relation('load_lines_parent') },
  });
  const [value] = (lookedUp().resolvedValues ?? []) as Row[];
  all('resolvedValues').push({
    ...value!,
    bands: { entityId: entity('request') },
  });
  return design as Row;
}

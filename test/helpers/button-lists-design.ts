/**
 * OUTSIDE-1-A5: two made-up record types that no line of the program names. A
 * zibbet has a choice, an address, a moment and two kinds of lines; a quillon
 * has the same under other names, and three lists. "Make a quillon" takes all
 * of it along. Everything is made as Customize makes it.
 */
import type { DocumentGenerationTarget } from '../../packages/customization/src/document-generation-draft.js';
import { composeSteps } from './three-in-one-setup.js';

export const N = 'northstar.app:';
export const ZIB = 'custom_zibbet';
export const THINGS = `${ZIB}_lines`;
export const HELPERS = `${ZIB}_helpers`;
export const QUIL = 'custom_quillon';
export const LENT = `${QUIL}_lines`;
export const SOLD = `${QUIL}_sold_things`;
export const CREW = `${QUIL}_crew`;
export const entity = (type: string) => `${N}entity.${type}`;
export const field = (type: string, name: string) =>
  `${N}field.${type}_${name}`;
export const link = (type: string, name: string) =>
  `${N}relation.${type}_${name}`;
export const answer = (type: string, name: string, one: string) =>
  `${N}option.${type}_${name}_${one}`;
export const MAKE = `${N}operation.custom_zibbet_quillon_generate`;

const v = 'v6';
const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const lines = (of: string, label: string, fields: object[]) => ({
  kind: 'addLineTable',
  entity: entity(of),
  label,
  fields,
});
const moment = (of: string, name: string, label: string) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: entity(of) },
  fieldId: field(of, name),
  label,
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const address = (of: string, name: string, label: string) => ({
  kind: 'addAddressField',
  schemaVersion: v,
  entity: entity(of),
  fieldId: field(of, name),
  label,
  required: false,
});
const choice = (label: string, options: string[]) => ({
  label,
  type: 'choice',
  options,
});
const text = (label: string) => ({ label, type: 'text' });
const count = { label: 'Count', type: 'decimal', scale: 0 };

/** No more than ten of one thing is sold: a line that says more is refused. */
const mostTen = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: v,
    ruleId: `${N}rule.custom_most_ten`,
    targetId: entity(SOLD),
    boundOperationIds: ['create', 'update'].map(
      (does) => `${N}operation.${SOLD}_${does}`,
    ),
    trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
    absence: { schemaVersion: v, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'No more than ten of one thing.',
    fieldAnchors: [field(SOLD, 'count')],
    predicate: {
      schemaVersion: v,
      kind: 'comparison',
      operator: 'lessThanOrEqual',
      left: {
        schemaVersion: v,
        kind: 'field',
        fieldId: field(SOLD, 'count'),
        select: 'value',
      },
      right: {
        schemaVersion: v,
        kind: 'literal',
        scalar: {
          kind: 'decimal',
          value: '10',
          precision: 38,
          scale: 18,
          currency: null,
          unit: null,
        },
      },
    },
  },
};

export const types: readonly object[] = [
  type('Zibbet', [choice('Pace', ['Quick', 'Slow'])]),
  address(ZIB, 'spot', 'Spot'),
  moment(ZIB, 'from', 'From'),
  lines(ZIB, 'Things', [
    text('What'),
    count,
    choice('Use', ['Lend', 'Sell', 'Look at']),
    choice('Shade', ['Red', 'Blue']),
  ]),
  moment(THINGS, 'needed', 'Needed'),
  lines(ZIB, 'Helpers', [text('Who')]),
  type('Quillon', [choice('Speed', ['Fast', 'Calm', 'Other'])]),
  address(QUIL, 'site', 'Site'),
  moment(QUIL, 'begins', 'Begins'),
  {
    kind: 'addLink',
    entity: entity(QUIL),
    label: 'Zibbet',
    target: entity(ZIB),
    required: false,
  },
  lines(QUIL, 'Lent things', [text('What'), count]),
  moment(LENT, 'starts', 'Starts'),
  lines(QUIL, 'Sold things', [
    text('What'),
    count,
    choice('Colour', ['Rose', 'Navy']),
  ]),
  lines(QUIL, 'Crew', [text('Who')]),
  mostTen,
];

export const pairs = (...of: [string, string, string, string][]) =>
  of.map(([a, x, b, y]) => ({ from: field(a, x), to: field(b, y) }));
export const thing = (one: string) => answer(THINGS, 'use', one);
const both = (into: string) =>
  pairs([THINGS, 'what', into, 'what'], [THINGS, 'count', into, 'count']);

export const lent = {
  from: link(THINGS, 'parent'),
  to: link(LENT, 'parent'),
  map: both(LENT),
  moments: pairs([THINGS, 'needed', LENT, 'starts']),
  only: { field: field(THINGS, 'use'), options: [thing('lend')] },
};
export const sold = {
  from: link(THINGS, 'parent'),
  to: link(SOLD, 'parent'),
  map: both(SOLD),
  answers: [
    {
      from: field(THINGS, 'shade'),
      to: field(SOLD, 'colour'),
      map: [
        {
          from: answer(THINGS, 'shade', 'red'),
          to: answer(SOLD, 'colour', 'rose'),
        },
        {
          from: answer(THINGS, 'shade', 'blue'),
          to: answer(SOLD, 'colour', 'navy'),
        },
      ],
    },
  ],
  only: { field: field(THINGS, 'use'), options: [thing('sell')] },
};
export const crew = {
  from: link(HELPERS, 'parent'),
  to: link(CREW, 'parent'),
  map: pairs([HELPERS, 'who', CREW, 'who']),
};
export const paces = [
  {
    from: field(ZIB, 'pace'),
    to: field(QUIL, 'speed'),
    map: [
      { from: answer(ZIB, 'pace', 'quick'), to: answer(QUIL, 'speed', 'fast') },
      { from: answer(ZIB, 'pace', 'slow'), to: answer(QUIL, 'speed', 'calm') },
    ],
  },
];
export const makeQuillon = (target: object = {}) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: v,
  label: 'Make a quillon',
  source: entity(ZIB),
  target: {
    kind: 'create',
    entity: entity(QUIL),
    backLink: link(QUIL, 'zibbet'),
    header: pairs([ZIB, 'name', QUIL, 'name']),
    moments: pairs([ZIB, 'from', QUIL, 'begins']),
    addresses: pairs([ZIB, 'spot', QUIL, 'site']),
    answers: paces,
    lines: lent,
    moreLines: [sold, crew],
    repeat: 'once',
    ...target,
  },
});

/** The same as a form or the assistant drafts it, from what is listed. */
export const draftedQuillon = (target: DocumentGenerationTarget) => ({
  kind: 'declareDocumentGeneration',
  label: 'Make a quillon',
  raiseFrom: target.source,
  creates: target.entity,
  backLink: link(QUIL, 'zibbet'),
  copy: pairs(
    [ZIB, 'name', QUIL, 'name'],
    [ZIB, 'from', QUIL, 'begins'],
    [ZIB, 'spot', QUIL, 'site'],
    [ZIB, 'pace', QUIL, 'speed'],
  ),
  answers: paces.map(({ to, map }) => ({ to, map })),
  copyLines: {
    from: lent.from,
    to: lent.to,
    copy: [...lent.map, ...lent.moments],
    only: lent.only,
  },
  moreLines: [
    {
      from: sold.from,
      to: sold.to,
      copy: [...sold.map, ...pairs([THINGS, 'shade', SOLD, 'colour'])],
      answers: sold.answers.map(({ to, map }) => ({ to, map })),
      only: sold.only,
    },
    { from: crew.from, to: crew.to, copy: crew.map },
  ],
});

export const quillonHouse = (more: readonly object[] = [makeQuillon()]) =>
  composeSteps(
    [...types, ...more].map((step, at) => ({
      name: `step ${String(at + 1)}`,
      draft: () => step,
    })),
  );

export const GAFFLE = 'custom_gaffle';
/** A third type that zibbets name: one press on it makes a quillon for each
 * zibbet that is ready, with what the zibbet's own button takes along. */
export const gaffles: readonly object[] = [
  type('Gaffle', []),
  {
    kind: 'addLink',
    entity: entity(ZIB),
    label: 'Gaffle',
    target: entity(GAFFLE),
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: entity(ZIB),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Ready' }],
    transitions: [{ label: 'Settle', from: 'Open', to: 'Ready' }],
  },
  makeQuillon(),
  {
    ...makeQuillon(),
    label: 'Make all quillons',
    source: entity(GAFFLE),
    target: {
      kind: 'create',
      entity: entity(QUIL),
      backLink: link(QUIL, 'zibbet'),
      header: pairs([ZIB, 'name', QUIL, 'name']),
      perLinked: {
        link: link(ZIB, 'gaffle'),
        states: [`${N}state.${ZIB}_open`],
      },
      repeat: 'once',
    },
  },
];

const life = (
  of: string,
  states: readonly string[],
  ...moves: (readonly [string, string, string, true?])[]
) => ({
  kind: 'declareLifecycle',
  entity: entity(of),
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: moves.map(([label, from, to, cancels]) => ({
    label,
    from,
    to,
    ...(cancels && { cancels }),
  })),
});
const linkTo = (of: string, label: string, target: string) => ({
  kind: 'addLink',
  entity: entity(of),
  label,
  target: entity(target),
  required: false,
});
export const LATCH = 'custom_latch';
export const BOBBIN = 'custom_bobbin';
export const HANDS = `${BOBBIN}_lines`;
export const MORROW = 'custom_morrow';
export const GOODS = `${MORROW}_lines`;
export const FENNEL = 'custom_fennel';
export const LET = `${FENNEL}_lines`;
export const KEPT = `${FENNEL}_kept_goods`;
export const UNDO = `${N}operation.custom_zibbet_undo_zibbet_quillon_generate_generate`;

/** An answer added after the button was made, without a partner. */
export const laterAnswers = [
  [field(ZIB, 'pace'), 'Dawdling'],
  [field(THINGS, 'shade'), 'Green'],
].map(([enumField, option]) => ({ kind: 'addChoice', enumField, option }));

/** A button of before: one list, nothing chosen, no choice, no address. */
const olderButton = {
  kind: 'declareDocumentGeneration',
  schemaVersion: v,
  label: 'Make a bobbin',
  source: entity(ZIB),
  target: {
    kind: 'create',
    entity: entity(BOBBIN),
    backLink: link(BOBBIN, 'zibbet'),
    header: pairs([ZIB, 'name', BOBBIN, 'name']),
    lines: {
      from: link(HELPERS, 'parent'),
      to: link(HANDS, 'parent'),
      map: pairs([HELPERS, 'who', HANDS, 'who']),
    },
    repeat: 'once',
  },
};

const cash = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const goods = (of: string, label: string, more: object[] = []) =>
  lines(of, label, [
    text('What'),
    { label: 'Currency', type: 'currency' },
    { label: 'Count', type: 'decimal', scale: 2 },
    text('Unit'),
    cash('Price'),
    ...more,
  ]);
const stock = (of: string) => ({
  kind: 'declareLineStock',
  schemaVersion: v,
  recordType: entity(FENNEL),
  lines: link(of, 'parent'),
  noun: 'goods',
  item: link(of, 'item'),
  quantity: field(of, 'count'),
  unit: field(of, 'unit'),
  location: { on: 'header', link: link(FENNEL, 'take_from') },
  take: { when: 'button' },
  costing: 'quantityOnly',
});
const taking = (into: string, use: string) => ({
  from: link(GOODS, 'parent'),
  to: link(into, 'parent'),
  map: [
    ...['what', 'currency', 'count', 'unit', 'price'].map((one) => ({
      from: field(GOODS, one),
      to: field(into, one),
    })),
    { from: link(GOODS, 'item'), to: link(into, 'item') },
  ],
  only: { field: field(GOODS, 'use'), options: [answer(GOODS, 'use', use)] },
});
/** Money, its currency, a unit and stock, in two lists at once. */
const stocked: readonly object[] = [
  type('Morrow', []),
  linkTo(MORROW, 'Take from', 'location'),
  goods(MORROW, 'Goods', [choice('Use', ['Lend', 'Sell'])]),
  linkTo(GOODS, 'Item', 'item'),
  type('Fennel', []),
  linkTo(FENNEL, 'Morrow', MORROW),
  linkTo(FENNEL, 'Take from', 'location'),
  goods(FENNEL, 'Let goods'),
  linkTo(LET, 'Item', 'item'),
  goods(FENNEL, 'Kept goods'),
  linkTo(KEPT, 'Item', 'item'),
  stock(LET),
  stock(KEPT),
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: v,
    label: 'Make a fennel',
    source: entity(MORROW),
    target: {
      kind: 'create',
      entity: entity(FENNEL),
      backLink: link(FENNEL, 'morrow'),
      header: [
        { from: field(MORROW, 'name'), to: field(FENNEL, 'name') },
        { from: link(MORROW, 'take_from'), to: link(FENNEL, 'take_from') },
      ],
      lines: taking(LET, 'lend'),
      moreLines: [taking(KEPT, 'sell')],
      repeat: 'once',
    },
  },
];

/** What a press meets on its way: actions that press it, a yes that takes it
 * back, a button of before beside it, and goods with their money. */
export const edges: readonly object[] = [
  life(QUIL, ['New', 'Called off'], ['Call off', 'New', 'Called off', true]),
  ...gaffles,
  life(GAFFLE, ['Open', 'Shut'], ['Shut', 'Open', 'Shut']),
  // It shuts only while its latch is loose.
  type('Latch', []),
  life(LATCH, ['Loose', 'Fast'], ['Fasten', 'Loose', 'Fast']),
  linkTo(GAFFLE, 'Latch', LATCH),
  {
    kind: 'guardMove',
    entity: entity(GAFFLE),
    action: 'Shut',
    requires: {
      kind: 'linkedIn',
      link: link(GAFFLE, 'latch'),
      states: ['Loose'],
      whenEmpty: 'allow',
    },
  },
  ...laterAnswers,
  // "Settle" shuts the gaffle, if it still can, and makes the quillon.
  {
    kind: 'addLinkedStep',
    entity: entity(ZIB),
    action: 'Settle',
    link: link(ZIB, 'gaffle'),
    operation: `${N}operation.${GAFFLE}_action_shut`,
    whenRefused: 'goOn',
  },
  {
    kind: 'addLinkedStep',
    entity: entity(ZIB),
    action: 'Settle',
    operation: MAKE,
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: v,
    label: 'Undo this quillon',
    source: entity(ZIB),
    target: { kind: 'takeBack', press: MAKE },
  },
  type('Bobbin', []),
  linkTo(BOBBIN, 'Zibbet', ZIB),
  lines(BOBBIN, 'Hands', [text('Who')]),
  olderButton,
  ...stocked,
];

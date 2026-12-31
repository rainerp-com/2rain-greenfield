/**
 * SETUP-CHECK-3: twelve designs written down BEFORE the check was run on them.
 * In each wrong one a value is worked out, counted, copied, or brought by
 * another act, and the application refuses something; its right twin differs in
 * one thing and goes through. Made-up types (a salt works); no code names one.
 * `press` is what a person does, for `config-worked.proof.ts`.
 */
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
  stages,
  type,
  waits,
  whole,
} from './config-made-up.js';

/** One thing a person does: makes a record, or presses an action of one. */
export type Does =
  | {
      readonly make: string;
      readonly as?: string;
      readonly values?: Row;
      readonly links?: Readonly<Record<string, string>>;
    }
  /** `on`: the type; `of`: what the record was made as. */
  | { readonly press: string; readonly on: string; readonly of: string };
export interface Worked {
  readonly key: string;
  readonly types: readonly string[];
  readonly wrong: () => Row;
  readonly right: () => Row;
  readonly press: (which: 'wrong' | 'right') => readonly Does[];
}
const of = (kind: string, label: string, required = false, more: Row = {}) => ({
  ...{ label, type: kind, required },
  ...more,
});
const size = (label: string, required = false) =>
  of('exactDecimal', label, required, { precision: 18, scale: 2 });
const cell = (local: string) => ({ kind: 'field', fieldId: field(local) });
const decimal = (value: string) => ({ kind: 'decimalLiteral', value });
const worked = (owner: string, local: string, expression: unknown) => ({
  ...{ kind: 'addDerivedValue', schemaVersion: 'v6' },
  entity: entity(owner),
  value: { kind: 'derived', fieldId: field(`${owner}_${local}`), expression },
});
const moreThan = (local: string, value: string) => ({
  ...{ kind: 'compare', operator: 'greaterThan' },
  ...{ left: cell(local), right: decimal(value) },
});
const total = (owner: string, label: string, over: string, more: Row) => ({
  ...{ kind: 'addDerivedValue', schemaVersion: 'v6' },
  entity: entity(owner),
  value: { kind: 'total', label, relationId: relation(over), ...more },
});
const amount = (value: string) =>
  fixed({
    ...{ kind: 'decimal', precision: 18, scale: 2, value },
    ...{ currency: null, unit: null },
  });
const day = (value: string) => fixed({ kind: 'date', value });
const text = (value: string) => fixed({ kind: 'text', value });
const asked = (rule: ReturnType<typeof check>) => ({ ...rule, whenThen: true });
const step = (owner: string, action: string, does: string, more: Row) => ({
  ...{ kind: 'addLinkedStep', entity: entity(owner), action },
  operation: operation(does),
  ...more,
});

/** A word that is worked out only above ten, and lengths that may be under. */
const wordAbove = (most: string) =>
  designOf([
    type('Rake', [size('Length', true), of('text', 'Reach')]),
    check(
      'rake',
      'most',
      compare(own('rake_length'), 'lessThan', amount(most)),
    ),
    worked('rake', 'reach', {
      ...{ kind: 'conditional', when: moreThan('rake_length', '10') },
      then: { kind: 'textLiteral', value: 'far' },
      else: { kind: 'textLiteral', value: '' },
    }),
    stages('rake', ['Here', 'Out', 'Take']),
    waits('rake', 'Take', { kind: 'textGiven', field: field('rake_reach') }),
  ]);
/** The sum has to be above nothing, and no line may ever say more than that. */
const sumOf = (most: string) =>
  designOf([
    type('Heap'),
    lines('heap', 'Loads', [of('text', 'What', true), size('Kilos', true)]),
    check(
      'heap_lines',
      'light',
      compare(own('heap_lines_kilos'), 'lessThan', amount(most)),
    ),
    total('heap', 'Kilos in', 'heap_lines_parent', {
      ...{ operator: 'sum', aggregandFieldId: field('heap_lines_kilos') },
    }),
    stages('heap', ['Open', 'Gone', 'Cart']),
    check(
      'heap',
      'some',
      compare(own('heap_kilos_in'), 'greaterThan', amount('0')),
      ['action_cart'],
    ),
  ]);
/** It needs a line, and its count of lines has to be under one. */
const countOf = (most: number) =>
  designOf([
    type('Pan'),
    lines('pan', 'Cracks', [of('text', 'Where', true)]),
    total('pan', 'Cracks seen', 'pan_lines_parent', { operator: 'count' }),
    stages('pan', ['Wet', 'Dry', 'Drain']),
    waits('pan', 'Drain', {
      ...{ kind: 'hasLine', lines: relation('pan_lines_parent') },
    }),
    check(
      'pan',
      'few',
      compare(own('pan_cracks_seen'), 'lessThan', whole(most)),
      ['action_drain'],
    ),
  ]);
/** What is copied is in capitals, and the new record may not say that. */
const copiedWorked = (never: string) =>
  designOf([
    type('Sieve', [of('text', 'Mesh', true), of('text', 'Mark')]),
    worked('sieve', 'mark', {
      ...{ kind: 'call', name: 'upper', args: [cell('sieve_mesh')] },
    }),
    type('Tag', [of('text', 'Mark', true)]),
    link('tag', 'Sieve', 'sieve'),
    check('tag', 'mark', compare(own('tag_mark'), 'notEqual', text(never))),
    button('sieve', 'Write a tag', 'tag', 'sieve', [
      ['name', 'name'],
      ['mark', 'mark'],
    ]),
  ]);
/** The day it is goes onto a record that wants an earlier one. */
const todayOn = (operator: string) =>
  designOf([
    type('Sluice', [of('date', 'Greased on')]),
    check(
      'sluice',
      'greased',
      compare(own('sluice_greased_on'), operator, day('2026-01-01')),
    ),
    type('Tour'),
    link('tour', 'Sluice', 'sluice', true),
    stages('tour', ['Planned', 'Made', 'Go round']),
    step('tour', 'Go round', 'sluice_update', {
      link: relation('tour_sluice'),
      setField: {
        ...{ fieldId: field('sluice_greased_on'), value: { kind: 'today' } },
      },
    }),
  ]);
/** A day is copied onto a record that never takes such a day. */
const dayOn = (operator: string) =>
  designOf([
    type('Boiling', [of('date', 'Begun on', true)]),
    check(
      'boiling',
      'late',
      compare(own('boiling_begun_on'), 'greaterThan', day('2026-06-01')),
    ),
    stages('boiling', ['Hot', 'Cold', 'Cool']),
    type('Crust', [of('date', 'Formed on')]),
    link('crust', 'Boiling', 'boiling'),
    check(
      'crust',
      'formed',
      compare(own('crust_formed_on'), operator, day('2026-06-01')),
    ),
    button('boiling', 'Lift the crust', 'crust', 'boiling', [['name', 'name']]),
    step('boiling', 'Cool', 'boiling_crust_generate', {}),
    step('boiling', 'Cool', 'crust_update', {
      madeBy: operation('boiling_crust_generate'),
      setField: {
        fieldId: field('crust_formed_on'),
        value: { kind: 'field', fieldId: field('boiling_begun_on') },
      },
    }),
  ]);
/** A number that the system gives is asked to be another one. */
const numbered = (operator: string) =>
  designOf([
    type('Sack'),
    {
      ...{ kind: 'declareNumbering', entity: entity('sack') },
      ...{ label: 'Number', prefix: 'S', start: '1' },
    },
    stages('sack', ['Filled', 'Sold', 'Sell']),
    check(
      'sack',
      'number',
      compare(own('sack_number'), operator, text('Q-9')),
      ['action_sell'],
    ),
  ]);
/** The answer every line has to have is one that no line’s own save takes. */
const lineRefuses = (answer: string) => {
  const option = (one: string) =>
    text(id(`option.custom_wagon_lines_state_${one}`));
  return designOf([
    type('Wagon'),
    lines('wagon', 'Boards', [
      of('text', 'Board', true),
      of('choice', 'State', true, { options: ['Whole', 'Split', 'Burnt'] }),
    ]),
    asked(
      check(
        'wagon_lines',
        'whole',
        compare(own('wagon_lines_state'), 'notEqual', option('split')),
      ),
    ),
    stages('wagon', ['Built', 'Used', 'Load']),
    waits('wagon', 'Load', {
      ...{ kind: 'linesIn', lines: relation('wagon_lines_parent') },
      ...{ field: field('wagon_lines_state'), answers: [answer] },
    }),
  ]);
};
/** A step moves another record, whose worked-out seal is empty by then. */
const emptySeal = (required: boolean) =>
  designOf([
    type('Barge', [of('text', 'Note', required), of('text', 'Seal')]),
    worked('barge', 'seal', {
      ...{ kind: 'call', name: 'upper', args: [cell('barge_note')] },
    }),
    stages('barge', ['Tied', 'Away', 'Cast off']),
    waits('barge', 'Cast off', {
      ...{ kind: 'textGiven', field: field('barge_seal') },
    }),
    type('Freight'),
    link('freight', 'Barge', 'barge', true),
    stages('freight', ['Written', 'Shipped', 'Ship']),
    step('freight', 'Ship', 'barge_action_cast_off', {
      link: relation('freight_barge'),
    }),
  ]);
/** Every tent has to be up, and the count of those that are has to be none. */
const upAndNone = (most: number) =>
  designOf([
    type('Market'),
    stages('market', ['Open', 'Shut', 'Shut it']),
    type('Tent'),
    link('tent', 'Market', 'market', true),
    stages('tent', ['Folded', 'Up', 'Put up']),
    total('market', 'Tents up', 'tent_market', {
      ...{ operator: 'count', stages: ['Up'] },
    }),
    waits('market', 'Shut it', {
      ...{ kind: 'linkedHereIn', link: relation('tent_market') },
      states: ['Up'],
    }),
    check(
      'market',
      'none',
      compare(own('market_tents_up'), 'lessThan', whole(most)),
      ['action_shut_it'],
    ),
  ]);
/** Sailing frees the berth too, and that waits until the same ship is home. */
const sameShip = (home: string) =>
  designOf([
    type('Ship'),
    stages(
      'ship',
      ['Home', 'Ready', 'Make ready'],
      ['Ready', 'Home', 'Lay up'],
    ),
    type('Berth'),
    link('berth', 'Ship', 'ship', true),
    stages('berth', ['Taken', 'Free', 'Set free'], ['Free', 'Taken', 'Take']),
    waits('berth', 'Set free', {
      ...{ kind: 'linkedIn', link: relation('berth_ship'), states: [home] },
    }),
    type('Voyage'),
    link('voyage', 'Berth', 'berth', true),
    link('voyage', 'Ship', 'ship', true),
    stages(
      'voyage',
      ['Planned', 'Under way', 'Sail'],
      ['Planned', 'Off', 'Drop'],
    ),
    waits('voyage', 'Sail', {
      ...{ kind: 'linkedIn', link: relation('voyage_ship'), states: ['Ready'] },
    }),
    waits('voyage', 'Sail', {
      ...{ kind: 'linksAgree', link: relation('voyage_berth'), saves: true },
      ...{ theirs: relation('berth_ship'), own: relation('voyage_ship') },
    }),
    step('voyage', 'Sail', 'berth_action_set_free', {
      link: relation('voyage_berth'),
    }),
  ]);
/** The formula says Good above five, and no line is ever taken above that. */
const neverGood = (most: string) => {
  const says = (one: string) => ({
    kind: 'textLiteral',
    value: id(`option.custom_basket_lines_verdict_${one}`),
  });
  return designOf([
    type('Basket'),
    lines('basket', 'Grains', [
      of('text', 'Grain', true),
      size('Measured', true),
      of('choice', 'Verdict', false, { options: ['Good', 'Bad'] }),
    ]),
    check(
      'basket_lines',
      'most',
      compare(own('basket_lines_measured'), 'lessThan', amount(most)),
    ),
    worked('basket_lines', 'verdict', {
      ...{ kind: 'conditional', when: moreThan('basket_lines_measured', '5') },
      ...{ then: says('good'), else: says('bad') },
    }),
    stages('basket', ['Here', 'Sold', 'Sell']),
    waits('basket', 'Sell', {
      ...{ kind: 'linesIn', lines: relation('basket_lines_parent') },
      ...{ field: field('basket_lines_verdict'), answers: ['Good'] },
    }),
  ]);
};

export const WORKED: readonly Worked[] = [
  {
    key: 'X01 a word is worked out only above what its record takes',
    types: ['rake'],
    wrong: () => wordAbove('10'),
    right: () => wordAbove('100'),
    press: (which) => [
      { make: 'rake', values: { length: which === 'wrong' ? '9' : '30' } },
      { press: 'action_take', on: 'rake', of: 'rake' },
    ],
  },
  {
    key: 'X02 a sum that its lines never bring together',
    types: ['heap', 'heap_lines'],
    wrong: () => sumOf('0.01'),
    right: () => sumOf('100'),
    press: () => [
      { make: 'heap' },
      {
        ...{ make: 'heap_lines', links: { parent: 'heap' } },
        values: { what: 'One', kilos: '50' },
      },
      { press: 'action_cart', on: 'heap', of: 'heap' },
    ],
  },
  {
    key: 'X03 a line is needed, and the count wants none',
    types: ['pan', 'pan_lines'],
    wrong: () => countOf(1),
    right: () => countOf(5),
    press: () => [
      { make: 'pan' },
      {
        ...{ make: 'pan_lines', links: { parent: 'pan' } },
        values: { where: 'Left' },
      },
      { press: 'action_drain', on: 'pan', of: 'pan' },
    ],
  },
  {
    key: 'X04 what is copied was worked out, and does not fit there',
    types: ['sieve', 'tag'],
    wrong: () => copiedWorked('FINE'),
    right: () => copiedWorked('fine'),
    press: () => [
      { make: 'sieve', values: { mesh: 'fine' } },
      { press: 'tag_generate', on: 'sieve', of: 'sieve' },
    ],
  },
  {
    key: 'X05 a step writes today, and the other save wants an earlier day',
    types: ['sluice', 'tour'],
    wrong: () => todayOn('lessThan'),
    right: () => todayOn('greaterThan'),
    press: () => [
      { make: 'sluice' },
      { make: 'tour', links: { sluice: 'sluice' } },
      { press: 'action_go_round', on: 'tour', of: 'tour' },
    ],
  },
  {
    key: 'X06 a step copies a day that the new record never takes',
    types: ['boiling', 'crust'],
    wrong: () => dayOn('lessThan'),
    right: () => dayOn('greaterThan'),
    press: () => [
      { make: 'boiling', values: { begun_on: '2026-07-01' } },
      { press: 'action_cool', on: 'boiling', of: 'boiling' },
    ],
  },
  {
    key: 'X07 a number of the system is asked to be another one',
    types: ['sack'],
    wrong: () => numbered('equal'),
    right: () => numbered('notEqual'),
    press: () => [
      { make: 'sack' },
      { press: 'action_sell', on: 'sack', of: 'sack' },
    ],
  },
  {
    key: 'X08 every line has to say what no line’s save takes',
    types: ['wagon', 'wagon_lines'],
    wrong: () => lineRefuses('Split'),
    right: () => lineRefuses('Whole'),
    press: () => [
      { make: 'wagon' },
      {
        ...{ make: 'wagon_lines', links: { parent: 'wagon' } },
        values: {
          ...{ board: 'One' },
          state: id('option.custom_wagon_lines_state_whole'),
        },
      },
      { press: 'action_load', on: 'wagon', of: 'wagon' },
    ],
  },
  {
    key: 'X09 a step moves a record whose worked-out seal is empty',
    types: ['barge', 'freight'],
    wrong: () => emptySeal(false),
    right: () => emptySeal(true),
    press: (which) => [
      {
        make: 'barge',
        ...(which === 'right' ? { values: { note: 'a' } } : {}),
      },
      { make: 'freight', links: { barge: 'barge' } },
      { press: 'action_ship', on: 'freight', of: 'freight' },
    ],
  },
  {
    key: 'X10 every one has to be up, and the count of those wants none',
    types: ['market', 'tent'],
    wrong: () => upAndNone(1),
    right: () => upAndNone(5),
    press: () => [
      { make: 'market' },
      { make: 'tent', links: { market: 'market' } },
      { press: 'action_put_up', on: 'tent', of: 'tent' },
      { press: 'action_shut_it', on: 'market', of: 'market' },
    ],
  },
  {
    key: 'X11 a step waits for the same ship to be where it cannot be',
    types: ['ship', 'berth', 'voyage'],
    wrong: () => sameShip('Home'),
    right: () => sameShip('Ready'),
    press: () => [
      { make: 'ship' },
      { press: 'action_make_ready', on: 'ship', of: 'ship' },
      { make: 'berth', links: { ship: 'ship' } },
      { make: 'voyage', links: { berth: 'berth', ship: 'ship' } },
      { press: 'action_sail', on: 'voyage', of: 'voyage' },
    ],
  },
  {
    key: 'X12 the formula could say Good, and the save never takes that much',
    types: ['basket', 'basket_lines'],
    wrong: () => neverGood('3'),
    right: () => neverGood('30'),
    press: (which) => [
      { make: 'basket' },
      {
        ...{ make: 'basket_lines', links: { parent: 'basket' } },
        values: { grain: 'One', measured: which === 'wrong' ? '2' : '7' },
      },
      { press: 'action_sell', on: 'basket', of: 'basket' },
    ],
  },
];

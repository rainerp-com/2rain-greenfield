/** Ten designs of small businesses for READ-KIND-1. Every name is invented. Each
 * has type names of its own, so that all ten also stand in one application. */
import type { Row } from '../../test/helpers/company-rule-fixture.js';
import {
  entity,
  field,
  id,
  lines,
  link,
  relation,
  stages,
  type,
} from '../../test/helpers/config-made-up.js';

const V6 = { schemaVersion: 'v6' } as const;
const number = (label: string, required = false): Row => ({
  ...{ label, type: 'decimal', precision: 12, scale: 2 },
  ...(required ? { required: true } : {}),
});
const word = (label: string, more: Row = {}): Row => ({
  ...{ label, type: 'text' },
  ...more,
});
const MUST = { required: true };
const starts = (on: string, what: string, over: string, from: string) => ({
  kind: 'declareStartingValue',
  entity: entity(on),
  fieldId: field(`${on}_${what}`),
  from: `${relation(`${on}_${over}`)} ${field(from)}`,
});
const at = (owner: string, label: string) =>
  id(`state.custom_${owner}_${label}`);
/** “Fill lines” of `on` from the lines of what its link `over` names. */
const fills = (
  [on, over, from]: readonly [string, string, string],
  quantity: string,
  stage: string,
  fields: readonly (readonly [one: string, scaled: boolean])[],
  links: readonly string[] = [],
) => ({
  ...{ kind: 'declareLineFill', ...V6, recordType: entity(on) },
  lines: relation(`${on}_lines_parent`),
  sourceLink: relation(`${on}_${over}`),
  sourceLines: relation(`${from}_lines_parent`),
  quantity: field(`${on}_${quantity}`),
  map: [
    ...[['line_number', false] as const, ...fields].map(([one, scaled]) => ({
      from: field(`${from}_lines_${one}`),
      to: field(`${on}_lines_${one}`),
      scaled,
    })),
    ...links.map((one) => ({
      from: relation(`${from}_lines_${one}`),
      to: relation(`${on}_lines_${one}`),
      scaled: false,
    })),
  ],
  ...{ states: [at(on, stage)], mode: 'append' },
  offset: field(`${on}_lines_line_number`),
});
/** A button on `source` that makes a `target`; fields and links are copied. */
const makes = (
  source: string,
  label: string,
  target: string,
  fields: readonly string[],
  links: readonly string[] = [],
  repeat: 'once' | 'eachPress' = 'once',
) => ({
  ...{ kind: 'declareDocumentGeneration', ...V6, label },
  source: entity(source),
  target: {
    ...{ kind: 'create', entity: entity(target), repeat },
    backLink: relation(`${target}_${source}`),
    header: [
      ...fields.map((one) => ({
        from: field(`${source}_${one}`),
        to: field(`${target}_${one}`),
      })),
      ...links.map((one) => ({
        from: relation(`${source}_${one}`),
        to: relation(`${target}_${one}`),
      })),
    ],
  },
});
const counts = (
  [on, line]: readonly [on: string, line: string],
  unit: boolean,
): Row[] => [
  type(line === 'wanted' ? 'Seed wish' : 'Hay wish'),
  lines(line === 'wanted' ? 'seed_wish' : 'hay_wish', 'Wishes', [
    number('Asked', true),
    word('Unit', MUST),
  ]),
  type(on),
  lines(on.toLowerCase().replace(' ', '_'), 'Sacks', [
    number('Taken', true),
    word('Unit', unit ? MUST : {}),
  ]),
];
const progress = (on: string, wish: string) => ({
  ...{ kind: 'declareLifecycle', ...V6, entity: entity(on) },
  initial: 'Packing',
  states: [{ label: 'Packing' }, { label: 'Loaded' }],
  transitions: [
    { label: 'Load', from: 'Packing', to: 'Loaded' },
    { label: 'Unload', from: 'Loaded', to: 'Packing' },
  ],
  progress: {
    sourceLink: relation(`${on}_lines_wished_line`),
    quantity: field(`${on}_lines_taken`),
    unit: field(`${on}_lines_unit`),
    ...{ apply: 'Load', undo: 'Unload' },
    cap: {
      kind: 'stored',
      quantity: field(`${wish}_lines_asked`),
      unit: field(`${wish}_lines_unit`),
    },
  },
});
const shown = (on: string, title: string, fields: readonly string[]) => ({
  ...{ kind: 'declareOutsideView', entity: entity(on) },
  ...{ audience: 'everyone', title },
  onlyWhen: field(`${on}_on_the_site`),
  fields: fields.map((one) => field(`${on}_${one}`)),
});
const yesNo = (label: string): Row => ({ label, type: 'yesNo' });

export interface Design {
  readonly key: string;
  readonly wrong: boolean;
  /** Its own types, by their local names. */
  readonly types: readonly string[];
  readonly patches: () => readonly unknown[];
}
export const DESIGNS: readonly Design[] = [
  {
    key: 'W1 bakery: filled lines whose price is looked up',
    wrong: true,
    types: ['flour', 'recipe', 'recipe_lines', 'bake', 'bake_lines'],
    patches: () => [
      type('Flour', [number('Price')]),
      type('Recipe'),
      lines('recipe', 'Parts', [word('Note'), number('Grams', true)]),
      link('recipe_lines', 'Flour', 'flour', true),
      type('Bake', [number('How many', true)]),
      lines('bake', 'Parts', [
        word('Note'),
        number('Grams', true),
        number('Price', true),
      ]),
      link('bake_lines', 'Flour', 'flour', true),
      link('bake', 'Recipe', 'recipe', true),
      stages('bake', ['Planned', 'Baked', 'Bake it']),
      starts('bake_lines', 'price', 'flour', 'flour_price'),
      fills(
        ['bake', 'recipe', 'recipe'],
        'how_many',
        'planned',
        [['grams', true]],
        ['flour'],
      ),
    ],
  },
  {
    key: 'W2 window cleaner: filled lines whose helper, a link, is looked up',
    wrong: true,
    types: ['helper', 'pane', 'round', 'round_lines', 'wash', 'wash_lines'],
    patches: () => [
      type('Helper'),
      type('Pane', [yesNo('On the site')]),
      link('pane', 'Usual helper', 'helper'),
      type('Round'),
      lines('round', 'Panes', [word('Note'), number('Minutes', true)]),
      link('round_lines', 'Pane', 'pane', true),
      type('Wash', [number('How often', true)]),
      lines('wash', 'Panes', [word('Note'), number('Minutes', true)]),
      link('wash_lines', 'Pane', 'pane', true),
      link('wash_lines', 'Helper', 'helper', true),
      link('wash', 'Round', 'round', true),
      stages('wash', ['Planned', 'Done', 'Finish']),
      {
        kind: 'declareStartingValue',
        entity: entity('wash_lines'),
        fieldId: relation('wash_lines_helper'),
        from: `${relation('wash_lines_pane')} ${relation('pane_usual_helper')}`,
      },
      fills(
        ['wash', 'round', 'round'],
        'how_often',
        'planned',
        [['minutes', true]],
        ['pane'],
      ),
      shown('pane', 'Panes we clean', ['name']),
    ],
  },
  {
    key: 'W3 tool hire: lines scaled by a number that may stay empty',
    wrong: true,
    types: ['kit', 'kit_lines', 'outing', 'outing_lines'],
    patches: () => [
      type('Kit', [number('For how many')]),
      lines('kit', 'Tools', [word('Tool', MUST), number('Pieces', true)]),
      type('Outing', [
        word('Tag', { ...MUST, unique: 'company' }),
        number('How many', true),
      ]),
      lines('outing', 'Tools', [word('Tool', MUST), number('Pieces', true)]),
      link('outing', 'Kit', 'kit', true),
      stages('outing', ['Planned', 'Out', 'Go out']),
      {
        ...fills(['outing', 'kit', 'kit'], 'how_many', 'planned', [
          ['tool', false],
          ['pieces', true],
        ]),
        batch: field('kit_for_how_many'),
      },
    ],
  },
  {
    key: 'W4 framer: a button copies a code that is said once, at each press',
    wrong: true,
    types: ['sketch', 'frame'],
    patches: () => [
      type('Sketch', [word('Mark', MUST), yesNo('On the site')]),
      type('Frame', [word('Mark', { ...MUST, unique: 'company' })]),
      link('frame', 'Sketch', 'sketch'),
      makes(
        'sketch',
        'Make a frame',
        'frame',
        ['name', 'mark'],
        [],
        'eachPress',
      ),
      shown('sketch', 'Our sketches', ['name']),
    ],
  },
  {
    key: 'W5 seed shop: a count over a unit that may stay empty',
    wrong: true,
    types: ['seed_wish', 'seed_wish_lines', 'seed_cart', 'seed_cart_lines'],
    patches: () => [
      ...counts(['Seed cart', 'wanted'], false),
      link('seed_cart_lines', 'Wished line', 'seed_wish_lines', true),
      progress('seed_cart', 'seed_wish'),
    ],
  },
  {
    key: 'R1 cottages: a code said once, a price looked up, a page outside',
    wrong: false,
    types: ['valley', 'cottage'],
    patches: () => [
      type('Valley', [number('Night price')]),
      type('Cottage', [
        word('Door code', { ...MUST, unique: 'company' }),
        number('Night price', true),
        yesNo('On the site'),
      ]),
      link('cottage', 'Valley', 'valley', true),
      starts('cottage', 'night_price', 'valley', 'valley_night_price'),
      shown('cottage', 'Our cottages', ['name', 'night_price']),
    ],
  },
  {
    key: 'R2 kite maker: filled lines, a link that stays, a code said once',
    wrong: false,
    types: ['plan', 'plan_lines', 'paint', 'kite', 'kite_lines'],
    patches: () => [
      type('Plan', [word('Sheet', { ...MUST, unique: 'company' })]),
      lines('plan', 'Sticks', [word('Stick', MUST), number('Pieces', true)]),
      type('Kite', [number('How many', true)]),
      lines('kite', 'Sticks', [word('Stick', MUST), number('Pieces', true)]),
      link('kite', 'Plan', 'plan', true),
      type('Paint'),
      link('kite', 'Paint', 'paint'),
      stages('kite', ['Planned', 'Built', 'Build']),
      fills(['kite', 'plan', 'plan'], 'how_many', 'planned', [
        ['stick', false],
        ['pieces', true],
      ]),
      {
        kind: 'declareKeptLinks',
        entity: entity('paint'),
        links: [relation('kite_paint')],
      },
    ],
  },
  {
    key: 'R3 hay dealer: a count that is whole, and a code said once',
    wrong: false,
    types: ['hay_wish', 'hay_wish_lines', 'hay_cart', 'hay_cart_lines', 'barn'],
    patches: () => [
      ...counts(['Hay cart', 'hay'], true),
      link('hay_cart_lines', 'Wished line', 'hay_wish_lines', true),
      progress('hay_cart', 'hay_wish'),
      type('Barn', [word('Gate', { ...MUST, unique: 'company' })]),
      link('hay_wish', 'Barn', 'barn'),
    ],
  },
  {
    key: 'R4 tuner: a button makes a job whose fee is looked up and may stay empty',
    wrong: false,
    types: ['piano', 'call', 'tuning'],
    patches: () => [
      type('Piano', [number('Fee')]),
      type('Call'),
      link('call', 'Piano', 'piano', true),
      type('Tuning', [number('Fee')]),
      link('tuning', 'Piano', 'piano', true),
      link('tuning', 'Call', 'call'),
      makes('call', 'Plan a tuning', 'tuning', ['name'], ['piano']),
      starts('tuning', 'fee', 'piano', 'piano_fee'),
    ],
  },
  {
    key: 'R5 stalls: lines held with a settled fair, and a rent looked up',
    wrong: false,
    types: ['fair', 'stall', 'stall_lines'],
    patches: () => [
      type('Fair', [number('Rent')]),
      stages('fair', ['Open', 'Settled', 'Settle'], ['Settled', 'Over', 'End']),
      type('Stall', [number('Rent', true)]),
      lines('stall', 'Tables', [word('Table', MUST)]),
      link('stall', 'Fair', 'fair', true),
      stages('stall', ['Asked', 'Let', 'Let it'], ['Let', 'Gone', 'Clear']),
      {
        ...{ kind: 'extendLifecycle', entity: entity('stall') },
        ...{ states: [], transitions: [], editableIn: ['Let'] },
      },
      starts('stall', 'rent', 'fair', 'fair_rent'),
      {
        kind: 'declareKeptWhile',
        entity: entity('stall'),
        link: relation('stall_fair'),
        linkedStates: [at('fair', 'settled')],
        states: [at('stall', 'let')],
        actions: [id('transition.custom_stall_clear')],
      },
    ],
  },
];

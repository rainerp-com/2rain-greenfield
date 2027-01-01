/**
 * KIND-1-CURE: a value that is looked up and must be there, on a record or a
 * line that is made with no form open. One small company for each way in which
 * that happens. In the right one of each pair the value is always there where
 * it is looked up; in the wrong one it may be empty, and nobody can type it.
 * All of it is about bell ringers and lamp oil, and no code names their types.
 */
import { proposed, type Row } from './company-rule-fixture.js';
import {
  code,
  designOf,
  entity,
  field,
  id,
  lines as table,
  link,
  operation,
  relation,
  stages,
  type,
} from './config-made-up.js';

const V6 = { schemaVersion: 'v6' } as const;
export const number = (label: string, required = false): Row => ({
  ...{ label, type: 'decimal', precision: 12, scale: 2 },
  ...(required ? { required: true } : {}),
});
/** A line has to have a text of its own. */
export const lines = (owner: string, label: string, fields: readonly Row[]) =>
  table(owner, label, [{ label: 'Note', type: 'text' }, ...fields]);
const at = (owner: string, label: string) =>
  id(`state.custom_${owner}_${label}`);
/** `on.what` starts as `from` of the record that its link `over` names. */
export const starts = (
  on: string,
  what: string,
  over: string,
  from: string,
  more: Row = {},
): Row => ({
  kind: 'declareStartingValue',
  entity: entity(on),
  fieldId: what,
  from: `${relation(`${on}_${over}`)} ${from}`,
  ...more,
});
/** “Fill lines” of `on` from the lines of what its link names. */
export const fills = (
  on: string,
  from: string,
  over: string,
  fields: readonly (readonly [string, boolean])[],
  links: readonly string[],
): Row => ({
  ...{ kind: 'declareLineFill', ...V6, recordType: entity(on) },
  lines: relation(`${on}_lines_parent`),
  sourceLink: relation(`${on}_${over}`),
  sourceLines: relation(`${from}_lines_parent`),
  quantity: field(`${on}_how_many`),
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
  ...{ states: [at(on, 'planned')], mode: 'append' },
  offset: field(`${on}_lines_line_number`),
});

export interface Alone {
  readonly key: string;
  readonly types: readonly string[];
  readonly patches: () => readonly unknown[];
}
export interface AlonePair {
  readonly way: string;
  readonly right: Alone;
  readonly wrong: Alone;
}
/** Two of the same, each with type names of its own, so that all of them stand
 * in one application: `n` is the word before each name. */
const pair = (
  way: string,
  word: string,
  types: readonly string[],
  patches: (n: string, right: boolean) => readonly unknown[],
): AlonePair => {
  const one = (n: string, right: boolean): Alone => ({
    key: `${way}, ${right ? 'always there' : 'may be empty'}`,
    types: types.map((name) => `${n}_${name}`),
    patches: () => patches(n, right),
  });
  return { way, right: one(`${word}_a`, true), wrong: one(`${word}_b`, false) };
};
const named = (n: string, name: string, fields: readonly Row[] = []) => ({
  ...type(`${n.replaceAll('_', ' ')} ${name}`, fields),
});
/** The price of a new `made` starts as that of the oil it names. */
export const priced = (n: string, made: string, more: Row = {}) =>
  starts(
    `${n}_${made}`,
    field(`${n}_${made}_price`),
    'oil',
    field(`${n}_oil_price`),
    more,
  );
/** With one mark-up for everything, or with a table of them. */
const marked = (n: string, made: string, right: boolean) =>
  right
    ? [priced(n, made, { percent: '25' })]
    : [
        named(n, 'mark', [number('Up to'), number('Percent')]),
        priced(n, made, {
          markUp: `${entity(`${n}_mark`)} ${field(`${n}_mark_up_to`)} ${field(`${n}_mark_percent`)}`,
        }),
      ];
/** An oil, and jobs that are done at its price. */
const jobs = (n: string, right: boolean) => [
  named(n, 'oil', [number('Price', right)]),
  named(n, 'job', [number('Price', true)]),
  link(`${n}_job`, 'Oil', `${n}_oil`, true),
  priced(n, 'job'),
];
/** A button on `on` that makes jobs. What they need is copied from there, or
 * from each `each` of it; `back` is the link of the job to what it came from. */
const makesJobs = (
  n: string,
  on: string,
  back: string,
  each = on,
  goal: Row = {},
) => ({
  ...{ kind: 'declareDocumentGeneration', ...V6, label: 'Plan it' },
  source: entity(`${n}_${on}`),
  target: {
    ...{ kind: 'create', entity: entity(`${n}_job`), repeat: 'once' },
    backLink: relation(`${n}_job_${back}`),
    header: [
      {
        from: field(`${n}_${each.endsWith('_lines') ? on : each}_name`),
        to: field(`${n}_job_name`),
      },
      { from: field(`${n}_${each}_price`), to: field(`${n}_job_price`) },
      { from: relation(`${n}_${each}_oil`), to: relation(`${n}_job_oil`) },
    ],
    ...goal,
  },
});
/** A fair makes a job for each stand that is agreed. */
const standsMakeJobs = (n: string, oil: boolean, stand: boolean) => [
  ...jobs(n, oil),
  named(n, 'fair'),
  named(n, 'stand', [number('Price', stand)]),
  link(`${n}_stand`, 'Oil', `${n}_oil`, true),
  link(`${n}_stand`, 'Fair', `${n}_fair`, true),
  stages(`${n}_stand`, ['Asked', 'Agreed', 'Agree']),
  link(`${n}_job`, 'Stand', `${n}_stand`),
  makesJobs(n, 'fair', 'stand', 'stand', {
    perLinked: {
      link: relation(`${n}_stand_fair`),
      states: [at(`${n}_stand`, 'agreed')],
    },
  }),
];

/** Lamps are made after a recipe, whose drops become the lines of the lamp. */
export const filled = (
  word: string,
  way: string,
  price: (n: string, right: boolean) => readonly unknown[],
  { must = true, always = false } = {},
) =>
  pair(
    way,
    word,
    ['oil', 'recipe', 'recipe_lines', 'lamp', 'lamp_lines'],
    (n, right) => [
      named(n, 'oil', [number('Price', always || right)]),
      named(n, 'recipe'),
      lines(`${n}_recipe`, 'Parts', [number('Drops', true)]),
      link(`${n}_recipe_lines`, 'Oil', `${n}_oil`, true),
      named(n, 'lamp', [number('How many', true)]),
      lines(`${n}_lamp`, 'Parts', [
        number('Drops', true),
        number('Price', must),
      ]),
      link(`${n}_lamp_lines`, 'Oil', `${n}_oil`, true),
      link(`${n}_lamp`, 'Recipe', `${n}_recipe`, true),
      stages(`${n}_lamp`, ['Planned', 'Lit', 'Light']),
      ...price(n, right),
      fills(`${n}_lamp`, `${n}_recipe`, 'recipe', [['drops', true]], ['oil']),
    ],
  );

export const ALONE = {
  fillNumber: filled('drip', 'a filled line, a number', (n) => [
    priced(n, 'lamp_lines'),
  ]),
  /** Not a must: two rows of the table that are equally close refuse it all the
   * same. The right one has one mark-up for everything. */
  fillTable: filled(
    'wick',
    'a filled line, an amount from a table',
    (n, right) => marked(n, 'lamp_lines', right),
    { must: false, always: true },
  ),
  fillLink: pair(
    'a filled line, a link',
    'bell',
    ['ringer', 'tower', 'round', 'round_lines', 'visit', 'visit_lines'],
    (n, right) => [
      named(n, 'ringer'),
      named(n, 'tower'),
      link(`${n}_tower`, 'Usual ringer', `${n}_ringer`, right),
      named(n, 'round'),
      lines(`${n}_round`, 'Stops', [number('Strokes', true)]),
      link(`${n}_round_lines`, 'Tower', `${n}_tower`, true),
      named(n, 'visit', [number('How many', true)]),
      lines(`${n}_visit`, 'Stops', [number('Strokes', true)]),
      link(`${n}_visit_lines`, 'Tower', `${n}_tower`, true),
      link(`${n}_visit_lines`, 'Ringer', `${n}_ringer`, true),
      link(`${n}_visit`, 'Round', `${n}_round`, true),
      stages(`${n}_visit`, ['Planned', 'Rung', 'Ring']),
      starts(
        `${n}_visit_lines`,
        relation(`${n}_visit_lines_ringer`),
        'tower',
        relation(`${n}_tower_usual_ringer`),
      ),
      fills(
        `${n}_visit`,
        `${n}_round`,
        'round',
        [['strokes', true]],
        ['tower'],
      ),
    ],
  ),
  button: pair(
    'a button that makes one record',
    'moth',
    ['oil', 'job', 'wish'],
    (n, right) => [
      ...jobs(n, right),
      named(n, 'wish', [number('Price', right)]),
      link(`${n}_wish`, 'Oil', `${n}_oil`, true),
      link(`${n}_job`, 'Wish', `${n}_wish`),
      makesJobs(n, 'wish', 'wish'),
    ],
  ),
  /** The button leaves the price out, and it may stay empty: only two rows that
   * are equally close refuse it. */
  buttonTable: pair(
    'a button, an amount from a table',
    'lynx',
    ['oil', 'job', 'wish'],
    (n, right) => [
      named(n, 'oil', [number('Price', true)]),
      named(n, 'job', [number('Price')]),
      link(`${n}_job`, 'Oil', `${n}_oil`, true),
      ...marked(n, 'job', right),
      named(n, 'wish'),
      link(`${n}_wish`, 'Oil', `${n}_oil`, true),
      link(`${n}_job`, 'Wish', `${n}_wish`),
      makesJobs(n, 'wish', 'wish', 'wish', {
        header: [
          { from: field(`${n}_wish_name`), to: field(`${n}_job_name`) },
          { from: relation(`${n}_wish_oil`), to: relation(`${n}_job_oil`) },
        ],
      }),
    ],
  ),
  /** What is copied may be empty in both; the oil has a price in the right one. */
  buttonFound: pair(
    'a button that copies nothing, and the oil has it',
    'mole',
    ['oil', 'job', 'fair', 'stand'],
    (n, right) => standsMakeJobs(n, right, false),
  ),
  buttonLinked: pair(
    'a button that makes one for each linked record',
    'newt',
    ['oil', 'job', 'fair', 'stand'],
    (n, right) => standsMakeJobs(n, right, right),
  ),
  buttonEachLine: pair(
    'a button that makes one for each line',
    'crow',
    ['oil', 'job', 'fair', 'fair_lines'],
    (n, right) => [
      ...jobs(n, right),
      named(n, 'fair'),
      lines(`${n}_fair`, 'Parts', [number('Price', right)]),
      link(`${n}_fair_lines`, 'Oil', `${n}_oil`, true),
      link(`${n}_job`, 'Fair', `${n}_fair`),
      makesJobs(n, 'fair', 'fair', 'fair_lines', {
        perLine: { relation: relation(`${n}_fair_lines_parent`) },
      }),
    ],
  ),
  buttonLines: pair(
    'a button that copies the lines too',
    'hare',
    ['oil', 'fair', 'fair_lines', 'feast', 'feast_lines'],
    (n, right) => [
      named(n, 'oil', [number('Price', right)]),
      named(n, 'fair'),
      lines(`${n}_fair`, 'Parts', [number('Price', right)]),
      link(`${n}_fair_lines`, 'Oil', `${n}_oil`, true),
      named(n, 'feast'),
      lines(`${n}_feast`, 'Parts', [number('Price', true)]),
      link(`${n}_feast_lines`, 'Oil', `${n}_oil`, true),
      priced(n, 'feast_lines'),
      link(`${n}_feast`, 'Fair', `${n}_fair`),
      {
        ...{ kind: 'declareDocumentGeneration', ...V6, label: 'Plan it' },
        source: entity(`${n}_fair`),
        target: {
          ...{ kind: 'create', entity: entity(`${n}_feast`), repeat: 'once' },
          backLink: relation(`${n}_feast_fair`),
          header: [
            { from: field(`${n}_fair_name`), to: field(`${n}_feast_name`) },
          ],
          lines: {
            from: relation(`${n}_fair_lines_parent`),
            to: relation(`${n}_feast_lines_parent`),
            map: [
              {
                from: field(`${n}_fair_lines_price`),
                to: field(`${n}_feast_lines_price`),
              },
              {
                from: relation(`${n}_fair_lines_oil`),
                to: relation(`${n}_feast_lines_oil`),
              },
            ],
          },
        },
      },
    ],
  ),
  step: pair(
    'a step of an action',
    'seal',
    ['oil', 'job', 'wish'],
    (n, right) => [
      ...jobs(n, right),
      named(n, 'wish', [number('Price', right)]),
      link(`${n}_wish`, 'Oil', `${n}_oil`, true),
      stages(`${n}_wish`, ['Asked', 'Agreed', 'Agree']),
      link(`${n}_job`, 'Wish', `${n}_wish`),
      makesJobs(n, 'wish', 'wish'),
      {
        ...{ kind: 'addLinkedStep', entity: entity(`${n}_wish`) },
        ...{
          action: 'Agree',
          operation: operation(`${n}_wish_${n}_job_generate`),
        },
      },
    ],
  ),
  code: pair(
    'a rule of a program of the company',
    'yaks',
    ['oil', 'job', 'wish'],
    (n, right) => [
      ...jobs(n, right),
      named(n, 'wish', [
        number('Price', right),
        { label: 'Days', type: 'number' },
      ]),
      link(`${n}_wish`, 'Oil', `${n}_oil`, true),
      stages(`${n}_wish`, ['Asked', 'Agreed', 'Agree']),
      link(`${n}_job`, 'Wish', `${n}_wish`),
      makesJobs(n, 'wish', 'wish'),
      code({
        logicBlockId: `${n.replaceAll('_', '-')}-rule`,
        label: 'Short wishes are planned at once',
        description: 'A wish of less than nine days becomes a job.',
        inputs: [
          { key: 'days', label: 'Days', type: 'integer', optional: true },
        ],
        outputs: [{ key: 'plan', label: 'Plan it', type: 'boolean' }],
        body: 'return { plan: (input.days ?? 0) < 9 };',
        examples: [
          { label: 'short', input: { days: 3 }, output: { plan: true } },
          { label: 'long', input: { days: 12 }, output: { plan: false } },
          { label: 'none', input: { days: null }, output: { plan: true } },
        ],
        uses: [
          {
            entityId: entity(`${n}_wish`),
            inputs: [{ port: 'days', fieldId: field(`${n}_wish_days`) }],
            ...{ sets: [], guards: [] },
            proposes: {
              transitionId: id(`transition.custom_${n}_wish_agree`),
              position: 1,
              steps: [
                proposed('plan', operation(`${n}_wish_${n}_job_generate`), {
                  operationKind: 'action',
                  stepId: id(`linkedstep.rule_${n}`),
                }),
              ],
            },
          },
        ],
      }),
    ],
  ),
  opens: pair(
    'an action that opens a record',
    'toad',
    ['oil', 'job', 'wish'],
    (n, right) => [
      ...jobs(n, right),
      named(n, 'wish', [number('Price', right)]),
      link(`${n}_wish`, 'Oil', `${n}_oil`, true),
      stages(`${n}_wish`, ['Asked', 'Agreed', 'Agree']),
      link(`${n}_job`, 'Wish', `${n}_wish`),
      {
        ...{ kind: 'addLinkedStep', entity: entity(`${n}_wish`) },
        ...{ action: 'Agree', operation: operation(`${n}_wish_action_agree`) },
        opens: {
          entityId: entity(`${n}_job`),
          links: [{ relationId: relation(`${n}_job_wish`), to: 'record' }],
          header: [
            ...['name', 'price'].map((one) => ({
              from: field(`${n}_wish_${one}`),
              to: field(`${n}_job_${one}`),
            })),
            { from: relation(`${n}_wish_oil`), to: relation(`${n}_job_oil`) },
          ],
        },
      },
    ],
  ),
  copy: pair('a copy of a record', 'wren', ['oil', 'job'], (n, right) => [
    ...jobs(n, right),
    {
      ...{ kind: 'declareRecordCopy', entity: entity(`${n}_job`) },
      ...{ name: 'Again', starts: 'asToday' },
      along: [field(`${n}_job_name`), relation(`${n}_job_oil`)],
    },
  ]),
  file: pair(
    'a file with a row for each',
    'loon',
    ['oil', 'job'],
    (n, right) => [
      ...jobs(n, right),
      { kind: 'declareFileImport', entity: entity(`${n}_job`), take: true },
    ],
  ),
  /** Its workflow makes a job of each new oil (`jobOfEachOil`). */
  workflow: pair('a workflow', 'pike', ['oil', 'job'], jobs),
} as const satisfies Readonly<Record<string, AlonePair>>;

/** What the workflow of that company is, but for its code. */
export const jobOfEachOil = (n: string) => ({
  schemaVersion: 'v6',
  workflowId: `${n.replaceAll('_', '-')}-job-of-each-oil`,
  trigger: {
    ...{ kind: 'recordCreated', triggerVersion: 'v1' },
    recordTypeId: entity(`${n}_oil`),
  },
  grants: { queries: [], operations: [operation(`${n}_job_create`)] },
});

/** Every way in which a value can start, on one line. It need not compile: only
 * what the check reads of it, and says, is watched. */
export function everyStart(): Row {
  const design = designOf(ALONE.fillLink.wrong.patches());
  const all = (section: string) => (design[section] ??= []) as Row[];
  const line = 'bell_b_visit_lines';
  const tower = relation(`${line}_tower`);
  const start = (what: string, more: Row): Row => ({
    ...{ kind: 'start', schemaVersion: 'v6', entityId: entity(line) },
    ...{ fieldId: field(`${line}_${what}`), basisFieldId: field('basis') },
    ...{ names: { source: 'Tower' }, ...more },
  });
  const other = relation('bell_b_tower_usual_ringer');
  all('resolvedValues').push(
    start('strokes', {
      ...{ relationId: tower, through: other },
      sourceFieldId: field('bell_b_ringer_name'),
      atLeastFieldId: field('bell_b_ringer_name'),
      next: [{ relationId: tower, through: other, fieldId: other }],
      otherwise: {
        ...{ kind: 'linked', relationId: tower, through: other },
        fieldId: field('bell_b_ringer_name'),
      },
      referenceValueFieldId: field('kept'),
    }),
    start('note', {
      ...{ relationId: tower, sourceFieldId: field('bell_b_tower_name') },
      prices: {
        party: { via: [], relationId: tower },
        ...{ quantityFieldId: field(`${line}_strokes`) },
        unitFieldId: field('bell_b_visit_how_many'),
      },
    }),
  );
  all('operations').push({
    ...{ operationId: operation(`${line}_set_tower`), label: 'Change it' },
    ...{ permission: { targetId: 'nobody' }, readBack: { targetId: 'none' } },
    effect: {
      ...{ kind: 'setRelationEffect', entity: { targetId: entity(line) } },
      ...{ relationId: tower, later: true },
    },
  });
  (
    all('entities').find((one) => one.entityId === entity(line)) as Row
  ).reportSource = {
    amounts: [{ fieldId: field('kept'), currency: { kind: 'stored' } }],
  };
  // A step that writes the unit it is a price for.
  const [ring] = (
    all('stateMachines').find((one) =>
      String(one.machineId).endsWith('custom_bell_b_visit'),
    ) as Record<string, Row[]>
  ).transitions!;
  ring!.linkedSteps = [
    {
      ...{ kind: 'linkedStep', schemaVersion: 'v6', stepId: 'one' },
      operationId: operation('bell_b_visit_update'),
      ...{ operationKind: 'action', whenLinkEmpty: 'stop' },
      setField: {
        fieldId: field('bell_b_visit_how_many'),
        value: { kind: 'fixed', value: '1' },
      },
    },
  ];
  design.workflows = [
    {
      ...jobOfEachOil('bell_b'),
      grants: { operations: [operation(`${line}_create`)], proposes: [] },
    },
  ];
  return design;
}

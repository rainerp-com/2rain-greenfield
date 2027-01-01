/**
 * SETUP-CHECK-2: the designs of the independent reader (READ-SETUP-CHECK-1),
 * written down before the check was run on them. Each wrong one stands beside a
 * right one that differs in one thing. Made-up types (a glass works); no code
 * names one.
 */
import type { CheckInput } from '../../packages/canonical-model/src/config-check.js';
import type { Person } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from './company-rule-fixture.js';
import {
  button,
  check,
  code,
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

export interface Pair {
  readonly key: string;
  /** Which kinds of block meet, and what a person meets in the wrong one. */
  readonly meets: string;
  readonly person: string;
  readonly types: readonly string[];
  readonly wrong: () => readonly [Row, CheckInput?];
  readonly right: () => readonly [Row, CheckInput?];
}
const over = (relationId: string, fieldId: string) => ({
  ...V,
  kind: 'path',
  relationIds: [relation(relationId)],
  fieldId: field(fieldId),
});
const text = (value: string) => fixed({ kind: 'text', value });
const option = (f: string, o: string) => text(id(`option.custom_${f}_${o}`));
const choice = (label: string, options: string[], required = false) => ({
  label,
  type: 'choice',
  options,
  required,
});
/** A check about a choice or a linked record, as Customize writes one. */
const saved = (rule: ReturnType<typeof check>, anchor?: string) => ({
  ...rule,
  whenThen: true,
  rule: { ...rule.rule, ...(anchor ? { fieldAnchors: [field(anchor)] } : {}) },
});
const number = (label: string, required = false) => ({
  label,
  type: 'number',
  required,
});
const words = (label: string, required = false) => ({
  label,
  type: 'text',
  required,
});
const step = (
  owner: string,
  action: string,
  to: string,
  does: string,
  more: Row = {},
) => ({
  kind: 'addLinkedStep',
  entity: entity(owner),
  action,
  link: relation(to),
  operation: operation(does),
  ...more,
});
const editable = (local: string, ...editableIn: string[]) => ({
  kind: 'extendLifecycle',
  entity: entity(local),
  states: [],
  transitions: [],
  editableIn,
});
const linkLater = (local: string, ...links: string[]) => ({
  kind: 'declareLinkLater',
  entity: entity(local),
  links: links.map((one) => relation(`${local}_${one}`)),
  change: 'yes',
});
const note = lines;
const person = (
  name: string,
  roleKey: string,
  companies: 'all' | string[] = 'all',
): Person => ({
  name,
  roles: [{ roleKey, companies }],
});
const rights = (...locals: string[]) =>
  locals.flatMap((t) => [`${t}_create`, `${t}_read`, `${t}_update`]);
const later = (d: Row, change: (d: Row) => void) => {
  const copy = structuredClone(d);
  change(copy);
  return copy;
};
const list = (d: Row, key: string) => d[key] as Row[];
/** Leaves a box out of every form of its type. */
const hide = (d: Row, local: string, f: string) =>
  later(d, (copy) => {
    const form = list(copy, 'surfaces').find((one) =>
      String(one.surfaceId).endsWith(`:surface.custom_${local}_form`),
    )!;
    form.form = {
      kind: 'surfaceForm',
      schemaVersion: 'v6',
      ...(form.form as Row | undefined),
      omit: [field(f)],
    };
  });

/** An order that a yes in steps lets through. */
const inOrder = (steps: Row[], more: Row = {}) =>
  designOf([
    type('Order', [number('Panes', true)]),
    stages('order', ['Written', 'Sent', 'Send']),
    role('clerk', 'Clerk', [...rights('order'), 'order_action_send']),
    role('keeper', 'Keeper', ['order_read']),
    role('master', 'Master', ['order_read']),
    {
      kind: 'requireApproval',
      entity: entity('order'),
      action: 'Send',
      inOrder: { steps, ...more },
    },
    role('keeper', 'Keeper', ['order_read', 'order_approve_send']),
    role('master', 'Master', ['order_read', 'order_approve_send']),
  ]);
const by = (roleKey: string, more: Row = {}) => ({
  approver: { kind: 'role', roleKey },
  ...more,
});
const lou = person('Lou', 'clerk');
const kim = person('Kim', 'keeper');
const max = person('Max', 'master');
const more = (than: string) =>
  compare(
    own('order_panes'),
    'greaterThan',
    fixed({
      kind: 'decimal',
      value: than,
      precision: 38,
      scale: 18,
      currency: null,
      unit: null,
    }),
  );
const many = more('100');
const answerOr = (choiceField: string, answer: string, reason: string) => ({
  ...V,
  kind: 'any',
  terms: [
    compare(own(choiceField), 'equal', option(choiceField, answer)),
    { ...V, kind: 'required', operand: own(reason) },
  ],
});

/** A rule of the company that asks for a step on the linked oven. */
const oven = (
  more: readonly unknown[],
  required: boolean,
  rule: Row = {},
  body = 'return { heat: input.panes > 0 };',
) => {
  const design = [
    type('Oven', [words('Mark')]),
    stages('oven', ['Cold', 'Hot', 'Heat'], ['Hot', 'Cold', 'Cool']),
    type('Batch', [number('Panes', true), number('Hours')]),
    link('batch', 'Oven', 'oven', required),
    stages('batch', ['Planned', 'Begun', 'Begin']),
    ...more,
    code({
      logicBlockId: 'heat-rule',
      label: 'Heat rule',
      description: 'The oven is heated.',
      inputs: [{ key: 'panes', label: 'Panes', type: 'integer' }],
      outputs: [{ key: 'heat', label: 'Heat', type: 'boolean' }],
      body,
      examples: [
        { label: 'three', input: { panes: 3 }, output: { heat: true } },
        { label: 'none', input: { panes: 0 }, output: { heat: false } },
      ],
      uses: [
        {
          entityId: entity('batch'),
          inputs: [{ port: 'panes', fieldId: field('batch_panes') }],
          sets: [],
          guards: [],
          proposes: {
            transitionId: id('transition.custom_batch_begin'),
            position: 1,
            steps: [
              {
                port: 'heat',
                step: {
                  kind: 'linkedStep',
                  operationId: operation('oven_action_heat'),
                  relationId: relation('batch_oven'),
                  operationKind: 'move',
                  schemaVersion: 'v6',
                  stepId: id('linkedstep.rule_heat'),
                  time: 'confirmation',
                  whenLinkEmpty: 'stop',
                },
              },
            ],
          },
          ...rule,
        },
      ],
    }),
  ];
  return designOf(design);
};
const twoLinks = (depthRequired: boolean) =>
  designOf([
    type('Pit', [number('Depth', depthRequired)]),
    type('Crane', [number('Reach', true)]),
    type('Lift', [number('Weight', true)]),
    link('lift', 'Pit', 'pit', true),
    link('lift', 'Crane', 'crane', true),
    stages('lift', ['Planned', 'Done', 'Lift']),
    check(
      'lift',
      'both',
      {
        ...V,
        kind: 'all',
        terms: [
          compare(own('lift_weight'), 'greaterThan', whole(0)),
          compare(over('lift_pit', 'pit_depth'), 'greaterThan', whole(2)),
          compare(over('lift_crane', 'crane_reach'), 'greaterThan', whole(9)),
        ],
      },
      ['action_lift'],
    ),
  ]);
const paneLines = (...more: unknown[]) =>
  designOf([
    type('Crate'),
    note('crate', 'Panes', [
      words('Pane', true),
      choice('State', ['Whole', 'Broken'], true),
    ]),
    stages('crate', ['Open', 'Closed', 'Close'], ['Closed', 'Gone', 'Ship']),
    ...more,
    waits('crate', 'Ship', {
      kind: 'linesIn',
      lines: relation('crate_lines_parent'),
      field: field('crate_lines_state'),
      answers: ['Whole'],
    }),
  ]);
const permit = (...more: unknown[]) =>
  designOf([
    type('Permit'),
    stages(
      'permit',
      ['Asked', 'Given', 'Give'],
      ['Asked', 'Refused', 'Refuse'],
    ),
    type('Dig'),
    link('dig', 'Permit', 'permit', true),
    stages('dig', ['Planned', 'Begun', 'Begin']),
    ...more,
    waits('dig', 'Begin', {
      kind: 'linkedIn',
      link: relation('dig_permit'),
      states: ['Given'],
    }),
  ]);
const loop = (back: string) =>
  designOf([
    type('Trial', [number('Score', true)]),
    note('trial', 'Notes', [words('Note', true)]),
    stages(
      'trial',
      ['Begun', 'Done', 'Finish'],
      ['Done', 'Waiting', 'Put aside'],
      ['Waiting', back, 'Take up'],
      ['Done', 'Filed', 'File'],
    ),
    check(
      'trial',
      'high',
      compare(own('trial_score'), 'greaterThan', whole(9)),
      ['action_file'],
    ),
  ]);
const writes = (editing: readonly unknown[]) =>
  designOf([
    type('Kiln', [words('Last use')]),
    note('kiln', 'Repairs', [words('What', true)]),
    stages('kiln', ['Cold', 'Closed', 'Shut'], ['Closed', 'Cold', 'Open']),
    ...editing,
    type('Firing'),
    link('firing', 'Kiln', 'kiln', true),
    stages('firing', ['Planned', 'Done', 'Fire']),
    waits('firing', 'Fire', {
      kind: 'linkedIn',
      link: relation('firing_kiln'),
      states: ['Closed'],
    }),
    step('firing', 'Fire', 'firing_kiln', 'kiln_update', {
      setField: {
        fieldId: field('kiln_last_use'),
        value: { kind: 'fixed', value: 'A firing' },
      },
    }),
  ]);
const writesInto = (value: string) =>
  designOf([
    type('Kiln', [choice('State', ['Good', 'Cracked'], true), words('Reason')]),
    saved(check('kiln', 'good', answerOr('kiln_state', 'good', 'kiln_reason'))),
    type('Firing'),
    link('firing', 'Kiln', 'kiln', true),
    stages('firing', ['Planned', 'Done', 'Fire']),
    step('firing', 'Fire', 'firing_kiln', 'kiln_update', {
      setField: {
        fieldId: field('kiln_state'),
        value: {
          kind: 'fixed',
          value: id(`option.custom_kiln_state_${value}`),
        },
      },
    }),
  ]);
const narrowed = (narrow: boolean) =>
  designOf([
    type('Boat'),
    stages('boat', ['Moored', 'At sea', 'Cast off']),
    type('Trip'),
    link('trip', 'Boat', 'boat', true),
    stages('trip', ['Planned', 'Out', 'Leave']),
    step('trip', 'Leave', 'trip_boat', 'boat_action_cast_off'),
    role('keeper', 'Keeper', [
      ...rights('trip', 'boat'),
      'trip_action_leave',
      'boat_action_cast_off',
    ]),
    ...(narrow
      ? [
          {
            kind: 'narrowPermission',
            target: {
              kind: 'operation',
              id: operation('boat_action_cast_off'),
            },
            roleKey: 'keeper',
          },
        ]
      : []),
  ]);
const copiesLines = (required: boolean) =>
  designOf([
    type('Sketch'),
    note('sketch', 'Parts', [words('Part', true), number('Width', required)]),
    type('Plan'),
    note('plan', 'Parts', [words('Part', true), number('Width', true)]),
    link('plan', 'Sketch', 'sketch'),
    (() => {
      const made = button('sketch', 'Make a plan', 'plan', 'sketch', [
        ['name', 'name'],
      ]);
      return {
        ...made,
        target: {
          ...made.target,
          lines: {
            from: relation('sketch_lines_parent'),
            to: relation('plan_lines_parent'),
            map: ['part', 'width'].map((one) => ({
              from: field(`sketch_lines_${one}`),
              to: field(`plan_lines_${one}`),
            })),
          },
        },
      };
    })(),
  ]);
const forEach = (required: boolean) =>
  designOf([
    type('Site'),
    type('Room', [number('Area', required)]),
    link('room', 'Site', 'site', true),
    stages('room', ['Drawn', 'Agreed', 'Agree']),
    type('Task', [number('Area', true)]),
    link('task', 'Room', 'room'),
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make the tasks',
      source: entity('site'),
      target: {
        kind: 'create',
        entity: entity('task'),
        backLink: relation('task_room'),
        header: ['name', 'area'].map((one) => ({
          from: field(`room_${one}`),
          to: field(`task_${one}`),
        })),
        perLinked: {
          link: relation('room_site'),
          states: [id('state.custom_room_agreed')],
        },
        repeat: 'once',
      },
    },
  ]);
/** The button stands at one stage; the new record's own check asks another. */
const lateButton = (gate: string) =>
  designOf([
    type('Survey'),
    stages('survey', ['Open', 'Closed', 'Close']),
    type('Offer'),
    link('offer', 'Survey', 'survey', true),
    saved(
      check('offer', 'open', {
        ...V,
        kind: 'all',
        terms: [
          { ...V, kind: 'required', operand: own('offer_name') },
          compare(
            {
              ...V,
              kind: 'path',
              relationIds: [relation('offer_survey')],
              fieldId: id('derived_state_field.machine.custom_survey'),
            },
            'equal',
            text(id('state.custom_survey_open')),
          ),
        ],
      }),
    ),
    {
      ...button('survey', 'Make an offer', 'offer', 'survey', [
        ['name', 'name'],
      ]),
      gate: { states: [id(`state.custom_survey_${gate}`)] },
    },
  ]);
/** A finished season keeps its watches so; a button makes one more in it. */
const stays = (kept: boolean) =>
  designOf([
    type('Season'),
    stages('season', ['Open', 'Over', 'End']),
    type('Shift'),
    link('shift', 'Season', 'season'),
    stages('shift', ['Standing', 'Stood', 'Stand down']),
    waits('season', 'End', {
      kind: 'linkedHereIn',
      link: relation('shift_season'),
      states: ['Stood'],
      whenNone: 'allow',
      ...(kept ? { stays: true } : {}),
    }),
    {
      ...button('season', 'One more shift', 'shift', 'season', [
        ['name', 'name'],
      ]),
      gate: { states: [id('state.custom_season_over')] },
    },
  ]);
const roleLine = (withLine: boolean) =>
  designOf([
    type('Buyer'),
    note('buyer', 'Roles', [
      words('Part', true),
      choice('Standing', ['Active', 'Ended']),
    ]),
    type('Order'),
    link('order', 'Buyer', 'buyer', true),
    stages('order', ['Written', 'Sent', 'Send']),
    waits('order', 'Send', {
      kind: 'linkedActive',
      link: relation('order_buyer'),
      ...(withLine
        ? {
            line: {
              lines: relation('buyer_lines_parent'),
              answers: [
                { field: field('buyer_lines_standing'), answer: 'Active' },
              ],
            },
          }
        : {}),
    }),
  ]);
const deadlock = (guarded: boolean) =>
  designOf([
    type('Boat'),
    stages(
      'boat',
      ['Moored', 'At sea', 'Cast off'],
      ['At sea', 'Moored', 'Moor'],
    ),
    type('Trip'),
    link('trip', 'Boat', 'boat', true),
    stages('trip', ['Planned', 'Out', 'Leave'], ['Out', 'Done', 'Finish']),
    step('trip', 'Leave', 'trip_boat', 'boat_action_cast_off'),
    waits('trip', 'Finish', {
      kind: 'linkedIn',
      link: relation('trip_boat'),
      states: ['Moored'],
    }),
    ...(guarded
      ? [
          waits('boat', 'Moor', {
            kind: 'linkedHereIn',
            link: relation('trip_boat'),
            states: ['Done'],
          }),
        ]
      : []),
  ]);
const caseOnLink = (always: boolean) =>
  designOf([
    type('Buyer'),
    stages('buyer', ['New', 'Trusted', 'Trust']),
    type('Quote', [choice('For', ['Buyer', 'Stock'], true)]),
    link('quote', 'Buyer', 'buyer', always),
    stages('quote', ['Written', 'Sent', 'Send']),
    waits('quote', 'Send', {
      kind: 'whenThen',
      when: {
        kind: 'choice',
        field: field('quote_for'),
        options: [id('option.custom_quote_for_buyer')],
      },
      then: {
        kind: 'linkedStage',
        link: relation('quote_buyer'),
        stages: [id('state.custom_buyer_trusted')],
      },
    }),
  ]);
const companies = (keeperIn: string[]): readonly [Row, CheckInput] => [
  designOf([
    type('Pass'),
    type('Visit'),
    link('visit', 'Pass', 'pass', true),
    role('clerk', 'Clerk', [...rights('visit'), 'pass_read']),
    role('keeper', 'Keeper', rights('pass')),
  ]),
  {
    people: [
      person('Lou', 'clerk', ['north']),
      person('Kim', 'keeper', keeperIn),
    ],
    companies: [{ name: 'north' }, { name: 'south' }],
  },
];
const splitRights = (
  companiesOfReader: string[],
): readonly [Row, CheckInput] => [
  designOf([
    type('Pass'),
    stages('pass', ['Asked', 'Given', 'Give']),
    role('maker', 'Maker', rights('pass')),
    role('reader', 'Reader', ['pass_read', 'pass_action_give']),
  ]),
  {
    people: [
      person('Lou', 'maker', ['north']),
      person('Kim', 'reader', companiesOfReader),
    ],
    companies: [{ name: 'north' }],
  },
];
const asks = (more: Row = {}) =>
  designOf([
    type('Boat', [words('Reason')]),
    stages('boat', ['Whole', 'Lost', 'Lose']),
    {
      kind: 'extendLifecycle',
      entity: entity('boat'),
      states: [{ label: 'Sold' }],
      transitions: [
        {
          label: 'Sell',
          from: 'Whole',
          to: 'Sold',
          ...more,
        },
      ],
    },
    type('Trip'),
    link('trip', 'Boat', 'boat', true),
    stages('trip', ['Planned', 'Done', 'Close']),
    step('trip', 'Close', 'trip_boat', 'boat_action_sell'),
  ]);
const buttonAndCheck = (answer: string) =>
  designOf([
    type('Claim', [choice('Kind', ['Glass', 'Frame'], true)]),
    stages('claim', ['Open', 'Closed', 'Close']),
    type('Repair', [choice('Kind', ['Glass', 'Frame'], true), words('Reason')]),
    link('repair', 'Claim', 'claim'),
    (() => {
      const made = button('claim', 'Make a repair', 'repair', 'claim', [
        ['name', 'name'],
      ]);
      return {
        ...made,
        target: {
          ...made.target,
          mark: {
            field: field('repair_kind'),
            option: id('option.custom_repair_kind_frame'),
          },
        },
      };
    })(),
    saved(
      check('repair', 'only', answerOr('repair_kind', answer, 'repair_reason')),
    ),
  ]);
const agree = (more: Row) =>
  designOf([
    type('Ship'),
    type('Sailing'),
    link('sailing', 'Ship', 'ship', true),
    type('Load'),
    link('load', 'Sailing', 'sailing', true),
    link('load', 'Ship', 'ship', true),
    stages(
      'load',
      ['Here', 'Weighed', 'Weigh'],
      ['Weighed', 'Here', 'Weigh again'],
      ['Weighed', 'Sent', 'Send'],
    ),
    waits('load', 'Send', {
      kind: 'linksAgree',
      link: relation('load_sailing'),
      theirs: relation('sailing_ship'),
      own: relation('load_ship'),
      ...more,
    }),
  ]);
const boxHidden = (hidden: boolean) => {
  const d = designOf([
    type('Buyer', [number('Credit', !hidden)]),
    type('Order', [number('Panes', true)]),
    link('order', 'Buyer', 'buyer', true),
    stages('order', ['Written', 'Sent', 'Send']),
    check(
      'order',
      'credit',
      {
        ...V,
        kind: 'all',
        terms: [
          compare(own('order_panes'), 'greaterThan', whole(0)),
          compare(over('order_buyer', 'buyer_credit'), 'greaterThan', whole(9)),
        ],
      },
      ['action_send'],
    ),
  ]);
  return hidden ? hide(d, 'buyer', 'buyer_credit') : d;
};
/** One shift that was called off, and the season it stands in. */
const calledOff = (states: string[]) =>
  designOf([
    type('Season'),
    stages('season', ['Open', 'Over', 'End']),
    type('Shift'),
    link('shift', 'Season', 'season', true),
    stages(
      'shift',
      ['Standing', 'Stood', 'Stand down'],
      ['Standing', 'Called off', 'Call off'],
    ),
    waits('season', 'End', {
      kind: 'linkedHereIn',
      link: relation('shift_season'),
      states,
    }),
  ]);
const firstLowThenHigh = (first: string) =>
  designOf([
    type('Trial', [number('Score', true)]),
    note('trial', 'Notes', [words('Note', true)]),
    stages('trial', ['Begun', 'Done', 'Finish'], ['Done', 'Filed', 'File']),
    check('trial', 'first', compare(own('trial_score'), first, whole(5)), [
      'action_finish',
    ]),
    check('trial', 'high', compare(own('trial_score'), 'equal', whole(9)), [
      'action_file',
    ]),
  ]);
const changesNeedYes = (approver: Person[]): readonly [Row, CheckInput] => [
  designOf([
    type('Drawing'),
    note('drawing', 'Sheets', [words('Sheet', true)]),
    stages('drawing', ['Draft', 'Agreed', 'Agree']),
    role('clerk', 'Clerk', [...rights('drawing'), 'drawing_action_agree']),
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
  { people: [lou, ...approver] },
];
const lineWriters = (canWrite: boolean): readonly [Row, CheckInput] => [
  designOf([
    type('Crate'),
    note('crate', 'Panes', [words('Pane', true)]),
    stages('crate', ['Open', 'Gone', 'Ship']),
    waits('crate', 'Ship', {
      kind: 'hasLine',
      lines: relation('crate_lines_parent'),
    }),
    role('clerk', 'Clerk', [
      ...rights('crate'),
      'crate_action_ship',
      ...(canWrite ? rights('crate_lines') : ['crate_lines_read']),
    ]),
  ]),
  { people: [lou] },
];
const waitsBlind = (states: string[]): readonly [Row, CheckInput] => [
  designOf([
    type('Permit'),
    stages(
      'permit',
      ['Asked', 'Given', 'Give'],
      ['Given', 'Used up', 'Use up'],
    ),
    type('Dig'),
    link('dig', 'Permit', 'permit'),
    stages('dig', ['Planned', 'Begun', 'Begin']),
    waits('dig', 'Begin', {
      kind: 'linkedIn',
      link: relation('dig_permit'),
      states,
      whenEmpty: 'allow',
    }),
    role('keeper', 'Keeper', [...rights('permit'), 'permit_action_give']),
    role('clerk', 'Clerk', [...rights('dig'), 'dig_action_begin']),
  ]),
  { people: [lou, kim] },
];

const kept = (stay: boolean) =>
  designOf([
    type('Job'),
    stages('job', ['Open', 'Agreed', 'Agree'], ['Agreed', 'Done', 'Finish']),
    type('Part'),
    link('part', 'Job', 'job'),
    stages('part', ['Loose', 'Fixed', 'Fix'], ['Fixed', 'Loose', 'Take off']),
    waits('job', 'Finish', {
      kind: 'linkedHereIn',
      link: relation('part_job'),
      states: ['Loose'],
      whenNone: 'allow',
    }),
    ...(stay
      ? [
          {
            kind: 'declareKeptWhile',
            entity: entity('part'),
            link: relation('part_job'),
            linkedStates: [id('state.custom_job_agreed')],
            states: [id('state.custom_part_fixed')],
            actions: [],
          },
        ]
      : []),
  ]);
const manyChecks = (under: number, sizes = 12) => {
  const names = [...'abcdefghijkl'].slice(0, sizes);
  return designOf([
    type('Barrel', [
      number('Litres', true),
      ...names.map((one) => number(`Size ${one}`, true)),
    ]),
    stages('barrel', ['Here', 'Sent', 'Send']),
    check(
      'barrel',
      'over',
      compare(own('barrel_litres'), 'greaterThan', whole(9)),
    ),
    ...names.map((one) =>
      check(
        'barrel',
        `size_${one}`,
        compare(own(`barrel_size_${one}`), 'greaterThan', whole(0)),
      ),
    ),
    check(
      'barrel',
      'under',
      compare(own('barrel_litres'), 'lessThan', whole(under)),
      ['action_send'],
    ),
  ]);
};
/** Both wrong: Edit wants the tint, whose box may stay empty. */
const sameWords = (second: string) => {
  const says = (rule: ReturnType<typeof check>, message: string) => ({
    ...rule,
    rule: { ...rule.rule, message },
  });
  const above = (f: string) => compare(own(f), 'greaterThan', whole(0));
  return designOf([
    type('Label', [number('Width', true), number('Tint')]),
    says(
      check('label', 'first', above('label_width'), ['create']),
      'Look again.',
    ),
    says(
      check(
        'label',
        'second',
        {
          ...V,
          kind: 'required',
          operand: own('label_tint'),
        },
        ['update'],
      ),
      second,
    ),
  ]);
};
export const PAIRS: readonly Pair[] = [
  {
    key: '01 yes in steps, the approver left',
    meets: 'approval in steps + role',
    types: ['order'],
    person: 'Send waits for the yes of the keeper; the keeper left',
    wrong: () => [inOrder([by('keeper')]), { people: [lou, max] }],
    right: () => [inOrder([by('keeper')]), { people: [lou, kim] }],
  },
  {
    key: '02 two steps, one person',
    meets: 'approval in steps + people',
    types: ['order'],
    person: 'two steps ask the keeper; one person may not give both',
    wrong: () => [
      inOrder([by('keeper'), by('keeper', { when: more('0') })]),
      { people: [lou, kim] },
    ],
    right: () => [
      inOrder([by('keeper'), by('keeper', { when: more('0') })], {
        severalByOne: true,
      }),
      { people: [lou, kim] },
    ],
  },
  {
    key: '03 a second yes only for large ones',
    meets: 'approval in steps + condition',
    types: ['order'],
    person: 'above 100 panes the master is asked too; nobody is the master',
    wrong: () => [
      inOrder([by('keeper'), by('master', { when: many })]),
      { people: [lou, kim] },
    ],
    right: () => [
      inOrder([by('keeper'), by('master', { when: many })]),
      { people: [lou, kim, max] },
    ],
  },
  {
    key: '04 a line that the linked record has to have',
    meets: 'linkedActive + lines of the other record',
    types: ['order', 'buyer'],
    person:
      'Send wants a line “Active” on the buyer; a buyer is made without lines and nothing says so',
    wrong: () => [roleLine(true)],
    right: () => [roleLine(false)],
  },
  {
    key: '05 two links, one box may stay empty',
    meets: 'condition over two links',
    types: ['lift', 'pit', 'crane'],
    person: 'Lift wants the depth of the pit; its box may stay empty',
    wrong: () => [twoLinks(false)],
    right: () => [twoLinks(true)],
  },
  {
    key: '06 the box of the linked record stands on no form (the compiler refuses the wrong one)',
    meets: 'condition over a link + form',
    types: ['order', 'buyer'],
    person: 'Send wants the credit of the buyer; no form shows it',
    wrong: () => [boxHidden(true)],
    right: () => [boxHidden(false)],
  },
  {
    key: '07 a broken pane sticks',
    meets: 'linesIn + a stage that locks',
    types: ['crate', 'crate_lines'],
    person:
      'a crate closed with a broken pane can never ship: its lines are locked, nothing leads back',
    wrong: () => [paneLines()],
    right: () => [paneLines(editable('crate', 'Closed'))],
  },
  {
    key: '08 the permit was refused',
    meets: 'linkedIn + a link that is fixed',
    types: ['dig', 'permit'],
    person:
      'a dig whose permit was refused never begins, and its link cannot be changed',
    wrong: () => [permit()],
    right: () => [permit(linkLater('dig', 'permit'))],
  },
  {
    key: '09 a way back that leads nowhere',
    meets: 'check + stages with a way back',
    types: ['trial'],
    person:
      'a trial with score 3 goes round between Done and Waiting; the score is locked in both',
    wrong: () => [loop('Done')],
    right: () => [loop('Begun')],
  },
  {
    key: '10 a step writes where nobody may',
    meets: 'step that sets a field + stage that locks',
    types: ['firing', 'kiln'],
    person:
      'Fire wants the kiln Closed and writes on it; a closed kiln takes no change',
    wrong: () => [writes([])],
    right: () => [writes([editable('kiln', 'Closed')])],
  },
  {
    key: '11 a step writes what the save refuses',
    meets: 'step that sets a field + check at a save',
    types: ['firing', 'kiln'],
    person: 'Fire writes Cracked on the kiln; the kiln takes only Good',
    wrong: () => [writesInto('cracked')],
    right: () => [writesInto('good')],
  },
  {
    key: '12 a step taken from the only role',
    meets: 'step + narrowed right',
    types: ['trip', 'boat'],
    person:
      'Leave casts off the boat, and Cast off was taken from the only role that works there',
    wrong: () => [narrowed(true), { people: [kim] }],
    right: () => [narrowed(false), { people: [kim] }],
  },
  {
    key: '13 lines copied without a must',
    meets: 'button + lines',
    types: ['sketch', 'plan'],
    person: 'the new lines need a width; the copied lines may have none',
    wrong: () => [copiesLines(false)],
    right: () => [copiesLines(true)],
  },
  {
    key: '14 many records from one press',
    meets: 'button for each linked record + must',
    types: ['site', 'room', 'task'],
    person: 'each task needs the area of its room; a room may have none',
    wrong: () => [forEach(false)],
    right: () => [forEach(true)],
  },
  {
    key: '15 the button comes too late',
    meets: 'button at a stage + check over the link back',
    types: ['survey', 'offer'],
    person:
      'the button stands at Closed; an offer is taken only while its survey is Open',
    wrong: () => [lateButton('closed')],
    right: () => [lateButton('open')],
  },
  {
    key: '16 a finished season takes no shift (the compiler refuses the wrong one)',
    meets: 'button + a condition that stays',
    types: ['season', 'shift'],
    person:
      'the button stands at Over; a season that is over keeps out every shift that is not Stood',
    wrong: () => [stays(true)],
    right: () => [stays(false)],
  },
  {
    key: '17 a rule asks for what needs a yes (the compiler refuses the wrong one)',
    meets: 'own code + step on another record + approval',
    types: ['batch', 'oven'],
    person:
      'the rule heats the oven; Heat needs a yes, and Begin has no place to ask for it',
    wrong: () => [
      oven(
        [{ kind: 'requireApproval', entity: entity('oven'), action: 'Heat' }],
        true,
      ),
    ],
    right: () => [oven([], true)],
  },
  {
    key: '18 a rule over a link that may be empty',
    meets: 'own code + step + optional link',
    types: ['batch', 'oven'],
    person:
      'the rule says yes for every batch; without an oven Begin is refused, and no box says so',
    wrong: () => [oven([], false)],
    right: () => [oven([], true)],
  },
  {
    key: '19 a rule reads a box that may stay empty',
    meets: 'own code that proposes + optional box',
    types: ['batch', 'oven'],
    person: 'to be pressed: is Begin refused while Hours is empty?',
    wrong: () => [
      oven([], true, {
        inputs: [{ port: 'panes', fieldId: field('batch_hours') }],
      }),
    ],
    right: () => [oven([], true)],
  },
  {
    key: '20 the boat and the trip wait (Customize refuses the wrong one)',
    meets: 'step + two conditions + a stage it had before',
    types: ['trip', 'boat'],
    person:
      'Leave takes the boat out; Finish wants it moored, and Moor wants the trip Done',
    wrong: () => [deadlock(true)],
    right: () => [deadlock(false)],
  },
  {
    key: '21 a must in one case, over an optional link',
    meets: 'when-then + link',
    types: ['quote', 'buyer'],
    person: 'for a buyer the buyer is needed, and no box says so',
    wrong: () => [caseOnLink(false)],
    right: () => [caseOnLink(true)],
  },
  {
    key: '22 who makes the pass works elsewhere',
    meets: 'rights by company + a link that is a must',
    types: ['visit'],
    person: 'in “north” nobody makes a pass, and a visit needs one',
    wrong: () => companies(['south']),
    right: () => companies(['north', 'south']),
  },
  {
    key: '23 who gives it works elsewhere',
    meets: 'rights by company + stage',
    types: ['pass'],
    person: 'in “north” nobody may give a pass',
    wrong: () => splitRights(['south']),
    right: () => splitRights(['north']),
  },
  {
    key: '24 a step onto an action that asks (the compiler refuses the wrong one)',
    meets: 'step + an action that asks for a reason',
    types: ['trip', 'boat'],
    person:
      'Close sells the boat; Sell asks for a reason, and Close has no box for it',
    wrong: () => [asks({ asks: [field('boat_reason')] })],
    right: () => [asks()],
  },
  {
    key: '25 a mark the other form refuses',
    meets: 'button that writes a choice + check at a save',
    types: ['claim', 'repair'],
    person: 'the button writes Frame; a repair takes only Glass',
    wrong: () => [buttonAndCheck('glass')],
    right: () => [buttonAndCheck('frame')],
  },
  {
    key: '26 two links that never agree, and a way back',
    meets: 'linksAgree + a way back',
    types: ['load', 'sailing', 'ship'],
    person: 'both links are fixed; Weigh again leads back and changes nothing',
    wrong: () => [agree({})],
    right: () => [agree({ saves: true })],
  },
  {
    key: '27 a change after the yes',
    meets: 'approval of changes + role',
    types: ['drawing'],
    person:
      'an agreed drawing changes only with the yes of the keeper; the keeper left',
    wrong: () => changesNeedYes([]),
    right: () => changesNeedYes([kim]),
  },
  {
    key: '28 a line nobody may write',
    meets: 'hasLine + rights of the lines',
    types: ['crate'],
    person: 'Ship wants a pane; nobody may write one',
    wrong: () => lineWriters(false),
    right: () => lineWriters(true),
  },
  {
    key: '29 waits for a stage nobody can bring',
    meets: 'linkedIn + right + a link that may be empty',
    types: ['dig', 'permit'],
    person:
      'Begin wants the permit Used up; nobody holds that right (the right one: Lou cannot read permits, and still begins)',
    wrong: () => waitsBlind(['Used up']),
    right: () => waitsBlind(['Given']),
  },
  {
    key: '30 one shift was called off',
    meets: 'linkedHereIn + a stage that ends otherwise + a fixed link',
    types: ['season', 'shift'],
    person:
      'End wants every shift Stood; one that was called off keeps the season open for ever',
    wrong: () => [calledOff(['Stood'])],
    right: () => [calledOff(['Stood', 'Called off'])],
  },
  {
    key: '31 what the first check lets through the second never does',
    meets: 'two checks on two actions + a stage that locks',
    types: ['trial'],
    person:
      'Finish wants a score under 5, File wants 9; the score is locked between',
    wrong: () => [firstLowThenHigh('lessThan')],
    right: () => [firstLowThenHigh('greaterThan')],
  },
  // Written after the first run, for what 19 showed.
  {
    key: '32 a rule that breaks',
    meets: 'own code that proposes + a program that fails',
    types: ['batch', 'oven'],
    person: 'above 100 panes the program breaks: is Begin refused, or gone on?',
    wrong: () => [
      oven(
        [],
        true,
        {},
        'if (input.panes > 100) { throw new Error("no"); } return { heat: input.panes > 0 };',
      ),
    ],
    right: () => [oven([], true)],
  },
  // Written after a reading of `operations.effect.whileLinked`.
  {
    key: '33 what was agreed stays, and the end wants it gone',
    meets: 'kept while + linkedHereIn',
    types: ['job', 'part'],
    person:
      'Finish wants every part Loose; a part that is Fixed cannot be taken off while the job is Agreed',
    wrong: () => [kept(true)],
    right: () => [kept(false)],
  },
  // Written after a reading of `#conditions`: more cases together than walked.
  {
    key: '34 two checks that never agree, among twelve others',
    meets: 'many plain checks at a save + one on an action',
    types: ['barrel'],
    person:
      'a barrel is saved only above 9 litres and sent only under 5: Send is always refused',
    wrong: () => [manyChecks(5)],
    right: () => [manyChecks(12)],
  },
  {
    key: '35 the same words on two checks',
    meets: 'a check at making + a check at editing with the same message',
    types: ['label'],
    person: 'is the second check told when its message is that of the first?',
    wrong: () => [sameWords('Look again.')],
    right: () => [sameWords('Look once more.')],
  },
];

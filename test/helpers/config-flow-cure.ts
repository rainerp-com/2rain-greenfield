/**
 * SAY-FLOW-CURE: designs of small trades nobody has, for what the statements of
 * `config-blocks-flow.ts` left out: a record that lines go into, a box that the
 * button's own condition or a check of the company keeps filled, and who has to
 * be able to read what a check looks at. `FAULTS` are the ways in which those
 * statements call a set-up wrong, each with one cure. No code names a type of
 * theirs. Pressed in `config-flow-cure.proof.ts`.
 */
import type { Row } from './company-rule-fixture.js';
import { copied, eachLinked, gathered, makes, state } from './config-flow.js';
import {
  check,
  code,
  compare,
  entity,
  field,
  fixed,
  lines,
  link,
  operation,
  own,
  relation,
  role,
  stages,
  type,
  V,
} from './config-made-up.js';

const text = (label: string, required = false) => ({
  ...{ label, type: 'text', required },
});
const whole = (label: string, required = false) => ({
  ...{ label, type: 'number', required },
});
const decimal = (label: string, required = false) => ({
  ...{ label, type: 'exactDecimal', required },
  ...{ precision: 20, scale: 2 },
});
const over = (link: string, local: string) => ({
  ...{ ...V, kind: 'path', fieldId: field(local) },
  relationIds: [relation(link)],
});
/** A check of the company that asks for this box, or this link. */
export const asks = (owner: string, local: string) =>
  check(owner, local, {
    ...V,
    kind: 'required',
    operand: own(`${owner}_${local}`),
  });
/** A live button that is there only while these stand so. */
export const only = (
  source: string,
  label: string,
  button: string,
  facts: readonly Row[],
): Row => ({
  ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label },
  source: entity(source),
  target: { kind: 'condition', button: operation(`${button}_generate`), facts },
});
export const boxIs = (local: string, is = 'filled') => ({
  ...{ kind: 'field', field: field(local), is },
});
export const linkIs = (local: string, is = 'filled') => ({
  ...{ kind: 'link', link: relation(local), is },
});

// -------------------------------------------------- lines into a new record

/** A chest of books that go to another chest, or into a new one; each has to say
 * its shelf, by its form or by a check of the company, and `copies` takes it over. */
export const chest = (
  name: string,
  { must = false, checked = false, copies = false, most = 0 } = {},
): readonly unknown[] => {
  const of = name.toLowerCase();
  return [
    type(name, [text('Shelf', must)]),
    stages(of, ['Open', 'Shut', 'Shut it']),
    lines(of, 'Books', [text('Title', true)]),
    ...(checked ? [asks(of, 'shelf')] : []),
    ...(most
      ? [
          {
            ...{ kind: 'addDerivedValue', schemaVersion: 'v6' },
            entity: entity(of),
            value: {
              ...{ kind: 'total', label: 'Books in it', operator: 'count' },
              ...{ relationId: relation(`${of}_lines_parent`) },
              maximumLines: most,
            },
          },
        ]
      : []),
    {
      ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
      ...{ label: `Move ${of} books`, source: entity(of) },
      gate: { states: [state(`${of}_open`)] },
      target: {
        ...{ kind: 'moveLines', lines: relation(`${of}_lines_parent`) },
        ...(copies ? { copy: [field(`${of}_shelf`)] } : {}),
      },
    },
  ];
};
export const movesOf = (of: string) => `${of}_move_${of}_lines`;
/** May move books and make no chest; the other may do both. */
export const movers = (of: string): readonly unknown[] => {
  const all = [
    `${of}_read`,
    `${of}_update`,
    `${of}_lines_read`,
    `${of}_lines_update`,
  ];
  return [
    role('helper', 'Helper', all),
    role('keeper', 'Keeper', [...all, `${of}_create`]),
  ];
};
/** A program of the company that says the shelf where nobody did. */
export const saysShelf = (of: string): Row =>
  code({
    ...{ logicBlockId: `shelf-of-${of}`, label: `Shelf of ${of}` },
    description: 'It stands in the north room until somebody says otherwise.',
    inputs: [{ key: 'name', label: 'Name', type: 'text' }],
    outputs: [{ key: 'shelf', label: 'Shelf', type: 'text' }],
    body: "return { shelf: 'North' };",
    examples: [
      { label: 'any', input: { name: 'A chest' }, output: { shelf: 'North' } },
    ],
    uses: [
      {
        ...{ entityId: entity(of), guards: [] },
        inputs: [{ port: 'name', fieldId: field(`${of}_name`) }],
        sets: [
          { port: 'shelf', fieldId: field(`${of}_shelf`), when: 'whenEmpty' },
        ],
      },
    ],
  });

// ------------------------------------------------------ boxes that are filled

/** A joiner: what a job makes may stay unsaid, and is said on its form alone. */
export const joiner = (condition?: 'filled' | 'empty'): readonly unknown[] => [
  type('Wood kind'),
  type('Bench job', [decimal('Many')]),
  link('bench_job', 'Makes', 'wood_kind'),
  stages('bench_job', ['Written', 'Begun', 'Begin']),
  type('Bench slip'),
  link('bench_slip', 'Job', 'bench_job'),
  lines('bench_slip', 'Made', [decimal('Many', true), text('Words')]),
  link('bench_slip_lines', 'Kind', 'wood_kind'),
  makes(
    ...(['bench_job', 'Finish it', 'bench_slip', 'job'] as const),
    copied('bench_job', 'bench_slip', [['name', 'name']]),
    {
      repeat: 'once',
      ownLine: {
        to: relation('bench_slip_lines_parent'),
        map: [
          ...copied('bench_job', 'bench_slip_lines', [['many', 'many']]),
          {
            from: relation('bench_job_makes'),
            to: relation('bench_slip_lines_kind'),
          },
        ],
      },
    },
    ['begun'],
  ),
  ...(condition ? [finishOnly(condition)] : []),
];
export const finishOnly = (is: 'filled' | 'empty') =>
  only('bench_job', 'Finish it', 'bench_job_bench_slip', [
    boxIs('bench_job_many'),
    linkIs('bench_job_makes', is),
  ]);
/** A brewer: whose brew it is may stay unsaid, and the cask has to say it. */
export const brewer = (condition = false): readonly unknown[] => [
  type('Brew house'),
  type('Brew'),
  link('brew', 'House', 'brew_house'),
  type('Cask'),
  link('cask', 'Brew', 'brew'),
  link('cask', 'House', 'brew_house', true),
  makes(
    ...(['brew', 'Fill a cask', 'cask', 'brew'] as const),
    [
      ...copied('brew', 'cask', [['name', 'name']]),
      { from: relation('brew_house'), to: relation('cask_house') },
    ],
    { repeat: 'once' },
  ),
  ...(condition ? [caskOnly] : []),
];
const caskOnly = only('brew', 'Fill a cask', 'brew_cask', [
  linkIs('brew_house'),
]);
/** A window cleaner: one task for each stop, whose street a check asks for. */
export const cleaner = (checked = false): readonly unknown[] => [
  type('Glass round'),
  lines('glass_round', 'Stops', [text('Street')]),
  type('Glass task', [text('Street', true)]),
  link('glass_task', 'Round', 'glass_round'),
  makes(
    ...(['glass_round', 'Hand out', 'glass_task', 'round'] as const),
    [
      ...copied('glass_round', 'glass_task', [['name', 'name']]),
      ...copied('glass_round_lines', 'glass_task', [['street', 'street']]),
    ],
    {
      repeat: 'once',
      perLine: { relation: relation('glass_round_lines_parent') },
    },
  ),
  ...(checked ? [asks('glass_round_lines', 'street')] : []),
];
const FRAMED = [
  asks('frame_job_lines', 'who'),
  asks('frame_job_woods', 'wood'),
];
/** A framer: two lists, and on both a box that a check asks for. */
export const framer = (checked = false): readonly unknown[] => [
  type('Frame job'),
  lines('frame_job', 'Hands', [text('Who')]),
  lines('frame_job', 'Woods', [text('Wood')]),
  type('Frame plan'),
  link('frame_plan', 'Job', 'frame_job'),
  lines('frame_plan', 'Woods', [text('Wood', true)]),
  lines('frame_plan', 'Hands', [text('Who', true)]),
  makes(
    ...(['frame_job', 'Plan it', 'frame_plan', 'job'] as const),
    copied('frame_job', 'frame_plan', [['name', 'name']]),
    {
      lines: {
        from: relation('frame_job_woods_parent'),
        to: relation('frame_plan_lines_parent'),
        map: copied('frame_job_woods', 'frame_plan_lines', [['wood', 'wood']]),
      },
      moreLines: [
        {
          from: relation('frame_job_lines_parent'),
          to: relation('frame_plan_hands_parent'),
          map: copied('frame_job_lines', 'frame_plan_hands', [['who', 'who']]),
        },
      ],
    },
  ),
  ...(checked ? FRAMED : []),
];
/** Only posts of a stage that nothing leads to. */
export const nowhere = (): readonly unknown[] => [
  type('Quay'),
  type('Buoy'),
  link('buoy', 'Quay', 'quay'),
  stages('buoy', ['Ashore', 'Afloat', 'Launch'], ['Adrift', 'Ashore', 'Haul']),
  type('Buoy search'),
  link('buoy_search', 'Buoy', 'buoy'),
  makes(
    ...(['quay', 'Search all', 'buoy_search', 'buoy'] as const),
    copied('buoy', 'buoy_search', [['name', 'name']]),
    {
      repeat: 'once',
      perLinked: {
        link: relation('buoy_quay'),
        states: [state('buoy_adrift')],
      },
    },
  ),
];

// ------------------------------------------------------- who reads, and limits

/** A tool shed: a loan may not last longer than its tool allows. A shopping list
 * asks for what is short; `never`: by the checks of the shed nothing ever is. */
export const shed = (never = false): readonly unknown[] => {
  const five = fixed({
    ...{ kind: 'decimal', value: '5', precision: 20, scale: 2 },
    ...{ currency: null, unit: null },
  });
  return [
    type('Tool', [whole('Most days', true)]),
    type('Tool request', [whole('Days', true)]),
    link('tool_request', 'Tool', 'tool', true),
    type('Tool loan', [whole('Days', true), text('Note')]),
    link('tool_loan', 'Tool', 'tool'),
    link('tool_loan', 'Request', 'tool_request'),
    stages('tool_loan', ['Asked', 'Out', 'Hand out']),
    ...(['create update', 'action_hand_out'] as const).map((on, at) =>
      check(
        ...(['tool_loan', `length_${String(at)}`] as const),
        compare(
          own('tool_loan_days'),
          'lessThanOrEqual',
          over('tool_loan_tool', 'tool_most_days'),
        ),
        on.split(' '),
      ),
    ),
    makes(
      ...(['tool_request', 'Lend it', 'tool_loan', 'request'] as const),
      [
        ...copied('tool_request', 'tool_loan', [
          ['name', 'name'],
          ['days', 'days'],
        ]),
        { from: relation('tool_request_tool'), to: relation('tool_loan_tool') },
      ],
      { repeat: 'once' },
    ),
    // The same check over a line that a button makes from the record itself.
    type('Tool set'),
    lines('tool_set', 'Tools', [text('Words'), whole('Days', true)]),
    link('tool_set_lines', 'Tool', 'tool'),
    link('tool_set', 'Request', 'tool_request'),
    check(
      ...(['tool_set_lines', 'length'] as const),
      compare(
        own('tool_set_lines_days'),
        'lessThanOrEqual',
        over('tool_set_lines_tool', 'tool_most_days'),
      ),
    ),
    makes(
      ...(['tool_request', 'Pack it', 'tool_set', 'request'] as const),
      copied('tool_request', 'tool_set', [['name', 'name']]),
      {
        ownLine: {
          to: relation('tool_set_lines_parent'),
          map: [
            ...copied('tool_request', 'tool_set_lines', [['days', 'days']]),
            {
              from: relation('tool_request_tool'),
              to: relation('tool_set_lines_tool'),
            },
          ],
        },
      },
    ),
    // A total before an action: whoever does it sees the lines it counts.
    type('Tool bag'),
    lines('tool_bag', 'Things', [text('Thing')]),
    {
      ...{ kind: 'addDerivedValue', schemaVersion: 'v6' },
      entity: entity('tool_bag'),
      value: {
        ...{ kind: 'total', label: 'Things in it', operator: 'count' },
        relationId: relation('tool_bag_lines_parent'),
      },
    },
    stages('tool_bag', ['Open', 'Shut', 'Shut it']),
    check(
      ...(['tool_bag', 'few'] as const),
      compare(
        own('tool_bag_things_in_it'),
        'lessThanOrEqual',
        fixed({ kind: 'integer', value: '50' }),
      ),
      ['action_shut_it'],
    ),
    type('Shed list'),
    lines('shed_list', 'Things', [
      ...[text('Thing', true), decimal('Needed', true), decimal('There', true)],
    ]),
    ...(never
      ? (
          [
            ['needed', 'lessThanOrEqual'],
            ['there', 'greaterThanOrEqual'],
          ] as const
        ).map(([box, how]) =>
          check(
            'shed_list_lines',
            box,
            compare(own(`shed_list_lines_${box}`), how, five),
          ),
        )
      : []),
    type('Shed wish'),
    link('shed_wish', 'List', 'shed_list'),
    lines('shed_wish', 'Things', [
      text('Thing', true),
      decimal('Wanted', true),
    ]),
    makes(
      ...(['shed_list', 'Ask for it', 'shed_wish', 'list'] as const),
      copied('shed_list', 'shed_wish', [['name', 'name']]),
      {
        lines: {
          from: relation('shed_list_lines_parent'),
          to: relation('shed_wish_lines_parent'),
          map: copied('shed_list_lines', 'shed_wish_lines', [
            ['thing', 'thing'],
          ]),
          short: {
            needed: field('shed_list_lines_needed'),
            have: field('shed_list_lines_there'),
            into: field('shed_wish_lines_wanted'),
          },
        },
      },
    ),
  ];
};
/** Two who may do the same, and only one of them sees a tool, or what is in a bag. */
export const shedRoles = (): readonly unknown[] => {
  const all = [
    ...['tool_request_read', 'tool_loan_read', 'tool_loan_create'],
    ...['tool_loan_update', 'tool_loan_action_hand_out', 'tool_set_read'],
    ...['tool_request_tool_loan_generate', 'tool_request_tool_set_generate'],
    ...['tool_bag_read', 'tool_bag_action_shut_it'],
  ];
  return [
    role('desk', 'Desk', all),
    role('smith', 'Smith', [...all, 'tool_read', 'tool_bag_lines_read']),
  ];
};
/** A paper is called off only where its keeper may do so much; who undoes the
 * press that made it does that too, and has to see the keeper. */
export const sealed = (): readonly unknown[] => {
  const { transitions, ...more } = stages(
    ...(['seal_paper', ['Written', 'Signed', 'Sign']] as const),
    ['Written', 'Off', 'Call off'],
  );
  const all = [
    ...['seal_lease_read', 'seal_paper_read', 'seal_paper_action_call_off'],
    'seal_lease_seal_paper_generate',
  ];
  return [
    type('Seal keeper', [whole('Most', true)]),
    type('Seal lease', [whole('Size', true)]),
    link('seal_lease', 'Keeper', 'seal_keeper', true),
    type('Seal paper', [whole('Size', true)]),
    link('seal_paper', 'Lease', 'seal_lease'),
    link('seal_paper', 'Keeper', 'seal_keeper'),
    {
      ...more,
      transitions: transitions.map((one) =>
        one.label === 'Call off' ? { ...one, cancels: true } : one,
      ),
    },
    makes(
      ...(['seal_lease', 'Write it', 'seal_paper', 'lease'] as const),
      [
        ...copied('seal_lease', 'seal_paper', [
          ['name', 'name'],
          ['size', 'size'],
        ]),
        {
          from: relation('seal_lease_keeper'),
          to: relation('seal_paper_keeper'),
        },
      ],
      { repeat: 'once' },
    ),
    {
      ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
      ...{ label: 'Undo it', source: entity('seal_lease') },
      target: {
        kind: 'takeBack',
        press: operation('seal_lease_seal_paper_generate'),
      },
    },
    check(
      ...(['seal_paper', 'size'] as const),
      compare(
        own('seal_paper_size'),
        'lessThanOrEqual',
        over('seal_paper_keeper', 'seal_keeper_most'),
      ),
      ['action_call_off'],
    ),
    role('desk', 'Desk', all),
    role('smith', 'Smith', [...all, 'seal_keeper_read']),
  ];
};
export const UNDOES = 'seal_lease_undo_seal_lease_seal_paper_generate';
/** Whether “Call off” means that the work is called off. */
export const meansOff = (cancels: boolean): Row => ({
  ...{ kind: 'extendLifecycle', entity: entity('seal_paper') },
  ...{ states: [], transitions: [] },
  meanings: [{ action: 'Call off', cancels }],
});
/** Trips on a bill whose line has to say what it is: by a word of the trip, or by
 * whom it was led. */
export const inWords = (by: 'own' | 'link'): readonly unknown[] => {
  const all = gathered(true, {
    words: {
      into: field('trip_bills_lines_says'),
      ...(by === 'own'
        ? { own: field('wick_trip_name') }
        : {
            link: {
              relation: relation('wick_trip_guide'),
              name: field('wick_guide_name'),
            },
          }),
    },
  });
  return [
    ...all.slice(0, -1),
    type('Wick guide'),
    link('wick_trip', 'Guide', 'wick_guide'),
    {
      ...{ kind: 'addField', entity: entity('trip_bills_lines') },
      field: text('Says', true),
    },
    all.at(-1)!,
  ];
};

// ----------------------------------------------------- each fault, and a cure

export interface Fault {
  readonly name: string;
  /** The button, by its local name; the act beside it, `apart`. */
  readonly button: string;
  readonly apart?: true;
  /** What the check says of it. */
  readonly says: RegExp;
  readonly wrong: readonly unknown[];
  /** Changes of Customize on the live design; or the design as it is made anew,
   * where no change of a live one does it. */
  readonly cure: readonly unknown[] | { readonly anew: readonly unknown[] };
}
export const FAULTS: readonly Fault[] = [
  {
    name: 'a line from an empty box',
    button: 'bench_job_bench_slip',
    says: /“Wood kind” has to be filled in, because “Finish it” makes a line/u,
    wrong: joiner(),
    cure: [finishOnly('filled')],
  },
  {
    name: 'a condition that keeps the button away wherever it could work',
    button: 'bench_job_bench_slip',
    says: /is there only when its own condition holds\. On no way/u,
    wrong: joiner('empty'),
    cure: [finishOnly('filled')],
  },
  {
    name: 'an empty link that the new record needs',
    button: 'brew_cask',
    says: /“Brew house” has to be filled in, because the new Cask needs it/u,
    wrong: brewer(),
    cure: [caskOnly],
  },
  {
    name: 'one for each line, with an empty box',
    button: 'glass_round_glass_task',
    says: /“Street” has to be filled in, because the new Glass task needs it/u,
    wrong: cleaner(),
    cure: [asks('glass_round_lines', 'street')],
  },
  {
    name: 'two lists, with an empty box on each',
    button: 'frame_job_frame_plan',
    says: /“(?:Wood|Who)” has to be filled in on every line/u,
    wrong: framer(),
    cure: FRAMED,
  },
  {
    name: 'one for each linked record, with an empty box',
    button: 'lamp_street_lamp_repair',
    says: /“Height” has to be filled in, because the new Lamp repair needs it/u,
    wrong: eachLinked(false, false),
    cure: [asks('lamp_post', 'height')],
  },
  {
    name: 'linked records of a stage that nothing leads to',
    button: 'quay_buoy_search',
    says: /one for each Buoy that is Adrift/u,
    wrong: nowhere(),
    cure: [
      {
        ...{ kind: 'extendLifecycle', entity: entity('buoy'), states: [] },
        transitions: [{ from: 'Afloat', to: 'Adrift', label: 'Lose' }],
      },
    ],
  },
  {
    name: 'its own button is not there in those stages',
    button: 'lamp_street_lamp_repair',
    says: /is not there in any of the stages/u,
    wrong: eachLinked(true, true, ['old']),
    // Neither button can be moved to other stages once it is live.
    cure: { anew: eachLinked(true) },
  },
  {
    name: 'a new one that a check of the company refuses',
    ...{ button: movesOf('trunk'), apart: true },
    says: /can never pass “the check “The check shelf/u,
    wrong: chest('Trunk', { checked: true }),
    cure: [saysShelf('trunk')],
  },
];

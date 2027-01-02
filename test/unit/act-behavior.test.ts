/**
 * SETUP-CHECK-1: the check of the inside of an act is exact, finds faults put in
 * on purpose by their right name, and needs to know nothing about a type or a
 * rule a company makes up. B1 to B4 of the independent reader, and the words
 * the contract had not: a must that hangs on a number, bounds, sides, rights.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BehaviorRefusal,
  assertActPress,
  checkAct,
  completeAct,
  demand,
  heldBehaviors,
  sizeOf,
  type ActContract,
  type Behavior,
  type BehaviorChoice,
  type BehaviorFaultKind,
} from '../../packages/canonical-model/src/act-behavior.js';

const told = (
  contract: ActContract,
  ...rest: [Parameters<typeof checkAct>[1]?, number?]
) =>
  checkAct(contract, ...rest).faults.map(
    (f) => `${f.fault}: ${f.value ?? '-'}`,
  );

// ------------------------------------------------ the act nobody ever made
/** A look into a beehive. The company's own rule has two answers: the frames
 * are weighed on the spot, or a scale under the hive has done it. */
const LOOK_INTO_HIVE: ActContract = {
  act: 'example.own:act.look_into_hive',
  label: 'Look into a hive',
  values: {
    hive: 'the hive',
    weight: 'the weight',
    scale: 'which scale',
    calm: 'how calm they are',
  },
  always: [
    {
      id: 'core',
      label: 'Looking into a hive',
      needs: [
        { value: 'hive', refusal: 'example.noHive' },
        { value: 'weight', refusal: 'example.noWeight' },
      ],
      shows: [
        { value: 'hive', must: true },
        {
          value: 'calm',
          must: false,
          empty: 'nobody looked',
          usedBy: 'core',
        },
      ],
    },
  ],
  choices: [
    {
      id: 'weighed',
      label: 'How a hive is weighed',
      width: 'recordType',
      answers: [
        {
          id: 'byHand',
          label: 'by hand',
          shows: [{ value: 'weight', must: true }],
        },
        {
          id: 'byScale',
          label: 'by a scale',
          needs: [{ value: 'scale', refusal: 'example.noScale' }],
          shows: [{ value: 'scale', must: true }],
          fills: [
            {
              value: 'weight',
              with: 'readScale',
              from: ['scale'],
              mayFail: false,
            },
          ],
        },
      ],
    },
  ],
};

/** An act of lantern keepers with as many ways as an engine's: how the oil is
 * followed, whether a reason is wanted, one shed or several. */
const FILL_LANTERN: ActContract = {
  act: 'example.own:act.fill_lantern',
  label: 'Fill a lantern',
  values: {
    ...{ oil: 'the oil', much: 'how much', batch: 'the batch' },
    ...{ shed: 'the shed', why: 'the reason', day: 'the day' },
  },
  programs: ['pours', 'tips'],
  always: [
    {
      id: 'core',
      label: 'Filling a lantern',
      needs: [
        { value: 'oil', refusal: 'example.noOil' },
        { value: 'much', refusal: 'example.noAmount' },
        { value: 'shed', refusal: 'example.noShed' },
        { value: 'day', refusal: 'example.noDay' },
      ],
      shows: [
        { value: 'oil', must: true },
        { value: 'much', must: true },
      ],
      fills: [{ value: 'day', with: 'today', from: [], mayFail: false }],
    },
  ],
  choices: [
    {
      id: 'way',
      label: 'What is done',
      width: 'press',
      answers: [
        { id: 'in', label: 'fill', runs: ['pours'] },
        { id: 'out', label: 'empty', runs: ['tips'] },
      ],
    },
    {
      id: 'followed',
      label: 'How the oil is followed',
      width: 'item',
      after: 'oil',
      answers: [
        { id: 'none', label: 'not at all' },
        {
          id: 'batch',
          label: 'by batch',
          needs: [{ value: 'batch', refusal: 'example.noBatch' }],
          shows: [{ value: 'batch', must: true }],
        },
      ],
    },
    {
      id: 'sheds',
      label: 'How many sheds there are',
      width: 'company',
      answers: [
        {
          id: 'one',
          label: 'one',
          fills: [{ value: 'shed', with: 'theShed', from: [], mayFail: false }],
        },
        {
          id: 'several',
          label: 'several',
          shows: [{ value: 'shed', must: true }],
        },
      ],
    },
    {
      id: 'reason',
      label: 'Whether a reason is wanted',
      width: 'company',
      answers: [
        { id: 'never', label: 'never' },
        {
          id: 'maybe',
          label: 'as you like',
          shows: [
            {
              value: 'why',
              must: false,
              empty: 'nobody said why',
              usedBy: 'maybe',
            },
          ],
        },
        {
          id: 'always',
          label: 'always',
          needs: [{ value: 'why', refusal: 'example.noReason' }],
          shows: [{ value: 'why', must: true }],
        },
      ],
    },
  ],
};

test('two acts nobody ever made have no fault in any combination', () => {
  for (const act of [FILL_LANTERN, LOOK_INTO_HIVE])
    assert.deepEqual(checkAct(act).faults, [], act.label);
});

// ------------------------------------------------------- faults on purpose
type Copy = {
  -readonly [K in keyof Behavior]: Behavior[K] extends
    readonly (infer T)[] | undefined
    ? { -readonly [P in keyof T]: T[P] }[]
    : Behavior[K];
};
type Edit = (
  find: (choice: string | null, id: string) => Copy,
  act: { -readonly [K in keyof ActContract]: ActContract[K] },
) => void;
const broken = (act: ActContract, edit: Edit): ActContract => {
  const copy = structuredClone(act);
  edit((choice, id) => {
    const from =
      choice === null
        ? copy.always
        : copy.choices.find((c) => c.id === choice)!.answers;
    return from.find((b) => b.id === id) as unknown as Copy;
  }, copy);
  return copy;
};
const without = (b: Copy, list: 'shows' | 'fills' | 'needs', value: string) => {
  b[list] = (b[list] as { value: string }[]).filter(
    (x) => x.value !== value,
  ) as never;
};
const FAULTS: readonly [
  name: string,
  act: ActContract,
  fault: BehaviorFaultKind,
  value: string,
  edit: Edit,
][] = [
  [
    'the box of the batch is forgotten',
    FILL_LANTERN,
    'hidden must',
    'batch',
    (at) => without(at('followed', 'batch'), 'shows', 'batch'),
  ],
  [
    'nothing fills in the day any more',
    FILL_LANTERN,
    'hidden must',
    'day',
    (at) => without(at(null, 'core'), 'fills', 'day'),
  ],
  [
    'the scale does not give the weight',
    LOOK_INTO_HIVE,
    'hidden must',
    'weight',
    (at) => without(at('weighed', 'byScale'), 'fills', 'weight'),
  ],
  [
    'everybody is asked for a batch',
    FILL_LANTERN,
    'useless box',
    'batch',
    (at) => (at('followed', 'none').shows = [{ value: 'batch', must: false }]),
  ],
  [
    'an empty box that means nothing',
    FILL_LANTERN,
    'useless box',
    'why',
    (at) => delete at('reason', 'maybe').shows![0]!.empty,
  ],
  [
    'the scale is asked for by hand too',
    LOOK_INTO_HIVE,
    'useless box',
    'scale',
    (at) => at('weighed', 'byHand').shows!.push({ value: 'scale', must: true }),
  ],
  [
    'the reason does not say it is a must',
    FILL_LANTERN,
    'unmarked must',
    'why',
    (at) => (at('reason', 'always').shows![0]!.must = false),
  ],
  [
    'nor the weight',
    LOOK_INTO_HIVE,
    'unmarked must',
    'weight',
    (at) => (at('weighed', 'byHand').shows![0]!.must = false),
  ],
  [
    'a batch is refused where it is needed',
    FILL_LANTERN,
    'dead end',
    'batch',
    (at) => (at('way', 'out').refuses = [{ value: 'batch', refusal: 'x' }]),
  ],
  [
    'the one shed is asked for as well',
    FILL_LANTERN,
    'dead end',
    'shed',
    (at) => (at('sheds', 'one').shows = [{ value: 'shed', must: true }]),
  ],
  [
    'the scale is refused where it weighs',
    LOOK_INTO_HIVE,
    'dead end',
    'scale',
    (at) =>
      (at('weighed', 'byScale').refuses = [{ value: 'scale', refusal: 'x' }]),
  ],
];
test('faults put in on purpose are noticed by their right name', async (t) => {
  for (const [name, act, fault, value, edit] of FAULTS)
    await t.test(`${act.label}: ${name}`, () => {
      const found = told(broken(act, edit));
      assert.ok(
        found.includes(`${fault}: ${value}`),
        `${fault}: ${value} is not in ${JSON.stringify(found)}`,
      );
    });
});

// ----------------------- the acts of the reader, and new ones of the same kind
const one = (id: string, more: Partial<Behavior> = {}): Behavior => ({
  ...{ id, label: id },
  ...more,
});
const pick = (
  id: string,
  answers: Behavior[],
  more: Partial<BehaviorChoice> = {},
): BehaviorChoice => ({
  ...{ id, label: id, width: 'company', answers },
  ...more,
});
const need = (value: string, more = {}) => ({
  ...{ value, refusal: `lantern.${value}` },
  ...more,
});
const box = (value: string, more = {}) => ({ value, must: true, ...more });
const fill = (value: string, from: string[], more = {}) => ({
  ...{ value, with: `the ${value}`, from, mayFail: false },
  ...more,
});
const act = (
  always: Behavior[],
  choices: BehaviorChoice[] = [],
  more: Partial<ActContract> = {},
): ActContract => ({
  act: 'light',
  label: 'light',
  values: Object.fromEntries(
    ['oil', 'wick', 'place', 'day', 'photo', 'reason'].map((v) => [
      v,
      `the ${v}`,
    ]),
  ),
  ...{ always, choices },
  ...more,
});

const READER: readonly (readonly [
  name: string,
  right: ActContract,
  wrong: ActContract,
  fault: string,
])[] = [
  [
    'B1: two fillers wait for each other',
    act([
      one('core', {
        needs: [need('oil'), need('wick')],
        shows: [box('oil')],
        fills: [fill('wick', ['oil'])],
      }),
    ]),
    act([
      one('core', {
        needs: [need('oil'), need('wick')],
        fills: [fill('oil', ['wick']), fill('wick', ['oil'])],
      }),
    ]),
    'hidden must: oil',
  ],
  [
    'B1: a filler that may find nothing, and a box that only says what empty means',
    act([
      one('core', {
        needs: [need('place')],
        shows: [box('place')],
        fills: [fill('place', [], { mayFail: true, whenEmpty: true })],
      }),
    ]),
    act([
      one('core', {
        needs: [need('place')],
        shows: [box('place', { must: false, empty: 'the one place' })],
        fills: [fill('place', [], { mayFail: true, whenEmpty: true })],
      }),
    ]),
    'hidden must: place',
  ],
  [
    'B2: filled in by one answer and refused by another',
    act(
      [one('core', { fills: [fill('day', [])] })],
      [pick('week', [one('open'), one('closed')])],
    ),
    act(
      [one('core', { fills: [fill('day', [])] })],
      [
        pick('week', [
          one('open'),
          one('closed', {
            refuses: [{ value: 'day', refusal: 'lantern.closed' }],
          }),
        ]),
      ],
    ),
    'dead end: day',
  ],
  [
    'a box nothing uses, with words for an empty one',
    act([
      one('core', {
        needs: [need('oil')],
        shows: [
          box('oil'),
          box('photo', { must: false, empty: 'none', usedBy: 'core' }),
        ],
      }),
    ]),
    act([
      one('core', {
        needs: [need('oil')],
        shows: [box('oil'), box('photo', { must: false, empty: 'none' })],
      }),
    ]),
    'useless box: photo',
  ],
  [
    'a must that hangs on a number: a reason is needed above 100',
    act([
      one('core', {
        needs: [
          need('oil'),
          need('reason', { neededWhen: [{ value: 'oil', above: '100' }] }),
        ],
        shows: [
          box('oil'),
          box('reason', {
            must: false,
            empty: 'nobody said why',
            mustWhen: [{ value: 'oil', above: '100' }],
            usedBy: 'core',
          }),
        ],
      }),
    ]),
    act([
      one('core', {
        needs: [
          need('oil'),
          need('reason', { neededWhen: [{ value: 'oil', above: '100' }] }),
        ],
        shows: [box('oil')],
      }),
    ]),
    'hidden must: reason',
  ],
  [
    'one answer wants more than the other allows',
    act(
      [one('core', { needs: [need('oil')], shows: [box('oil')] })],
      [
        pick('size', [one('big', { needs: [need('oil', { atLeast: '40' })] })]),
        pick('lamp', [
          one('small', { needs: [need('oil', { atMost: '50' })] }),
        ]),
      ],
    ),
    act(
      [one('core', { needs: [need('oil')], shows: [box('oil')] })],
      [
        pick('size', [
          one('big', { needs: [need('oil', { atLeast: '100' })] }),
        ]),
        pick('lamp', [
          one('small', { needs: [need('oil', { atMost: '50' })] }),
        ]),
      ],
    ),
    'dead end: oil',
  ],
  [
    'B3: two questions wait for each other',
    act(
      [
        one('core', {
          needs: [need('oil'), need('wick')],
          shows: [box('oil')],
        }),
      ],
      [
        pick('wickHow', [one('c', { shows: [box('wick')] })], {
          after: 'oil',
        }),
      ],
    ),
    act(
      [one('core', { needs: [need('oil'), need('wick')] })],
      [
        pick(
          'oilHow',
          [
            one('a', { shows: [box('oil')] }),
            one('b', { shows: [box('oil')] }),
          ],
          { after: 'wick' },
        ),
        pick(
          'wickHow',
          [
            one('c', { shows: [box('wick')] }),
            one('d', { shows: [box('wick')] }),
          ],
          { after: 'oil' },
        ),
      ],
    ),
    'dead end: -',
  ],
  [
    'who may see the box',
    act(
      [
        one('core', {
          needs: [need('oil')],
          shows: [box('oil', { right: 'see.oil' })],
        }),
      ],
      [],
      { rights: [{ permissionId: 'see.oil', to: 'inside' }] },
    ),
    act([
      one('core', {
        needs: [need('oil')],
        shows: [box('oil', { right: 'see.oil' })],
      }),
    ]),
    'hidden must: oil',
  ],
  [
    'code that is not there',
    act([one('core', { runs: ['burns'] })], [], { programs: ['burns'] }),
    act([one('core', { runs: ['nothing.like.it'] })], [], {
      programs: ['burns'],
    }),
    'no program: -',
  ],
  [
    'two companies in one act, and each answers for itself',
    act(
      [one('core')],
      [
        pick(
          'batch',
          [
            one('on', { needs: [need('wick')], shows: [box('wick')] }),
            one('off'),
          ],
          { sides: ['from', 'to'] },
        ),
      ],
    ),
    act(
      [one('core')],
      [
        pick(
          'batch',
          [
            one('on', { needs: [need('wick')], shows: [box('wick')] }),
            one('off', {
              refuses: [{ value: 'wick', refusal: 'lantern.noBatch' }],
            }),
          ],
          { sides: ['from', 'to'] },
        ),
      ],
    ),
    'dead end: wick',
  ],
  // New ones.
  [
    'new: a filler works from a value that nobody gives',
    act([
      one('core', {
        needs: [need('wick')],
        shows: [
          box('oil', { must: false, empty: 'as last time', usedBy: 'core' }),
        ],
        fills: [fill('wick', ['oil'])],
      }),
    ]),
    act([
      one('core', { needs: [need('wick')], fills: [fill('wick', ['oil'])] }),
    ]),
    'hidden must: wick',
  ],
  [
    'new: the reason is needed from 100 on, and its box says so only above 100',
    act([
      one('core', {
        needs: [
          need('oil'),
          need('reason', { neededWhen: [{ value: 'oil', atLeast: '100' }] }),
        ],
        shows: [
          box('oil'),
          box('reason', {
            must: false,
            empty: 'nobody said why',
            mustWhen: [{ value: 'oil', atLeast: '100.0' }],
            usedBy: 'core',
          }),
        ],
      }),
    ]),
    act([
      one('core', {
        needs: [
          need('oil'),
          need('reason', { neededWhen: [{ value: 'oil', atLeast: '100' }] }),
        ],
        shows: [
          box('oil'),
          box('reason', {
            must: false,
            empty: 'nobody said why',
            mustWhen: [{ value: 'oil', above: '100' }],
            usedBy: 'core',
          }),
        ],
      }),
    ]),
    'unmarked must: reason',
  ],
  [
    'new: a batch is needed above 10, and the company takes none',
    act(
      [
        one('core', {
          needs: [
            need('oil', { atMost: '10' }),
            need('wick', { neededWhen: [{ value: 'oil', above: '10' }] }),
          ],
          shows: [box('oil')],
        }),
      ],
      [
        pick('batch', [
          one('off', { refuses: [{ value: 'wick', refusal: 'no' }] }),
        ]),
      ],
    ),
    act(
      [
        one('core', {
          needs: [
            need('oil'),
            need('wick', { neededWhen: [{ value: 'oil', above: '10' }] }),
          ],
          shows: [box('oil')],
        }),
      ],
      [
        pick('batch', [
          one('off', { refuses: [{ value: 'wick', refusal: 'no' }] }),
        ]),
      ],
    ),
    'dead end: wick',
  ],
  [
    'new: what uses the box is another answer than the one that shows it',
    act(
      [one('core')],
      [
        pick('look', [
          one('yes', {
            shows: [
              box('photo', { must: false, empty: 'none', usedBy: 'yes' }),
            ],
          }),
          one('no'),
        ]),
      ],
    ),
    act(
      [one('core')],
      [
        pick('look', [
          one('yes', {
            shows: [box('photo', { must: false, empty: 'none', usedBy: 'no' })],
          }),
          one('no'),
        ]),
      ],
    ),
    'useless box: photo',
  ],
];
test('the acts of the reader and new ones: the good one passes, the wrong one is told by its name', async (t) => {
  for (const [name, right, wrong, fault] of READER)
    await t.test(name, () => {
      assert.deepEqual(told(right), []);
      const found = told(wrong);
      assert.ok(found.includes(fault), JSON.stringify(checkAct(wrong).faults));
    });
});

test('B4: a value that is filled in on another page is a set-up and no hidden must', () => {
  const calendar = (value: ActContract['values'][string]) =>
    act([one('core', { needs: [need('days')] })], [], {
      values: { days: value },
    });
  assert.deepEqual(told(calendar('the calendar')), ['hidden must: days']);
  // The page and the right are asked for by the check between blocks
  // (`setup-check.test.ts`).
  assert.deepEqual(
    told(
      calendar({
        ...{ label: 'the calendar', is: 'setUp', page: 'Days and hours' },
        permissionId: 'keep.calendar',
      }),
    ),
    [],
  );
});

test('where the fault stands is told in its smallest form, numbers too', () => {
  const [, , wrong] = READER.find(([name]) => name.includes('above 10,'))!;
  const [fault] = checkAct(wrong).faults.filter((f) => f.fault === 'dead end');
  assert.match(fault!.says, /^With the oil: above 10: /u);
  const [, , sides] = READER.find(([name]) => name.includes('two companies'))!;
  assert.deepEqual(
    checkAct(sides)
      .faults.filter((f) => f.fault === 'dead end')
      .map((f) => f.smallest),
    [{ 'batch@from': 'off', 'batch@to': 'on' }],
  );
});

test('what the check cannot see: these are missed, and only the press shows them', () => {
  const missed: [string, ActContract, Edit][] = [
    [
      'a filler that gives the wrong thing',
      FILL_LANTERN,
      (at) => (at(null, 'core').fills![0]!.with = 'yesterday'),
    ],
    [
      'a must that is filled and declared by nobody',
      FILL_LANTERN,
      (at) => without(at(null, 'core'), 'needs', 'day'),
    ],
    [
      'the wrong code behind a button',
      FILL_LANTERN,
      (at) => (at('way', 'in').runs = ['tips'] as never),
    ],
    [
      'an impossible pair that is possible',
      FILL_LANTERN,
      (_, copy) =>
        (copy.impossible = [{ when: { sheds: ['one'] }, because: 'not so' }]),
    ],
  ];
  for (const [name, contract, edit] of missed)
    assert.deepEqual(told(broken(contract, edit)), [], name);
});

test('a choice that waits for a value is refused where that value waits for the choice', () => {
  const late = (after: string) =>
    told(
      broken(LOOK_INTO_HIVE, (_, copy) =>
        Object.assign(copy.choices[0]!, { after }),
      ),
    );
  assert.deepEqual(late('hive'), []);
  assert.deepEqual(late('weight'), ['dead end: -']);
  assert.deepEqual(
    late('calm'),
    ['not checked: -'],
    'the act can do without it',
  );
});

test('two answers to one choice, and what cannot be read, are told and never passed over', () => {
  assert.deepEqual(
    told(FILL_LANTERN, { chosen: { sheds: ['one', 'several'] } }),
    ['dead end: -'],
  );
  assert.deepEqual(
    told({
      ...FILL_LANTERN,
      choices: [...FILL_LANTERN.choices, FILL_LANTERN.choices[0]!],
    })[0],
    'dead end: -',
  );
  for (const composition of [
    { chosen: { sheds: 'colour' } },
    { chosen: { colour: 'red' } },
    {
      own: [one('x', { needs: [need('oil', { when: { nobody: ['a'] } })] })],
    },
    {
      own: [
        one('x', {
          needs: [
            need('oil', { neededWhen: [{ value: 'much', above: 'a lot' }] }),
          ],
        }),
      ],
    },
    { own: [one('x', { fills: [fill('oil', ['moon'])] })] },
  ])
    assert.deepEqual(
      told(FILL_LANTERN, composition),
      ['not checked: -'],
      JSON.stringify(composition),
    );
  assert.ok(told(FILL_LANTERN, {}, 1).some((f) => f.startsWith('not checked')));
  // A program is named and the engine never said which ones it has.
  const { programs, ...silent } = FILL_LANTERN;
  assert.equal(programs?.length, 2);
  assert.deepEqual(told(silent), ['not checked: -', 'not checked: -']);
});

test('numbers are compared as they are written, not as a computer rounds them', () => {
  assert.equal(sizeOf('0.1', '0.10'), 0);
  assert.equal(sizeOf('-0.5', '0'), -1);
  assert.equal(
    sizeOf('9007199254740993', '9007199254740992'),
    1,
    'one more than a number can hold',
  );
});

// ------------------------------------------------- exact, not a sample
/** Written the slow way, from the words of the brief: every combination of ALL
 * choices, every rule asked again for each. */
function bySlowHand(act: ActContract): Set<string> {
  const found = new Set<string>();
  let all: Record<string, string>[] = [{}];
  for (const c of act.choices)
    all = all.flatMap((x) => c.answers.map((a) => ({ ...x, [c.id]: a.id })));
  const fits = (
    x: Record<string, string>,
    when: Readonly<Record<string, readonly string[]>> = {},
  ) => Object.entries(when).every(([c, a]) => a.includes(x[c]!));
  for (const x of all) {
    if (act.impossible!.some((i) => fits(x, i.when))) continue;
    const on = [
      ...act.always,
      ...act.choices.map((c) => c.answers.find((a) => a.id === x[c.id])!),
    ];
    for (const v of Object.keys(act.values)) {
      const held = <T extends { readonly value: string }>(
        pick: (b: Behavior) => readonly (T & {
          readonly when?: Readonly<Record<string, readonly string[]>>;
        })[],
      ) => on.flatMap(pick).filter((r) => r.value === v && fits(x, r.when));
      const needs = held((b) => b.needs ?? []);
      const no = held((b) => b.refuses ?? []).length > 0;
      const boxes = held((b) => b.shows ?? []);
      const fills = held((b) => b.fills ?? []);
      const always = fills.filter((f) => !f.whenEmpty);
      const gives = fills.some((f) => !f.mayFail);
      const must = boxes.some((b) => b.must);
      if (needs.length && no) found.add(`dead end: ${v}`);
      if (no && always.length) found.add(`dead end: ${v}`);
      if (boxes.length && always.length) found.add(`dead end: ${v}`);
      if (new Set(always.map((f) => f.with)).size > 1)
        found.add(`dead end: ${v}`);
      for (const low of needs)
        for (const high of needs)
          if (Number(low.atLeast ?? 0) > Number(high.atMost ?? 99))
            found.add(`dead end: ${v}`);
      if (needs.length && !gives && !must)
        found.add(
          boxes.length && !fills.length
            ? `unmarked must: ${v}`
            : `hidden must: ${v}`,
        );
      if (boxes.length && !needs.length && !always.length) {
        const spare = fills.length > 0;
        const used = boxes.some((b) => on.some(({ id }) => id === b.usedBy));
        if (no || (!spare && (must || !used || boxes.every((b) => !b.empty))))
          found.add(`useless box: ${v}`);
      }
    }
  }
  return found;
}
test('it answers as a full listing does, on 4,000 made-up acts from a fixed seed', () => {
  let seed = 20261230;
  const dice = (n: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  let faulty = 0;
  for (let n = 0; n < 4000; n++) {
    const choices = Array.from({ length: 1 + dice(5) }, (_, i) => ({
      id: `c${String(i)}`,
      answers: 2 + dice(2),
    }));
    const when = (some: number) => {
      const on: Record<string, string[]> = {};
      for (let k = 0; k < some; k++) {
        const c = choices[dice(choices.length)]!;
        on[c.id] = Array.from({ length: c.answers }, (_, a) => `a${String(a)}`)
          .filter(() => dice(2))
          .slice(0, 2);
        if (!on[c.id]!.length) on[c.id] = ['a0'];
      }
      return on;
    };
    const values = ['v0', 'v1'];
    const some = <T>(make: () => T): T[] =>
      Array.from({ length: dice(3) === 0 ? 1 : 0 }, make);
    const behavior = (id: string): Behavior => ({
      id,
      label: id + String(dice(1e6)),
      needs: some(() => ({
        value: values[dice(2)]!,
        refusal: 'r',
        when: when(dice(2)),
        ...(dice(4) === 0 && { atLeast: String(dice(9)) }),
        ...(dice(4) === 0 && { atMost: String(dice(9)) }),
      })),
      shows: some(() => ({
        value: values[dice(2)]!,
        must: dice(2) === 0,
        when: when(dice(2)),
        ...(dice(2) && { empty: 'e' }),
        ...(dice(3) && { usedBy: ['always', 'a0', 'a1'][dice(3)]! }),
      })),
      fills: some(() => ({
        value: values[dice(2)]!,
        with: `f${String(dice(2))}`,
        from: [],
        mayFail: dice(3) === 0,
        when: when(dice(2)),
        ...(dice(3) === 0 && { whenEmpty: true as const }),
      })),
      refuses:
        dice(4) === 0
          ? some(() => ({
              value: values[dice(2)]!,
              refusal: 'r',
              when: when(dice(2)),
            }))
          : [],
    });
    const act: ActContract = {
      act: 'made.up',
      label: 'made up',
      values: { v0: 'v0', v1: 'v1' },
      always: [behavior('always')],
      choices: choices.map((c) => ({
        id: c.id,
        label: c.id,
        width: 'company',
        answers: Array.from({ length: c.answers }, (_, a) =>
          behavior(`a${String(a)}`),
        ),
      })),
      impossible: Array.from({ length: dice(3) }, () => ({
        when: when(1 + dice(2)),
        because: 'so',
      })),
    };
    const mine = checkAct(act).faults;
    // A made-up act may forbid everything: that is told, and nothing else is.
    if (mine.some((f) => f.fault === 'not checked')) {
      assert.deepEqual([...bySlowHand(act)], []);
      continue;
    }
    const names = new Set(mine.map((f) => `${f.fault}: ${f.value!}`));
    assert.deepEqual(
      [...names].sort(),
      [...bySlowHand(act)].sort(),
      JSON.stringify(act),
    );
    faulty += names.size ? 1 : 0;
    // The smallest combination is enough by itself: with it the fault stands.
    for (const f of mine.slice(0, 2)) {
      const again = checkAct(
        { ...act, impossible: act.impossible! },
        { chosen: f.smallest },
      );
      const [combinations] = again.faults.filter(
        (x) =>
          x.fault === f.fault &&
          x.value === f.value &&
          x.says.endsWith(f.says.slice(f.says.lastIndexOf(': ') + 2)),
      );
      assert.ok(combinations, JSON.stringify([f, act]));
      assert.deepEqual(
        combinations.smallest,
        {},
        'nothing more is needed for it',
      );
    }
  }
  assert.ok(faulty > 2000, `${String(faulty)} of them had a fault`);
});

// ------------------------------------------------------------ at the press
test('a press has to agree with this choice, this box and this refusal', async () => {
  const chosen = { weighed: 'byHand' };
  const given = { hive: 'H1' };
  const no = { value: 'weight', code: 'example.noWeight' };
  const actual = (reply: typeof no | null) =>
    assertActPress(LOOK_INTO_HIVE, chosen, given, reply);
  await actual(no);
  await assert.rejects(actual(null), /accepted a press/u);
  await assert.rejects(
    actual({ ...no, value: 'scale' }),
    /refused scale without a matching declaration/u,
    'the same refusal was accepted for a different box',
  );
  await assert.rejects(
    actual({ ...no, code: 'example.noWeightLater' }),
    /refused weight without a matching declaration/u,
  );
  await assert.rejects(
    assertActPress(LOOK_INTO_HIVE, {}, given, no),
    /not answered/u,
  );
  const weighed = (reply: typeof no | null) =>
    assertActPress(
      LOOK_INTO_HIVE,
      { weighed: 'byScale' },
      { ...given, scale: 'S1' },
      reply,
      { readScale: () => '31.5' },
    );
  await weighed(null);
  await assert.rejects(
    weighed(no),
    /refused weight without a matching declaration/u,
  );
});

test('an act nobody knows runs from its declarations: filled, refused by name, never otherwise', async () => {
  const fillers = { readScale: () => '31.5' };
  assert.deepEqual(
    await completeAct(
      LOOK_INTO_HIVE,
      { weighed: 'byScale' },
      { hive: 'H1', scale: 'S1' },
      fillers,
    ),
    {
      hive: 'H1',
      scale: 'S1',
      weight: '31.5',
    },
  );
  const refusal = (code: string, value: string) => (error: unknown) =>
    error instanceof BehaviorRefusal &&
    error.code === code &&
    error.value === value;
  await assert.rejects(
    completeAct(LOOK_INTO_HIVE, { weighed: 'byHand' }, { hive: 'H1' }, fillers),
    refusal('example.noWeight', 'weight'),
  );
  await assert.rejects(
    completeAct(
      LOOK_INTO_HIVE,
      { weighed: 'byHand' },
      { hive: 'H1', weight: '3', scale: 'S1' },
      fillers,
    ),
    refusal('behavior.noSuchBox', 'scale'),
  );
  await assert.rejects(
    completeAct(
      LOOK_INTO_HIVE,
      { weighed: 'byScale' },
      { hive: 'H1', scale: 'S1', weight: '9' },
      fillers,
    ),
    refusal('behavior.filledAlready', 'weight'),
  );
  // What would be filled in anyway is taken without a word.
  await completeAct(
    LOOK_INTO_HIVE,
    { weighed: 'byScale' },
    { hive: 'H1', scale: 'S1', weight: '31.5' },
    fillers,
  );
  const held = heldBehaviors(LOOK_INTO_HIVE, { weighed: 'byHand' });
  assert.throws(
    () => demand(LOOK_INTO_HIVE, held, 'scale', null),
    /nothing declares it/u,
  );
  assert.throws(() => heldBehaviors(LOOK_INTO_HIVE, {}), /not answered/u);
});

test('at the press a must hangs on what was given, bounds are kept, and what is filled in and not taken is refused', async () => {
  const hangs = act([
    one('core', {
      needs: [
        need('oil', { atMost: '500' }),
        need('reason', { neededWhen: [{ value: 'oil', above: '100' }] }),
      ],
      shows: [box('oil'), box('reason', { must: false, empty: 'nothing' })],
    }),
  ]);
  const given = (values: Record<string, unknown>) =>
    completeAct(hangs, {}, values, {});
  assert.deepEqual(await given({ oil: '100' }), { oil: '100' });
  await assert.rejects(given({ oil: '100.01' }), { value: 'reason' });
  await assert.rejects(given({ oil: '501', reason: 'much' }), { value: 'oil' });
  assert.deepEqual(await given({ oil: '101', reason: 'much' }), {
    oil: '101',
    reason: 'much',
  });
  const [, , closed] = READER.find(([name]) => name.startsWith('B2'))!;
  await assert.rejects(
    completeAct(closed, { week: 'closed' }, {}, { 'the day': () => 'today' }),
    { code: 'lantern.closed' },
  );
});

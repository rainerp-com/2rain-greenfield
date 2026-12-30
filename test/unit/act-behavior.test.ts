/**
 * BEHAVE-1: the check of `act-behavior.ts` is exact, finds faults put in on
 * purpose by their right name, and needs to know nothing about a type or a rule
 * a company makes up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BehaviorRefusal,
  checkAct,
  completeAct,
  demand,
  heldBehaviors,
  type ActContract,
  type Behavior,
  type BehaviorFaultKind,
} from '../../packages/canonical-model/src/act-behavior.js';
import { ownBehaviors } from '../../packages/canonical-model/src/act-behavior-own.js';
import {
  MAKE_BOOKING,
  MAKE_BOOKING_RUNS,
  MAKE_BOOKING_TODAY,
} from '../../packages/postgres-provider/src/booking-make-behavior.js';
import {
  CORRECT_STOCK,
  CORRECT_STOCK_RUNS,
  CORRECT_STOCK_TODAY,
} from '../../packages/postgres-provider/src/stock-correct-behavior.js';

const told = (
  contract: ActContract,
  ...rest: [Parameters<typeof checkAct>[1]?, number?]
) =>
  checkAct(contract, ...rest).faults.map(
    (f) => `${f.fault}: ${f.value ?? '-'}`,
  );

// ------------------------------------------------ the act nobody ever made
const W = 'example.own:field.';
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
        { value: 'calm', must: false, empty: 'nobody looked' },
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
          fills: [{ value: 'weight', with: 'readScale' }],
        },
      ],
    },
  ],
};

test('both acts, taken apart, have no fault in any combination', () => {
  for (const act of [CORRECT_STOCK, MAKE_BOOKING, LOOK_INTO_HIVE])
    assert.deepEqual(checkAct(act).faults, [], act.label);
});

test('the dead end of today is found from the declarations alone, in its smallest form', () => {
  const { faults } = checkAct(CORRECT_STOCK_TODAY);
  const dead = faults.filter(
    (f) => f.fault === 'dead end' && f.value === 'number',
  );
  assert.deepEqual(
    dead.map((f) => f.smallest),
    [
      { itemFollowed: 'batch', numbersHere: 'off' },
      { itemFollowed: 'unit', numbersHere: 'off' },
    ],
  );
  const kinds = new Set(faults.map((f) => `${f.fault}: ${f.value!}`));
  assert.deepEqual([...kinds].sort(), [
    'dead end: number',
    'hidden must: unitCost',
    'unmarked must: fromPlace',
    'unmarked must: number',
    'unmarked must: reasonCode',
    'unmarked must: reasonNarrative',
    'unmarked must: toPlace',
    'useless box: fromPlace',
    'useless box: number',
    'useless box: toPlace',
  ]);
  assert.deepEqual(checkAct(MAKE_BOOKING_TODAY).faults, []);
});

test('every piece of code a behavior names exists, and none is left over', () => {
  for (const [act, runs] of [
    [CORRECT_STOCK, CORRECT_STOCK_RUNS],
    [MAKE_BOOKING, MAKE_BOOKING_RUNS],
  ] as const) {
    const named = [
      ...act.always,
      ...act.choices.flatMap((c) => c.answers),
    ].flatMap((b) => b.runs ?? []);
    assert.deepEqual([...new Set(named)].sort(), [...runs].sort());
  }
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
  act: ActContract & { impossible?: unknown },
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
  // Hidden must.
  [
    'the box of the batch is forgotten',
    CORRECT_STOCK,
    'hidden must',
    'number',
    (at) => without(at('followed', 'batch'), 'shows', 'number'),
  ],
  [
    'nothing fills the unit any more',
    CORRECT_STOCK,
    'hidden must',
    'unit',
    (at) => without(at(null, 'core'), 'fills', 'unit'),
  ],
  [
    'a fixed length forgets the end',
    MAKE_BOOKING,
    'hidden must',
    'end',
    (at) => without(at('ends', 'length'), 'fills', 'end'),
  ],
  [
    'the scale does not give the weight',
    LOOK_INTO_HIVE,
    'hidden must',
    'weight',
    (at) => without(at('weighed', 'byScale'), 'fills', 'weight'),
  ],
  // Useless box.
  [
    'everybody is asked for a number',
    CORRECT_STOCK,
    'useless box',
    'number',
    (at) =>
      (at('followed', 'none').shows = [
        ...at('followed', 'none').shows!,
        { value: 'number', must: false },
      ]),
  ],
  [
    'an empty box that means nothing',
    CORRECT_STOCK,
    'useless box',
    'reasonNarrative',
    (at) =>
      delete at('reason', 'codeAndMaybeMore').shows!.find(
        (s) => s.value === 'reasonNarrative',
      )!.empty,
  ],
  [
    'a second thing is asked for',
    MAKE_BOOKING,
    'useless box',
    'deposit',
    (at, act) => {
      (act.values as Record<string, string>).deposit = 'the deposit';
      at('firm', 'later').shows = [{ value: 'deposit', must: true }];
    },
  ],
  [
    'the scale is asked for by hand too',
    LOOK_INTO_HIVE,
    'useless box',
    'scale',
    (at) => at('weighed', 'byHand').shows!.push({ value: 'scale', must: true }),
  ],
  // Unmarked must.
  [
    'the reason does not say it is a must',
    CORRECT_STOCK,
    'unmarked must',
    'reasonCode',
    (at) => (at('reason', 'code').shows![0]!.must = false),
  ],
  [
    'nor does the end',
    MAKE_BOOKING,
    'unmarked must',
    'end',
    (at) => (at('ends', 'asked').shows![0]!.must = false),
  ],
  [
    'nor how many',
    MAKE_BOOKING,
    'unmarked must',
    'quantity',
    (at) => (at('amount', 'asked').shows![0]!.must = false),
  ],
  [
    'nor the weight',
    LOOK_INTO_HIVE,
    'unmarked must',
    'weight',
    (at) => (at('weighed', 'byHand').shows![0]!.must = false),
  ],
  // Dead end.
  [
    'a number is refused where it is needed',
    CORRECT_STOCK,
    'dead end',
    'number',
    (at) =>
      (at('below', 'allowed').refuses = [{ value: 'number', refusal: 'x' }]),
  ],
  [
    'the one place is asked for as well',
    CORRECT_STOCK,
    'dead end',
    'place',
    (at) => (at('places', 'one').shows = [{ value: 'place', must: true }]),
  ],
  [
    'one thing, and how many is asked',
    MAKE_BOOKING,
    'dead end',
    'quantity',
    (at) => (at('kind', 'pool').fills = [{ value: 'quantity', with: 'all' }]),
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

test('what the check cannot see: these are missed, and only the real engine shows them', () => {
  const missed: [string, ActContract, Edit][] = [
    [
      'a filler that gives the wrong thing',
      CORRECT_STOCK,
      (at) => (at(null, 'core').fills![0]!.with = 'one'),
    ],
    [
      'a must that is filled and declared by nobody',
      CORRECT_STOCK,
      (at) => without(at(null, 'core'), 'needs', 'unit'),
    ],
    [
      'the wrong code behind a button',
      CORRECT_STOCK,
      (at) => (at('way', 'add').runs = ['leaves'] as never),
    ],
    [
      'an impossible pair that is possible',
      MAKE_BOOKING,
      (_, act) =>
        (act.impossible = [
          ...(act.impossible as []),
          { when: { ends: ['length'] }, because: 'not so' },
        ]),
    ],
  ];
  for (const [name, act, edit] of missed)
    assert.deepEqual(told(broken(act, edit)), [], name);
});

test('a choice that waits for a value is refused where that value waits for the choice', () => {
  const late = (after: string) =>
    told(
      broken(LOOK_INTO_HIVE, (_, act) =>
        Object.assign(act.choices[0]!, { after }),
      ),
    );
  assert.deepEqual(late('hive'), []);
  assert.deepEqual(
    late('weight'),
    ['not checked: -'],
    'the weight is asked for after the answer',
  );
  assert.deepEqual(
    late('calm'),
    ['not checked: -'],
    'the act can do without it',
  );
});

test('two answers to one choice, and a condition that cannot be read, are told', () => {
  assert.deepEqual(
    told(CORRECT_STOCK, { chosen: { followed: ['batch', 'unit'] } }),
    ['dead end: -'],
  );
  assert.deepEqual(
    told({
      ...CORRECT_STOCK,
      choices: [...CORRECT_STOCK.choices, CORRECT_STOCK.choices[0]!],
    })[0],
    'dead end: -',
  );
  assert.deepEqual(told(CORRECT_STOCK, { chosen: { followed: 'colour' } }), [
    'not checked: -',
  ]);
  assert.deepEqual(
    told(CORRECT_STOCK, {
      own: [
        {
          id: 'x',
          label: 'x',
          needs: [{ value: 'item', refusal: 'x', when: { nobody: ['a'] } }],
        },
      ],
    }),
    ['not checked: -'],
  );
  assert.deepEqual(
    told(CORRECT_STOCK, {}, 2).filter((f) => f.startsWith('not checked'))
      .length > 0,
    true,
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
      const need = on.some((b) =>
        b.needs?.some((r) => r.value === v && fits(x, r.when)),
      );
      const no = on.some((b) =>
        b.refuses?.some((r) => r.value === v && fits(x, r.when)),
      );
      const boxes = on
        .flatMap((b) => b.shows ?? [])
        .filter((r) => r.value === v && fits(x, r.when));
      const fills = on
        .flatMap((b) => b.fills ?? [])
        .filter((r) => r.value === v && fits(x, r.when));
      const sure = fills.filter((f) => !f.whenEmpty);
      if (need && no) found.add(`dead end: ${v}`);
      if (boxes.length && sure.length) found.add(`dead end: ${v}`);
      if (new Set(sure.map((f) => f.with)).size > 1)
        found.add(`dead end: ${v}`);
      if (need && !boxes.length && !fills.length)
        found.add(`hidden must: ${v}`);
      if (need && boxes.length && !fills.length && boxes.every((b) => !b.must))
        found.add(`unmarked must: ${v}`);
      if (boxes.length && !need && !sure.length) {
        const spare = fills.length > 0;
        if (
          no ||
          (!spare &&
            (boxes.some((b) => b.must) || boxes.every((b) => !b.empty)))
        )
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
      })),
      shows: some(() => ({
        value: values[dice(2)]!,
        must: dice(2) === 0,
        when: when(dice(2)),
        ...(dice(2) && { empty: 'e' }),
      })),
      fills: some(() => ({
        value: values[dice(2)]!,
        with: `f${String(dice(2))}`,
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

test('one company’s own boxes and code: a must on a box that may stay empty is reported', () => {
  const entity = 'example.own:entity.hive';
  const field = (id: string, label: string, presence: string) => ({
    fieldId: W + id,
    label,
    presence,
    entity: { targetId: entity },
    fieldType: { kind: 'exactDecimalFieldType', scale: 2 },
  });
  const fields = [
    field('frames', 'Frames', 'required'),
    field('empty_weight', 'Empty weight', 'optional'),
    field('honey', 'Honey', 'optional'),
  ];
  const block = (when: 'always' | 'whenEmpty', optional: boolean) => ({
    label: 'Honey in it',
    inputs: [
      { key: 'frames', label: 'Frames', type: 'integer' as const },
      {
        key: 'empty',
        label: 'Empty',
        type: 'integer' as const,
        ...(optional && { optional: true as const }),
      },
    ],
    uses: [
      {
        entityId: entity,
        inputs: [
          { port: 'frames', fieldId: `${W}frames` },
          { port: 'empty', fieldId: `${W}empty_weight` },
        ],
        sets: [{ port: 'honey', fieldId: `${W}honey`, when }],
        guards: [],
      },
    ],
  });
  const with_ = (b: ReturnType<typeof block>[]) => {
    const { own, values } = ownBehaviors(entity, fields, b);
    return told(LOOK_INTO_HIVE, { chosen: { weighed: 'byHand' }, own, values });
  };
  assert.deepEqual(with_([]), []);
  assert.deepEqual(with_([block('always', false)]), [
    `unmarked must: ${W}empty_weight`,
  ]);
  assert.deepEqual(with_([block('whenEmpty', true)]), []);
});

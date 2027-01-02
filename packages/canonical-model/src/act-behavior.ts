/**
 * SETUP-CHECK-1: the inside of an act, in the words of the one contract
 * (`config-contract.ts`), and the exact check that it can always be filled in.
 *
 * An ACT is one press. A CHOICE is a question with a closed list of answers, of
 * which exactly one holds. An answer is a BEHAVIOR: what it needs, which boxes it
 * shows, what it fills in, what it refuses and which code it runs. An engine
 * names its own choices, answers, values and refusals. Nothing here knows an
 * engine, a record type, a field or a trade, and nothing registers here.
 */
import type {
  ActRight,
  AnswersWhen,
  Box,
  Fill,
  Needed,
  Refused,
  ValueCase,
} from './config-contract.js';

/** How narrow the answer can be chosen. `press`: by the button itself. */
export type BehaviorWidth =
  'customer' | 'recordType' | 'company' | 'item' | 'press';

export interface Behavior {
  readonly id: string;
  readonly label: string;
  readonly needs?: readonly Needed[];
  readonly shows?: readonly Box[];
  readonly fills?: readonly Fill[];
  readonly refuses?: readonly Refused[];
  /** The code it runs, by the name under which its engine keeps it. */
  readonly runs?: readonly string[];
}
export interface BehaviorChoice {
  readonly id: string;
  /** The question, as a person would be asked it. */
  readonly label: string;
  readonly width: BehaviorWidth;
  /** The value that has to be known before the question can be answered at all:
   * how an item is followed, only once it is said which item. */
  readonly after?: string;
  /** It is not chosen for this act: the company's setting of this name is the
   * answer. An answer given beside it that says something else is a fault. */
  readonly setting?: string;
  /** The act has these sides at once (the company it leaves, the one it goes
   * to), and the question is answered for each: `followed@to`. */
  readonly sides?: readonly string[];
  readonly answers: readonly Behavior[];
}
/** What a value of the act is; words alone: known only while it runs. */
export type ActValue =
  | string
  | { readonly label: string; readonly is: 'inAct' | 'file' }
  | {
      readonly label: string;
      readonly is: 'setUp';
      readonly page: string;
      readonly permissionId: string;
    };
export interface ActContract {
  readonly act: string;
  readonly label: string;
  readonly values: Readonly<Record<string, ActValue>>;
  /** Every right whoever presses it has to hold, the engine's own too. */
  readonly rights?: readonly ActRight[];
  /** The programs its engine has. Without the list a program that is named is
   * told as “not checked”. */
  readonly programs?: readonly string[];
  /** What holds whatever is chosen: the core of the act. */
  readonly always: readonly Behavior[];
  readonly choices: readonly BehaviorChoice[];
  /** What cannot be together, and what makes sure of it. */
  readonly impossible?: readonly {
    readonly when: AnswersWhen;
    readonly because: string;
  }[];
}
export const nameOfValue = (contract: ActContract, value: string): string => {
  const known = contract.values[value];
  return known === undefined
    ? value
    : typeof known === 'string'
      ? known
      : known.label;
};
const setUpOf = (value: ActValue | undefined) =>
  typeof value === 'object' && value.is === 'setUp' ? value : undefined;

export type BehaviorFaultKind =
  | 'hidden must'
  | 'useless box'
  | 'unmarked must'
  | 'dead end'
  /** It names a program its engine does not have. */
  | 'no program'
  /** Not a fault of the act but of what was handed in: it cannot be read, or
   * there is too much of it. Never passed over in silence. */
  | 'not checked';
export interface BehaviorFault {
  readonly fault: BehaviorFaultKind;
  readonly value: string | null;
  /** The fewest answers that bring it about, whatever else is chosen. */
  readonly smallest: Readonly<Record<string, string>>;
  /** In how many of the listed combinations it stands. */
  readonly combinations: number;
  readonly says: string;
}
export interface BehaviorCheck {
  readonly faults: readonly BehaviorFault[];
  /** All combinations there are, and how many had to be listed to know. */
  readonly combinations: number;
  readonly listed: number;
  readonly values: readonly {
    readonly value: string;
    readonly touchedBy: readonly string[];
    readonly listed: number;
  }[];
}

/** One company's own: its answers, its own boxes, its own code. */
export interface BehaviorComposition {
  /** An unanswered choice is checked with every answer. */
  readonly chosen?: Readonly<Record<string, string | readonly string[]>>;
  readonly own?: readonly Behavior[];
  readonly values?: Readonly<Record<string, ActValue>>;
}

/** Above this many combinations of ONE value nothing is listed and the check
 * says so as a fault. The largest shape measured: 1.6 million in 6 s. */
export const BEHAVIOR_LISTED_AT_MOST = 1_000_000;

type Kind = 'needs' | 'shows' | 'fills' | 'refuses';
interface Rule {
  readonly kind: Kind;
  readonly value: string;
  readonly on: ReadonlyMap<string, ReadonlySet<string>>;
  readonly by: string;
  readonly said: Partial<Needed & Box & Fill>;
}

const conditionOf = (
  when: AnswersWhen | undefined,
  home?: readonly [choice: string, answer: string],
): ReadonlyMap<string, ReadonlySet<string>> => {
  const on = new Map(
    Object.entries(when ?? {}).map(([c, answers]) => [c, new Set(answers)]),
  );
  if (home) {
    const own = on.get(home[0]);
    on.set(home[0], new Set(own && !own.has(home[1]) ? [] : [home[1]]));
  }
  return on;
};

function rulesOf(act: ActContract, own: readonly Behavior[]): Rule[] {
  const of = (b: Behavior, home?: readonly [string, string]): Rule[] =>
    (['needs', 'shows', 'fills', 'refuses'] as const).flatMap((kind) =>
      (b[kind] ?? []).map((said) => ({
        kind,
        value: said.value,
        on: conditionOf(said.when, home),
        by: b.label,
        said,
      })),
    );
  return [
    ...[...act.always, ...own].flatMap((b) => of(b)),
    ...act.choices.flatMap((c) =>
      c.answers.flatMap((a) => of(a, [c.id, a.id])),
    ),
  ];
}

interface Finding {
  readonly fault: Exclude<BehaviorFaultKind, 'not checked'>;
  readonly why: string;
}
/** What is known of the values besides their own rules, for one combination. */
interface Beside {
  readonly setUp: boolean;
  /** Rights whoever presses it holds. */
  readonly rights: ReadonlySet<string>;
  /** Something uses what is put in its box, though nothing needs it. */
  readonly used: boolean;
  /** Of this value: what fills it in has nothing to work from. */
  readonly starved: boolean;
}
/** The faults of one value, of the rules that hold for it. */
function findingsOf(
  name: string,
  rules: readonly Rule[],
  beside: Beside,
): Finding[] {
  const of = (kind: Kind) => rules.filter((r) => r.kind === kind);
  const by = (some: readonly Rule[]) =>
    [...new Set(some.map((r) => `“${r.by}”`))].join(' and ');
  const [needs, shows, refuses] = [of('needs'), of('shows'), of('refuses')];
  const fills = of('fills').filter((r) => !r.said.whenEmpty);
  const spare = of('fills').filter((r) => r.said.whenEmpty);
  /** Those that surely give something. */
  const sure = [...fills, ...spare].filter(
    (r) => !r.said.mayFail && !beside.starved,
  );
  const marked = shows.some((r) => r.said.must);
  const found: Finding[] = [];
  const add = (fault: Finding['fault'], why: string) =>
    found.push({ fault, why });
  if (needs.length && refuses.length)
    add(
      'dead end',
      `${by(needs)} cannot do without ${name}, and ${by(refuses)} refuses it`,
    );
  if (refuses.length && fills.length)
    add(
      'dead end',
      `${by(fills)} fills in ${name}, and ${by(refuses)} refuses it`,
    );
  if (needs.length && !sure.length && !marked) {
    if (beside.setUp) {
      // Its page asks for it: `config-check.ts` asks whether somebody can.
    } else if (beside.starved && fills.length + spare.length)
      add(
        'hidden must',
        `${by(needs)} cannot do without ${name}, and what fills it in waits for itself, or for a value that nobody gives`,
      );
    else if (fills.length + spare.length)
      add(
        'hidden must',
        `${by(needs)} cannot do without ${name}; ${by([...fills, ...spare])} may find nothing, and no box says that it is needed then`,
      );
    else if (!shows.length)
      add(
        'hidden must',
        `${by(needs)} cannot do without ${name}; no box in this act asks for it and nothing fills it in`,
      );
    else
      add(
        'unmarked must',
        `${by(needs)} cannot do without ${name}, and its box does not say so`,
      );
  }
  const hidden = shows.filter(
    (r) => r.said.right !== undefined && !beside.rights.has(r.said.right),
  );
  if (needs.length && !sure.length && hidden.length === shows.length && marked)
    add(
      'hidden must',
      `${by(needs)} cannot do without ${name}, and whoever may press this need not hold the right to see its box`,
    );
  if (shows.length && fills.length)
    add(
      'dead end',
      `${by(shows)} asks for ${name}, and ${by(fills)} fills it in: one of them is for nothing`,
    );
  if (fills.length > 1 && new Set(fills.map((r) => r.said.with)).size > 1)
    add('dead end', `${by(fills)} fill in ${name} each in its own way`);
  if (shows.length && !needs.length && !fills.length) {
    if (refuses.length)
      add(
        'useless box',
        `there is a box for ${name}, and ${by(refuses)} refuses what is put in it`,
      );
    else if (!spare.length && !beside.used)
      add(
        'useless box',
        `there is a box for ${name}, and nothing chosen uses it`,
      );
    else if (!spare.length && !marked && !shows.some((r) => r.said.empty))
      add(
        'useless box',
        `there is a box for ${name}, and nothing says what an empty one means`,
      );
    else if (marked && !spare.length)
      add(
        'useless box',
        `the box for ${name} says it has to be filled in, and nothing chosen needs it`,
      );
  }
  // One wants more than the other allows.
  const bound = (key: 'atLeast' | 'atMost') =>
    needs.filter((r) => r.said[key] !== undefined);
  for (const low of bound('atLeast'))
    for (const high of bound('atMost'))
      if (sizeOf(low.said.atLeast!, high.said.atMost!) > 0)
        add(
          'dead end',
          `${by([low])} wants at least ${low.said.atLeast!} for ${name}, and ${by([high])} allows at most ${high.said.atMost!}`,
        );
  return found;
}

const NUMBER = /^-?\d+(?:\.\d+)?$/u;
/** Which of two written numbers is the larger, exactly. */
export function sizeOf(one: string, other: string): number {
  const scale = Math.max(
    ...[one, other].map((text) => text.split('.')[1]?.length ?? 0),
  );
  const whole = (text: string) => {
    const [front = '0', back = ''] = text.split('.');
    return BigInt(front + back.padEnd(scale, '0'));
  };
  const [a, b] = [whole(one), whole(other)];
  return a < b ? -1 : a > b ? 1 : 0;
}

/** One of the places a value can be in, for the musts that hang on it. */
interface Cell {
  readonly id: string;
  readonly label: string;
  readonly empty?: true;
  /** Just this number, or somewhere after `after` and before `before`. */
  readonly at?: string;
  readonly after?: string;
  readonly before?: string;
  readonly text?: string;
}
/** Every place a value can be in that some case tells apart, and no other. */
function cellsOf(cases: readonly ValueCase[], more: readonly string[]): Cell[] {
  const empty: Cell = { id: 'empty', label: 'empty', empty: true };
  const texts = [...new Set(cases.flatMap((one) => one.oneOf ?? []))];
  const numbers = [
    ...new Set([
      ...cases.flatMap((one) =>
        [one.above, one.atLeast, one.atMost, one.below].filter(
          (n) => n !== undefined,
        ),
      ),
      ...more,
    ]),
  ].sort(sizeOf);
  if (texts.length)
    return [
      empty,
      ...texts.map((text) => ({ id: `= ${text}`, label: text, text })),
      { id: 'another', label: 'something else' },
    ];
  if (!numbers.length)
    return [empty, { id: 'another', label: 'something filled in' }];
  return [
    empty,
    {
      id: `< ${numbers[0]!}`,
      label: `below ${numbers[0]!}`,
      before: numbers[0]!,
    },
    ...numbers.flatMap((at, index): Cell[] => {
      const next = numbers[index + 1];
      return [
        { id: `= ${at}`, label: at, at },
        next === undefined
          ? { id: `> ${at}`, label: `above ${at}`, after: at }
          : {
              id: `${at} to ${next}`,
              label: `between ${at} and ${next}`,
              after: at,
              before: next,
            },
      ];
    }),
  ];
}
/** Whether a cell lies wholly in a case; a cell never lies half in one. */
function cellFits(cell: Cell, one: ValueCase): boolean {
  if (one.filled !== undefined && one.filled === (cell.empty === true))
    return false;
  if (one.oneOf && !(cell.text !== undefined && one.oneOf.includes(cell.text)))
    return false;
  const bounds = [one.above, one.atLeast, one.atMost, one.below];
  if (bounds.every((n) => n === undefined)) return true;
  if (cell.empty) return false;
  const low = cell.at ?? cell.after;
  const high = cell.at ?? cell.before;
  const exact = cell.at !== undefined;
  const over = (n: string, itself: boolean) =>
    low !== undefined &&
    (sizeOf(low, n) > 0 || (sizeOf(low, n) === 0 && (!exact || itself)));
  const under = (n: string, itself: boolean) =>
    high !== undefined &&
    (sizeOf(high, n) < 0 || (sizeOf(high, n) === 0 && (!exact || itself)));
  return (
    (one.above === undefined || over(one.above, false)) &&
    (one.atLeast === undefined || over(one.atLeast, true)) &&
    (one.atMost === undefined || under(one.atMost, true)) &&
    (one.below === undefined || under(one.below, false))
  );
}
const cellChoice = (value: string) => `the value ${value}`;
export const sideOf = (choice: string, side: string) => `${choice}@${side}`;

/**
 * The same act with choices alone: a question that has sides becomes one for
 * each side, and a value that a must hangs on becomes a question whose answers
 * are the places the value can be in. So numbers, sides and answers are walked
 * by one exact listing and not by three.
 */
function inChoices(
  contract: ActContract,
  own: readonly Behavior[],
  cannot: (says: string) => void,
): { readonly contract: ActContract; readonly own: readonly Behavior[] } {
  const sides = new Map(
    contract.choices.flatMap((c) =>
      c.sides?.length ? [[c.id, c.sides] as const] : [],
    ),
  );
  /** A condition on a question with sides holds where one side has it. */
  const spread = (when: AnswersWhen | undefined): AnswersWhen[] => {
    let all: AnswersWhen[] = [{}];
    for (const [choice, answers] of Object.entries(when ?? {})) {
      const names = sides.get(choice)?.map((s) => sideOf(choice, s)) ?? [
        choice,
      ];
      all = all.flatMap((one) =>
        names.map((name) => ({ ...one, [name]: answers })),
      );
    }
    return all;
  };
  const lines = [
    ...contract.always,
    ...own,
    ...contract.choices.flatMap((c) => c.answers),
  ];
  const cases = lines.flatMap((b) => [
    ...(b.needs ?? []).flatMap((n) => n.neededWhen ?? []),
    ...(b.shows ?? []).flatMap((s) => s.mustWhen ?? []),
  ]);
  const cells = new Map<string, Cell[]>();
  const bounds = lines.flatMap((b) => b.needs ?? []);
  for (const n of [
    ...cases.flatMap((c) => [c.above, c.atLeast, c.atMost, c.below]),
    ...bounds.flatMap((n) => [n.atLeast, n.atMost]),
  ])
    if (n !== undefined && !NUMBER.test(n)) {
      cannot(`“${n}” is no number.`);
      return { contract, own };
    }
  for (const value of new Set(cases.map((one) => one.value)))
    cells.set(
      value,
      cellsOf(
        cases.filter((one) => one.value === value),
        bounds
          .filter((n) => n.value === value)
          .flatMap((n) => [n.atLeast, n.atMost])
          .filter((n) => n !== undefined),
      ),
    );
  const under = (
    when: AnswersWhen,
    hangs: readonly ValueCase[] | undefined,
  ): AnswersWhen => {
    const on: Record<string, readonly string[]> = { ...when };
    for (const one of hangs ?? []) {
      const key = cellChoice(one.value);
      const fits = cells
        .get(one.value)!
        .filter((cell) => cellFits(cell, one))
        .map((cell) => cell.id);
      on[key] = on[key] ? on[key].filter((id) => fits.includes(id)) : fits;
    }
    return on;
  };
  const spreadBehavior = (b: Behavior): Behavior => ({
    ...b,
    needs: (b.needs ?? []).flatMap(({ neededWhen, ...n }) =>
      spread(n.when).map((when) => ({ ...n, when: under(when, neededWhen) })),
    ),
    shows: (b.shows ?? []).flatMap(({ mustWhen, ...s }) =>
      spread(s.when).flatMap((when) => [
        { ...s, when },
        ...(mustWhen
          ? [{ ...s, must: true, when: under(when, mustWhen) }]
          : []),
      ]),
    ),
    fills: (b.fills ?? []).flatMap((f) =>
      spread(f.when).map((when) => ({ ...f, when })),
    ),
    refuses: (b.refuses ?? []).flatMap((r) =>
      spread(r.when).map((when) => ({ ...r, when })),
    ),
  });
  const always = contract.always.map(spreadBehavior);
  const choices = contract.choices.flatMap((c): BehaviorChoice[] => {
    const answers = c.answers.map(spreadBehavior);
    return c.sides?.length
      ? c.sides.map((side) => ({
          ...c,
          id: sideOf(c.id, side),
          label: `${c.label} (${side})`,
          answers,
        }))
      : [{ ...c, answers }];
  });
  const never = (contract.impossible ?? []).flatMap((one) =>
    spread(one.when).map((when) => ({ ...one, when })),
  );
  // A value is not empty where it is needed, nor outside what it has to be
  // within: whoever gives it so is told, and gives another one.
  for (const [value, places] of cells)
    for (const { need, when } of [
      ...always.flatMap((b) =>
        (b.needs ?? []).map((need) => ({ need, when: need.when ?? {} })),
      ),
      ...choices.flatMap((c) =>
        c.answers.flatMap((a) =>
          (a.needs ?? []).map((need) => ({
            need,
            when: { ...need.when, [c.id]: [a.id] },
          })),
        ),
      ),
    ]) {
      if (need.value !== value) continue;
      const out = places
        .filter(
          (cell) =>
            cell.empty ||
            !cellFits(cell, {
              value,
              ...(need.atLeast === undefined ? {} : { atLeast: need.atLeast }),
              ...(need.atMost === undefined ? {} : { atMost: need.atMost }),
            }),
        )
        .map((cell) => cell.id);
      const key = cellChoice(value);
      never.push({
        when: {
          ...when,
          [key]: when[key] ? out.filter((id) => when[key]!.includes(id)) : out,
        },
        because: 'it is refused then, and another one is given',
      });
    }
  return {
    own: own.map(spreadBehavior),
    contract: {
      ...contract,
      always,
      choices: [
        ...choices,
        ...[...cells].map(([value, places]): BehaviorChoice => ({
          id: cellChoice(value),
          label: nameOfValue(contract, value),
          width: 'press',
          answers: places.map(({ id, label }) => ({ id, label })),
        })),
      ],
      impossible: never.filter(({ when }) =>
        Object.values(when).every((answers) => answers.length),
      ),
    },
  };
}

/** The values that somebody or something can give, of the rules that hold: a
 * box, or a filler whose own values can be given first. */
function canBegin(
  rules: readonly Rule[],
  values: Readonly<Record<string, ActValue>>,
): ReadonlySet<string> {
  const given = new Set(
    Object.keys(values).filter((value) => setUpOf(values[value])),
  );
  for (const r of rules) if (r.kind === 'shows') given.add(r.value);
  for (let grew = true; grew;) {
    grew = false;
    for (const r of rules)
      if (
        r.kind === 'fills' &&
        !given.has(r.value) &&
        r.said.from!.every((from) => given.has(from))
      ) {
        given.add(r.value);
        grew = true;
      }
  }
  return given;
}

/** Questions and values that wait for each other: nobody can begin. The least
 * set that can be known, from what is asked without any answer upwards. */
function neverKnown(
  choices: readonly BehaviorChoice[],
  rules: readonly Rule[],
): readonly BehaviorChoice[] {
  if (!choices.some((c) => c.after)) return [];
  const known = new Set<string>();
  const given = new Set<string>();
  const givers = rules.filter((r) => r.kind === 'shows' || r.kind === 'fills');
  for (let grew = true; grew;) {
    grew = false;
    for (const c of choices)
      if (!known.has(c.id) && (!c.after || given.has(c.after))) {
        known.add(c.id);
        grew = true;
      }
    for (const r of givers)
      if (
        !given.has(r.value) &&
        [...r.on.keys()].every((c) => known.has(c)) &&
        (r.said.from ?? []).every((v) => given.has(v))
      ) {
        given.add(r.value);
        grew = true;
      }
  }
  return choices.filter((c) => !known.has(c.id));
}

/** Choices as numbers: an odometer over the answers that differ for a value. */
interface Axis {
  readonly choice: string;
  /** Each class of answers no rule tells apart, by its first answer. */
  readonly classes: readonly (readonly string[])[];
}
const product = (axes: readonly Axis[]) =>
  axes.reduce((n, a) => n * a.classes.length, 1);
const smallestFirst = (n: number): number[] =>
  Array.from({ length: 2 ** n }, (_, i) => i).sort(
    (a, b) => bits(a) - bits(b) || a - b,
  );
const bits = (n: number) => n.toString(2).replaceAll('0', '').length;

/**
 * Exact, over every combination. A value's faults follow from the rules that name
 * the value; those follow from the choices the rules stand under; and which
 * answers can be together follows from `impossible`. So for one value only those
 * choices are listed: the ones its rules stand under, and every choice tied to
 * them by something impossible. A choice outside that set changes neither, and it
 * has an answer beside any of them, because what is impossible never ties it to
 * them (that each tied group has one at all is looked at first). Answers that no
 * rule and nothing impossible tells apart are listed once. Nothing is sampled.
 */
export function checkAct(
  stated: ActContract,
  composition: BehaviorComposition = {},
  atMost: number = BEHAVIOR_LISTED_AT_MOST,
): BehaviorCheck {
  const faults: BehaviorFault[] = [];
  let unread = false;
  const tell = (
    fault: BehaviorFaultKind,
    says: string,
    value: string | null = null,
  ) => faults.push({ fault, value, smallest: {}, combinations: 0, says });
  /** It cannot be read at all, so nothing else is said of it. */
  const cannot = (says: string, value: string | null = null) => {
    unread = true;
    tell('not checked', says, value);
  };
  const values = { ...stated.values, ...composition.values };
  const { contract, own } = inChoices(
    { ...stated, values },
    composition.own ?? [],
    cannot,
  );
  const answersOf = new Map<string, readonly Behavior[]>();
  for (const c of contract.choices) {
    if (answersOf.has(c.id))
      tell(
        'dead end',
        `“${c.label}” is asked twice: two answers would hold for ${c.id}.`,
      );
    if (
      !c.answers.length ||
      new Set(c.answers.map((a) => a.id)).size !== c.answers.length
    )
      cannot(`“${c.label}” has no answers, or one of them twice.`);
    answersOf.set(c.id, c.answers);
  }
  const sided = new Map(stated.choices.map((c) => [c.id, c.sides]));
  for (const [asked, picked] of Object.entries(composition.chosen ?? {}))
    // One answer to a question with sides is the answer for each of them.
    for (const id of sided.get(asked)?.map((s) => sideOf(asked, s)) ?? [
      asked,
    ]) {
      const [answers, some] = [answersOf.get(id), [picked].flat()];
      if (!answers) {
        cannot(`No choice is called ${id}.`);
        continue;
      }
      const held = answers.filter((a) => some.includes(a.id));
      if (held.length !== new Set(some).size || !some.length)
        cannot(`${id} has no answer ${some.join(' or ') || 'at all'}.`);
      else if (held.length > 1)
        tell(
          'dead end',
          `${held.map((a) => `“${a.label}”`).join(' and ')} both answer ${id}; only one can hold.`,
        );
      if (held.length) answersOf.set(id, held);
    }
  const act: ActContract = {
    ...contract,
    choices: contract.choices.map((c) => ({
      ...c,
      answers: answersOf.get(c.id)!,
    })),
  };
  const rules = rulesOf(act, own);
  const never = (contract.impossible ?? []).map((i) => conditionOf(i.when));
  const declared = new Map(
    contract.choices.map((c) => [c.id, new Set(c.answers.map((a) => a.id))]),
  );
  for (const on of [...rules.map((r) => r.on), ...never])
    for (const [c, answers] of on) {
      const known = declared.get(c);
      if (!known) cannot(`A condition names a choice there is not: ${c}.`);
      else
        for (const a of answers)
          if (!known.has(a))
            cannot(`A condition names an answer there is not: ${c} = ${a}.`);
    }
  const behaviors = [
    ...act.always,
    ...own,
    ...act.choices.flatMap((c) => c.answers),
  ];
  const named = new Set([
    ...rules.flatMap((r) => [r.value, ...(r.said.from ?? [])]),
    ...[...declared.keys()]
      .filter((c) => c.startsWith(cellChoice('')))
      .map((c) => c.slice(cellChoice('').length)),
  ]);
  for (const value of named)
    if (!(value in values))
      cannot(
        `“${rules.find((r) => r.value === value || r.said.from?.includes(value))?.by ?? act.label}” names a value nobody declared: ${value}.`,
      );
  for (const c of contract.choices) {
    if (c.after === undefined) continue;
    const always = act.always.flatMap((b) => b.needs ?? []);
    if (
      !always.some(
        (n) => n.value === c.after && !Object.keys(n.when ?? {}).length,
      )
    )
      cannot(
        `“${c.label}” is answered after ${c.after}, and the act can do without that.`,
      );
  }
  const waiting = neverKnown(contract.choices, rules);
  if (waiting.length)
    tell(
      'dead end',
      `${waiting.map((c) => `“${c.label}” is answered after ${nameOfValue(contract, c.after ?? '')}`).join(', and ')}, which is asked for only after the answer: nobody can begin.`,
    );
  for (const b of behaviors)
    for (const program of b.runs ?? [])
      if (!stated.programs)
        tell(
          'not checked',
          `“${b.label}” runs ${program}, and nothing says which programs its engine has.`,
        );
      else if (!stated.programs.includes(program))
        tell(
          'no program',
          `“${b.label}” runs ${program}, and its engine has no program of that name.`,
        );
  const rights = new Set(
    (stated.rights ?? []).map(({ permissionId }) => permissionId),
  );
  /** Which behaviors stand in every combination, and which under an answer. */
  const home = new Map<string, readonly (readonly [string, string])[]>();
  for (const b of [...act.always, ...own]) home.set(b.id, []);
  for (const c of act.choices)
    for (const a of c.answers)
      if (home.get(a.id)?.length !== 0)
        home.set(a.id, [...(home.get(a.id) ?? []), [c.id, a.id]]);
  const standsAt = (id: string, at: ReadonlyMap<string, string>) => {
    const homes = home.get(id);
    return (
      homes !== undefined &&
      (!homes.length || homes.some(([c, a]) => at.get(c) === a))
    );
  };
  /** Values that a question or another must hangs on. */
  const hangs = new Set([
    ...contract.choices.flatMap((c) => (c.after ? [c.after] : [])),
    ...[...declared.keys()]
      .filter((c) => c.startsWith(cellChoice('')))
      .map((c) => c.slice(cellChoice('').length)),
  ]);
  /** Choices under which somebody is there to use what a box takes. */
  const usersOn = (told: readonly Rule[]) =>
    told.flatMap((r) =>
      r.said.usedBy
        ? (home.get(r.said.usedBy) ?? []).map(([c, a]) =>
            conditionOf({ [c]: [a] }),
          )
        : [],
    );
  const total = act.choices.reduce((n, c) => n * c.answers.length, 1);
  if (unread) return { faults, combinations: total, listed: 0, values: [] };

  // Choices that something impossible ties together.
  const tied = new Map([...answersOf.keys()].map((c) => [c, new Set([c])]));
  for (const on of never) {
    const all = new Set([...on.keys()].flatMap((c) => [...tied.get(c)!]));
    for (const c of all) tied.set(c, all);
  }
  const axesOf = (choices: Iterable<string>, told: readonly Rule[]): Axis[] =>
    [...choices].map((choice) => {
      const conditions = [
        ...told.map((r) => r.on),
        ...usersOn(told),
        ...never,
      ].flatMap((on) => on.get(choice) ?? []);
      const classes = new Map<string, string[]>();
      for (const a of answersOf.get(choice)!) {
        const like = conditions.map((s) => (s.has(a.id) ? 1 : 0)).join('');
        classes.set(like, [...(classes.get(like) ?? []), a.id]);
      }
      return { choice, classes: [...classes.values()] };
    });
  const holds = (on: Rule['on'], at: ReadonlyMap<string, string>) => {
    for (const [c, answers] of on)
      if (at.has(c) && !answers.has(at.get(c)!)) return false;
    return true;
  };
  const inside = (on: Rule['on'], axes: ReadonlySet<string>) =>
    [...on.keys()].every((c) => axes.has(c));
  /** Every combination that can be, as its place on the odometer. */
  const each = (
    axes: readonly Axis[],
    see: (at: ReadonlyMap<string, string>, index: number) => void,
  ) => {
    const names = new Set(axes.map((a) => a.choice));
    const no = never.filter((on) => inside(on, names));
    const at = new Map<string, string>();
    const count = product(axes);
    for (let index = 0; index < count; index++) {
      let rest = index;
      for (const a of axes) {
        at.set(a.choice, a.classes[rest % a.classes.length]![0]!);
        rest = Math.floor(rest / a.classes.length);
      }
      if (!no.some((on) => holds(on, at))) see(at, index);
    }
  };

  let listed = 0;
  // Also a choice of its own that something impossible speaks of.
  const spoken = new Set(never.flatMap((on) => [...on.keys()]));
  for (const group of new Set([...spoken].map((c) => tied.get(c)!))) {
    const axes = axesOf(group, []);
    const size = product(axes);
    if (size > atMost) {
      cannot(
        `${[...group].join(', ')} are tied together in ${String(size)} combinations, more than the ${String(atMost)} that are listed.`,
      );
      continue;
    }
    listed += size;
    let any = false;
    each(axes, () => {
      any = true;
    });
    if (!any) cannot(`No combination of ${[...group].join(', ')} is possible.`);
  }

  const seen: { value: string; touchedBy: string[]; listed: number }[] = [];
  for (const value of new Set(rules.map((r) => r.value))) {
    // What fills it in is worked out from others, and those perhaps from it.
    const near = new Set([value]);
    for (const at of near)
      for (const r of rules)
        if (r.kind === 'fills' && r.value === at)
          for (const from of r.said.from ?? []) near.add(from);
    const told = rules.filter(
      (r) =>
        near.has(r.value) ||
        (r.kind === 'fills' && r.said.from!.includes(value)),
    );
    const touching = new Set(
      [...told.map((r) => r.on), ...usersOn(told)].flatMap((on) =>
        [...on.keys()].flatMap((c) => [...tied.get(c)!]),
      ),
    );
    const axes = axesOf(touching, told);
    const size = product(axes);
    if (size > atMost) {
      cannot(
        `${nameOfValue(contract, value)} is touched by ${String(axes.length)} choices in ${String(size)} combinations, more than the ${String(atMost)} that are listed. Nothing is known of it.`,
        value,
      );
      continue;
    }
    listed += size;
    seen.push({ value, touchedBy: axes.map((a) => a.choice), listed: size });
    const possible = new Uint8Array(size);
    const where = new Map<
      string,
      { finding: Finding; at: Uint8Array; count: number }
    >();
    each(axes, (at, index) => {
      possible[index] = 1;
      const on = told.filter((r) => holds(r.on, at));
      for (const finding of findingsOf(
        nameOfValue(contract, value),
        on.filter((r) => r.value === value),
        {
          setUp: setUpOf(values[value]) !== undefined,
          rights,
          starved: near.size > 1 && !canBegin(on, values).has(value),
          used:
            hangs.has(value) ||
            on.some(
              (r) =>
                (r.kind === 'fills' && r.said.from!.includes(value)) ||
                (r.value === value &&
                  r.said.usedBy !== undefined &&
                  standsAt(r.said.usedBy, at)),
            ),
        },
      )) {
        // The same two behaviors in the same quarrel are one fault.
        const key = finding.fault + finding.why;
        const one = where.get(key) ?? {
          finding,
          at: new Uint8Array(size),
          count: 0,
        };
        one.at[index] = 1;
        one.count++;
        where.set(key, one);
      }
    });
    for (const { finding, at, count } of where.values()) {
      const smallest = fewest(axes, possible, at);
      const said = Object.entries(smallest).map(([c, a]) => {
        const choice = act.choices.find((x) => x.id === c)!;
        // Answers that make no difference here are named together.
        const like = axes
          .find((x) => x.choice === c)!
          .classes.find((x) => x[0] === a)!;
        const names = like.map(
          (id) => choice.answers.find((x) => x.id === id)!.label,
        );
        return `${choice.label}: ${names.join(' or ')}`;
      });
      faults.push({
        fault: finding.fault,
        value,
        smallest,
        combinations: count,
        says: `${said.length ? `With ${said.join('; ')}: ` : 'Always: '}${finding.why}.`,
      });
    }
  }
  return { faults, combinations: total, listed, values: seen };
}

/** The fewest answers under which the fault stands in every combination left. */
function fewest(
  axes: readonly Axis[],
  possible: Uint8Array,
  faulty: Uint8Array,
): Record<string, string> {
  const steps: number[] = [];
  axes.reduce((n, a) => (steps.push(n), n * a.classes.length), 1);
  const digit = (index: number, axis: number) =>
    Math.floor(index / steps[axis]!) % axes[axis]!.classes.length;
  const first = faulty.indexOf(1);
  const say = (index: number, mask: number) =>
    Object.fromEntries(
      axes.flatMap((a, i) =>
        mask & (1 << i) ? [[a.choice, a.classes[digit(index, i)]![0]!]] : [],
      ),
    );
  // Every set of choices, the small ones first. Where that is too much work the
  // fault is still told, only with all its answers instead of the fewest.
  if (possible.length * 2 ** axes.length > 50_000_000)
    return say(first, 2 ** axes.length - 1);
  for (const mask of smallestFirst(axes.length)) {
    const good = new Map<number, number>();
    for (let index = 0; index < possible.length; index++) {
      if (!possible[index]) continue;
      let key = 0;
      for (let i = 0; i < axes.length; i++)
        if (mask & (1 << i)) key += digit(index, i) * steps[i]!;
      if (!faulty[index]) good.set(key, -1);
      else if (!good.has(key)) good.set(key, index);
    }
    for (const index of good.values()) if (index >= 0) return say(index, mask);
  }
  return say(first, 2 ** axes.length - 1);
}

// ---------------------------------------------------------- at the press

/** The one refusal for something that is missing or not taken. */
export class BehaviorRefusal extends Error {
  constructor(
    readonly code: string,
    readonly value: string,
    says: string,
  ) {
    super(says);
    this.name = 'BehaviorRefusal';
  }
}
export type ChosenBehaviors = Readonly<Record<string, string>>;
export type BehaviorValues = Readonly<Record<string, unknown>>;

const missing = (given: unknown) =>
  given === undefined ||
  given === null ||
  (typeof given === 'string' && given.trim() === '') ||
  (Array.isArray(given) && given.length === 0);

/** Whether these cases hold for what was given. */
export function caseHolds(
  cases: readonly ValueCase[] | undefined,
  given: BehaviorValues,
): boolean {
  return (cases ?? []).every((one) => {
    const is = given[one.value];
    const text = missing(is) ? undefined : String(is);
    const cell: Cell =
      text === undefined
        ? { id: '', label: '', empty: true }
        : {
            id: '',
            label: '',
            text,
            ...(NUMBER.test(text) ? { at: text } : {}),
          };
    return cellFits(cell, one);
  });
}

/** What holds with these answers: every choice answered, once; one with sides
 * for each side, or once for all of them. */
export function heldBehaviors(
  contract: ActContract,
  chosen: ChosenBehaviors,
  own: readonly Behavior[] = [],
) {
  const at = new Map<string, readonly string[]>();
  for (const c of contract.choices) {
    const said = (
      c.sides?.map((side) => chosen[sideOf(c.id, side)] ?? chosen[c.id]) ?? [
        chosen[c.id],
      ]
    ).map((one) => one ?? '');
    if (said.some((one) => !c.answers.some((a) => a.id === one)))
      throw new TypeError(`${contract.act}: ${c.id} is not answered`);
    at.set(c.id, said);
  }
  const rules = rulesOf(contract, own).filter((r) =>
    [...r.on].every(([c, answers]) =>
      (at.get(c) ?? []).some((one) => answers.has(one)),
    ),
  );
  return {
    needs: rules.filter((r) => r.kind === 'needs'),
    boxes: rules.filter((r) => r.kind === 'shows'),
    fills: rules.filter((r) => r.kind === 'fills'),
    refuses: rules.filter((r) => r.kind === 'refuses'),
    runs: [
      ...contract.always,
      ...own,
      ...contract.choices.flatMap((c) =>
        c.answers.filter((a) => at.get(c.id)!.includes(a.id)),
      ),
    ].flatMap((b) => b.runs ?? []),
  };
}

/** The one place that refuses because something is missing. It takes a declared
 * must, so a value nobody declared cannot be demanded at all. */
function refuseMissing(contract: ActContract, need: Needed, by: string): never {
  throw new BehaviorRefusal(
    need.refusal,
    need.value,
    `${nameOfValue(contract, need.value)} is not filled in: “${by}”.`,
  );
}

/** The ONLY way an act may ask for a value: by a must that holds. */
export function demand(
  contract: ActContract,
  held: ReturnType<typeof heldBehaviors>,
  value: string,
  given: unknown,
): void {
  const need = held.needs.find((r) => r.value === value);
  if (!need)
    throw new TypeError(
      `${contract.act}: ${value} is demanded and nothing declares it`,
    );
  if (missing(given)) refuseMissing(contract, need.said as Needed, need.by);
}

/**
 * What the act goes on with: what was put into the boxes, and what is filled in.
 * A box there is not takes nothing: what is sent for it all the same is refused by
 * name, unless it is what would be filled in anyway.
 */
export async function completeAct(
  contract: ActContract,
  chosen: ChosenBehaviors,
  given: BehaviorValues,
  fillers: Readonly<Record<string, (sofar: BehaviorValues) => unknown>>,
  own: readonly Behavior[] = [],
): Promise<Record<string, unknown>> {
  const held = heldBehaviors(contract, chosen, own);
  const values: Record<string, unknown> = Object.fromEntries(
    Object.entries(given).filter(([, v]) => !missing(v)),
  );
  for (const r of held.refuses)
    if (!missing(values[r.value]))
      throw new BehaviorRefusal(
        r.said.refusal!,
        r.value,
        `${nameOfValue(contract, r.value)} is not taken: ${r.by}.`,
      );
  for (const r of held.fills) {
    const filler = fillers[r.said.with!];
    if (!filler)
      throw new TypeError(`${contract.act}: nothing is called ${r.said.with!}`);
    if (r.said.whenEmpty && !missing(values[r.value])) continue;
    const filled = await filler(values);
    if (!missing(values[r.value]) && values[r.value] !== filled)
      throw new BehaviorRefusal(
        'behavior.filledAlready',
        r.value,
        `${nameOfValue(contract, r.value)} is filled in here: ${r.by}.`,
      );
    if (!missing(filled)) {
      const no = held.refuses.find((one) => one.value === r.value);
      if (no)
        throw new BehaviorRefusal(
          no.said.refusal!,
          r.value,
          `${nameOfValue(contract, r.value)} is filled in and not taken: ${no.by}.`,
        );
      values[r.value] = filled;
    }
  }
  const known = new Set([...held.boxes, ...held.fills].map((r) => r.value));
  for (const value of Object.keys(values))
    if (!known.has(value))
      throw new BehaviorRefusal(
        'behavior.noSuchBox',
        value,
        `There is no box for ${nameOfValue(contract, value)} here.`,
      );
  for (const { value, by, said } of held.needs) {
    if (!caseHolds(said.neededWhen, values)) continue;
    if (missing(values[value])) refuseMissing(contract, said as Needed, by);
    if (
      !caseHolds(
        [
          {
            value,
            ...(said.atLeast === undefined ? {} : { atLeast: said.atLeast }),
            ...(said.atMost === undefined ? {} : { atMost: said.atMost }),
          },
        ],
        values,
      )
    )
      throw new BehaviorRefusal(
        said.refusal!,
        value,
        `${nameOfValue(contract, value)} is not within what “${by}” takes.`,
      );
  }
  return values;
}

/**
 * WIRE-1. Compare a single press with its selected answers, including what
 * they fill in. In an omission probe the caller knows which value was left
 * out, even when the engine uses one refusal code for several boxes.
 * A successful press supplies null. Unexpected errors are never refusals.
 * Used off the live path, with inert fillers and no authority to press again.
 */
export async function assertActPress(
  contract: ActContract,
  chosen: ChosenBehaviors,
  given: BehaviorValues,
  observed: { readonly value: string; readonly code: string } | null,
  fillers: Parameters<typeof completeAct>[3] = {},
  own: readonly Behavior[] = [],
): Promise<void> {
  let expected: BehaviorRefusal | undefined;
  try {
    await completeAct(contract, chosen, given, fillers, own);
  } catch (error) {
    if (!(error instanceof BehaviorRefusal)) throw error;
    expected = error;
  }
  if (observed) {
    if (expected?.value !== observed.value || expected.code !== observed.code)
      throw new Error(
        `${contract.act} refused ${observed.value} without a matching declaration`,
      );
  } else if (expected) {
    throw new Error(
      `${contract.act} accepted a press it declares it refuses for ${expected.value}`,
    );
  }
}

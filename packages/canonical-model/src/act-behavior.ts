/**
 * BEHAVE-1 (a proof, reached from tests alone): what the inside of an act is
 * made of, as data, and the exact check that it can always be filled in.
 *
 * An ACT is one press. A CHOICE is a question with a closed list of answers, of
 * which exactly one holds. An answer is a BEHAVIOR: what it needs, which boxes it
 * shows, what it fills in, what it refuses and which code it runs. An engine
 * names its own choices, answers, values and refusals. Nothing here knows an
 * engine, a record type, a field or a trade.
 *
 * It widens the frame of the parts (`engine-parts.ts`): a part has acts, and an
 * act is made of these. It is no second register: nothing registers here.
 */

/** How narrow the answer can be chosen. `press`: by the button itself. */
export type BehaviorWidth =
  'customer' | 'recordType' | 'company' | 'item' | 'press';

/** Holds where every named choice has one of the named answers. */
export type BehaviorWhen = Readonly<Record<string, readonly string[]>>;

interface About {
  readonly value: string;
  readonly when?: BehaviorWhen;
}
/** The act cannot be done without it. `refusal`: how it says so, by its code. */
export interface BehaviorNeed extends About {
  readonly refusal: string;
}
/** A box in this act. A box that may stay empty says what empty means. */
export interface BehaviorBox extends About {
  readonly must: boolean;
  readonly empty?: string;
}
/** Worked out, not asked. `whenEmpty`: there is a box too, and this is what an
 * empty one means. */
export interface BehaviorFill extends About {
  readonly with: string;
  readonly whenEmpty?: true;
}
/** Taken from nobody: given all the same, it is refused by this code. */
export interface BehaviorRefuse extends About {
  readonly refusal: string;
}

export interface Behavior {
  readonly id: string;
  readonly label: string;
  readonly needs?: readonly BehaviorNeed[];
  readonly shows?: readonly BehaviorBox[];
  readonly fills?: readonly BehaviorFill[];
  readonly refuses?: readonly BehaviorRefuse[];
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
  readonly answers: readonly Behavior[];
}
export interface ActContract {
  readonly act: string;
  readonly label: string;
  readonly values: Readonly<Record<string, string>>;
  /** What holds whatever is chosen: the core of the act. */
  readonly always: readonly Behavior[];
  readonly choices: readonly BehaviorChoice[];
  /** What cannot be together, and what makes sure of it. */
  readonly impossible?: readonly {
    readonly when: BehaviorWhen;
    readonly because: string;
  }[];
}

export type BehaviorFaultKind =
  | 'hidden must'
  | 'useless box'
  | 'unmarked must'
  | 'dead end'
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
  readonly values?: Readonly<Record<string, string>>;
}

/** Above this many combinations of ONE value nothing is listed and the check
 * says so as a fault. Measured in docs/design-notes/behave/PROOF.md. */
export const BEHAVIOR_LISTED_AT_MOST = 1_000_000;

type Kind = 'needs' | 'shows' | 'fills' | 'refuses';
interface Rule {
  readonly kind: Kind;
  readonly value: string;
  readonly on: ReadonlyMap<string, ReadonlySet<string>>;
  readonly by: string;
  readonly said: Partial<BehaviorNeed & BehaviorBox & BehaviorFill>;
}

const conditionOf = (
  when: BehaviorWhen | undefined,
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
/** The four faults of one value, of the rules that hold for it. */
function findingsOf(name: string, rules: readonly Rule[]): Finding[] {
  const of = (kind: Kind) => rules.filter((r) => r.kind === kind);
  const by = (some: readonly Rule[]) =>
    [...new Set(some.map((r) => `“${r.by}”`))].join(' and ');
  const [needs, shows, refuses] = [of('needs'), of('shows'), of('refuses')];
  const fills = of('fills').filter((r) => !r.said.whenEmpty);
  const spare = of('fills').filter((r) => r.said.whenEmpty);
  const found: Finding[] = [];
  const add = (fault: Finding['fault'], why: string) =>
    found.push({ fault, why });
  if (needs.length && refuses.length)
    add(
      'dead end',
      `${by(needs)} cannot do without ${name}, and ${by(refuses)} refuses it`,
    );
  if (needs.length && !shows.length && !fills.length && !spare.length)
    add(
      'hidden must',
      `${by(needs)} cannot do without ${name}; no box in this act asks for it and nothing fills it in`,
    );
  if (shows.length && fills.length)
    add(
      'dead end',
      `${by(shows)} asks for ${name}, and ${by(fills)} fills it in: one of them is for nothing`,
    );
  if (fills.length > 1 && new Set(fills.map((r) => r.said.with)).size > 1)
    add('dead end', `${by(fills)} fill in ${name} each in its own way`);
  if (
    needs.length &&
    shows.length &&
    !fills.length &&
    !spare.length &&
    !shows.some((r) => r.said.must)
  )
    add(
      'unmarked must',
      `${by(needs)} cannot do without ${name}, and its box does not say so`,
    );
  if (shows.length && !needs.length && !fills.length) {
    if (refuses.length)
      add(
        'useless box',
        `there is a box for ${name}, and ${by(refuses)} refuses what is put in it`,
      );
    else if (!spare.length && !shows.some((r) => r.said.empty))
      add(
        'useless box',
        `there is a box for ${name}; nothing chosen uses it, and nothing says what an empty one means`,
      );
    else if (shows.some((r) => r.said.must) && !spare.length)
      add(
        'useless box',
        `the box for ${name} says it has to be filled in, and nothing chosen needs it`,
      );
  }
  return found;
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
  contract: ActContract,
  composition: BehaviorComposition = {},
  atMost: number = BEHAVIOR_LISTED_AT_MOST,
): BehaviorCheck {
  const faults: BehaviorFault[] = [];
  const cannot = (says: string, value: string | null = null) =>
    faults.push({
      fault: 'not checked',
      value,
      smallest: {},
      combinations: 0,
      says,
    });
  const values = { ...contract.values, ...composition.values };
  const answersOf = new Map<string, readonly Behavior[]>();
  for (const c of contract.choices) {
    if (answersOf.has(c.id))
      faults.push({
        fault: 'dead end',
        value: null,
        smallest: {},
        combinations: 0,
        says: `“${c.label}” is asked twice: two answers would hold for ${c.id}.`,
      });
    if (
      !c.answers.length ||
      new Set(c.answers.map((a) => a.id)).size !== c.answers.length
    )
      cannot(`“${c.label}” has no answers, or one of them twice.`);
    answersOf.set(c.id, c.answers);
  }
  for (const [id, picked] of Object.entries(composition.chosen ?? {})) {
    const [answers, some] = [answersOf.get(id), [picked].flat()];
    if (!answers) {
      cannot(`No choice is called ${id}.`);
      continue;
    }
    const held = answers.filter((a) => some.includes(a.id));
    if (held.length !== new Set(some).size || !some.length)
      cannot(`${id} has no answer ${some.join(' or ') || 'at all'}.`);
    else if (held.length > 1)
      faults.push({
        fault: 'dead end',
        value: null,
        smallest: {},
        combinations: 0,
        says: `${held.map((a) => `“${a.label}”`).join(' and ')} both answer ${id}; only one can hold.`,
      });
    if (held.length) answersOf.set(id, held);
  }
  const act: ActContract = {
    ...contract,
    choices: contract.choices.map((c) => ({
      ...c,
      answers: answersOf.get(c.id)!,
    })),
  };
  const rules = rulesOf(act, composition.own ?? []);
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
  for (const r of rules)
    if (!(r.value in values))
      cannot(`“${r.by}” names a value nobody declared: ${r.value}.`);
  for (const c of contract.choices) {
    if (c.after === undefined) continue;
    const always = act.always.flatMap((b) => b.needs ?? []);
    if (!always.some((n) => n.value === c.after && !n.when))
      cannot(
        `“${c.label}” is answered after ${c.after}, and the act can do without that.`,
      );
    const asks = new Set(
      rules.filter((r) => r.value === c.after).flatMap((r) => [...r.on.keys()]),
    );
    if (contract.choices.some((x) => x.after === c.after && asks.has(x.id)))
      cannot(
        `“${c.label}” is answered after ${c.after}, and ${c.after} is asked for after the answer.`,
      );
  }
  const total = act.choices.reduce((n, c) => n * c.answers.length, 1);
  if (faults.some((f) => f.fault === 'not checked'))
    return { faults, combinations: total, listed: 0, values: [] };

  // Choices that something impossible ties together.
  const tied = new Map([...answersOf.keys()].map((c) => [c, new Set([c])]));
  for (const on of never) {
    const all = new Set([...on.keys()].flatMap((c) => [...tied.get(c)!]));
    for (const c of all) tied.set(c, all);
  }
  const axesOf = (choices: Iterable<string>, told: readonly Rule[]): Axis[] =>
    [...choices].map((choice) => {
      const conditions = [...told.map((r) => r.on), ...never].flatMap(
        (on) => on.get(choice) ?? [],
      );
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
    const told = rules.filter((r) => r.value === value);
    const touching = new Set(
      told.flatMap((r) => [...r.on.keys()].flatMap((c) => [...tied.get(c)!])),
    );
    const axes = axesOf(touching, told);
    const size = product(axes);
    if (size > atMost) {
      cannot(
        `${values[value]!} is touched by ${String(axes.length)} choices in ${String(size)} combinations, more than the ${String(atMost)} that are listed. Nothing is known of it.`,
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
      for (const finding of findingsOf(
        values[value]!,
        told.filter((r) => holds(r.on, at)),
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

/** What holds with these answers: every choice answered, once. */
export function heldBehaviors(
  contract: ActContract,
  chosen: ChosenBehaviors,
  own: readonly Behavior[] = [],
) {
  const at = new Map(Object.entries(chosen));
  for (const c of contract.choices)
    if (!c.answers.some((a) => a.id === at.get(c.id)))
      throw new TypeError(`${contract.act}: ${c.id} is not answered`);
  const rules = rulesOf(contract, own).filter((r) =>
    [...r.on].every(([c, answers]) => answers.has(at.get(c) ?? '')),
  );
  return {
    needs: rules.filter((r) => r.kind === 'needs'),
    boxes: rules.filter((r) => r.kind === 'shows'),
    fills: rules.filter((r) => r.kind === 'fills'),
    refuses: rules.filter((r) => r.kind === 'refuses'),
    runs: [
      ...contract.always,
      ...own,
      ...contract.choices.map((c) =>
        c.answers.find((a) => a.id === at.get(c.id))!,
      ),
    ].flatMap((b) => b.runs ?? []),
  };
}

/** The one place that refuses because something is missing. It takes a declared
 * must, so a value nobody declared cannot be demanded at all. */
function refuseMissing(
  contract: ActContract,
  need: BehaviorNeed,
  by: string,
): never {
  throw new BehaviorRefusal(
    need.refusal,
    need.value,
    `${contract.values[need.value] ?? need.value} is not filled in: “${by}”.`,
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
  if (missing(given))
    refuseMissing(contract, need.said as BehaviorNeed, need.by);
}

/** What has to be there before the choices can be answered. */
export function demandFirst(
  contract: ActContract,
  given: BehaviorValues,
): void {
  for (const { after } of contract.choices) {
    if (after === undefined || !missing(given[after])) continue;
    for (const b of contract.always)
      for (const need of b.needs ?? [])
        if (need.value === after) refuseMissing(contract, need, b.label);
  }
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
        `${contract.values[r.value] ?? r.value} is not taken: ${r.by}.`,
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
        `${contract.values[r.value] ?? r.value} is filled in here: ${r.by}.`,
      );
    if (!missing(filled)) values[r.value] = filled;
  }
  const known = new Set([...held.boxes, ...held.fills].map((r) => r.value));
  for (const value of Object.keys(values))
    if (!known.has(value))
      throw new BehaviorRefusal(
        'behavior.noSuchBox',
        value,
        `There is no box for ${contract.values[value] ?? value} here.`,
      );
  for (const r of held.needs) demand(contract, held, r.value, values[r.value]);
  return values;
}

/**
 * STAR-1: what the save of a form asks, out of the one contract alone
 * (`config-contract.ts`). The statements of the design say what each act needs;
 * this asks of every box of it: has it to be filled in, always or with which
 * answers in the other boxes; and is there an answer with which nothing at all
 * is taken in it. It has no list of its own, and knows no record type, field,
 * engine or trade.
 *
 * Only what is sure is said. What something else may fill in, what hangs on a
 * value that stands on no box of the form, and what cannot be followed is left
 * out: there the form looks as it always did.
 */
import { sizeOf } from './act-behavior.js';
import {
  casesOfValues,
  conditionsCan,
  operandKeyOf,
  type ValueDomain,
} from './config-condition.js';
import { together, type Whole } from './config-check.js';
import {
  isMove,
  met,
  type Act,
  type Need,
  type ValueCase,
} from './config-contract.js';
import type { ResolvedOperand } from './formula-validation.js';
import { active, rows, type Json } from './record-fact.js';

/** All of these hold together. An empty list holds always. */
export type AllOf = readonly ValueCase[];
export interface BoxRule {
  /** One of these is enough. */
  readonly when: readonly AllOf[];
  /** The words of whoever refuses, as it refuses with them. */
  readonly says: string;
}
export interface FormBox {
  /** It has to be filled in, though no field of it says so. */
  readonly must: readonly BoxRule[];
  /** Nothing is taken in it: every answer is refused. */
  readonly unused: readonly BoxRule[];
}
/** A must that no box of this form can meet. */
export interface FormElsewhere {
  readonly value: string;
  readonly label: string;
  readonly says: string;
  readonly cure: string;
  /** Where it is filled in, as far as its statement says. */
  readonly page?: string;
  readonly permissionId?: string;
}
export interface FormContract {
  readonly boxes: ReadonlyMap<string, FormBox>;
  readonly elsewhere: readonly FormElsewhere[];
  /** Links for which there has to be a record to choose. */
  readonly choices: ReadonlyMap<string, string>;
}

/** More answers of the other boxes than this are not walked. */
export const MAX_FORM_CASES = 2_000;
/** More ways than this are no help to anybody: nothing is said then. */
const MAX_WAYS = 24;

/** One place a value can be in: a text, just a number, or between two. */
interface Cell {
  readonly is: ResolvedOperand;
  readonly empty?: true;
  readonly text?: string;
  /** Nothing more can be said of it than that it is filled in. */
  readonly other?: true;
  readonly at?: string;
  readonly after?: string;
  readonly before?: string;
}

const scalarText = (one: ResolvedOperand): string | undefined =>
  one.status === 'present' ? String(one.scalar.value) : undefined;
const isAbsent = (one: ResolvedOperand) => one.status === 'absent';

/** The fixed values a condition compares this one with. */
function literalsOf(predicate: Json, key: string, found: Set<string>): void {
  if (predicate.kind === 'comparison') {
    const sides = [predicate.left as Json, predicate.right as Json];
    const literal = sides.find((one) => one.kind === 'literal');
    if (
      literal &&
      sides.some((one) => one.kind !== 'literal' && operandKeyOf(one) === key)
    )
      found.add(String((literal.scalar as Json).value));
  } else if (predicate.kind === 'not')
    literalsOf(predicate.term as Json, key, found);
  else if (predicate.kind === 'all' || predicate.kind === 'any')
    for (const term of predicate.terms as Json[]) literalsOf(term, key, found);
}

/** The cells of a value of the form; null: they cannot be told apart in words
 * that a form understands (days, the length of a text). */
function cellsOf(
  cases: readonly ResolvedOperand[],
  literals: ReadonlySet<string>,
  closed: boolean,
): Cell[] | null {
  const kinds = new Set(
    cases.flatMap((one) => (one.status === 'present' ? [one.scalar.kind] : [])),
  );
  if (kinds.size > 1) return null;
  const [kind] = kinds;
  const empty = cases
    .filter(isAbsent)
    .slice(0, 1)
    .map((is): Cell => ({ is, empty: true }));
  const filled = cases.filter((one) => !isAbsent(one));
  if (kind === 'boolean' || (kind === 'text' && closed))
    return [
      ...empty,
      ...filled.map((is): Cell => ({ is, text: scalarText(is)! })),
    ];
  if (kind === 'text')
    return [
      ...empty,
      ...filled.map((is): Cell => {
        const text = scalarText(is)!;
        return literals.has(text) ? { is, text } : { is, other: true };
      }),
    ];
  if (kind !== 'integer' && kind !== 'decimal')
    return literals.size ? null : [...empty, ...filled.map(otherCell)];
  const at = [...literals].sort(sizeOf);
  const cells = new Map<string, Cell>();
  for (const is of filled) {
    const value = scalarText(is)!;
    const same = at.find((one) => sizeOf(one, value) === 0);
    const after = at.filter((one) => sizeOf(one, value) < 0).at(-1);
    const before = at.find((one) => sizeOf(one, value) > 0);
    const cell: Cell =
      same !== undefined
        ? { is, at: same }
        : {
            is,
            ...(after === undefined ? {} : { after }),
            ...(before === undefined ? {} : { before }),
          };
    cells.set(
      same !== undefined ? `= ${same}` : `${after ?? ''} to ${before ?? ''}`,
      cell,
    );
  }
  return [...empty, ...cells.values()];
}
const otherCell = (is: ResolvedOperand): Cell => ({ is, other: true });

/** The cells `of` one value, in the words of the contract; each a way of its
 * own. Null: “something else” has no words. */
function casesIn(
  value: string,
  all: readonly Cell[],
  of: ReadonlySet<number>,
): ValueCase[] | null {
  const some = all.filter((_, at) => of.has(at));
  const found: ValueCase[] = some.some((one) => one.empty)
    ? [{ value, filled: false }]
    : [];
  const filled = some.filter((one) => !one.empty);
  if (!filled.length) return found;
  if (filled.length === all.filter((one) => !one.empty).length)
    return [...found, { value, filled: true }];
  if (filled.some((one) => one.other)) return null;
  const texts = filled.flatMap((one) =>
    one.text === undefined ? [] : [one.text],
  );
  if (texts.length) return [...found, { value, oneOf: texts }];
  // Numbers that stand beside each other are said as one stretch.
  const order = all
    .filter((one) => !one.empty)
    .toSorted((one, other) =>
      sizeOf(scalarText(one.is)!, scalarText(other.is)!),
    );
  let open: { low: Cell; high: Cell } | undefined;
  const close = () => {
    if (!open) return;
    const { low, high } = open;
    found.push({
      value,
      filled: true,
      ...(low.at !== undefined
        ? { atLeast: low.at }
        : low.after !== undefined
          ? { above: low.after }
          : {}),
      ...(high.at !== undefined
        ? { atMost: high.at }
        : high.before !== undefined
          ? { below: high.before }
          : {}),
    });
    open = undefined;
  };
  for (const cell of order)
    if (filled.includes(cell)) open = { low: open?.low ?? cell, high: cell };
    else close();
  close();
  return found;
}

/** Ways that differ in one value alone are one way. */
function merged(
  ways: readonly (readonly ReadonlySet<number>[])[],
): readonly (readonly ReadonlySet<number>[])[] {
  let now = [...ways];
  const width = ways[0]?.length ?? 0;
  const key = (way: readonly ReadonlySet<number>[], but: number) =>
    way
      .map((one, at) => (at === but ? '*' : [...one].sort().join(',')))
      .join('|');
  for (let changed = true; changed;) {
    changed = false;
    for (let at = 0; at < width; at += 1) {
      const groups = new Map<string, ReadonlySet<number>[]>();
      for (const way of now) {
        const known = groups.get(key(way, at));
        if (known) {
          known[at] = new Set([...known[at]!, ...way[at]!]);
          changed = true;
        } else groups.set(key(way, at), [...way]);
      }
      now = [...groups.values()];
    }
  }
  return now;
}

/** What is known of a value while the form is open. */
interface OnForm {
  /** It stands in a box of the form. */
  readonly box: boolean;
  /** Empty, it may be filled in by something else. */
  readonly mayFill: boolean;
  readonly answers?: readonly string[];
}
const anything = { can: 'yes', because: 'box' } as const;

/** Of one check at the save: for each box, with which answers of the others it
 * has to be filled in, and with which nothing is taken in it. */
function byCheck(
  need: Need & { readonly want: { readonly kind: 'holds' } },
  onForm: (key: string) => OnForm,
): ReadonlyMap<string, { must: AllOf[]; unused: AllOf[] }> {
  const want = need.want as Extract<Need['want'], { kind: 'holds' }>;
  const found = new Map<string, { must: AllOf[]; unused: AllOf[] }>();
  const domain = (key: string, more: Partial<ValueDomain> = {}) => {
    const { answers } = onForm(key);
    return {
      ...{ empty: true, filled: met(anything.because) },
      ...(answers ? { answers } : {}),
      ...more,
    } satisfies ValueDomain;
  };
  const cases = casesOfValues([want.predicate], (operand) =>
    domain(operandKeyOf(operand)),
  );
  const cells = new Map<string, Cell[]>();
  for (const [key, some] of cases) {
    if (!some || !onForm(key).box) continue;
    const literals = new Set<string>();
    literalsOf(want.predicate as Json, key, literals);
    const own = cellsOf(some, literals, onForm(key).answers !== undefined);
    if (own) cells.set(key, own);
  }
  /** What can still be, where these values stand so and nobody knows the rest. */
  const can = (
    fixed: ReadonlyMap<string, ResolvedOperand>,
    of?: { readonly key: string; readonly empty: boolean },
  ) => {
    const answer = conditionsCan(
      [{ predicate: want.predicate, strict: want.strict }],
      (operand) => {
        const key = operandKeyOf(operand);
        const exactly = fixed.get(key);
        return exactly
          ? domain(key, { exactly })
          : domain(key, { empty: key !== of?.key || of.empty });
      },
      MAX_FORM_CASES * 10,
    ).can;
    return answer === 'tooMany' ? undefined : answer !== 'never';
  };
  const absent = (key: string): ResolvedOperand =>
    cases.get(key)?.find(isAbsent) ?? { status: 'absent' };
  for (const key of cases.keys()) {
    const own = onForm(key);
    if (!own.box) continue;
    const others = [...cells].filter(([other]) => other !== key);
    const many = others.reduce((all, [, one]) => all * one.length, 1);
    if (many > MAX_FORM_CASES) continue;
    const musts: ReadonlySet<number>[][] = [];
    const unused: ReadonlySet<number>[][] = [];
    let unsure = false;
    const each = (at: number, now: ReadonlyMap<string, number>): void => {
      if (at < others.length) {
        const [other, list] = others[at]!;
        for (const [index, cell] of list.entries()) {
          // Left empty, something may fill it in: then nobody knows what it is.
          if (cell.empty && onForm(other).mayFill) continue;
          each(at + 1, new Map([...now, [other, index]]));
        }
        return;
      }
      const fixed = new Map(
        others.map(([other, list]) => [other, list[now.get(other)!]!.is]),
      );
      const without = can(new Map([...fixed, [key, absent(key)]]));
      const filled = can(fixed, { key, empty: false });
      if (without === undefined || filled === undefined) unsure = true;
      const way = others.map(([other]) => new Set([now.get(other)!]));
      if (without === false && filled && !own.mayFill) musts.push(way);
      if (without && filled === false) unused.push(way);
    };
    each(0, new Map());
    if (unsure) continue;
    const said = (ways: readonly (readonly ReadonlySet<number>[])[]) =>
      merged(ways).flatMap((way): AllOf[] => {
        let all: ValueCase[][] = [[]];
        for (const [at, [other, list]] of others.entries()) {
          if (way[at]!.size === list.length) continue;
          const some = casesIn(other, list, way[at]!);
          if (!some) return [];
          all = all.flatMap((one) => some.map((more) => [...one, more]));
        }
        return all;
      });
    const both = { must: said(musts), unused: said(unused) };
    if (both.must.length > MAX_WAYS) both.must = [];
    if (both.unused.length > MAX_WAYS) both.unused = [];
    if (both.must.length || both.unused.length) found.set(key, both);
  }
  return found;
}

/** The words a check refuses with; of any other need, what it says. */
const wordsOf = (
  need: Need,
  messages: ReadonlyMap<unknown, string>,
): string => {
  const words =
    need.want.kind === 'holds'
      ? (messages.get(need.want.predicate) ?? need.says)
      : need.says;
  const whole = words.charAt(0).toUpperCase() + words.slice(1);
  return /[.!?]$/u.test(whole) ? whole : `${whole}.`;
};

function contractOf(
  act: Act,
  whole: Whole,
  design: {
    readonly answers: ReadonlyMap<string, readonly string[]>;
    readonly messages: ReadonlyMap<unknown, string>;
  },
): FormContract {
  const shown = new Map(act.shows.map((box) => [box.value, box]));
  const onForm = (key: string): OnForm => {
    const answers = design.answers.get(key);
    return {
      // What something else writes whatever is typed is no answer of a person.
      box: shown.has(key) && whole.keeps.get(key)?.only !== true,
      mayFill:
        whole.keeps.has(key) || act.fills.some(({ value }) => value === key),
      ...(answers ? { answers } : {}),
    };
  };
  const boxes = new Map<string, { must: BoxRule[]; unused: BoxRule[] }>();
  const box = (key: string) => {
    const known = boxes.get(key) ?? { must: [], unused: [] };
    boxes.set(key, known);
    return known;
  };
  const elsewhere = new Map<string, FormElsewhere>();
  const choices = new Map<string, string>();
  for (const need of act.needs) {
    const { want, where } = need;
    if (need.otherwise !== 'refuse' || need.sometimes || need.untold) continue;
    if (
      want.kind === 'some' &&
      where.at === 'linked' &&
      shown.has(where.relationId)
    )
      choices.set(where.relationId, wordsOf(need, design.messages));
    if (where.at !== 'own') continue;
    if (want.kind === 'filled' && want.asked !== false) {
      const value = whole.values.get(want.value);
      if (value?.is === 'setUp')
        elsewhere.set(want.value, {
          value: want.value,
          label: value.label,
          says: wordsOf(need, design.messages),
          cure: need.cure,
          ...(value.page === undefined ? {} : { page: value.page }),
          ...(value.permissionId === undefined
            ? {}
            : { permissionId: value.permissionId }),
        });
      else if (
        onForm(want.value).box &&
        !onForm(want.value).mayFill &&
        !shown.get(want.value)!.must
      )
        box(want.value).must.push({
          when: [[]],
          says: wordsOf(need, design.messages),
        });
    } else if (want.kind === 'holds' && !want.there)
      for (const [key, { must, unused }] of byCheck(
        need as Parameters<typeof byCheck>[0],
        onForm,
      )) {
        const says = wordsOf(need, design.messages);
        // A box that is a must anyhow is marked already.
        if (must.length && !shown.get(key)!.must)
          box(key).must.push({ when: must, says });
        if (unused.length) box(key).unused.push({ when: unused, says });
      }
  }
  return { boxes, elsewhere: [...elsewhere.values()], choices };
}

/** Of every act of the design that is a form of a record, what its save asks. */
export function formContracts(
  design: unknown,
): ReadonlyMap<string, FormContract> {
  const whole = together(design);
  const answers = new Map(
    rows(design, 'fields').flatMap((field) => {
      const type = (field.fieldType ?? {}) as Json;
      return type.kind === 'enumFieldType'
        ? [
            [
              String(field.fieldId),
              rows(type, 'options')
                .filter(active)
                .map(({ optionId }) => String(optionId)),
            ] as const,
          ]
        : [];
    }),
  );
  const messages = new Map<unknown, string>(
    rows(design, 'formulaRules').map((rule) => [
      rule.predicate,
      String(rule.message),
    ]),
  );
  return new Map(
    [...whole.acts.values()]
      .filter((act) => act.shows.length && !isMove(act) && !act.inside)
      .map((act) => [act.actId, contractOf(act, whole, { answers, messages })]),
  );
}

const NUMBER = /^-?\d+(?:\.\d+)?$/u;
/** Whether a case holds of what stands in a box. What cannot be read as a number
 * is in no case of one. The script of the page asks the same (`form-musts-client.ts`). */
export function caseHolds(one: ValueCase, typed: string): boolean {
  const value = typed.trim();
  if (one.filled !== undefined && one.filled !== (value !== '')) return false;
  if (one.oneOf && !one.oneOf.includes(value)) return false;
  const { above, atLeast, atMost, below } = one;
  if ([above, atLeast, atMost, below].every((n) => n === undefined))
    return true;
  return (
    NUMBER.test(value) &&
    (above === undefined || sizeOf(value, above) > 0) &&
    (atLeast === undefined || sizeOf(value, atLeast) >= 0) &&
    (atMost === undefined || sizeOf(value, atMost) <= 0) &&
    (below === undefined || sizeOf(value, below) < 0)
  );
}
export const waysHold = (
  ways: readonly AllOf[],
  valueOf: (value: string) => string,
): boolean =>
  ways.some((all) => all.every((one) => caseHolds(one, valueOf(one.value))));

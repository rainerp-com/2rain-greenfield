/**
 * SETUP-CHECK-1: what a condition can still be. It answers with the one
 * evaluator there is (`inspectValidation`) over every CASE a value can be in:
 * empty, each answer of a choice, and for a number, a day or a text every fixed
 * value it is compared with and one between each two of them. Within one case
 * the condition cannot tell two values apart, so this is no sample: it is all.
 *
 * Two stored values compared with each other have no such cases. Then the
 * comparison is taken as open. And a value that the system puts in, with nothing
 * said of what it is, may be in any of its cases: a condition is met for sure
 * only where people can give the others so that it holds in every one. Else the
 * answer is "maybe", with what could not be decided.
 */
import {
  inspectValidation,
  VALIDATION_NODE_VERSION,
  type ResolvedOperand,
  type RulePredicate,
  type ValidationScalar,
} from './formula-validation.js';
import type { StatedAnswer } from './code-ring.js';
import { met, type Met, type NotKnown } from './config-contract.js';

type Json = Readonly<Record<string, unknown>>;
type Kind = ValidationScalar['kind'];

/** What one value can be, as the caller knows it. */
export interface ValueDomain {
  readonly empty: boolean;
  /** Why it can be filled in, or that it cannot. Not known: something fills it
   * in, and it may be any of its cases. */
  readonly filled: Met | NotKnown | { readonly can: 'no' };
  /** Its closed list of answers; absent: any value of its kind. */
  readonly answers?: readonly string[];
  /** The most letters it can have. */
  readonly longest?: number;
  /** The digits its box takes, and how many of them stand behind the point. */
  readonly digits?: { readonly precision: number; readonly scale: number };
  /** All a program may put there (`code-ring.ts`). */
  readonly stated?: StatedAnswer;
  /** It is exactly this, one of the cases that were listed for it. */
  readonly exactly?: ResolvedOperand;
}
export type DomainOf = (operand: Json) => ValueDomain;

/** One condition, and whether only a plain yes will do (a check before an
 * action) or also "nobody can say" (a check at a save). */
export interface AskedCondition {
  readonly predicate: unknown;
  readonly strict: boolean;
}
export type ConditionAnswer =
  | {
      /** `surely`: there are values with which all of them hold, and people can
       * give them. `maybe`: only when what is not known happens to fit.
       * `never`: none. */
      readonly can: 'surely' | 'maybe' | 'never';
      /** The same for a way in which one of them does not hold. */
      readonly canFail: 'surely' | 'maybe' | 'never';
      readonly cases: number;
      /** What it hangs on, where it is `maybe`. */
      readonly why?: string;
      /** Values with which they hold, by operand; absent when none. */
      readonly example?: Readonly<Record<string, string>>;
    }
  | { readonly can: 'tooMany'; readonly cases: number };

/** More cases than this are not walked; 200,000 take half a second. */
export const MAX_CONDITION_CASES = 200_000;

const keyOf = (operand: Json): string =>
  operand.kind === 'path'
    ? `${(operand.relationIds as string[]).join('>')}>${String(operand.fieldId)}`
    : String(operand.fieldId ?? operand.relationId ?? '');
export const operandKeyOf = keyOf;

interface Leaf {
  readonly operand: Json;
  readonly kinds: Set<Kind>;
  readonly literals: Map<string, ValidationScalar>;
  length: boolean;
}

/** Every value a condition reads, and the comparisons that have no fixed side. */
function collect(
  predicate: Json,
  leaves: Map<string, Leaf>,
  between: Map<string, Json>,
): void {
  const leaf = (operand: Json): Leaf => {
    const key = keyOf(operand);
    const known = leaves.get(key) ?? {
      operand,
      kinds: new Set<Kind>(),
      literals: new Map<string, ValidationScalar>(),
      length: false,
    };
    leaves.set(key, known);
    return known;
  };
  switch (predicate.kind) {
    case 'required':
      if ((predicate.operand as Json).kind !== 'literal')
        leaf(predicate.operand as Json);
      return;
    case 'comparison': {
      const left = predicate.left as Json;
      const right = predicate.right as Json;
      const literal = [left, right].find((one) => one.kind === 'literal');
      const value = [left, right].find((one) => one.kind !== 'literal');
      if (!value) return;
      if (!literal || !['field', 'path'].includes(String(value.kind))) {
        between.set(JSON.stringify(predicate), predicate);
        for (const one of [left, right])
          if (one.kind === 'field' || one.kind === 'path') leaf(one);
        return;
      }
      const scalar = literal.scalar as ValidationScalar;
      const known = leaf(value);
      if (value.select === 'textLength') known.length = true;
      else known.kinds.add(scalar.kind);
      known.literals.set(JSON.stringify(scalar), scalar);
      return;
    }
    case 'not':
      collect(predicate.term as Json, leaves, between);
      return;
    case 'all':
    case 'any':
      for (const term of predicate.terms as Json[])
        collect(term, leaves, between);
  }
}

const dayAfter = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const filled = (scalar: ValidationScalar): ResolvedOperand => ({
  status: 'present',
  scalar,
});

/** Every case of a value: the points it is compared with, and one between. */
function casesOf(leaf: Leaf, domain: ValueDomain): ResolvedOperand[] | null {
  if (domain.exactly) return [domain.exactly];
  if (domain.stated) return statedCases(leaf, domain.stated);
  return allCases(leaf, domain);
}
/** Of what a program states, each case a condition can tell apart. */
function statedCases(
  leaf: Leaf,
  stated: StatedAnswer,
): ResolvedOperand[] | null {
  const any: ValueDomain = { empty: false, filled: met('stated') };
  // Any text it may write, and any day, as a person could write one.
  if (stated.kind === 'text')
    return allCases(leaf, {
      ...{ empty: stated.empty === true, filled: met('stated') },
      longest: stated.most,
    });
  if (stated.kind === 'day') return allCases(leaf, any);
  if (stated.kind === 'oneOf')
    return stated.values.map((value) =>
      value.trim() === ''
        ? ({ status: 'absent' } as const)
        : filled({ kind: 'text', value }),
    );
  if (stated.kind === 'yesNo')
    return [true, false].map((value) => filled({ kind: 'boolean', value }));
  // The bounds are cases themselves, beside those of the condition.
  const [like] = leaf.literals.values();
  const known = new Map(leaf.literals);
  const places = stated.places ?? 0;
  const scale = Math.max(places, like?.kind === 'decimal' ? like.scale : 0);
  const written = (value: number) => {
    const size = String(Math.abs(value)).padStart(places + 1, '0');
    const whole = size.slice(0, size.length - places);
    const fraction = size.slice(size.length - places).padEnd(scale, '0');
    return `${value < 0 ? '-' : ''}${whole}${scale ? `.${fraction}` : ''}`;
  };
  // A fixed whole number beside an answer with decimals: not told apart here.
  if (scale && leaf.kinds.has('integer')) return null;
  for (const value of [stated.least, stated.most]) {
    const scalar: ValidationScalar =
      like?.kind === 'decimal'
        ? { ...like, scale, value: written(value) }
        : scale
          ? {
              ...{ kind: 'decimal', precision: 38, scale },
              ...{ currency: null, unit: null, value: written(value) },
            }
          : { kind: 'integer', value: written(value) };
    known.set(JSON.stringify(scalar), scalar);
  }
  const kinds = leaf.kinds.size
    ? leaf.kinds
    : new Set<Kind>([scale ? 'decimal' : 'integer']);
  const all = allCases({ ...leaf, kinds, literals: known }, any);
  return (
    all?.filter((one) => {
      if (one.status !== 'present') return false;
      // A program gives whole numbers; the use says where the point stands.
      const [whole = '', fraction = ''] = String(one.scalar.value).split('.');
      const digits = fraction.padEnd(places, '0');
      if (/[1-9]/u.test(digits.slice(places))) return false;
      const value = BigInt(whole + digits.slice(0, places));
      return value >= BigInt(stated.least) && value <= BigInt(stated.most);
    }) ?? null
  );
}
function allCases(leaf: Leaf, domain: ValueDomain): ResolvedOperand[] | null {
  const cases: ResolvedOperand[] = domain.empty ? [{ status: 'absent' }] : [];
  if (domain.filled.can === 'no') return cases;
  if (domain.answers)
    return [
      ...cases,
      ...domain.answers.map((value) => filled({ kind: 'text', value })),
    ];
  if (leaf.length) {
    // The length of a text, and nothing else is asked of it.
    if (leaf.kinds.size) return null;
    const at = new Set([1]);
    for (const one of leaf.literals.values())
      for (const by of [-1, 0, 1]) {
        const length = Number(one.value) + by;
        if (length > 0 && length <= (domain.longest ?? 4_001)) at.add(length);
      }
    return [
      ...cases,
      ...[...at].map((n) => filled({ kind: 'text', value: 'x'.repeat(n) })),
    ];
  }
  if (!leaf.kinds.size)
    return [...cases, filled({ kind: 'text', value: 'filled in' })];
  if (leaf.kinds.size > 1) return null;
  const [kind] = [...leaf.kinds] as [Kind];
  const literals = [...leaf.literals.values()];
  switch (kind) {
    case 'boolean':
      return [
        ...cases.map((): ResolvedOperand => ({
          status: 'absent',
          of: 'boolean',
        })),
        filled({ kind, value: true }),
        filled({ kind, value: false }),
      ];
    case 'text': {
      const longest = domain.longest ?? 4_001;
      const known = literals
        .map((one) => String(one.value))
        .filter((one) => one.length <= longest);
      const other = ['another text', ...'abcdefghijklmnopqrstuvwxyz'].find(
        (one) => one.length <= longest && !known.includes(one),
      );
      if (other === undefined) return null;
      return [
        ...cases,
        ...[...known, other].map((value) => filled({ kind, value })),
      ];
    }
    case 'date': {
      const days = new Set(
        literals.flatMap((one) =>
          [-1, 0, 1].map((by) => dayAfter(String(one.value), by)),
        ),
      );
      return [...cases, ...[...days].map((value) => filled({ kind, value }))];
    }
    case 'integer': {
      const all = new Set(
        literals.flatMap((one) =>
          [-1n, 0n, 1n].map((by) => String(BigInt(String(one.value)) + by)),
        ),
      );
      return [...cases, ...[...all].map((value) => filled({ kind, value }))];
    }
    case 'decimal': {
      // Whole coefficients at the finest scale: one step to each side is the
      // nearest value there is, so nothing lies between two cases unseen.
      const typed = literals as Extract<
        ValidationScalar,
        { kind: 'decimal' }
      >[];
      const [first] = typed;
      if (
        typed.some(
          (one) => one.currency !== first!.currency || one.unit !== first!.unit,
        )
      )
        return null;
      const finest = Math.max(...typed.map((one) => one.scale));
      // What the box cannot say is no case of it: one step is a step of the box.
      const { digits } = domain;
      const scale = digits?.scale ?? finest;
      const most = digits ? 10n ** BigInt(digits.precision) : undefined;
      const all = new Set<bigint>();
      for (const one of typed) {
        const [whole = '0', fraction = ''] = one.value
          .replace('-', '')
          .split('.');
        const size = BigInt(
          whole + fraction.slice(0, scale).padEnd(scale, '0'),
        );
        const value = one.value.startsWith('-') ? -size : size;
        for (const by of [-1n, 0n, 1n]) {
          const at = value + by;
          // Past its end the largest stands for all the box takes on that side.
          all.add(
            most !== undefined && at >= most
              ? most - 1n
              : most !== undefined && at <= -most
                ? 1n - most
                : at,
          );
        }
      }
      const text = (value: bigint) => {
        const size = String(value < 0n ? -value : value).padStart(
          scale + 1,
          '0',
        );
        const whole = size.slice(0, size.length - scale);
        const fraction = scale ? `.${size.slice(size.length - scale)}` : '';
        return `${value < 0n ? '-' : ''}${whole}${fraction}`;
      };
      return [
        ...cases,
        ...[...all].map((value) =>
          filled({
            ...first!,
            precision: 38,
            scale,
            value: text(value),
          }),
        ),
      ];
    }
    default:
      return null;
  }
}

/** Empty or not, where nothing else can be told apart. */
const anyCase = ({
  empty,
  filled: { can },
}: ValueDomain): ResolvedOperand[] => [
  ...(empty ? [{ status: 'absent' } as const] : []),
  ...(can === 'no' ? [] : [filled({ kind: 'text', value: 'filled in' })]),
];
const said = (one: ResolvedOperand): string =>
  one.status === 'present' ? String(one.scalar.value) : 'empty';

/**
 * The cases of single values that any of these conditions tells apart, for a
 * caller that follows one value over several acts. Null: it has none, or two
 * stored values are compared.
 */
export function casesOfValues(
  predicates: readonly unknown[],
  domainOf: DomainOf,
): ReadonlyMap<string, readonly ResolvedOperand[] | null> {
  const leaves = new Map<string, Leaf>();
  for (const one of predicates) collect(one as Json, leaves, new Map());
  return new Map(
    [...leaves].map(([key, leaf]) => [
      key,
      casesOf(leaf, domainOf(leaf.operand)),
    ]),
  );
}
export const sayCase = (one: ResolvedOperand): string => said(one);

/** What these conditions can be together, over every case of their values. */
export function conditionsCan(
  asked: readonly AskedCondition[],
  domainOf: DomainOf,
  most = MAX_CONDITION_CASES,
): ConditionAnswer {
  const leaves = new Map<string, Leaf>();
  const between = new Map<string, Json>();
  for (const { predicate } of asked)
    collect(predicate as Json, leaves, between);
  const domains = new Map(
    [...leaves].map(([key, { operand }]) => [key, domainOf(operand)] as const),
  );
  /** First what people give, then what is not known: that has to fit whatever
   * they gave. */
  const unknown = (key: string) =>
    domains.get(key)!.filled.can === 'open' && !domains.get(key)!.exactly;
  const keys = [...leaves.keys()].sort(
    (a, b) => Number(unknown(a)) - Number(unknown(b)),
  );
  const given = keys.filter((key) => !unknown(key)).length;
  const lists = keys.map((key) => {
    return casesOf(leaves.get(key)!, domains.get(key)!);
  });
  // A value that has no cases is open wherever it is compared.
  const openKeys = new Set(keys.filter((_, at) => lists[at] === null));
  const open = new Map<string, number>();
  const rewrite = (term: Json): Json => {
    if (term.kind === 'not')
      return { ...term, term: rewrite(term.term as Json) };
    if (term.kind === 'all' || term.kind === 'any')
      return { ...term, terms: (term.terms as Json[]).map(rewrite) };
    if (term.kind !== 'comparison') return term;
    const text = JSON.stringify(term);
    const sides = [term.left as Json, term.right as Json];
    if (
      !between.has(text) &&
      !sides.some((one) => one.kind !== 'literal' && openKeys.has(keyOf(one)))
    )
      return term;
    if (!open.has(text)) open.set(text, open.size);
    // An open comparison becomes a yes, a no or "nobody can say" of its own.
    const node = { schemaVersion: VALIDATION_NODE_VERSION };
    return {
      ...node,
      kind: 'comparison',
      operator: 'equal',
      left: {
        ...node,
        kind: 'field',
        fieldId: `open:${String(open.get(text))}`,
        select: 'value',
      },
      right: {
        ...node,
        kind: 'literal',
        scalar: { kind: 'text', value: 'yes' },
      },
    };
  };
  const rewritten = asked.map(({ predicate, strict }) => ({
    predicate: rewrite(predicate as Json) as unknown as RulePredicate,
    strict,
  }));
  const own = lists.map((one, at): ResolvedOperand[] => {
    if (one) return one;
    return anyCase(domains.get(keys[at]!)!);
  });
  const openNames = [...open.values()].map((n) => `open:${String(n)}`);
  /** With one side empty nothing is compared: then nobody can say. */
  const openSides = [...open.keys()].map((text) => {
    const term = JSON.parse(text) as Json;
    return [term.left as Json, term.right as Json]
      .filter((one) => one.kind === 'field' || one.kind === 'path')
      .map(keyOf);
  });
  const cases =
    own.reduce((all, one) => all * one.length, 1) * 3 ** openNames.length;
  if (cases > most) return { can: 'tooMany', cases };
  const now = new Map<string, ResolvedOperand>();
  const read = (operand: unknown): ResolvedOperand =>
    now.get(keyOf(operand as Json)) ?? { status: 'absent' };
  /** Whether all of them hold in the case that stands in `now`. */
  const hold = () =>
    rewritten.every(({ predicate, strict }) => {
      const result = inspectValidation(predicate, read);
      return (
        result.status === 'evaluated' &&
        (strict ? result.value === 'true' : result.value !== 'false')
      );
    });
  let can = 'never' as 'surely' | 'maybe' | 'never';
  let canFail: 'surely' | 'maybe' | 'never' = 'never';
  let example: Record<string, string> | undefined;
  const better = (is: typeof can, sure: boolean) =>
    sure ? 'surely' : is === 'surely' ? is : 'maybe';
  const outcomes = (at: number): { yes: boolean; no: boolean } => {
    if (at < 0) {
      let [yes, no] = [false, false];
      for (const one of own[keys.length + at]!) {
        now.set(keys[keys.length + at]!, one);
        const found = outcomes(at + 1);
        yes ||= found.yes;
        no ||= found.no;
        if (yes && no) break;
      }
      return { yes, no };
    }
    if (at === openNames.length) {
      const yes = hold();
      return { yes, no: !yes };
    }
    let [yes, no] = [false, false];
    const none = openSides[at]!.some(
      (key) => now.get(key)?.status === 'absent',
    );
    for (const one of [
      ...(none
        ? []
        : [
            filled({ kind: 'text', value: 'yes' }),
            filled({ kind: 'text', value: 'no' }),
          ]),
      { status: 'absent' } as const,
    ]) {
      now.set(openNames[at]!, one);
      const found = outcomes(at + 1);
      yes ||= found.yes;
      no ||= found.no;
    }
    return { yes, no };
  };
  const walk = (at: number): void => {
    if (can === 'surely' && canFail === 'surely') return;
    if (at < given) {
      for (const one of own[at]!) {
        now.set(keys[at]!, one);
        walk(at + 1);
      }
      return;
    }
    const { yes, no } = outcomes(given - keys.length);
    if (yes && (can === 'never' || (!no && can !== 'surely')))
      example = Object.fromEntries(
        keys.map((key) => [key, said(now.get(key)!)]),
      );
    if (yes) can = better(can, !no);
    if (no) canFail = better(canFail, !yes);
  };
  walk(0);
  const why = [
    ...keys.slice(given).map((key) => domains.get(key)!.filled),
    ...(open.size
      ? [{ why: 'It compares two stored values, so it may pass or not.' }]
      : []),
  ].flatMap((one) => ('why' in one ? [one.why] : []));
  return {
    ...{ can, canFail, cases },
    ...(can === 'maybe' ? { why: [...new Set(why)].join(' ') } : {}),
    ...(example ? { example } : {}),
  };
}

/** A value that has to be filled in for a condition to hold. */
export interface NeededValue {
  readonly key: string;
  readonly operand: Json;
  /** Whatever the other values are; false: only with some, as in `example`. */
  readonly always: boolean;
  readonly example: Readonly<Record<string, string>>;
}
/**
 * The values without which a condition cannot hold, always or in some case of
 * the others: “when For is Customer, Buyer must be filled in”. Asked of every
 * case, as above; null: more cases than are walked.
 */
export function neededValues(
  asked: AskedCondition,
  domainOf: DomainOf,
  most = MAX_CONDITION_CASES,
): readonly NeededValue[] | null {
  const leaves = new Map<string, Leaf>();
  collect(asked.predicate as Json, leaves, new Map());
  const cases = new Map<string, readonly ResolvedOperand[]>(
    [...leaves].map(([key, leaf]) => {
      const domain = domainOf(leaf.operand);
      const own = casesOf(leaf, domain);
      return [key, own ?? anyCase(domain)] as const;
    }),
  );
  const size = [...cases.values()].reduce((all, one) => all * one.length, 1);
  if (size * leaves.size > most) return null;
  /** A value by itself, and a link with all that stands behind it. */
  const wanted = new Map<string, { operand: Json; keys: Set<string> }>();
  for (const [key, { operand }] of leaves) {
    wanted.set(key, { operand, keys: new Set([key]) });
    if (operand.kind !== 'path') continue;
    const link = (operand.relationIds as string[])[0]!;
    const { fieldId, relationIds, ...rest } = operand;
    void fieldId;
    void relationIds;
    const known = wanted.get(link) ?? {
      operand: { ...rest, kind: 'link', relationId: link },
      keys: new Set<string>(),
    };
    known.keys.add(key);
    if (leaves.has(link)) known.keys.add(link);
    wanted.set(link, known);
  }
  /** Empty in its own way: a yes/no that is empty reads as no. */
  const absentOf = (key: string): ResolvedOperand =>
    cases.get(key)!.find(({ status }) => status === 'absent')!;
  const found: NeededValue[] = [];
  for (const [key, { operand, keys }] of wanted) {
    const own = [...cases].filter(([one]) => keys.has(one));
    // It can stand empty, and can be filled in.
    if (
      !own.every(([, list]) =>
        list.some(({ status }) => status === 'absent'),
      ) ||
      !own.some(([, list]) => list.length > 1)
    )
      continue;
    const others = [...cases].filter(([other]) => !keys.has(other));
    let [needed, spared] = [false, false];
    let example: Record<string, string> = {};
    const can = (now: ReadonlyMap<string, ResolvedOperand>) =>
      conditionsCan([asked], (one) => ({
        ...{ empty: false, filled: { can: 'no' } },
        exactly: now.get(keyOf(one))!,
      })).can !== 'never';
    const each = (
      lists: readonly (readonly [string, readonly ResolvedOperand[]])[],
      now: Map<string, ResolvedOperand>,
      see: () => boolean,
    ): boolean => {
      const [first, ...rest] = lists;
      if (!first) return see();
      return first[1].some((one) => each(rest, now.set(first[0], one), see));
    };
    const now = new Map<string, ResolvedOperand>();
    each(others, now, () => {
      for (const one of keys) now.set(one, absentOf(one));
      if (can(now)) {
        spared = true;
      } else if (!needed || !spared) {
        const around = Object.fromEntries(
          others.map(([other]) => [other, said(now.get(other)!)]),
        );
        if (each(own, now, () => can(now)) && !needed) {
          needed = true;
          example = around;
        }
      }
      return needed && spared;
    });
    if (needed) found.push({ key, operand, always: !spared, example });
  }
  return found;
}

/** Of every value a condition reads, the operand once. */
export function operandsOf(predicate: unknown): readonly Json[] {
  const leaves = new Map<string, Leaf>();
  collect(predicate as Json, leaves, new Map());
  return [...leaves.values()].map(({ operand }) => operand);
}

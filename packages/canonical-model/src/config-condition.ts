/**
 * CONFIG-1 (proof): what a condition can still be. It answers with the one
 * evaluator there is (`inspectValidation`) over every CASE a value can be in:
 * empty, each answer of a choice, and for a number, a day or a text every fixed
 * value it is compared with and one between each two of them. Within one case
 * the condition cannot tell two values apart, so this is no sample: it is all.
 *
 * Two stored values compared with each other have no such cases. Then the
 * comparison is taken as open, and the answer says `exact: false`: "it may".
 */
import {
  inspectValidation,
  VALIDATION_NODE_VERSION,
  type ResolvedOperand,
  type RulePredicate,
  type ValidationScalar,
} from './formula-validation.js';

type Json = Readonly<Record<string, unknown>>;
type Kind = ValidationScalar['kind'];

/** What one value can be, as the caller knows it. */
export interface ValueDomain {
  readonly empty: boolean;
  /** It can be filled in at all. */
  readonly filled: boolean;
  /** Its closed list of answers; absent: any value of its kind. */
  readonly answers?: readonly string[];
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
      /** `surely`: there are values with which all of them hold. `maybe`: only
       * when two stored values happen to compare well. `never`: none. */
      readonly can: 'surely' | 'maybe' | 'never';
      /** The same for a way in which one of them does not hold. */
      readonly canFail: 'surely' | 'maybe' | 'never';
      readonly cases: number;
      /** Values with which they hold, by operand; absent when none. */
      readonly example?: Readonly<Record<string, string>>;
    }
  | { readonly can: 'tooMany'; readonly cases: number };

/** More cases than this are not walked; see PROOF.md for the measurement. */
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
  const cases: ResolvedOperand[] = domain.empty ? [{ status: 'absent' }] : [];
  if (!domain.filled) return cases;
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
        if (length > 0 && length <= 4_001) at.add(length);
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
      const known = literals.map((one) => String(one.value));
      let other = 'another text';
      while (known.includes(other)) other += '.';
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
      const scale = Math.max(...typed.map((one) => one.scale));
      const all = new Set<bigint>();
      for (const one of typed) {
        const [whole = '0', fraction = ''] = one.value
          .replace('-', '')
          .split('.');
        const size = BigInt(whole + fraction.padEnd(scale, '0'));
        const value = one.value.startsWith('-') ? -size : size;
        for (const by of [-1n, 0n, 1n]) all.add(value + by);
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

const said = (one: ResolvedOperand): string =>
  one.status === 'present' ? String(one.scalar.value) : 'empty';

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
  const keys = [...leaves.keys()];
  const lists = keys.map((key) => {
    const leaf = leaves.get(key)!;
    return casesOf(leaf, domainOf(leaf.operand));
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
    const { empty, filled: can } = domainOf(leaves.get(keys[at]!)!.operand);
    return [
      ...(empty ? [{ status: 'absent' } as const] : []),
      ...(can ? [filled({ kind: 'text', value: 'filled in' })] : []),
    ];
  });
  const openNames = [...open.values()].map((n) => `open:${String(n)}`);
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
  let can: 'surely' | 'maybe' | 'never' = 'never';
  let canFail: 'surely' | 'maybe' | 'never' = 'never';
  let example: Record<string, string> | undefined;
  const better = (is: typeof can, sure: boolean) =>
    sure ? 'surely' : is === 'surely' ? is : 'maybe';
  const outcomes = (at: number): { yes: boolean; no: boolean } => {
    if (at === openNames.length) {
      const yes = hold();
      return { yes, no: !yes };
    }
    let [yes, no] = [false, false];
    for (const one of [
      filled({ kind: 'text', value: 'yes' }),
      filled({ kind: 'text', value: 'no' }),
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
    if (at < keys.length) {
      for (const one of own[at]!) {
        now.set(keys[at]!, one);
        walk(at + 1);
      }
      return;
    }
    const { yes, no } = outcomes(0);
    if (yes && (can === 'never' || (!no && can !== 'surely')))
      example = Object.fromEntries(
        keys.map((key) => [key, said(now.get(key)!)]),
      );
    if (yes) can = better(can, !no);
    if (no) canFail = better(canFail, !yes);
  };
  walk(0);
  return { can, canFail, cases, ...(example ? { example } : {}) };
}

/** Of every value a condition reads, the operand once. */
export function operandsOf(predicate: unknown): readonly Json[] {
  const leaves = new Map<string, Leaf>();
  collect(predicate as Json, leaves, new Map());
  return [...leaves.values()].map(({ operand }) => operand);
}

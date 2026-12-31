/**
 * SMART-LIST-1: the ONE language of conditions. Which rows a list holds, which
 * lines a report sums, when a button or a part of a record is there, which rows
 * can be ticked, which rows of a file are taken: each of them asks a condition.
 *
 * It is the validation language (`formula-validation.ts`), widened. That one
 * was chosen because it already has what a condition needs and the others lack:
 * all, any and not; the three-valued answer for a value that is not there;
 * amounts that carry their currency; a field of a linked record; one evaluator;
 * and the assistant already writes it. Two operands are new:
 *
 * - `today`: the first day of the company's day, week or month, moved by whole
 *   days, weeks or months. "More than 30 days ago" is a date before today less
 *   30 days; "this month" is from the month's first day to before the next one's.
 * - `engine`: a value an engine declares in `engine-sources.ts`: a figure of the
 *   record, or a column of the source the rows come from.
 *
 * Two leaves are new too (BANK-RULES-1): `hasWords`, a text in which these words
 * stand whole and in this order, whatever their case, accents and signs
 * ("RENT" is in "Rent, may" and not in "CURRENT"); and `dayOfMonth`, a day from
 * the first to the seventh of whatever month it is in.
 *
 * OUTSIDE-1-A1: and one node, `someLine`: at least one line of a list of the
 * record for which all of `term` holds, on that same line. Only a rule on an
 * action takes it (`conditionSchema`, `lines`). OUTSIDE-1-A3: and another for
 * such a rule alone, `linkedHas`: at least one record of a type names the record
 * or what it links to (`linked-has-schema.ts`).
 *
 * Whoever asks a condition says what it can be asked of (`ConditionValue`), and
 * answers it here (`conditionTruth`) or in its own statement
 * (`packages/postgres-provider/src/condition-sql.ts`). Both give one answer.
 *
 * Meaning, the same everywhere: a comparison with a value that is not there, or
 * with an amount in another currency, is neither true nor false, and what is not
 * true is not kept. Only "is filled in" is asked of a missing value. A moment
 * beside a day stands for the day it falls on in the record's own company, and a
 * week begins on Monday.
 */
import { z } from 'zod';

import type { EngineOption } from './engine-sources.js';
import {
  inspectValidation,
  VALIDATION_NODE_VERSION,
  type ResolvedOperand,
  type Truth,
  type ValidationOperand,
  type ValidationScalar,
} from './formula-validation.js';
import {
  validationLeaves,
  type CanonicalValidationScalars,
} from './formula-validation-schema.js';
import {
  linkedHasParts,
  linkedHasProblem,
  linkedHasWords,
  type LinkedHasNode,
  type LinkedHasOffer,
} from './linked-has-schema.js';

/** An older runtime does not know the two leaves of BANK-RULES-1 (provisional). */
export const CONDITION_WORDS_OPERATION_READER = 321;
/** Whether a page of a design asks for words or for days of the month. A key in
 * quotes stands nowhere in a text somebody typed: there each quote is escaped. */
export const declaresConditionWords = (revision: unknown): boolean =>
  /"kind":"(?:hasWords|dayOfMonth)"/u.test(
    JSON.stringify((revision as { surfaces?: unknown } | null)?.surfaces ?? []),
  );

type Node = { readonly schemaVersion: typeof VALIDATION_NODE_VERSION };
export type TodayOperand = Node & {
  readonly kind: 'today';
  readonly of: 'day' | 'week' | 'month';
  readonly add: number;
};
export type EngineOperand = Node & {
  readonly kind: 'engine';
  readonly valueId: string;
};
export type ConditionOperand = ValidationOperand | TodayOperand | EngineOperand;
export type ConditionOperator =
  | 'equal'
  | 'notEqual'
  | 'lessThan'
  | 'lessThanOrEqual'
  | 'greaterThan'
  | 'greaterThanOrEqual';
export type Condition = Node &
  (
    | { readonly kind: 'required'; readonly operand: ConditionOperand }
    | {
        readonly kind: 'comparison';
        readonly operator: ConditionOperator;
        readonly left: ConditionOperand;
        readonly right: ConditionOperand;
      }
    | {
        readonly kind: 'hasWords';
        readonly operand: ConditionOperand;
        readonly words: string;
      }
    | {
        readonly kind: 'dayOfMonth';
        readonly operand: ConditionOperand;
        readonly first: number;
        /** 31 is the last day of any month. */
        readonly last: number;
      }
    | { readonly kind: 'not'; readonly term: Condition }
    | { readonly kind: 'all' | 'any'; readonly terms: readonly Condition[] }
    | {
        readonly kind: 'someLine';
        /** The line table's link to the record. */
        readonly relationId: string;
        /** Asked of one line; it reads that line, never the record. */
        readonly term: Condition;
      }
    | ({ readonly kind: 'linkedHas' } & LinkedHasNode)
  );
export type SomeLine = Extract<Condition, { readonly kind: 'someLine' }>;
export type HasNamer = Extract<Condition, { readonly kind: 'linkedHas' }>;

/** How deep it nests, and how many terms stand beside each other. */
export const CONDITION_DEPTH = 3;
export const CONDITION_TERMS = 8;
/** The longest text whose words a condition looks for. */
export const CONDITION_WORDS_MAXIMUM = 100;
/** Ten years: beyond it a number of days is a typing mistake. */
export const MAXIMUM_DAYS_MOVED = 3_660;

export function conditionSchema(
  scalars: CanonicalValidationScalars,
  /** Whether it may ask of the lines of the record, and of what names it. */
  { lines = false }: { readonly lines?: boolean } = {},
): z.ZodType<Condition> {
  const schemaVersion = z.literal(VALIDATION_NODE_VERSION);
  const { required, comparison } = validationLeaves(scalars, [
    z.strictObject({
      kind: z.literal('today'),
      schemaVersion,
      of: z.enum(['day', 'week', 'month']),
      add: z.int().min(-MAXIMUM_DAYS_MOVED).max(MAXIMUM_DAYS_MOVED),
    }),
    z.strictObject({
      kind: z.literal('engine'),
      schemaVersion,
      valueId: scalars.canonicalId,
    }),
  ]);
  const { operand } = required.shape;
  const hasWords = z.strictObject({
    kind: z.literal('hasWords'),
    schemaVersion,
    operand,
    words: z.string().min(1).max(CONDITION_WORDS_MAXIMUM),
  });
  const dayOfMonth = z
    .strictObject({
      kind: z.literal('dayOfMonth'),
      schemaVersion,
      operand,
      first: z.int().min(1).max(31),
      last: z.int().min(1).max(31),
    })
    .refine(({ first, last }) => first <= last);
  const leaves = [required, comparison, hasWords, dayOfMonth] as const;
  const someLine = (term: z.ZodType) =>
    z.strictObject({
      kind: z.literal('someLine'),
      schemaVersion,
      relationId: scalars.canonicalId,
      term,
    });
  const linkedHas = z.strictObject({
    kind: z.literal('linkedHas'),
    schemaVersion,
    ...linkedHasParts(scalars.canonicalId),
  });
  const at = (depth: number, ofLine?: z.ZodType): z.ZodType => {
    const widened = ofLine ? ([someLine(ofLine), linkedHas] as const) : [];
    if (depth === CONDITION_DEPTH)
      return z.discriminatedUnion('kind', [...leaves, ...widened]);
    const child = at(depth + 1, ofLine);
    const terms = z.array(child).min(1).max(CONDITION_TERMS);
    return z.discriminatedUnion('kind', [
      ...leaves,
      ...widened,
      z.strictObject({ kind: z.literal('not'), schemaVersion, term: child }),
      z.strictObject({ kind: z.literal('all'), schemaVersion, terms }),
      z.strictObject({ kind: z.literal('any'), schemaVersion, terms }),
    ]);
  };
  return at(1, lines ? at(1) : undefined) as z.ZodType<Condition>;
}

/** The currency of an amount: one for all, or a value of the row says it. */
export type ConditionCurrency =
  | { readonly kind: 'fixed'; readonly code: string }
  | {
      readonly kind: 'stored';
      /** The value beside it, read with the same rights. */
      readonly by: string;
      readonly codes: readonly string[];
      /** Of a line: the record it belongs to says it. */
      readonly ofParent?: true;
    };
/** Something of a row that a condition can be asked of, as the asker offers it. */
export interface ConditionValue {
  readonly operand: Exclude<
    ConditionOperand,
    { readonly kind: 'literal' | 'today' }
  >;
  readonly label: string;
  readonly kind:
    | 'day'
    /** A moment: beside a day it is the day it falls on. */
    | 'moment'
    | 'number'
    | 'money'
    | 'text'
    | 'choice'
    | 'yesNo'
    /** Only whether it is filled in. */
    | 'link';
  readonly currency?: ConditionCurrency;
  readonly options?: readonly EngineOption[];
  /** For a value of a linked record: the list of that type it is read by. */
  readonly readBy?: string;
  /** A value of the lines of the record, under the name of their list. */
  readonly line?: {
    readonly relationId: string;
    readonly list: string;
    /** What it is called on the line itself. */
    readonly label: string;
  };
}

/** One spelling of what an operand reads: how a value is looked up. */
export function operandKey(operand: ConditionOperand): string {
  switch (operand.kind) {
    case 'field':
      return operand.select === 'value'
        ? operand.fieldId
        : `${operand.fieldId} ${operand.select}`;
    case 'path':
      return [...operand.relationIds, operand.fieldId].join(' ');
    case 'link':
      return operand.relationId;
    case 'engine':
      return operand.valueId;
    default:
      return '';
  }
}

/** The same for a value a form offers: one of a line is another value. */
export const valueKey = ({ operand, line }: ConditionValue): string =>
  line ? `${line.relationId}/${operandKey(operand)}` : operandKey(operand);

/** What a condition asks of lines, each question once in order. */
export function lineQuestions(condition: Condition): readonly SomeLine[] {
  switch (condition.kind) {
    case 'someLine':
      return [condition];
    case 'not':
      return lineQuestions(condition.term);
    case 'all':
    case 'any':
      return condition.terms.flatMap(lineQuestions);
    default:
      return [];
  }
}

/** What a condition asks of the records that name this one. */
export function namerQuestions(condition: Condition): readonly HasNamer[] {
  switch (condition.kind) {
    case 'linkedHas':
      return [condition];
    case 'not':
      return namerQuestions(condition.term);
    case 'all':
    case 'any':
      return condition.terms.flatMap(namerQuestions);
    default:
      return [];
  }
}

/** Every operand of a condition that reads the row, in order; what it reads of
 * a line is no value of the row (`lineQuestions`). */
export function conditionReads(
  condition: Condition,
): readonly ConditionValue['operand'][] {
  const operands = (one: Condition): readonly ConditionOperand[] => {
    switch (one.kind) {
      case 'required':
      case 'hasWords':
      case 'dayOfMonth':
        return [one.operand];
      case 'comparison':
        return [one.left, one.right];
      case 'not':
        return operands(one.term);
      case 'someLine':
      case 'linkedHas':
        return [];
      default:
        return one.terms.flatMap(operands);
    }
  };
  return operands(condition).filter(
    (one): one is ConditionValue['operand'] =>
      one.kind !== 'literal' && one.kind !== 'today',
  );
}
const some = (
  condition: Condition,
  test: (operand: ConditionOperand) => boolean,
): boolean => {
  switch (condition.kind) {
    case 'required':
    case 'hasWords':
    case 'dayOfMonth':
      return test(condition.operand);
    case 'comparison':
      return test(condition.left) || test(condition.right);
    case 'not':
    case 'someLine':
      return some(condition.term, test);
    case 'linkedHas':
      return false;
    default:
      return condition.terms.some((term) => some(term, test));
  }
};
/** Whether it needs to know which day it is for the company. */
export const asksToday = (condition: Condition): boolean =>
  some(condition, ({ kind }) => kind === 'today');

/**
 * A condition as a design or a request holds it: beside the words, by which
 * value of the row an amount's currency is known, and by which list a linked
 * record is read. Written out, so that whoever may not see one of them is told
 * nothing by the condition.
 */
export type BoundCondition = {
  readonly where: Condition;
  readonly currencies?: readonly { readonly of: string; readonly by: string }[];
  readonly links?: readonly {
    readonly relationId: string;
    readonly queryId: string;
  }[];
};
export const boundConditionSchema = (
  scalars: CanonicalValidationScalars,
): z.ZodType<BoundCondition> =>
  z.strictObject({
    where: conditionSchema(scalars),
    currencies: z
      .array(
        z.strictObject({
          of: z.string().min(1).max(600),
          by: scalars.canonicalId,
        }),
      )
      .min(1)
      .max(24)
      .optional(),
    links: z
      .array(
        z.strictObject({
          relationId: scalars.canonicalId,
          queryId: scalars.canonicalId,
        }),
      )
      .min(1)
      .max(8)
      .optional(),
  }) as unknown as z.ZodType<BoundCondition>;

/** The condition with what it rests on; the same for the same condition. */
export function bindCondition(
  where: Condition,
  values: readonly ConditionValue[],
): BoundCondition {
  const known = new Map(values.map((one) => [operandKey(one.operand), one]));
  const currencies = new Map<string, string>();
  const links = new Map<string, string>();
  for (const operand of conditionReads(where)) {
    const key = operandKey(operand);
    const value = known.get(key);
    if (value?.currency?.kind === 'stored')
      currencies.set(key, value.currency.by);
    if (operand.kind === 'path' && value?.readBy)
      links.set(operand.relationIds[0]!, value.readBy);
  }
  const sorted = (map: ReadonlyMap<string, string>) =>
    [...map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return {
    where,
    ...(currencies.size && {
      currencies: sorted(currencies).map(([of, by]) => ({ of, by })),
    }),
    ...(links.size && {
      links: sorted(links).map(([relationId, queryId]) => ({
        relationId,
        queryId,
      })),
    }),
  };
}

/** The canonical shapes, kept local as in `engine-sources.ts`. */
const REQUEST: CanonicalValidationScalars = {
  canonicalId: z
    .string()
    .max(240)
    .regex(
      /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
    ),
  currencyCode: z.string().regex(/^[A-Z]{3}$/u),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u)
    .refine((day) => {
      const at = new Date(`${day}T00:00:00Z`);
      return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day);
    }),
  decimal: z
    .string()
    .max(40)
    .regex(/^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/u),
  integer: z
    .string()
    .max(40)
    .regex(/^(?:0|-?[1-9]\d*)$/u),
};
/** The same shapes, for a design kept apart from `schemas.ts`. */
export const PLAIN_CONDITION_SCALARS = REQUEST;
/** A condition where no canonical schema is at hand: in a request, or in a
 * member that the canonical schemas themselves are made of. */
export const PlainBoundConditionSchema = boundConditionSchema(REQUEST);
/** The condition a request carries, or null when it is no such thing. */
export function parseBoundCondition(value: unknown): BoundCondition | null {
  const parsed = PlainBoundConditionSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const DAY = 86_400_000;
const numberOf = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;
const dayOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
/** The day an operand names when it is `today` for the company. */
export function dayMeant(
  { of, add }: Pick<TodayOperand, 'of' | 'add'>,
  today: string,
): string {
  if (of === 'month') {
    const [year, month] = today.split('-').map(Number) as [number, number];
    return new Date(Date.UTC(year, month - 1 + add, 1))
      .toISOString()
      .slice(0, 10);
  }
  const day = numberOf(today);
  // 1 January 1970 was a Thursday.
  const monday = day - ((((day + 3) % 7) + 7) % 7);
  return of === 'week' ? dayOf(monday + 7 * add) : dayOf(day + add);
}

/** What parts two words: all but letters and figures. `conditionSql` names the
 * same characters from the other side: signs, spaces and marks. */
const BETWEEN_WORDS =
  /[^\u0030-\u0039\u0041-\u005a\u0061-\u007a\u00c0-\u1fff\u2070-\u2fff\u3040-\u{10ffff}]+/gu;
/** The last of them: one row is asked by every rule of a company. */
const plained = new Map<string, string>();
/**
 * A text as its words are compared: small letters without accents, one space
 * between two words. The same steps stand in `condition-sql.ts`.
 */
export function plainWords(text: string): string {
  const known = plained.get(text);
  if (known !== undefined) return known;
  const plain = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .replaceAll('ς', 'σ')
    .replace(BETWEEN_WORDS, ' ')
    .trim();
  if (plained.size >= 1_000) plained.clear();
  plained.set(text, plain);
  return plain;
}

/** Several answers as one: all of them, or any. */
export function joinedTruth(
  kind: 'all' | 'any',
  found: readonly Truth[],
): Truth {
  const decisive = kind === 'all' ? 'false' : 'true';
  if (found.includes(decisive)) return decisive;
  if (found.includes('unknown')) return 'unknown';
  return kind === 'all' ? 'true' : 'false';
}

/**
 * The answer for one row that is at hand (a row of a file, a record on its
 * page). `read` gives a value by its operand: a moment beside a day as that day.
 */
export function conditionTruth(
  condition: Condition,
  read: (operand: ConditionValue['operand']) => ValidationScalar | null,
  today: string | null,
  /** The answer over the lines; without it nobody can tell. */
  ofLines: (question: SomeLine) => Truth = () => 'unknown',
  /** The same over what names the record. */
  ofNamers: (question: HasNamer) => Truth = () => 'unknown',
): Truth {
  const value = (
    operand: Exclude<ConditionOperand, { kind: 'literal' }>,
  ): ResolvedOperand => {
    const scalar: ValidationScalar | null =
      operand.kind === 'today'
        ? today === null
          ? null
          : { kind: 'date', value: dayMeant(operand, today) }
        : read(operand);
    return scalar === null
      ? { status: 'absent' }
      : { status: 'present', scalar };
  };
  const walk = (one: Condition): Truth => {
    if (one.kind === 'not') {
      const inner = walk(one.term);
      if (inner === 'unknown') return inner;
      return inner === 'true' ? 'false' : 'true';
    }
    if (one.kind === 'all' || one.kind === 'any')
      return joinedTruth(one.kind, one.terms.map(walk));
    if (one.kind === 'someLine') return ofLines(one);
    if (one.kind === 'linkedHas') return ofNamers(one);
    if (one.kind === 'hasWords' || one.kind === 'dayOfMonth') {
      if (one.operand.kind === 'literal') return 'unknown';
      const found = value(one.operand);
      if (found.status !== 'present') return 'unknown';
      const { scalar } = found;
      if (one.kind === 'hasWords')
        return scalar.kind !== 'text'
          ? 'unknown'
          : ` ${plainWords(scalar.value)} `.includes(
                ` ${plainWords(one.words)} `,
              )
            ? 'true'
            : 'false';
      if (scalar.kind !== 'date') return 'unknown';
      const day = Number(scalar.value.slice(8, 10));
      return day >= one.first && day <= one.last ? 'true' : 'false';
    }
    // One leaf at a time: two amounts in two currencies are not compared, and
    // that says nothing of the other terms.
    const answer = inspectValidation(one as never, value as never);
    return answer.status === 'evaluated' ? answer.value : 'unknown';
  };
  return walk(condition);
}

/**
 * What of a condition a row does not meet: the terms that are not true where all
 * must be, else the whole. None: it is met. One: the row almost fits.
 */
export function conditionMisses(
  condition: Condition,
  read: Parameters<typeof conditionTruth>[1],
  today: string | null,
): readonly Condition[] {
  return (condition.kind === 'all' ? condition.terms : [condition]).filter(
    (term) => conditionTruth(term, read, today) !== 'true',
  );
}

const numeric = (kind: ConditionValue['kind']) =>
  kind === 'number' || kind === 'money';
const dated = (kind: ConditionValue['kind']) =>
  kind === 'day' || kind === 'moment';
const listed = (names: readonly string[], joint: string) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} ${joint} ${names.at(-1)!}`;

/** The values of the row itself, by their operand. */
const ownValues = (values: readonly ConditionValue[]) =>
  new Map(
    values.flatMap((one) =>
      one.line ? [] : [[operandKey(one.operand), one] as const],
    ),
  );
/** The values of one list of lines, as a question about one line reads them. */
export const lineValues = (
  values: readonly ConditionValue[],
  relationId: string,
): readonly (ConditionValue & { readonly list: string })[] =>
  values.flatMap(({ line, ...value }) =>
    line?.relationId === relationId
      ? [{ ...value, label: line.label, list: line.list }]
      : [],
  );

/**
 * Why a condition cannot be asked here, in the owner's words; null when it can.
 * Customize, the canonical check and every other asker use this one.
 */
export function conditionProblem(
  condition: Condition,
  values: readonly ConditionValue[],
  at: {
    /** What a row is called ("Repair bill"). */
    readonly rowLabel: string;
    /** Whether each row belongs to a company, which has a day of its own. */
    readonly ofCompany: boolean;
    /** What can name the row; without it nobody asks that here. */
    readonly namers?: readonly LinkedHasOffer[] | undefined;
  },
): string | null {
  const known = ownValues(values);
  const missing = `${at.rowLabel} has nothing by that name to go by.`;
  const comparison = ({
    left,
    right,
    operator,
  }: Extract<Condition, { kind: 'comparison' }>): string | null => {
    if (left.kind === 'literal' || left.kind === 'today')
      return 'Name first what is compared, then what it is compared with.';
    const value = known.get(operandKey(left));
    if (!value) return missing;
    const { label, kind, currency, options } = value;
    const same = operator === 'equal' || operator === 'notEqual';
    if (kind === 'link')
      return `Of ${label} it can only be asked whether it is filled in.`;
    if (right.kind === 'today') {
      if (!dated(kind))
        return `${label} is not a date. Do not compare it with a day.`;
      return at.ofCompany
        ? null
        : `${at.rowLabel} belongs to every company, and each has its own day. Compare ${label} with a fixed day.`;
    }
    if (right.kind !== 'literal') {
      const other = known.get(operandKey(right));
      if (!other) return missing;
      const alike =
        kind === other.kind &&
        (kind !== 'money' ||
          JSON.stringify(currency) === JSON.stringify(other.currency));
      return alike && (same || dated(kind) || numeric(kind))
        ? null
        : `${label} and ${other.label} cannot be compared with each other.`;
    }
    const { scalar } = right;
    if (dated(kind))
      return scalar.kind === 'date'
        ? null
        : `${label} is a date. Compare it with a day.`;
    if (numeric(kind)) {
      if (scalar.kind !== 'decimal')
        return `${label} is a number. Compare it with a number.`;
      if (kind === 'number')
        return scalar.currency === null
          ? null
          : `${label} is not an amount, so it has no currency.`;
      if (scalar.currency === null)
        return `Say in which currency ${label} is compared.`;
      const codes =
        currency?.kind === 'fixed' ? [currency.code] : (currency?.codes ?? []);
      return codes.length === 0 || codes.includes(scalar.currency)
        ? null
        : `${label} is not kept in ${scalar.currency}. Choose ${listed(codes, 'or')}.`;
    }
    if (!same)
      return `${label} has no order. Ask whether it is one or another.`;
    if (kind === 'yesNo')
      return scalar.kind === 'boolean' ? null : `${label} is yes or no.`;
    if (scalar.kind !== 'text') return `${label} is not a number or a date.`;
    return kind !== 'choice' ||
      options?.some(({ optionId }) => optionId === scalar.value)
      ? null
      : `${label} has no such choice. Choose one of: ${listed(
          (options ?? []).map((one) => one.label),
          'or',
        )}.`;
  };
  const walk = (one: Condition): string | null => {
    switch (one.kind) {
      case 'required':
        return one.operand.kind !== 'literal' &&
          one.operand.kind !== 'today' &&
          known.has(operandKey(one.operand))
          ? null
          : missing;
      case 'comparison':
        return comparison(one);
      case 'hasWords':
      case 'dayOfMonth': {
        const value =
          one.operand.kind === 'literal' || one.operand.kind === 'today'
            ? undefined
            : known.get(operandKey(one.operand));
        if (!value) return missing;
        if (one.kind === 'hasWords')
          return value.kind !== 'text'
            ? `${value.label} is not a text, so it has no words.`
            : plainWords(one.words) === ''
              ? `Say which words ${value.label} has: a letter or a number at least.`
              : null;
        if (!dated(value.kind))
          return `${value.label} is not a date, so it is no day of a month.`;
        // A form may bring what the schema never lets in.
        if (!(one.first >= 1 && one.first <= one.last && one.last <= 31))
          return `Say from which day of the month to which, from 1 to 31, for ${value.label}.`;
        return value.kind === 'moment' && !at.ofCompany
          ? `${at.rowLabel} belongs to every company, and each has its own day. ${value.label} cannot be compared with a day of the month.`
          : null;
      }
      case 'not':
        return walk(one.term);
      case 'someLine': {
        const [first, ...rest] = lineValues(values, one.relationId);
        return first
          ? conditionProblem(one.term, [first, ...rest], {
              ...at,
              rowLabel: `A line of ${first.list}`,
              namers: undefined,
            })
          : `${at.rowLabel} has no such lines to go by.`;
      }
      case 'linkedHas':
        return at.namers
          ? linkedHasProblem(one, at.namers, at.rowLabel)
          : missing;
      default: {
        const said = one.terms.map((term) => JSON.stringify(term));
        return new Set(said).size === said.length
          ? one.terms.reduce<string | null>(
              (found, term) => found ?? walk(term),
              null,
            )
          : 'The same condition stands there twice. Give each once.';
      }
    }
  };
  return walk(condition);
}

const units = (n: number, unit: string) =>
  `${String(n)} ${unit}${n === 1 ? '' : 's'}`;
/** A day of `today`, as a person says it. */
function dayWords({ of, add }: TodayOperand): string {
  if (of === 'day')
    return add === 0
      ? 'today'
      : add < 0
        ? `${units(-add, 'day')} ago`
        : `${units(add, 'day')} from today`;
  const which =
    add === 0
      ? `this ${of}`
      : add === 1
        ? `next ${of}`
        : add === -1
          ? `last ${of}`
          : add < 0
            ? `the ${of} ${units(-add, of)} ago`
            : `the ${of} ${units(add, of)} from now`;
  return `the first day of ${which}`;
}

const DATED: Readonly<Record<ConditionOperator, string>> = {
  equal: 'is',
  notEqual: 'is not',
  lessThan: 'is before',
  lessThanOrEqual: 'is on or before',
  greaterThan: 'is after',
  greaterThanOrEqual: 'is on or after',
};
const COUNTED: Readonly<Record<ConditionOperator, string>> = {
  equal: 'is',
  notEqual: 'is not',
  lessThan: 'is less than',
  lessThanOrEqual: 'is at most',
  greaterThan: 'is more than',
  greaterThanOrEqual: 'is at least',
};

/**
 * A condition in words without a full stop: "Due is before today and Left is
 * more than CAD 0". One text for the form, the list and whoever approves.
 */
export function conditionWords(
  condition: Condition,
  values: readonly ConditionValue[],
  namers: readonly LinkedHasOffer[] = [],
): string {
  const known = ownValues(values);
  const label = (operand: ConditionOperand) =>
    known.get(operandKey(operand))?.label ?? 'a value';
  const said = (
    operand: ConditionOperand,
    beside?: ConditionOperand,
  ): string => {
    if (operand.kind === 'today') return dayWords(operand);
    if (operand.kind !== 'literal') return label(operand);
    const { scalar } = operand;
    if (scalar.kind === 'boolean') return scalar.value ? 'yes' : 'no';
    if (scalar.kind === 'decimal' && scalar.currency !== null)
      return `${scalar.currency} ${scalar.value}`;
    return (
      (beside &&
        known
          .get(operandKey(beside))
          ?.options?.find(({ optionId }) => optionId === scalar.value)
          ?.label) ??
      scalar.value
    );
  };
  const comparison = (
    one: Extract<Condition, { kind: 'comparison' }>,
  ): string => {
    const { left, right, operator } = one;
    const kind = known.get(operandKey(left))?.kind;
    // "More than 30 days ago", not "before 30 days ago".
    if (right.kind === 'today' && right.of === 'day' && right.add !== 0) {
      if (operator === 'lessThan' && right.add < 0)
        return `${label(left)} is more than ${units(-right.add, 'day')} ago`;
      if (operator === 'greaterThan' && right.add > 0)
        return `${label(left)} is more than ${units(right.add, 'day')} from today`;
    }
    return `${label(left)} ${(kind && dated(kind) ? DATED : COUNTED)[operator]} ${said(right, left)}`;
  };
  /** "is this week", "is today or within the last 30 days", "is from 1 to 5". */
  const between = (terms: readonly Condition[]): string | null => {
    const [low, high] = terms;
    if (
      terms.length !== 2 ||
      low?.kind !== 'comparison' ||
      high?.kind !== 'comparison' ||
      low.operator !== 'greaterThanOrEqual' ||
      operandKey(low.left) !== operandKey(high.left)
    )
      return null;
    const [from, to] = [low.right, high.right];
    if (from.kind === 'today' && to.kind === 'today') {
      if (
        high.operator === 'lessThan' &&
        from.of === to.of &&
        from.of !== 'day' &&
        from.add === 0 &&
        to.add === 1
      )
        return `${label(low.left)} is this ${from.of}`;
      if (
        high.operator === 'lessThanOrEqual' &&
        from.of === 'day' &&
        to.of === 'day'
      ) {
        if (to.add === 0 && from.add < 0)
          return `${label(low.left)} is today or within the last ${units(-from.add, 'day')}`;
        if (from.add === 0 && to.add > 0)
          return `${label(low.left)} is today or within the next ${units(to.add, 'day')}`;
      }
    }
    return high.operator === 'lessThanOrEqual'
      ? `${label(low.left)} is from ${said(from, low.left)} to ${said(to, low.left)}`
      : null;
  };
  /** "Stage is Open, Waiting or Done". */
  const oneOf = (terms: readonly Condition[]): string | null => {
    const first = terms[0];
    const same =
      first?.kind === 'comparison' &&
      terms.every(
        (term) =>
          term.kind === 'comparison' &&
          term.operator === 'equal' &&
          term.right.kind === 'literal' &&
          operandKey(term.left) === operandKey(first.left),
      );
    return same
      ? `${label(first.left)} is ${listed(
          terms.map((term) =>
            term.kind === 'comparison' ? said(term.right, term.left) : '',
          ),
          'or',
        )}`
      : null;
  };
  const walk = (one: Condition, inside: boolean): string => {
    switch (one.kind) {
      case 'required':
        return `${label(one.operand)} is filled in`;
      case 'comparison':
        return comparison(one);
      case 'hasWords':
        return `${label(one.operand)} has “${one.words}”`;
      case 'dayOfMonth':
        return one.first === one.last
          ? `${label(one.operand)} is day ${String(one.first)} of its month`
          : `${label(one.operand)} is from day ${String(one.first)} to ${one.last === 31 ? 'the last' : String(one.last)} of its month`;
      case 'not':
        return one.term.kind === 'required'
          ? `${label(one.term.operand)} is empty`
          : one.term.kind === 'linkedHas'
            ? ((text) => (inside ? `(${text})` : text))(
                `there is no ${linkedHasWords(one.term, namers)}`,
              )
            : `it is not so that ${walk(one.term, true)}`;
      case 'someLine': {
        const of = lineValues(values, one.relationId);
        const text = `on at least one line of “${of[0]?.list ?? 'its lines'}” ${conditionWords(one.term, of)}`;
        return inside && one.term.kind !== 'comparison' ? `(${text})` : text;
      }
      case 'linkedHas': {
        const text = `there is a ${linkedHasWords(one, namers)}`;
        return inside ? `(${text})` : text;
      }
      default: {
        const short =
          one.kind === 'all' ? between(one.terms) : oneOf(one.terms);
        if (short !== null) return short;
        const text = one.terms
          .map((term) => walk(term, one.terms.length > 1))
          .join(one.kind === 'all' ? ' and ' : ' or ');
        return inside && one.terms.length > 1 ? `(${text})` : text;
      }
    }
  };
  return walk(condition, false);
}

/**
 * UNIVERSAL-CALCULATIONS-1: the owner-facing text of the ONE derived-value
 * language. The Customize formula editor reads what an owner types into an
 * `addDerivedValue` term (the same change kind the AI drafter proposes), and
 * prints any such term back as text, so a drafted and a typed formula review
 * the same way. It decides nothing about typing: the compiler's binder types,
 * orders and cycle-checks the declaration at preview.
 *
 *   [Hours] * [Rate]                       fields by their label, in brackets
 *   header[Discount %]                     a number of the line's own header
 *   [Customer].[Discount %]                a number of the record a link of
 *                                          this record points to, read when
 *                                          this record is saved
 *   min(a, b)  max(a, b)                   the smaller / larger of two values
 *   round(x, 2)  round(x, 2, half_even)    half_even | half_up | up | down
 *   if([Hours] > 8, a, b)                  =, <>, <, <=, >, >=; and(..), or(..)
 *   days([End], [Start])                   whole calendar days between two,
 *                                          the end first, as in Excel; between
 *                                          DATE fields (a date-time span is
 *                                          rounded half up to whole days)
 *   duration([From], [To], hours, 2, up)   days | hours | minutes, places,
 *                                          half_up | up | down
 *   shift([Sold], 365, days)               a date moved by a whole number
 *   divide([Cost], [Quantity], 4)          a division kept to given places
 *   sum([Lines].[Amount])  count([Lines])  lowest(..)  highest(..)
 *                                          a total of a collection's records;
 *                                          the formula is then a new derived
 *                                          total of the record
 *   weekdays([Start], [End])  weekend_days([Start], [End])
 *   months([Out], [Back])  then_weeks([Out], [Back])  then_days([Out], [Back])
 *                                          whole calendar months, the whole
 *                                          weeks left, the days left; a started
 *                                          day counts
 *
 * FORMULAS-1: and the functions people know from Excel, by their Excel names in
 * any case, with a comma or a semicolon between (with semicolons 1,5 is one and
 * a half), a leading =, "text", &, ^ and 5%: average, abs, mod, power, sqrt,
 * int, roundup, rounddown, not, ifs, switch, iferror, isblank, today, year,
 * month, day, edate, eomonth, datedif, networkdays, concat, left, right, mid,
 * upper, lower, len, trim, find, substitute, text, value; and over the records
 * a collection holds sumif, sumifs, countif, countifs, averageif, xlookup,
 * vlookup, index with match. A condition is a yes/no value of its own.
 *
 * `previewFormula` evaluates the expression Customize places for a parsed
 * term (`placeDerivedTerm`) over sample values with the server's own
 * evaluator (`evaluateDerivedField`), so the live sample result and the
 * stored value cannot drift apart.
 */
import {
  childrenOf,
  evaluateDerivedField,
  fieldsReadByManyRoutes,
  NOT_A_NUMBER,
  pathOperandKey,
  termOperandKeys,
  termReadsToday,
  TODAY_KEY,
} from '../../canonical-model/src/line-totals.js';
import type {
  DerivedTerm,
  ReadAs,
} from '../../canonical-model/src/line-totals-schema.js';
import {
  calculationChildren,
  termUsesFunctions,
} from '../../canonical-model/src/derived-calculation.js';
import {
  FORMULA_FAULT_SENTENCES,
  FORMULA_FUNCTIONS,
  isFormulaFunction,
  MAXIMUM_CASES,
  MAXIMUM_FUNCTION_VALUES,
  writtenDay,
  type FormulaFault,
  type FormulaFunction,
  type FormulaType,
} from '../../canonical-model/src/formula-functions.js';
import {
  choiceRefusal,
  formulaTyper,
} from '../../canonical-model/src/formula-types.js';
import { withoutTrailing } from '../../canonical-model/src/linear-text.js';

import { placeDerivedTerm } from './apply/derived-value.js';
import type {
  DerivedValueCondition,
  DerivedValueTerm,
} from './derived-value.js';
import { sayingWhatIsRead } from './formula-holds.js';

export interface FormulaField {
  readonly fieldId: string;
  readonly label: string;
  /** Read through the line's parent link (`header[Label]`). */
  readonly relationId?: string | undefined;
  /**
   * UNIVERSAL-CALCULATIONS-2 (a): read through a link of the record, named
   * by the link's label (`[Customer].[Discount %]`), with `relationId`.
   */
  readonly link?: string | undefined;
  /**
   * UNIVERSAL-CALCULATIONS-2 (b): a number of the records a collection holds
   * (a line table, or the records linking to this one through `relationId`),
   * named by the collection's label: `sum([Lines].[Amount])`.
   */
  readonly collection?: string | undefined;
  /** UNIVERSAL-CALCULATIONS-2 (b): a total of the record, named `[Label]`. */
  readonly total?: boolean | undefined;
  /** FORMULAS-1: a date, a text, a yes/no or a choice; absent: a number. */
  readonly date?: boolean | undefined;
  readonly holds?: ReadAs | undefined;
  /** The options of a choice, by ID, as people read them. */
  readonly options?:
    readonly { readonly id: string; readonly label: string }[] | undefined;
}

/** FORMULAS-1: what the field holds; absent: a number. */
export const heldBy = (field: FormulaField): ReadAs | undefined =>
  field.holds ?? (field.date ? 'date' : undefined);

/** One condition on the records a total counts (`addDerivedValue` `where`). */
export interface FormulaWhere {
  readonly fieldId: string;
  readonly operator:
    | 'equal'
    | 'notEqual'
    | 'lessThan'
    | 'lessThanOrEqual'
    | 'greaterThan'
    | 'greaterThanOrEqual';
  readonly value: string;
}

/**
 * UNIVERSAL-CALCULATIONS-2 (b): a total a formula computes inline, placed
 * as a `total` value of the record (`label`) the formula reads by label.
 */
export interface FormulaAggregate {
  readonly label: string;
  readonly text: string;
  readonly relationId: string;
  readonly operator: 'sum' | 'count' | 'min' | 'max';
  readonly aggregandFieldId?: string | undefined;
  readonly where?: readonly FormulaWhere[] | undefined;
}

export type FormulaParse =
  | {
      readonly status: 'parsed';
      readonly term: DerivedValueTerm;
      /** Totals the formula computes inline; it is then a derived total. */
      readonly aggregates?: readonly FormulaAggregate[];
      /** FORMULAS-1: what it gives, where that is no number. */
      readonly gives?: 'text' | 'yesNo' | 'choice' | 'date';
    }
  | { readonly status: 'refused'; readonly message: string };

const AGGREGATE_WORDS = {
  sum: 'sum',
  count: 'count',
  lowest: 'min',
  highest: 'max',
} as const;

const ROUNDING_WORDS = {
  half_even: 'halfEven',
  half_up: 'halfAwayFromZero',
  up: 'ceiling',
  down: 'floor',
} as const;
const DURATION_ROUNDING_WORDS = {
  half_up: 'halfAwayFromZero',
  up: 'ceiling',
  down: 'floor',
} as const;
const COMPARISONS = {
  '=': 'equal',
  '<>': 'notEqual',
  '<': 'lessThan',
  '<=': 'lessThanOrEqual',
  '>': 'greaterThan',
  '>=': 'greaterThanOrEqual',
} as const;
const CALENDAR_COUNT_WORDS = {
  months: 'months',
  then_weeks: 'weeks',
  then_days: 'days',
} as const;
const MAXIMUM_FORMULA_LENGTH = 2_000;

type Token =
  | { readonly kind: 'number'; readonly text: string; readonly at: number }
  | { readonly kind: 'name'; readonly text: string; readonly at: number }
  | { readonly kind: 'field'; readonly text: string; readonly at: number }
  | { readonly kind: 'text'; readonly text: string; readonly at: number }
  | { readonly kind: 'symbol'; readonly text: string; readonly at: number };

const QUOTED = /^"((?:[^"]|"")*)"/u;
function tokenize(text: string): Token[] | string {
  const tokens: Token[] = [];
  let at = 0;
  // FORMULAS-1: with semicolons between the values a comma is a decimal one.
  const semicolons = text
    .replace(/"(?:[^"]|"")*"|\[[^\]]*\]/gu, '')
    .includes(';');
  while (at < text.length) {
    const rest = text.slice(at);
    const space = /^\s+/u.exec(rest);
    if (space) {
      at += space[0].length;
      continue;
    }
    if (rest.startsWith('[')) {
      const end = rest.indexOf(']');
      if (end < 0)
        return `A field name opened at character ${String(at + 1)} has no closing ].`;
      tokens.push({ kind: 'field', text: rest.slice(1, end).trim(), at });
      at += end + 1;
      continue;
    }
    if (rest.startsWith('"')) {
      const quoted = QUOTED.exec(rest);
      if (!quoted)
        return `A text opened at character ${String(at + 1)} has no closing ".`;
      tokens.push({ kind: 'text', text: quoted[1]!.replaceAll('""', '"'), at });
      at += quoted[0].length;
      continue;
    }
    const number = (semicolons ? /^\d+(?:[.,]\d+)?/u : /^\d+(?:\.\d+)?/u).exec(
      rest,
    );
    if (number) {
      tokens.push({
        kind: 'number',
        text: number[0].replace(',', '.'),
        at,
      });
      at += number[0].length;
      continue;
    }
    const name = /^[A-Za-z_][A-Za-z0-9_]*/u.exec(rest);
    if (name) {
      tokens.push({ kind: 'name', text: name[0].toLowerCase(), at });
      at += name[0].length;
      continue;
    }
    const symbol = /^(?:<=|>=|<>|[-+*/(),;=<>.&^%])/u.exec(rest);
    if (!symbol)
      return `“${rest[0]!}” at character ${String(at + 1)} is not part of a formula.`;
    tokens.push({
      kind: 'symbol',
      text: symbol[0] === ';' ? ',' : symbol[0],
      at,
    });
    at += symbol[0].length;
  }
  return tokens;
}

/** The canonical spelling of a literal (no trailing zeros). */
export function literal(text: string, negative: boolean): string {
  const [whole = '0', fraction = ''] = text.split('.');
  const trimmedWhole = whole.replace(/^0+(?=\d)/u, '');
  const trimmedFraction = withoutTrailing(fraction, '0');
  const value = trimmedFraction
    ? `${trimmedWhole}.${trimmedFraction}`
    : trimmedWhole;
  return negative && value !== '0' ? `-${value}` : value;
}

/** Parse an owner's formula against the fields it may read. */
export function parseFormula(
  text: string,
  fields: readonly FormulaField[],
  /** FORMULAS-1: a choice the formula fills, whose options may be written. */
  fills?: Pick<FormulaField, 'holds' | 'options'>,
  /**
   * Typed from now on: a comparison with an empty number or date is "no",
   * also where an if works out a number. Without it such an if stays empty,
   * as every formula that stands does, and as one is printed.
   */
  emptyIsNo = false,
): FormulaParse {
  if (!text.trim()) return { status: 'refused', message: 'Type a formula.' };
  if (text.length > MAXIMUM_FORMULA_LENGTH)
    return {
      status: 'refused',
      message: `Keep a formula under ${String(MAXIMUM_FORMULA_LENGTH)} characters.`,
    };
  const tokens = tokenize(text);
  if (typeof tokens === 'string') return { status: 'refused', message: tokens };
  // As in Excel a formula may begin with "=".
  let position = tokens[0]?.kind === 'symbol' && tokens[0].text === '=' ? 1 : 0;
  const peek = () => tokens[position];
  const fail = (message: string): never => {
    throw new FormulaError(message);
  };
  const where = (token: Token | undefined) =>
    token ? ` at character ${String(token.at + 1)}` : ' at the end';
  const expect = (symbol: string) => {
    const token = peek();
    if (token?.kind !== 'symbol' || token.text !== symbol)
      fail(`Expected “${symbol}”${where(token)}.`);
    position += 1;
  };
  const kindOf = (field: FormulaField) =>
    field.collection !== undefined
      ? 'collection'
      : field.link !== undefined
        ? 'link'
        : field.relationId
          ? 'header'
          : 'own';
  const aggregates: FormulaAggregate[] = [];
  // UNIVERSAL-CALCULATIONS-2 (b): sum / count / lowest / highest over a
  // collection, read by the label of the total it places.
  const aggregate = (
    word: keyof typeof AGGREGATE_WORDS,
    ranges?: Ranges,
  ): DerivedValueTerm => {
    if (!ranges) expect('(');
    const named = ranges ? ranges.named : peek();
    if (named?.kind !== 'field')
      fail(
        `${word}() reads a [Collection]${word === 'count' ? '' : '.[Field]'}${where(named)}.`,
      );
    if (!ranges) position += 1;
    const collectionKey = named!.text.trim().toLowerCase();
    const members = fields.filter(
      (field) =>
        kindOf(field) === 'collection' &&
        field.collection!.trim().toLowerCase() === collectionKey,
    );
    if (!members.length) {
      const offered = [
        ...new Set(
          fields
            .filter((f) => kindOf(f) === 'collection')
            .map((f) => `[${f.collection!}]`),
        ),
      ].join(', ');
      return fail(
        `There is no collection named “${named!.text}”.${offered ? ` You can total ${offered}.` : ''}`,
      );
    }
    const relationIds = new Set(members.map((member) => member.relationId));
    if (relationIds.size > 1)
      return fail(
        `“${named!.text}” names more than one collection: rename one so each name is distinct.`,
      );
    const operator = AGGREGATE_WORDS[word];
    let hit: FormulaField | undefined;
    if (word !== 'count') {
      let inner = ranges?.inner;
      if (!ranges) {
        const dot = peek();
        if (dot?.kind !== 'symbol' || dot.text !== '.')
          fail(`${word}() reads [${named!.text}].[Field]${where(dot)}.`);
        position += 1;
        inner = peek();
        if (inner?.kind !== 'field')
          fail(`${word}() reads [${named!.text}].[Field]${where(inner)}.`);
        position += 1;
      }
      const key = inner!.text.trim().toLowerCase();
      const hits = members.filter(
        (member) => member.label.trim().toLowerCase() === key,
      );
      if (hits.length > 1)
        return fail(
          `[${named!.text}].[${inner!.text}] could be more than one field: rename one so each name is distinct.`,
        );
      hit = hits[0];
      if (!hit || heldBy(hit))
        return fail(
          `[${named!.text}] has no number named “${inner!.text}”. You can use ${members
            .filter((m) => !heldBy(m))
            .map((m) => `[${m.collection!}].[${m.label}]`)
            .join(', ')}.`,
        );
    }
    if (!ranges) expect(')');
    const collection = members[0]!.collection!;
    const text =
      ranges?.text ??
      (hit
        ? `${word}([${collection}].[${hit.label}])`
        : `count([${collection}])`);
    const plain = hit
      ? `${{ sum: 'Sum', min: 'Lowest', max: 'Highest', count: 'Count' }[operator]} of ${hit.label} (${collection})`
      : `Count of ${collection}`;
    // FORMULAS-1: with what it counts by, so two conditions are two totals.
    const label = ranges?.where.length ? named80(plain, ranges.said) : plain;
    // UNIVERSAL-CALCULATIONS-2 fix (L4): the total is placed under this
    // name. A record that already has a value of that name (an earlier
    // formula's total, or an owner's own, perhaps filtered) is never
    // silently reused nor collided with: the owner names it instead.
    if (
      fields.some(
        (entry) =>
          entry.collection === undefined &&
          entry.relationId === undefined &&
          entry.label.trim().toLowerCase() === label.toLowerCase(),
      )
    )
      return fail(
        `This record already has a value named “${label}”: use [${label}] in place of ${text}.`,
      );
    if (!aggregates.some((entry) => entry.label === label))
      aggregates.push({
        label,
        text,
        relationId: members[0]!.relationId!,
        operator,
        ...(hit ? { aggregandFieldId: hit.fieldId } : {}),
        ...(ranges?.where.length ? { where: ranges.where } : {}),
      });
    return { kind: 'value', label };
  };
  /** FORMULAS-1: a `[Collection].[Field]` that is read on purpose. */
  const range = (word: string) => {
    const named = peek();
    const dot = tokens[position + 1];
    const inner = tokens[position + 2];
    if (
      named?.kind !== 'field' ||
      dot?.kind !== 'symbol' ||
      dot.text !== '.' ||
      inner?.kind !== 'field'
    )
      return fail(`${word}() reads a [Collection].[Field]${where(named)}.`);
    position += 3;
    return { named, inner };
  };
  /** Whether what stands inside the brackets is a collection. */
  const overRecords = (): boolean => {
    const named = tokens[position + 1];
    if (named?.kind !== 'field') return false;
    const key = named.text.trim().toLowerCase();
    const is = (label: string | undefined) =>
      label !== undefined && label.trim().toLowerCase() === key;
    return (
      fields.some((field) => is(field.collection)) &&
      !(
        tokens[position + 2]?.text === '.' &&
        fields.some((field) => kindOf(field) === 'link' && is(field.link))
      )
    );
  };
  /** `">5"`, `"Open"`, 5 or true, as one condition on the counted records. */
  const criterion = (
    word: string,
    { named, inner }: ReturnType<typeof range>,
  ): {
    readonly where: FormulaWhere;
    readonly said: string;
    readonly typed: string;
  } => {
    const key = (token: Token) => token.text.trim().toLowerCase();
    const hits = fields.filter(
      (field) =>
        field.collection?.trim().toLowerCase() === key(named) &&
        field.label.trim().toLowerCase() === key(inner),
    );
    const field = hits[0];
    if (!field || hits.length > 1)
      return fail(
        hits.length
          ? `[${named.text}].[${inner.text}] could be more than one field: rename one so each name is distinct.`
          : `[${named.text}] has no field named “${inner.text}”.`,
      );
    const negative = peek()?.text === '-' && peek()?.kind === 'symbol';
    if (negative) position += 1;
    const token = peek();
    const yes =
      token?.kind === 'name' && Object.hasOwn(YES_NO, token.text)
        ? YES_NO[token.text as keyof typeof YES_NO]
        : null;
    if (token?.kind !== 'number' && token?.kind !== 'text' && yes === null)
      return fail(
        `${word}() compares with a value written out, such as "Open", ">5" or 5${where(token)}.`,
      );
    position += 1;
    const typed = `${negative ? '-' : ''}${token!.text}`;
    const parts =
      token!.kind === 'text' ? /^(<=|>=|<>|=|<|>)?(.*)$/su.exec(typed)! : null;
    const sign = (parts?.[1] ?? '=') as keyof typeof COMPARISONS;
    const rest = (parts ? parts[2]! : typed).trim();
    const holds = heldBy(field);
    let value: string | undefined = rest;
    if (holds === 'yesNo')
      value =
        yes !== null
          ? String(yes)
          : Object.hasOwn(YES_NO, rest.toLowerCase())
            ? String(YES_NO[rest.toLowerCase() as keyof typeof YES_NO])
            : undefined;
    else if (holds === 'date')
      value = writtenDay(rest) === null ? undefined : rest;
    else if (!holds)
      value = /^-?\d+(?:\.\d+)?$/u.test(rest)
        ? literal(rest.replace('-', ''), rest.startsWith('-'))
        : undefined;
    if (value === undefined || yes !== (holds === 'yesNo' ? yes : null))
      return fail(
        `“${rest}” does not fit [${named.text}].[${field.label}], which is ${holds === 'yesNo' ? 'a yes/no' : holds === 'date' ? 'a date (write "2026-12-31")' : holds ? 'a text' : 'a number'}.`,
      );
    return {
      where: { fieldId: field.fieldId, operator: COMPARISONS[sign], value },
      said: `${field.label} ${sign} ${rest}`,
      typed: `[${named.text}].[${field.label}], "${`${sign === '=' ? '' : sign}${rest}`.replaceAll('"', '""')}"`,
    };
  };
  /** `sum([X].[Y]...)` where X is no link: a collection, or a wrong name. */
  const namesRecords = (): boolean => {
    const [named, dot] = [tokens[position + 1], tokens[position + 2]];
    return (
      named?.kind === 'field' &&
      dot?.text === '.' &&
      !fields.some(
        (field) =>
          kindOf(field) === 'link' &&
          field.link!.trim().toLowerCase() === named.text.trim().toLowerCase(),
      )
    );
  };
  const comma = () => {
    if (peek()?.kind !== 'symbol' || peek()!.text !== ',') return false;
    position += 1;
    return true;
  };
  const sourceSince = (from: number) =>
    text.slice(
      tokens[from]!.at,
      (tokens[position - 1]?.at ?? 0) + tokens[position - 1]!.text.length,
    );
  /** SUMIF, SUMIFS, COUNTIF, COUNTIFS, AVERAGEIF: a total with conditions. */
  const conditional = (name: string): DerivedValueTerm => {
    const from = position - 1;
    expect('(');
    const several = name.endsWith('ifs');
    const base = name.replace(/ifs?$/u, '');
    let over = several && base !== 'count' ? range(name) : undefined;
    if (over) expect(',');
    const conditions: ReturnType<typeof criterion>[] = [];
    let first: ReturnType<typeof range> | undefined;
    do {
      const read = range(name);
      first ??= read;
      if (
        read.named.text.trim().toLowerCase() !==
        (over ?? first).named.text.trim().toLowerCase()
      )
        fail(`${name}() reads the fields of one collection.`);
      expect(',');
      conditions.push(criterion(name, read));
      if (!several) break;
    } while (comma());
    if (conditions.length > 8) fail(`${name}() takes at most 8 conditions.`);
    if (!several && base !== 'count') over = comma() ? range(name) : first;
    expect(')');
    const ranges = (text: string): Ranges => ({
      named: (over ?? first)!.named,
      ...(over ? { inner: over.inner } : {}),
      where: conditions.map((one) => one.where),
      said: conditions.map((one) => one.said).join(', '),
      text,
    });
    const typed = sourceSince(from);
    if (base === 'count') return aggregate('count', ranges(typed));
    if (base === 'sum') return aggregate('sum', ranges(typed));
    return {
      kind: 'call',
      name: 'mean',
      args: [
        aggregate(
          'sum',
          ranges(typed.replace(/^\w+/u, name.replace('average', 'sum'))),
        ),
        aggregate('count', {
          ...ranges(
            `countifs(${conditions.map((one) => one.typed).join(', ')})`,
          ),
        }),
      ],
    };
  };
  /** INDEX with MATCH, XLOOKUP, VLOOKUP: the number of the record that fits. */
  const lookup = (name: string): DerivedValueTerm => {
    const from = position - 1;
    expect('(');
    let result: ReturnType<typeof range>;
    let wanted: ReturnType<typeof criterion> & { readonly collection: string };
    if (name === 'index') {
      result = range(name);
      expect(',');
      if (peek()?.kind !== 'name' || peek()!.text !== 'match')
        fail(`index() finds its record with match(...)${where(peek())}.`);
      position += 1;
      expect('(');
      wanted = searched('match');
      if (comma()) {
        if (peek()?.kind !== 'number' || peek()!.text !== '0')
          fail(
            `match() finds what is equal: its last value is 0${where(peek())}.`,
          );
        position += 1;
      }
      expect(')');
    } else {
      wanted = searched(name);
      expect(',');
      result = range(name);
      if (name === 'vlookup' && comma()) {
        if (peek()?.kind !== 'name' || peek()!.text !== 'false')
          fail(
            `vlookup() finds what is equal: its last value is false${where(peek())}.`,
          );
        position += 1;
      }
    }
    if (wanted.collection !== result.named.text.trim().toLowerCase())
      fail(`${name}() reads the fields of one collection.`);
    expect(')');
    const ranges: Ranges = {
      ...result,
      where: [wanted.where],
      said: wanted.said,
      text: sourceSince(from),
    };
    return {
      kind: 'call',
      name: 'only',
      args: [aggregate('lowest', ranges), aggregate('highest', ranges)],
    };
  };
  /** `value, [Collection].[Field]`: Excel puts what is sought first. */
  const searched = (name: string) => {
    const at = position;
    if (peek()?.kind === 'symbol' && peek()!.text === '-') position += 1;
    if (!['number', 'text', 'name'].includes(peek()?.kind ?? ''))
      fail(
        `${name}() looks for a value written out, such as "Open" or 5${where(peek())}.`,
      );
    position += 1;
    expect(',');
    const read = range(name);
    const end = position;
    position = at;
    const found = criterion(name, read);
    position = end;
    return { ...found, collection: read.named.text.trim().toLowerCase() };
  };
  // UNIVERSAL-CALCULATIONS-2 (a): `[Link].[Field]`, a number of the record
  // the link points to.
  const linkedNamed = (linkText: string, label: string): DerivedValueTerm => {
    const link = linkText.trim().toLowerCase();
    const key = label.trim().toLowerCase();
    const through = fields.filter(
      (field) =>
        kindOf(field) === 'link' && field.link!.trim().toLowerCase() === link,
    );
    if (!through.length) {
      const links = [
        ...new Set(
          fields.filter((f) => kindOf(f) === 'link').map((f) => `[${f.link!}]`),
        ),
      ].join(', ');
      return fail(
        `There is no link named “${linkText}”.${links ? ` You can read through ${links}.` : ''}`,
      );
    }
    const hits = through.filter(
      (field) => field.label.trim().toLowerCase() === key,
    );
    if (new Set(hits.map((hit) => hit.relationId)).size > 1 || hits.length > 1)
      return fail(
        `“${linkText}”.“${label}” could be more than one field: rename one of the links or fields so each name is distinct.`,
      );
    const hit = hits[0];
    if (!hit)
      return fail(
        `The record [${linkText}] points to has no number or date named “${label}” that can be read here. You can use ${through.map((f) => `[${f.link!}].[${f.label}]`).join(', ')}.`,
      );
    return {
      kind: 'path',
      relationIds: [hit.relationId!],
      fieldId: hit.fieldId,
    };
  };
  const fieldNamed = (label: string, header: boolean): DerivedValueTerm => {
    const key = label.trim().toLowerCase();
    // Fix round (L2): labels that differ only by case or surrounding spaces
    // name no field; the owner is told both, never given the first silently.
    const hits = fields.filter(
      (field) =>
        field.label.trim().toLowerCase() === key &&
        (header
          ? kindOf(field) === 'header'
          : kindOf(field) === 'own' || field.total === true),
    );
    if (hits.length > 1)
      return fail(
        `“${label}” could be ${hits.map((field) => `[${field.label}]`).join(' or ')}: rename one of these fields so each name is distinct.`,
      );
    const hit = hits[0];
    if (!hit) {
      const offered = fields
        .filter((field) => kindOf(field) === (header ? 'header' : 'own'))
        .map((field) => `[${field.label}]`)
        .join(', ');
      return fail(
        `${header ? 'The header has no number' : 'There is no field'} named “${label}”.${offered ? ` You can use ${offered}.` : ''}`,
      );
    }
    if (hit.total) return { kind: 'value', label: hit.label };
    return hit.relationId
      ? { kind: 'path', relationIds: [hit.relationId], fieldId: hit.fieldId }
      : { kind: 'field', fieldId: hit.fieldId };
  };
  const argumentsOf = (name: string, count: number) => {
    expect('(');
    const terms: DerivedValueTerm[] = [whole()];
    while (peek()?.kind === 'symbol' && peek()!.text === ',') {
      position += 1;
      terms.push(whole());
    }
    if (terms.length !== count)
      fail(`${name}() takes ${String(count)} values.`);
    expect(')');
    return { terms };
  };
  const holdsOf = (
    read: Extract<DerivedValueTerm, { kind: 'field' | 'path' | 'value' }>,
  ): FormulaField | undefined =>
    fields.find((field) =>
      read.kind === 'value'
        ? field.total === true && field.label === read.label
        : field.collection === undefined &&
          field.fieldId === read.fieldId &&
          (read.kind === 'field') === (field.relationId === undefined) &&
          (read.kind === 'field' || field.relationId === read.relationIds[0]),
    );
  const saying = (term: DerivedValueTerm) =>
    sayingWhatIsRead(
      term,
      (read) => {
        const field = holdsOf(read);
        return field && heldBy(field);
      },
      false,
    );
  /** FORMULAS-1: what the term gives, or the sentence that says it cannot. */
  const heldType = (
    read: Extract<DerivedValueTerm, { kind: 'field' | 'path' | 'value' }>,
  ): FormulaType => {
    const field = holdsOf(read);
    const holds = field && heldBy(field);
    return holds === 'choice'
      ? { kind: 'choice', options: (field?.options ?? []).map(({ id }) => id) }
      : holds
        ? { kind: holds }
        : PLAIN_NUMBER;
  };
  const typer = formulaTyper({
    today: null,
    held: heldType,
    moved: (term) => (term.kind === 'shift' ? given(term.from) : given(term)),
    number: (term) => {
      const wrong = (one: DerivedTerm, date: boolean): string | null => {
        const type = given(one);
        if (typeof type === 'string') return type;
        const dated = type.kind === 'date' || type.kind === 'dateTime';
        return date
          ? dated
            ? null
            : 'Days are counted between two dates.'
          : type.kind === 'number'
            ? null
            : NOT_A_NUMBER[type.kind];
      };
      switch (term.kind) {
        case 'arithmetic':
          return (
            wrong(term.left, false) ?? wrong(term.right, false) ?? PLAIN_NUMBER
          );
        case 'least':
        case 'greatest':
        case 'round': {
          for (const one of calculationChildren(term)) {
            const found = wrong(one, false);
            if (found) return found;
          }
          return PLAIN_NUMBER;
        }
        case 'duration':
        case 'dayCount':
        case 'calendarCount':
          return wrong(term.from, true) ?? wrong(term.to, true) ?? PLAIN_NUMBER;
        // A field, a linked field or a value of the record by its name.
        default:
          return ['field', 'path', 'value'].includes(term.kind)
            ? heldType(term as never)
            : PLAIN_NUMBER;
      }
    },
  });
  const given = (term: DerivedTerm): FormulaType | string => typer.kindOf(term);
  const typeOf = (term: DerivedValueTerm): FormulaType | string =>
    given(saying(term) as DerivedTerm);
  const kindGiven = (term: DerivedValueTerm): FormulaType['kind'] | null => {
    const type = typeOf(term);
    return typeof type === 'string' ? null : type.kind;
  };
  /** An option written as people read it becomes that option. */
  const optionOf = (
    written: string,
    options: NonNullable<FormulaField['options']>,
  ): DerivedValueTerm => {
    const key = written.trim().toLowerCase();
    const hit =
      options.find(({ label }) => label.trim().toLowerCase() === key) ??
      options.find(({ id }) => id === written);
    return hit
      ? { kind: 'textLiteral', value: hit.id }
      : fail(
          `“${written}” is none of the options: ${options.map(({ label }) => `“${label}”`).join(', ')}.`,
        );
  };
  const optionsOf = (
    term: DerivedValueTerm,
  ): NonNullable<FormulaField['options']> | null => {
    if (
      term.kind === 'field' ||
      term.kind === 'path' ||
      term.kind === 'value'
    ) {
      const field = holdsOf(term);
      return field?.holds === 'choice' ? (field.options ?? []) : null;
    }
    return null;
  };
  /** A text beside a date, a choice or a yes/no is one of theirs. */
  const beside = (
    one: DerivedValueTerm,
    other: DerivedValueTerm,
  ): DerivedValueTerm => {
    if (one.kind !== 'textLiteral' || one.value === '') return one;
    const options = optionsOf(other);
    if (options) return optionOf(one.value, options);
    const kind = kindGiven(other);
    if (kind === 'date')
      return writtenDay(one.value) === null
        ? fail(`Write a date as "2026-12-31", not “${one.value}”.`)
        : { kind: 'dateLiteral', value: one.value };
    const word = one.value.toLowerCase();
    return kind === 'yesNo' && Object.hasOwn(YES_NO, word)
      ? { kind: 'yesNoLiteral', value: YES_NO[word as keyof typeof YES_NO] }
      : one;
  };
  const compared = (
    operator: (typeof COMPARISONS)[keyof typeof COMPARISONS],
    left: DerivedValueTerm,
    right: DerivedValueTerm,
  ): DerivedValueCondition => {
    // `= ""` asks whether it is empty, as in Excel.
    const blank = isBlankText(right) ? left : isBlankText(left) ? right : null;
    if (blank && (operator === 'equal' || operator === 'notEqual')) {
      const empty: DerivedValueCondition = {
        kind: 'yes',
        of: { kind: 'call', name: 'isblank', args: [blank] },
      };
      return operator === 'equal' ? empty : { kind: 'not', term: empty };
    }
    return {
      kind: 'compare',
      operator,
      left: beside(left, right),
      right: beside(right, left),
    };
  };
  const NO_CONDITION =
    'A condition compares two values with =, <>, <, <=, > or >=';
  const asCondition = (term: DerivedValueTerm): DerivedValueCondition => {
    if (term.kind === 'test') return term.when;
    const type = typeOf(term);
    if (typeof type !== 'string' && type.kind === 'yesNo')
      return { kind: 'yes', of: term };
    return fail(
      typeof type === 'string' && term.kind !== 'field'
        ? type
        : `${NO_CONDITION}${where(peek())}.`,
    );
  };
  const condition = (): DerivedValueCondition => asCondition(whole());
  const valuesOf = (name: string): readonly DerivedValueTerm[] => {
    expect('(');
    const terms: DerivedValueTerm[] = [];
    if (peek()?.kind === 'symbol' && peek()!.text === ')') {
      position += 1;
      return terms;
    }
    do terms.push(whole());
    while (comma());
    expect(')');
    if (
      terms.length > MAXIMUM_FUNCTION_VALUES &&
      name !== 'ifs' &&
      name !== 'switch'
    )
      fail(
        `${name}() takes at most ${String(MAXIMUM_FUNCTION_VALUES)} values.`,
      );
    return terms;
  };
  /** Text answers that stand beside a choice or a date read as one of theirs. */
  const alike = (terms: readonly DerivedValueTerm[]): DerivedValueTerm[] =>
    terms.map((term) => {
      const other = terms.find(
        (one) => one.kind !== 'textLiteral' && one !== term,
      );
      return other ? beside(term, other) : term;
    });
  /** What an if, IFS or SWITCH answers about an empty value (`emptyIsNo`). */
  const marked = <T extends DerivedValueTerm>(term: T): T => {
    const kind = kindGiven(term);
    return kind !== null && (kind !== 'number' || emptyIsNo)
      ? { ...term, emptyIs: 'no' }
      : term;
  };
  const chosen = (
    cases: readonly { when: DerivedValueCondition; then: DerivedValueTerm }[],
    otherwise: DerivedValueTerm | undefined,
  ): DerivedValueTerm => {
    if (!cases.length || cases.length > MAXIMUM_CASES)
      fail(`Give 1 to ${String(MAXIMUM_CASES)} cases.`);
    const answers = alike([
      ...cases.map(({ then }) => then),
      ...(otherwise ? [otherwise] : []),
    ]);
    return marked({
      kind: 'choose',
      cases: cases.map(({ when }, at) => ({ when, then: answers[at]! })),
      ...(otherwise ? { else: answers.at(-1)! } : {}),
    });
  };
  /** The functions Excel people type, over the terms the language holds. */
  const excel = (name: string): DerivedValueTerm | null => {
    switch (name) {
      case 'and':
      case 'or': {
        const values = valuesOf(name);
        const terms = values.map(asCondition);
        if (terms.length < 2 || terms.length > 8)
          fail(`${name}() joins 2 to 8 conditions.`);
        return {
          kind: 'test',
          when: { kind: name === 'and' ? 'all' : 'any', terms },
        };
      }
      case 'not': {
        const values = valuesOf(name);
        if (values.length !== 1) fail('not() takes one condition.');
        return {
          kind: 'test',
          when: { kind: 'not', term: asCondition(values[0]!) },
        };
      }
      case 'ifs': {
        const values = valuesOf(name);
        if (!values.length || values.length % 2)
          fail('ifs() takes a condition and its answer, again and again.');
        const pairs = values.flatMap((value, at) =>
          at % 2 ? [] : [{ asked: value, then: values[at + 1]! }],
        );
        const last = pairs.at(-1)!;
        const other =
          pairs.length > 1 &&
          last.asked.kind === 'yesNoLiteral' &&
          last.asked.value;
        return chosen(
          (other ? pairs.slice(0, -1) : pairs).map(({ asked, then }) => ({
            when: asCondition(asked),
            then,
          })),
          other ? last.then : undefined,
        );
      }
      case 'switch': {
        const [about, ...rest] = valuesOf(name);
        if (!about || rest.length < 2)
          return fail(
            'switch() takes a value, then what it may be and the answer, again and again.',
          );
        const other = rest.length % 2 ? rest.at(-1) : undefined;
        return chosen(
          rest
            .slice(0, rest.length - (rest.length % 2))
            .flatMap((value, at, all) =>
              at % 2
                ? []
                : [
                    {
                      when: compared('equal', about, value),
                      then: all[at + 1]!,
                    },
                  ],
            ),
          other,
        );
      }
      case 'roundup':
      case 'rounddown': {
        const [operand, places] = valuesOf(name);
        if (
          !operand ||
          places?.kind !== 'decimalLiteral' ||
          !/^\d{1,2}$/u.test(places.value) ||
          Number(places.value) > 18
        )
          return fail(
            `${name}() takes a number and 0 to 18 whole decimal places.`,
          );
        return {
          kind: 'round',
          operand,
          scale: Number(places.value),
          rounding: name === 'roundup' ? 'awayFromZero' : 'towardZero',
        };
      }
      case 'networkdays': {
        const [from, to, ...more] = valuesOf(name);
        if (!from || !to || more.length)
          return fail('networkdays() takes two dates.');
        // Excel counts the last day too.
        return {
          kind: 'dayCount',
          days: 'weekdays',
          from,
          to: { kind: 'shift', unit: 'days', from: to, amount: ONE },
        };
      }
      case 'datedif': {
        const [from, to, unit] = valuesOf(name);
        const word =
          unit?.kind === 'textLiteral' ? unit.value.toLowerCase() : '';
        const count = (
          part: 'months' | 'weeks' | 'days',
        ): DerivedValueTerm => ({
          kind: 'calendarCount',
          count: part,
          from: from!,
          to: to!,
        });
        const twelve = { kind: 'decimalLiteral', value: '12' } as const;
        if (from && to)
          switch (word) {
            case 'd':
              return daysBetween(from, to);
            case 'm':
              return count('months');
            case 'y':
              return {
                kind: 'call',
                name: 'int',
                args: [
                  {
                    kind: 'arithmetic',
                    operator: 'divide',
                    left: count('months'),
                    right: twelve,
                  },
                ],
              };
            case 'ym':
              return {
                kind: 'call',
                name: 'mod',
                args: [count('months'), twelve],
              };
            case 'md':
              return {
                kind: 'arithmetic',
                operator: 'add',
                left: {
                  kind: 'arithmetic',
                  operator: 'multiply',
                  left: count('weeks'),
                  right: { kind: 'decimalLiteral', value: '7' },
                },
                right: count('days'),
              };
          }
        return fail(
          'datedif() takes two dates and "d", "m", "y", "ym" or "md".',
        );
      }
      case 'date': {
        const parts = valuesOf(name).map((one) =>
          one.kind === 'decimalLiteral' ? one.value : '',
        );
        const value = `${(parts[0] ?? '').padStart(4, '0')}-${(parts[1] ?? '').padStart(2, '0')}-${(parts[2] ?? '').padStart(2, '0')}`;
        return parts.length === 3 && writtenDay(value) !== null
          ? { kind: 'dateLiteral', value }
          : fail(
              'date() takes a year, a month and a day written out, such as date(2026, 12, 31).',
            );
      }
      case 'sumif':
      case 'sumifs':
      case 'countif':
      case 'countifs':
      case 'averageif':
      case 'averageifs':
        return conditional(name);
      case 'index':
      case 'xlookup':
      case 'vlookup':
        return lookup(name);
      default:
        return null;
    }
  };
  const call = (name: Token): DerivedValueTerm => {
    if (Object.hasOwn(YES_NO, name.text) && peek()?.text !== '(')
      return {
        kind: 'yesNoLiteral',
        value: YES_NO[name.text as keyof typeof YES_NO],
      };
    const typed = excel(name.text);
    if (typed) return typed;
    switch (name.text) {
      case 'min':
      case 'max': {
        if (overRecords())
          return aggregate(name.text === 'min' ? 'lowest' : 'highest');
        const terms = valuesOf(name.text);
        if (terms.length < 2) fail(`${name.text}() takes 2 values or more.`);
        // Two numbers keep the term they always had.
        if (terms.length > 2 || kindGiven(terms[0]!) === 'date')
          return {
            kind: 'call',
            name: name.text === 'min' ? 'smallest' : 'largest',
            args: alike(terms),
          };
        return {
          kind: name.text === 'min' ? 'least' : 'greatest',
          left: terms[0]!,
          right: terms[1]!,
        };
      }
      case 'round': {
        expect('(');
        const operand = expression();
        expect(',');
        const places = peek();
        if (places?.kind !== 'number' || places.text.includes('.'))
          fail(`round() takes whole decimal places${where(places)}.`);
        position += 1;
        const scale = Number(places!.text);
        if (scale > 18) fail('round() keeps at most 18 decimal places.');
        let rounding: (typeof ROUNDING_WORDS)[keyof typeof ROUNDING_WORDS] =
          'halfAwayFromZero';
        if (peek()?.kind === 'symbol' && peek()!.text === ',') {
          position += 1;
          const mode = peek();
          if (
            mode?.kind !== 'name' ||
            !Object.hasOwn(ROUNDING_WORDS, mode.text)
          )
            fail(
              `round() rounds half_even, half_up, up or down${where(mode)}.`,
            );
          rounding = ROUNDING_WORDS[mode!.text as keyof typeof ROUNDING_WORDS];
          position += 1;
        }
        expect(')');
        return { kind: 'round', operand, scale, rounding };
      }
      case 'if': {
        expect('(');
        const when = condition();
        expect(',');
        const first = whole();
        // As in Excel the last answer may be left out: it is then empty.
        const second = comma() ? whole() : BLANK;
        expect(')');
        const [then, otherwise] = alike([first, second]);
        return marked({
          kind: 'conditional',
          when,
          then: then!,
          else: otherwise!,
        });
      }
      case 'days': {
        // As in Excel: the end stands first.
        const { terms } = argumentsOf('days', 2);
        return daysBetween(terms[1]!, terms[0]!);
      }
      // Fix round (L3): every term the language holds has a spelling, so a
      // printed formula re-reads to the same term (hours stay hours).
      case 'duration': {
        expect('(');
        const from = expression();
        expect(',');
        const to = expression();
        expect(',');
        const unit = peek();
        if (
          unit?.kind !== 'name' ||
          !['days', 'hours', 'minutes'].includes(unit.text)
        )
          fail(`duration() measures days, hours or minutes${where(unit)}.`);
        position += 1;
        expect(',');
        const places = peek();
        if (
          places?.kind !== 'number' ||
          places.text.includes('.') ||
          Number(places.text) > 6
        )
          fail(`duration() keeps 0 to 6 whole decimal places${where(places)}.`);
        position += 1;
        expect(',');
        const mode = peek();
        if (
          mode?.kind !== 'name' ||
          !Object.hasOwn(DURATION_ROUNDING_WORDS, mode.text)
        )
          fail(`duration() rounds half_up, up or down${where(mode)}.`);
        position += 1;
        expect(')');
        return {
          kind: 'duration',
          unit: unit!.text as 'days' | 'hours' | 'minutes',
          from,
          to,
          scale: Number(places!.text),
          rounding:
            DURATION_ROUNDING_WORDS[
              mode!.text as keyof typeof DURATION_ROUNDING_WORDS
            ],
        };
      }
      case 'shift': {
        expect('(');
        const from = expression();
        expect(',');
        const amount = expression();
        expect(',');
        const unit = peek();
        if (
          unit?.kind !== 'name' ||
          !['days', 'hours', 'minutes'].includes(unit.text)
        )
          fail(`shift() moves by days, hours or minutes${where(unit)}.`);
        position += 1;
        expect(')');
        return {
          kind: 'shift',
          unit: unit!.text as 'days' | 'hours' | 'minutes',
          from,
          amount,
        };
      }
      case 'divide': {
        expect('(');
        const left = expression();
        expect(',');
        const right = expression();
        expect(',');
        const places = peek();
        if (
          places?.kind !== 'number' ||
          places.text.includes('.') ||
          Number(places.text) > 18
        )
          fail(`divide() keeps 0 to 18 whole decimal places${where(places)}.`);
        position += 1;
        expect(')');
        return {
          kind: 'arithmetic',
          operator: 'divide',
          left,
          right,
          scale: Number(places!.text),
        };
      }
      case 'weekdays':
      case 'weekend_days': {
        const { terms } = argumentsOf(name.text, 2);
        return {
          kind: 'dayCount',
          days: name.text === 'weekdays' ? 'weekdays' : 'weekendDays',
          from: terms[0]!,
          to: terms[1]!,
        };
      }
      case 'months':
      case 'then_weeks':
      case 'then_days': {
        const { terms } = argumentsOf(name.text, 2);
        return {
          kind: 'calendarCount',
          count: CALENDAR_COUNT_WORDS[name.text],
          from: terms[0]!,
          to: terms[1]!,
        };
      }
      case 'sum':
      case 'count':
      case 'lowest':
      case 'highest':
        if (name.text === 'sum' && !overRecords() && !namesRecords()) {
          const values = valuesOf(name.text);
          return { kind: 'call', name: 'total', args: values };
        }
        return aggregate(name.text as keyof typeof AGGREGATE_WORDS);
      case 'average': {
        if (!overRecords())
          return { kind: 'call', name: 'average', args: valuesOf('average') };
        const from = position;
        const sum = aggregate('sum');
        const end = position;
        position = from;
        const { named } = (expect('('), range('average'));
        position = end;
        return {
          kind: 'call',
          name: 'mean',
          args: [
            sum,
            aggregate('count', {
              named,
              where: [],
              said: '',
              text: `count([${named.text}])`,
            }),
          ],
        };
      }
      case 'header': {
        const field = peek();
        if (field?.kind !== 'field')
          fail(`header is followed by a [field name]${where(field)}.`);
        position += 1;
        return fieldNamed(field!.text, true);
      }
      default: {
        const word = EXCEL_NAMES[name.text] ?? name.text;
        if (isFormulaFunction(word) && !HIDDEN.has(word)) {
          const values = valuesOf(name.text);
          return {
            kind: 'call',
            name: word,
            args: word === 'iferror' ? alike(values) : values,
          };
        }
        return fail(
          `“${name.text}” is not a function. Use ${FUNCTION_WORDS.join(', ')} or header[...].`,
        );
      }
    }
  };
  /** A number as it was typed, with or without a % behind it. */
  const written = (text: string, negative: boolean): DerivedValueTerm => {
    const percent = peek()?.kind === 'symbol' && peek()!.text === '%';
    if (percent) position += 1;
    return {
      kind: 'decimalLiteral',
      value: literal(percent ? hundredth(text) : text, negative),
    };
  };
  const primary = (): DerivedValueTerm => {
    const token = peek();
    if (!token) return fail('The formula ends too early.');
    position += 1;
    if (token.kind === 'text')
      return { kind: 'textLiteral', value: token.text };
    if (token.kind === 'number') return written(token.text, false);
    if (token.kind === 'field') {
      const dot = peek();
      if (dot?.kind === 'symbol' && dot.text === '.') {
        position += 1;
        const linked = peek();
        if (linked?.kind !== 'field')
          fail(
            `[${token.text}]. is followed by a [field name]${where(linked)}.`,
          );
        position += 1;
        if (peek()?.kind === 'symbol' && peek()!.text === '.')
          fail(
            `A formula goes one step along a link. Calculate [${linked!.text}] on the record [${token.text}] points to first, then read that field here.`,
          );
        return linkedNamed(token.text, linked!.text);
      }
      return fieldNamed(token.text, false);
    }
    if (token.kind === 'name') return call(token);
    if (token.text === '(') {
      const inner = whole();
      expect(')');
      return inner;
    }
    if (token.text === '-' && peek()?.kind === 'number') {
      const number = peek()!;
      position += 1;
      return written(number.text, true);
    }
    // Fix round: a leading minus on any other value negates it, as -1 x
    // that value (the same currency and unit as the value, unlike 0 - x).
    if (token.text === '-')
      return {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'decimalLiteral', value: '-1' },
        right: primary(),
      };
    return fail(`“${token.text}”${where(token)} cannot start a value.`);
  };
  const raised = (): DerivedValueTerm => {
    const left = primary();
    if (peek()?.kind !== 'symbol' || peek()!.text !== '^') return left;
    position += 1;
    return { kind: 'call', name: 'power', args: [left, primary()] };
  };
  const product = (): DerivedValueTerm => {
    let left = raised();
    for (;;) {
      const token = peek();
      if (
        token?.kind !== 'symbol' ||
        (token.text !== '*' && token.text !== '/')
      )
        return left;
      position += 1;
      const right = raised();
      left = {
        kind: 'arithmetic',
        operator: token.text === '*' ? 'multiply' : 'divide',
        left,
        right,
      };
    }
  };
  /** A number of days, the other way round. */
  const minus = (term: DerivedValueTerm): DerivedValueTerm =>
    term.kind === 'decimalLiteral'
      ? {
          kind: 'decimalLiteral',
          value: literal(
            term.value.replace('-', ''),
            !term.value.startsWith('-'),
          ),
        }
      : {
          kind: 'arithmetic',
          operator: 'multiply',
          left: { kind: 'decimalLiteral', value: '-1' },
          right: term,
        };
  const expression = (): DerivedValueTerm => {
    let left = product();
    for (;;) {
      const token = peek();
      if (
        token?.kind !== 'symbol' ||
        (token.text !== '+' && token.text !== '-')
      )
        return left;
      position += 1;
      const right = product();
      const add = token.text === '+';
      // FORMULAS-1: a date and a number of days, or the days between two.
      const [a, b] = dates ? [dated(left), dated(right)] : [false, false];
      left =
        a && b && !add
          ? daysBetween(right, left)
          : a && !b
            ? {
                kind: 'shift',
                unit: 'days',
                from: left,
                amount: add ? right : minus(right),
              }
            : b && !a && add
              ? { kind: 'shift', unit: 'days', from: right, amount: left }
              : {
                  kind: 'arithmetic',
                  operator: add ? 'add' : 'subtract',
                  left,
                  right,
                };
    }
  };
  const dates =
    fields.some((field) => heldBy(field) === 'date') ||
    tokens.some(
      ({ kind, text }) => kind === 'name' && /^(?:today|date)$/u.test(text),
    );
  const dated = (term: DerivedValueTerm) => {
    const kind = kindGiven(term);
    return kind === 'date' || kind === 'dateTime';
  };
  /** Values joined with &. */
  const joined = (): DerivedValueTerm => {
    const args: DerivedValueTerm[] = [expression()];
    while (peek()?.kind === 'symbol' && peek()!.text === '&') {
      position += 1;
      args.push(expression());
    }
    if (args.length > MAXIMUM_FUNCTION_VALUES)
      fail(`Join at most ${String(MAXIMUM_FUNCTION_VALUES)} values.`);
    return args.length > 1 ? { kind: 'call', name: 'concat', args } : args[0]!;
  };
  /** A value, or a comparison as a yes/no. */
  const whole = (): DerivedValueTerm => {
    const left = joined();
    const operator = peek();
    if (
      operator?.kind !== 'symbol' ||
      !Object.hasOwn(COMPARISONS, operator.text)
    )
      return left;
    position += 1;
    const right = joined();
    const when = compared(
      COMPARISONS[operator.text as keyof typeof COMPARISONS],
      left,
      right,
    );
    return when.kind === 'yes' ? when.of : { kind: 'test', when };
  };
  try {
    let term = whole();
    if (position < tokens.length)
      fail(`Unexpected “${tokens[position]!.text}”${where(tokens[position])}.`);
    if (fills?.holds === 'choice')
      term = marked(filling(term, fills.options ?? [], optionOf));
    // FORMULAS-1: each field that is no number says what it holds. What could
    // be said before is left as it was, and judged by the compiler as before.
    const said = sayingWhatIsRead(term, (read) => {
      const field = holdsOf(read);
      return field && heldBy(field);
    });
    let gives: FormulaType['kind'] | undefined;
    if (termUsesFunctions(said)) {
      const type = typeOf(term);
      if (typeof type === 'string') return fail(type);
      if (fills?.holds === 'choice') {
        const unfit = choiceRefusal(
          said as DerivedTerm,
          (fills.options ?? []).map(({ id }) => id),
          type,
        );
        if (unfit) return fail(unfit);
        gives = 'choice';
      } else gives = type.kind;
    } else if (said.kind === 'shift' || dated(said)) gives = 'date';
    return {
      status: 'parsed',
      term: said,
      ...(aggregates.length ? { aggregates } : {}),
      ...(gives && gives !== 'number'
        ? { gives: gives === 'dateTime' ? 'date' : gives }
        : {}),
    };
  } catch (error) {
    if (error instanceof FormulaError)
      return { status: 'refused', message: error.message };
    throw error;
  }
}

class FormulaError extends Error {}

/** FORMULAS-1: the records and conditions a total with conditions reads. */
interface Ranges {
  readonly named: Token;
  readonly inner?: Token;
  readonly where: readonly FormulaWhere[];
  /** The conditions in words, for the total's name. */
  readonly said: string;
  /** As it was typed. */
  readonly text: string;
}
const YES_NO = { true: true, yes: true, false: false, no: false } as const;
const BLANK = { kind: 'textLiteral', value: '' } as const;
const ONE = { kind: 'decimalLiteral', value: '1' } as const;
const isBlankText = (term: DerivedValueTerm): boolean =>
  term.kind === 'textLiteral' && term.value === '';
const PLAIN_NUMBER: FormulaType = Object.freeze({
  kind: 'number',
  type: Object.freeze({ precision: 18, scale: 2, currency: null, unit: null }),
});
const daysBetween = (
  from: DerivedValueTerm,
  to: DerivedValueTerm,
): DerivedValueTerm => ({
  kind: 'duration',
  unit: 'days',
  from,
  to,
  scale: 0,
  rounding: 'halfAwayFromZero',
});
const hundredth = (text: string): string => {
  const [whole = '0', fraction = ''] = text.split('.');
  const digits = whole.padStart(3, '0');
  return literal(
    `${digits.slice(0, -2)}.${digits.slice(-2)}${fraction}`,
    false,
  );
};
/**
 * The name of a total with conditions: what it is, a number made of all of it,
 * and its conditions as far as the 80 letters of a name go. The number stands
 * in front, because an ID is made of the first letters of a name and leaves
 * out the signs.
 */
const named80 = (plain: string, said: string): string => {
  let sum = 0;
  for (const letter of `${plain}: ${said}`)
    sum = (sum * 31 + letter.codePointAt(0)!) % 99_991;
  const [word = '', ...rest] = plain.split(' ');
  return `${word} #${String(sum)} ${rest.join(' ')}: ${said}`
    .slice(0, 80)
    .trim();
};
/** Written options in the place of the answer become the choice's own. */
function filling(
  term: DerivedValueTerm,
  options: NonNullable<FormulaField['options']>,
  optionOf: (
    written: string,
    options: NonNullable<FormulaField['options']>,
  ) => DerivedValueTerm,
): DerivedValueTerm {
  const fill = (one: DerivedValueTerm) => filling(one, options, optionOf);
  switch (term.kind) {
    case 'textLiteral':
      return term.value === '' ? term : optionOf(term.value, options);
    case 'conditional':
      return { ...term, then: fill(term.then), else: fill(term.else) };
    case 'choose':
      return {
        ...term,
        cases: term.cases.map((one) => ({ ...one, then: fill(one.then) })),
        ...(term.else ? { else: fill(term.else) } : {}),
      };
    case 'call':
      return term.name === 'iferror'
        ? { ...term, args: term.args.map(fill) }
        : term;
    default:
      return term;
  }
}
/** Other names for what the language calls by one. */
const EXCEL_NAMES: Readonly<Record<string, FormulaFunction>> = Object.freeze({
  concatenate: 'concat',
});
const EXCEL_WORDS: Partial<Record<FormulaFunction, string>> = {
  total: 'sum',
  smallest: 'min',
  largest: 'max',
};
/** Names of the language that people do not type. */
const HIDDEN: ReadonlySet<string> = new Set([
  'total',
  'smallest',
  'largest',
  'mean',
  'only',
]);
/** Every name a person may type, in the order they are offered. */
export const FUNCTION_WORDS: readonly string[] = Object.freeze([
  ...'min max round if days weekdays weekend_days months then_weeks then_days duration shift divide sum count lowest highest'.split(
    ' ',
  ),
  ...'and or not ifs switch roundup rounddown networkdays datedif date sumif sumifs countif countifs averageif index match xlookup vlookup'.split(
    ' ',
  ),
  ...Object.keys(FORMULA_FUNCTIONS).filter((name) => !HIDDEN.has(name)),
]);

const ROUNDING_TEXT = {
  halfEven: 'half_even',
  halfAwayFromZero: 'half_up',
  ceiling: 'up',
  floor: 'down',
} as const;
const COMPARISON_TEXT = Object.fromEntries(
  Object.entries(COMPARISONS).map(([text, operator]) => [operator, text]),
) as Record<string, string>;

/** Print a term back as formula text (the inverse of `parseFormula`). */
export function formulaText(
  term: DerivedValueTerm,
  fields: readonly FormulaField[],
  aggregates: readonly FormulaAggregate[] = [],
): string {
  const label = (fieldId: string) =>
    fields.find((field) => field.fieldId === fieldId)?.label ?? fieldId;
  const linkOf = (relationId: string) =>
    fields.find(
      (field) => field.relationId === relationId && field.link !== undefined,
    )?.link;
  // FORMULAS-1: an option is written as people read it.
  const options = new Map(
    fields.flatMap((field) =>
      (field.options ?? []).map(({ id, label }) => [id, label] as const),
    ),
  );
  const quoted = (value: string) =>
    `"${(options.get(value) ?? value).replaceAll('"', '""')}"`;
  const when = (condition: DerivedValueCondition): string => {
    switch (condition.kind) {
      case 'compare':
        return `${print(condition.left)} ${COMPARISON_TEXT[condition.operator]!} ${print(condition.right)}`;
      case 'not':
        return `not(${when(condition.term)})`;
      case 'yes':
        return print(condition.of);
      default:
        return `${condition.kind === 'all' ? 'and' : 'or'}(${condition.terms.map(when).join(', ')})`;
    }
  };
  const print = (term: DerivedValueTerm, parent = 0): string => {
    switch (term.kind) {
      case 'field':
        return `[${label(term.fieldId)}]`;
      case 'path': {
        const link = linkOf(term.relationIds[0]);
        return link !== undefined
          ? `[${link}].[${label(term.fieldId)}]`
          : `header[${label(term.fieldId)}]`;
      }
      case 'value':
        return (
          aggregates.find((entry) => entry.label === term.label)?.text ??
          `[${term.label}]`
        );
      case 'decimalLiteral':
        return term.value;
      case 'textLiteral':
        return quoted(term.value);
      case 'yesNoLiteral':
        return term.value ? 'yes' : 'no';
      case 'dateLiteral':
        return `date(${term.value.split('-').map(Number).join(', ')})`;
      case 'test':
        return parent ? `(${when(term.when)})` : when(term.when);
      case 'choose':
        return `ifs(${[
          ...term.cases.flatMap((one) => [when(one.when), print(one.then)]),
          ...(term.else ? ['true', print(term.else)] : []),
        ].join(', ')})`;
      case 'call':
        if (term.name === 'mean') {
          const [sum, count] = term.args.map((arg) => print(arg, 2));
          // Over totals that stand already it is their quotient.
          return sum!.startsWith('sum')
            ? `average${sum!.slice(3)}`
            : parent > 2
              ? `(${sum!} / ${count!})`
              : `${sum!} / ${count!}`;
        }
        return term.name === 'only'
          ? print(term.args[0]!)
          : `${EXCEL_WORDS[term.name] ?? term.name}(${term.args.map((arg) => print(arg)).join(', ')})`;
      case 'least':
      case 'greatest':
        return `${term.kind === 'least' ? 'min' : 'max'}(${print(term.left)}, ${print(term.right)})`;
      case 'round':
        if (term.rounding === 'awayFromZero' || term.rounding === 'towardZero')
          return `round${term.rounding === 'awayFromZero' ? 'up' : 'down'}(${print(term.operand)}, ${String(term.scale)})`;
        return `round(${print(term.operand)}, ${String(term.scale)}${term.rounding === 'halfAwayFromZero' ? '' : `, ${ROUNDING_TEXT[term.rounding]}`})`;
      case 'conditional':
        return `if(${when(term.when)}, ${print(term.then)}, ${print(term.else)})`;
      case 'dayCount':
        return `${term.days === 'weekdays' ? 'weekdays' : 'weekend_days'}(${print(term.from)}, ${print(term.to)})`;
      case 'calendarCount':
        return `${term.count === 'months' ? 'months' : `then_${term.count}`}(${print(term.from)}, ${print(term.to)})`;
      // Fix round (L3): a duration prints its unit, places and rounding
      // unless it is the plain days(end, start); a shift prints its unit.
      case 'duration':
        return term.unit === 'days' &&
          term.scale === 0 &&
          term.rounding === 'halfAwayFromZero'
          ? `days(${print(term.to)}, ${print(term.from)})`
          : `duration(${print(term.from)}, ${print(term.to)}, ${term.unit}, ${String(term.scale)}, ${ROUNDING_TEXT[term.rounding]})`;
      case 'shift':
        return `shift(${print(term.from)}, ${print(term.amount)}, ${term.unit})`;
      case 'arithmetic': {
        if (term.operator === 'divide' && term.scale !== undefined)
          return `divide(${print(term.left)}, ${print(term.right)}, ${String(term.scale)})`;
        const level =
          term.operator === 'add' || term.operator === 'subtract' ? 1 : 2;
        const sign = { add: '+', subtract: '-', multiply: '*', divide: '/' }[
          term.operator
        ];
        const text = `${print(term.left, level)} ${sign} ${print(term.right, level + 1)}`;
        return level < parent ? `(${text})` : text;
      }
    }
  };
  return print(term);
}

/** FORMULAS-1: why a formula has no value, as a person reads it. */
export const sentenceOf = (why: FormulaFault): string =>
  FORMULA_FAULT_SENTENCES[why];

/**
 * FORMULAS-1: the formula as it was typed, as long as it still reads to the
 * same term; after a rename, the names of today.
 */
export function shownFormula(
  term: DerivedValueTerm,
  typed: string | undefined,
  fields: readonly FormulaField[],
  aggregates: readonly FormulaAggregate[] = [],
  fills?: Pick<FormulaField, 'holds' | 'options'>,
): string {
  if (typed) {
    const same = (emptyIsNo: boolean) => {
      const again = parseFormula(typed, fields, fills, emptyIsNo);
      return (
        again.status === 'parsed' &&
        JSON.stringify(again.term) === JSON.stringify(term)
      );
    };
    if (same(true) || same(false)) return typed;
  }
  return formulaText(term, fields, aggregates);
}

/** UNIVERSAL-CALCULATIONS-2 (b): the sample key of a total, by its label. */
export const formulaSampleId = (label: string): string => `total:${label}`;

/**
 * UNIVERSAL-CALCULATIONS-2 fix (S1): the sample key of one picker entry, as
 * the evaluator reads it: a total by its label, a value read through a link
 * (the header or a linked record) by the link and the field, so two links
 * to one record type get two sample boxes, each read by its own formula.
 */
export function formulaSampleKey(entry: FormulaField): string {
  if (entry.total) return formulaSampleId(entry.label);
  if (entry.relationId !== undefined)
    return pathOperandKey(entry.relationId, entry.fieldId);
  return entry.fieldId;
}

export type FormulaPreview =
  | { readonly status: 'value'; readonly value: string }
  | {
      readonly status: 'empty';
      /** FORMULAS-1: what went wrong, in a sentence; absent: a value is empty. */
      readonly why?: string;
    }
  | { readonly status: 'refused'; readonly message: string };

/** FORMULAS-1: a sample as it was typed, as the value the field would hold. */
export function sampleOf(
  text: string,
  field: Pick<FormulaField, 'date' | 'holds' | 'options'>,
): unknown {
  if (field.holds === 'yesNo') {
    const word = text.trim().toLowerCase();
    return Object.hasOwn(YES_NO, word)
      ? YES_NO[word as keyof typeof YES_NO]
      : text;
  }
  if (field.holds === 'choice') {
    const key = text.trim().toLowerCase();
    return (
      field.options?.find(({ label }) => label.trim().toLowerCase() === key)
        ?.id ?? text
    );
  }
  return text;
}

/**
 * The live sample result: the server's evaluator over `samples` (field ID
 * to a decimal or `YYYY-MM-DD` text), rounded once to the target's places.
 */
export function previewFormula(
  term: DerivedValueTerm,
  target: {
    readonly precision: number;
    readonly scale: number;
    /** FORMULAS-1: a text (its most letters are `precision`), a yes/no, a
     * choice or a date. */
    readonly holds?: ReadAs | undefined;
    readonly options?: FormulaField['options'];
  },
  samples: Readonly<Record<string, unknown>>,
  today?: string,
): FormulaPreview {
  try {
    const outcome = evaluateDerivedField(
      {
        // UNIVERSAL-CALCULATIONS-2 (b): a total is sampled by its label.
        expression: placeDerivedTerm(term, target.scale, formulaSampleId)
          .expression as unknown as DerivedTerm,
        precision: target.precision,
        scale: target.scale,
        ...(target.holds ? { valueType: target.holds } : {}),
        ...(target.holds === 'choice'
          ? { options: (target.options ?? []).map(({ id }) => id) }
          : {}),
      },
      today === undefined ? samples : { ...samples, [TODAY_KEY]: today },
    );
    if (outcome.kind === 'value')
      return {
        status: 'value',
        value:
          typeof outcome.value === 'boolean'
            ? outcome.value
              ? 'yes'
              : 'no'
            : (target.options?.find(({ id }) => id === outcome.value)?.label ??
              String(outcome.value)),
      };
    if (outcome.kind === 'absent')
      return outcome.why
        ? { status: 'empty', why: sentenceOf(outcome.why) }
        : { status: 'empty' };
    return {
      status: 'refused',
      message:
        outcome.kind === 'overflow'
          ? 'The sample result does not fit the field.'
          : 'The sample dates cannot be compared.',
    };
  } catch {
    return {
      status: 'refused',
      message:
        'Give each sample a number, or a date as YYYY-MM-DD for a date field.',
    };
  }
}

/** FORMULAS-1: the term asks what day it is. */
export const readsToday = (term: DerivedValueTerm): boolean =>
  termReadsToday(term as DerivedTerm);

/** FORMULAS-1: the record's own numbers the formula reads, each once and by
 * one way only (an absence default names a field, not a way to it). */
export function numbersRead(term: DerivedValueTerm): readonly string[] {
  const canonical = term as DerivedTerm;
  const twice = fieldsReadByManyRoutes(canonical);
  const other = new Set<string>();
  const seen = (one: DerivedTerm, dates: boolean): void => {
    if (one.kind === 'field' && (one.as || dates)) other.add(one.fieldId);
    const inDates =
      one.kind === 'duration' ||
      one.kind === 'dayCount' ||
      one.kind === 'calendarCount';
    for (const [at, child] of childrenOf(one).entries())
      seen(child, inDates || (one.kind === 'shift' && at === 0));
  };
  seen(canonical, false);
  return [...termOperandKeys(canonical)].filter(
    (key) => !key.includes(' ') && !twice.has(key) && !other.has(key),
  );
}

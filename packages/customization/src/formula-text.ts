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
 *   days([Start], [End])                   whole calendar days between two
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
 * `previewFormula` evaluates the expression Customize places for a parsed
 * term (`placeDerivedTerm`) over sample values with the server's own
 * evaluator (`evaluateDerivedField`), so the live sample result and the
 * stored value cannot drift apart.
 */
import {
  evaluateDerivedField,
  pathOperandKey,
} from '../../canonical-model/src/line-totals.js';
import type { DerivedTerm } from '../../canonical-model/src/line-totals-schema.js';
import { withoutTrailing } from '../../canonical-model/src/linear-text.js';

import { placeDerivedTerm } from './apply/derived-value.js';
import type {
  DerivedValueCondition,
  DerivedValueTerm,
} from './derived-value.js';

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
}

export type FormulaParse =
  | {
      readonly status: 'parsed';
      readonly term: DerivedValueTerm;
      /** Totals the formula computes inline; it is then a derived total. */
      readonly aggregates?: readonly FormulaAggregate[];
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
  | { readonly kind: 'symbol'; readonly text: string; readonly at: number };

function tokenize(text: string): Token[] | string {
  const tokens: Token[] = [];
  let at = 0;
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
    const number = /^\d+(?:\.\d+)?/u.exec(rest);
    if (number) {
      tokens.push({ kind: 'number', text: number[0], at });
      at += number[0].length;
      continue;
    }
    const name = /^[A-Za-z_][A-Za-z0-9_]*/u.exec(rest);
    if (name) {
      tokens.push({ kind: 'name', text: name[0].toLowerCase(), at });
      at += name[0].length;
      continue;
    }
    const symbol = /^(?:<=|>=|<>|[-+*/(),=<>.])/u.exec(rest);
    if (!symbol)
      return `“${rest[0]!}” at character ${String(at + 1)} is not part of a formula.`;
    tokens.push({ kind: 'symbol', text: symbol[0], at });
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
): FormulaParse {
  if (!text.trim()) return { status: 'refused', message: 'Type a formula.' };
  if (text.length > MAXIMUM_FORMULA_LENGTH)
    return {
      status: 'refused',
      message: `Keep a formula under ${String(MAXIMUM_FORMULA_LENGTH)} characters.`,
    };
  const tokens = tokenize(text);
  if (typeof tokens === 'string') return { status: 'refused', message: tokens };
  let position = 0;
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
  const aggregate = (word: keyof typeof AGGREGATE_WORDS): DerivedValueTerm => {
    expect('(');
    const named = peek();
    if (named?.kind !== 'field')
      fail(
        `${word}() reads a [Collection]${word === 'count' ? '' : '.[Field]'}${where(named)}.`,
      );
    position += 1;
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
      const dot = peek();
      if (dot?.kind !== 'symbol' || dot.text !== '.')
        fail(`${word}() reads [${named!.text}].[Field]${where(dot)}.`);
      position += 1;
      const inner = peek();
      if (inner?.kind !== 'field')
        fail(`${word}() reads [${named!.text}].[Field]${where(inner)}.`);
      position += 1;
      const key = inner!.text.trim().toLowerCase();
      const hits = members.filter(
        (member) => member.label.trim().toLowerCase() === key,
      );
      if (hits.length > 1)
        return fail(
          `[${named!.text}].[${inner!.text}] could be more than one field: rename one so each name is distinct.`,
        );
      hit = hits[0];
      if (!hit)
        return fail(
          `[${named!.text}] has no number named “${inner!.text}”. You can use ${members.map((m) => `[${m.collection!}].[${m.label}]`).join(', ')}.`,
        );
    }
    expect(')');
    const collection = members[0]!.collection!;
    const text = hit
      ? `${word}([${collection}].[${hit.label}])`
      : `count([${collection}])`;
    const label = hit
      ? `${{ sum: 'Sum', min: 'Lowest', max: 'Highest', count: 'Count' }[operator]} of ${hit.label} (${collection})`
      : `Count of ${collection}`;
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
      });
    return { kind: 'value', label };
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
        `The record [${linkText}] points to has no number named “${label}”. You can use ${through.map((f) => `[${f.link!}].[${f.label}]`).join(', ')}.`,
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
    const terms: DerivedValueTerm[] = [expression()];
    while (peek()?.kind === 'symbol' && peek()!.text === ',') {
      position += 1;
      terms.push(expression());
    }
    if (terms.length !== count)
      fail(`${name}() takes ${String(count)} values.`);
    expect(')');
    return { terms };
  };
  const condition = (): DerivedValueCondition => {
    const token = peek();
    if (
      token?.kind === 'name' &&
      (token.text === 'and' || token.text === 'or')
    ) {
      position += 1;
      expect('(');
      const terms: DerivedValueCondition[] = [condition()];
      while (peek()?.kind === 'symbol' && peek()!.text === ',') {
        position += 1;
        terms.push(condition());
      }
      expect(')');
      if (terms.length < 2 || terms.length > 8)
        fail(`${token.text}() joins 2 to 8 conditions.`);
      return { kind: token.text === 'and' ? 'all' : 'any', terms };
    }
    const left = expression();
    const operator = peek();
    if (
      operator?.kind !== 'symbol' ||
      !Object.hasOwn(COMPARISONS, operator.text)
    )
      return fail(
        `A condition compares two values with =, <>, <, <=, > or >=${where(operator)}.`,
      );
    position += 1;
    const right = expression();
    return {
      kind: 'compare',
      operator: COMPARISONS[operator.text as keyof typeof COMPARISONS],
      left,
      right,
    };
  };
  const call = (name: Token): DerivedValueTerm => {
    switch (name.text) {
      case 'min':
      case 'max': {
        const { terms } = argumentsOf(name.text, 2);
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
        const then = expression();
        expect(',');
        const otherwise = expression();
        expect(')');
        return { kind: 'conditional', when, then, else: otherwise };
      }
      case 'days': {
        const { terms } = argumentsOf('days', 2);
        return {
          kind: 'duration',
          unit: 'days',
          from: terms[0]!,
          to: terms[1]!,
          scale: 0,
          rounding: 'halfAwayFromZero',
        };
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
        return aggregate(name.text as keyof typeof AGGREGATE_WORDS);
      case 'header': {
        const field = peek();
        if (field?.kind !== 'field')
          fail(`header is followed by a [field name]${where(field)}.`);
        position += 1;
        return fieldNamed(field!.text, true);
      }
      default:
        return fail(
          `“${name.text}” is not a function. Use min, max, round, if, days, weekdays, weekend_days, months, then_weeks, then_days, duration, shift, divide, sum, count, lowest, highest or header[...].`,
        );
    }
  };
  const primary = (): DerivedValueTerm => {
    const token = peek();
    if (!token) return fail('The formula ends too early.');
    position += 1;
    if (token.kind === 'number')
      return { kind: 'decimalLiteral', value: literal(token.text, false) };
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
        return linkedNamed(token.text, linked!.text);
      }
      return fieldNamed(token.text, false);
    }
    if (token.kind === 'name') return call(token);
    if (token.text === '(') {
      const inner = expression();
      expect(')');
      return inner;
    }
    if (token.text === '-' && peek()?.kind === 'number') {
      const number = peek()!;
      position += 1;
      return { kind: 'decimalLiteral', value: literal(number.text, true) };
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
  const product = (): DerivedValueTerm => {
    let left = primary();
    for (;;) {
      const token = peek();
      if (
        token?.kind !== 'symbol' ||
        (token.text !== '*' && token.text !== '/')
      )
        return left;
      position += 1;
      const right = primary();
      left = {
        kind: 'arithmetic',
        operator: token.text === '*' ? 'multiply' : 'divide',
        left,
        right,
      };
    }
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
      left = {
        kind: 'arithmetic',
        operator: token.text === '+' ? 'add' : 'subtract',
        left,
        right,
      };
    }
  };
  try {
    const term = expression();
    if (position < tokens.length)
      fail(`Unexpected “${tokens[position]!.text}”${where(tokens[position])}.`);
    return aggregates.length
      ? { status: 'parsed', term, aggregates }
      : { status: 'parsed', term };
  } catch (error) {
    if (error instanceof FormulaError)
      return { status: 'refused', message: error.message };
    throw error;
  }
}

class FormulaError extends Error {}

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
  const when = (condition: DerivedValueCondition): string =>
    condition.kind === 'compare'
      ? `${print(condition.left)} ${COMPARISON_TEXT[condition.operator]!} ${print(condition.right)}`
      : `${condition.kind === 'all' ? 'and' : 'or'}(${condition.terms.map(when).join(', ')})`;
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
      case 'least':
      case 'greatest':
        return `${term.kind === 'least' ? 'min' : 'max'}(${print(term.left)}, ${print(term.right)})`;
      case 'round':
        return `round(${print(term.operand)}, ${String(term.scale)}${term.rounding === 'halfAwayFromZero' ? '' : `, ${ROUNDING_TEXT[term.rounding]}`})`;
      case 'conditional':
        return `if(${when(term.when)}, ${print(term.then)}, ${print(term.else)})`;
      case 'dayCount':
        return `${term.days === 'weekdays' ? 'weekdays' : 'weekend_days'}(${print(term.from)}, ${print(term.to)})`;
      case 'calendarCount':
        return `${term.count === 'months' ? 'months' : `then_${term.count}`}(${print(term.from)}, ${print(term.to)})`;
      // Fix round (L3): a duration prints its unit, places and rounding
      // unless it is the plain days(a, b); a shift prints its unit.
      case 'duration':
        return term.unit === 'days' &&
          term.scale === 0 &&
          term.rounding === 'halfAwayFromZero'
          ? `days(${print(term.from)}, ${print(term.to)})`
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
  | { readonly status: 'empty' }
  | { readonly status: 'refused'; readonly message: string };

/**
 * The live sample result: the server's evaluator over `samples` (field ID
 * to a decimal or `YYYY-MM-DD` text), rounded once to the target's places.
 */
export function previewFormula(
  term: DerivedValueTerm,
  target: { readonly precision: number; readonly scale: number },
  samples: Readonly<Record<string, string>>,
): FormulaPreview {
  try {
    const outcome = evaluateDerivedField(
      {
        // UNIVERSAL-CALCULATIONS-2 (b): a total is sampled by its label.
        expression: placeDerivedTerm(term, target.scale, formulaSampleId)
          .expression as unknown as DerivedTerm,
        precision: target.precision,
        scale: target.scale,
      },
      samples,
    );
    if (outcome.kind === 'value')
      return { status: 'value', value: String(outcome.value) };
    if (outcome.kind === 'absent') return { status: 'empty' };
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
